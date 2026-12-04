import jwt from "jsonwebtoken";
import { cookies } from "next/headers";
import { getPool } from "@/server/db";

export const PLATFORM_SESSION_COOKIE = "dentaclinic_platform_session";
export const PLATFORM_SESSION_SECONDS = 8 * 60 * 60;

export type PlatformSession = { adminId: number; sessionVersion: number };

function getPlatformSecret() {
  const secret = process.env.JWT_SECRET?.trim();
  if (!secret || secret.length < 32) {
    throw new Error("JWT_SECRET doit contenir au moins 32 caractères.");
  }
  return secret;
}

export function createPlatformSessionToken(session: PlatformSession) {
  return jwt.sign(session, getPlatformSecret(), { expiresIn: PLATFORM_SESSION_SECONDS });
}

export async function getPlatformSession(): Promise<(PlatformSession & { fullName: string; email: string }) | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(PLATFORM_SESSION_COOKIE)?.value;
  if (!token) return null;

  try {
    const claims = jwt.verify(token, getPlatformSecret()) as jwt.JwtPayload;
    if (!Number.isSafeInteger(claims.adminId) || !Number.isSafeInteger(claims.sessionVersion)) return null;
    const rows = await getPool().query(
      `SELECT id, full_name AS fullName, email, session_version AS sessionVersion
         FROM platform_admins
        WHERE id = ? AND is_active = 1
        LIMIT 1`,
      [claims.adminId],
    ) as Array<{ id: number; fullName: string; email: string; sessionVersion: number }>;
    const admin = rows[0];
    if (!admin || Number(admin.sessionVersion) !== claims.sessionVersion) return null;
    return {
      adminId: Number(admin.id),
      fullName: admin.fullName,
      email: admin.email,
      sessionVersion: Number(admin.sessionVersion),
    };
  } catch {
    return null;
  }
}
