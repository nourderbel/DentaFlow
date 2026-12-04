import { NextResponse } from "next/server";
import { z } from "zod";
import { getPool } from "@/server/db";
import { verifyPassword } from "@/server/auth/password";
import { createSessionToken, SESSION_COOKIE, SESSION_SECONDS } from "@/server/auth/session";
import { getSessionVersion } from "@/server/auth/session-version";
import { PLATFORM_SESSION_COOKIE } from "@/server/platform/session";
import { getPlatformMaintenanceStatus } from "@/server/platform/schema";

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(1),
});

export async function POST(request: Request) {
  const maintenance = await getPlatformMaintenanceStatus();
  if (maintenance.enabled) {
    return NextResponse.json(
      { error: maintenance.message || "DentaClinic est temporairement en maintenance." },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
  const parsed = loginSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "E-mail ou mot de passe invalide." }, { status: 400 });
  }
  const { email, password } = parsed.data;

  const pool = getPool();
  const rows = await pool.query(
    `SELECT u.id, u.tenant_id, u.full_name, u.email, u.password_hash, u.role
       FROM users u
       INNER JOIN tenants t ON t.id = u.tenant_id
      WHERE u.email = ? AND u.is_active = 1 AND u.deleted_at IS NULL AND t.is_active = 1`,
    [email],
  );
  const matchingUsers = [];
  for (const candidate of rows) {
    if (await verifyPassword(password, candidate.password_hash)) matchingUsers.push(candidate);
  }
  const user = matchingUsers.length === 1 ? matchingUsers[0] : null;

  // Message identique que l'e-mail existe ou non : on ne révèle pas quels comptes existent.
  if (!user) {
    return NextResponse.json({ error: "E-mail ou mot de passe incorrect." }, { status: 401 });
  }

  await pool.query("UPDATE users SET last_login_at = CURRENT_TIMESTAMP(3) WHERE id = ? AND tenant_id = ?", [
    user.id,
    user.tenant_id,
  ]);

  const sessionVersion = await getSessionVersion(user.tenant_id, user.id);
  const token = createSessionToken({ userId: user.id, tenantId: user.tenant_id, role: user.role, sessionVersion });
  const response = NextResponse.json({
    user: { id: user.id, name: user.full_name, email: user.email, role: user.role },
  });
  response.cookies.set(PLATFORM_SESSION_COOKIE, "", { httpOnly: true, path: "/", maxAge: 0 });
  response.cookies.set(SESSION_COOKIE, token, {
    httpOnly: true, // invisible pour le JavaScript du navigateur
    secure: process.env.NODE_ENV === "production", // HTTPS uniquement en production
    sameSite: "lax", // limite les attaques CSRF
    path: "/",
    maxAge: SESSION_SECONDS,
  });
  return response;
}