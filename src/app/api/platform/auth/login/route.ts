import { NextResponse } from "next/server";
import { z } from "zod";
import { verifyPassword } from "@/server/auth/password";
import { SESSION_COOKIE } from "@/server/auth/session";
import { getPool } from "@/server/db";
import { ensurePlatformTables } from "@/server/platform/schema";
import { createPlatformSessionToken, PLATFORM_SESSION_COOKIE, PLATFORM_SESSION_SECONDS } from "@/server/platform/session";
import { logPlatformAction } from "@/server/platform/http";

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  password: z.string().min(1),
});

export async function POST(request: Request) {
  try {
    await ensurePlatformTables();
    const parsed = loginSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json({ error: "E-mail ou mot de passe invalide." }, { status: 400 });
    }

    const rows = await getPool().query(
      `SELECT id, full_name AS fullName, email, password_hash AS passwordHash, session_version AS sessionVersion
         FROM platform_admins
        WHERE LOWER(email) = LOWER(?) AND is_active = 1
        LIMIT 1`,
      [parsed.data.email],
    ) as Array<{ id: number; fullName: string; email: string; passwordHash: string; sessionVersion: number }>;
    const admin = rows[0];
    if (!admin || !(await verifyPassword(parsed.data.password, admin.passwordHash))) {
      return NextResponse.json({ error: "E-mail ou mot de passe incorrect." }, { status: 401 });
    }

    await getPool().query("UPDATE platform_admins SET last_login_at = CURRENT_TIMESTAMP(3) WHERE id = ?", [admin.id]);
    await logPlatformAction(Number(admin.id), "LOGIN", "platform_admin", admin.id);
    const token = createPlatformSessionToken({
      adminId: Number(admin.id),
      sessionVersion: Number(admin.sessionVersion),
    });
    const response = NextResponse.json({ admin: { name: admin.fullName, email: admin.email } });
    response.cookies.set(SESSION_COOKIE, "", { httpOnly: true, path: "/", maxAge: 0 });
    response.cookies.set(PLATFORM_SESSION_COOKIE, token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "strict",
      path: "/",
      maxAge: PLATFORM_SESSION_SECONDS,
    });
    return response;
  } catch (error) {
    console.error("Platform login failed", error);
    return NextResponse.json({ error: "Connexion au portail impossible." }, { status: 500 });
  }
}
