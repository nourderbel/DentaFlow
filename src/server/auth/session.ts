import jwt from "jsonwebtoken";
import { cookies } from "next/headers";
import { getPool } from "@/server/db";
import { getPlatformMaintenanceStatus } from "@/server/platform/schema";
import { getSessionVersion } from "./session-version";

export const SESSION_COOKIE = "dentaclinic_session";
export const SESSION_SECONDS = 8 * 60 * 60; // 8 heures

export type SessionClaims = { userId: number; tenantId: number; role: string; sessionVersion: number };

function getSecret(): string {
  const secret = process.env.JWT_SECRET?.trim();
  if (!secret || secret.length < 32) {
    throw new Error("JWT_SECRET doit contenir au moins 32 caractères (voir .env.local)");
  }
  return secret;
}

export function createSessionToken(claims: SessionClaims): string {
  return jwt.sign(claims, getSecret(), { expiresIn: SESSION_SECONDS });
}

export function verifySessionToken(token: string): SessionClaims | null {
  try {
    const p = jwt.verify(token, getSecret()) as jwt.JwtPayload;
    if (typeof p.userId !== "number" || typeof p.tenantId !== "number" || typeof p.role !== "string") return null;
    if (p.sessionVersion !== undefined && (!Number.isSafeInteger(p.sessionVersion) || p.sessionVersion < 0)) return null;
    return {
      userId: p.userId,
      tenantId: p.tenantId,
      role: p.role.toUpperCase(),
      sessionVersion: typeof p.sessionVersion === "number" ? p.sessionVersion : 0,
    };
  } catch {
    return null; // expiré, falsifié ou malformé
  }
}

/** Lit le cookie de la requête en cours. À utiliser dans les routes API et les pages serveur. */
export async function getSession(): Promise<SessionClaims | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const session = verifySessionToken(token);
  if (!session) return null;
  const activeRows = await getPool().query(
    `SELECT u.is_active AS userIsActive, u.deleted_at AS deletedAt,
            t.is_active AS tenantIsActive
       FROM users u
       JOIN tenants t ON t.id = u.tenant_id
      WHERE u.id = ? AND u.tenant_id = ?
      LIMIT 1`,
    [session.userId, session.tenantId],
  ) as Array<{ userIsActive: number | boolean; deletedAt: string | null; tenantIsActive: number | boolean }>;
  const active = activeRows[0];
  if (!active || !Boolean(Number(active.userIsActive)) || !Boolean(Number(active.tenantIsActive)) || active.deletedAt !== null) {
    return null;
  }
  if ((await getPlatformMaintenanceStatus()).enabled) return null;
  const currentVersion = await getSessionVersion(session.tenantId, session.userId);
  return session.sessionVersion === currentVersion ? session : null;
}