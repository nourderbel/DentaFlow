import { NextResponse } from "next/server";
import { z } from "zod";
import { audit } from "@/server/audit";
import { hashPassword, verifyPassword } from "@/server/auth/password";
import { ensureSessionVersionTable, incrementSessionVersion } from "@/server/auth/session-version";
import { SESSION_COOKIE } from "@/server/auth/session";
import { HttpError, withAuth, withTransaction } from "@/server/http";

const passwordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(6).max(128),
});

export const POST = withAuth(async (request, session) => {
  const parsed = passwordSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) throw new HttpError(400, "Le nouveau mot de passe doit contenir entre 6 et 128 caractères.");
  if (parsed.data.currentPassword === parsed.data.newPassword) {
    throw new HttpError(400, "Choisissez un nouveau mot de passe différent de l’actuel.");
  }

  const newPasswordHash = await hashPassword(parsed.data.newPassword);
  await ensureSessionVersionTable();
  await withTransaction(async (connection) => {
    const rows = await connection.query(
      `SELECT password_hash AS passwordHash
         FROM users
        WHERE id = ? AND tenant_id = ? AND role = 'DENTIST'
          AND is_active = 1 AND deleted_at IS NULL
        LIMIT 1 FOR UPDATE`,
      [session.userId, session.tenantId],
    ) as Array<{ passwordHash: string }>;
    const user = rows[0];
    if (!user) throw new HttpError(404, "Compte médecin introuvable.");
    if (!(await verifyPassword(parsed.data.currentPassword, user.passwordHash))) {
      throw new HttpError(400, "Le mot de passe actuel est incorrect.");
    }

    await connection.query(
      `UPDATE users SET password_hash = ?
        WHERE id = ? AND tenant_id = ? AND role = 'DENTIST'
          AND is_active = 1 AND deleted_at IS NULL`,
      [newPasswordHash, session.userId, session.tenantId],
    );
    await incrementSessionVersion(connection, session.tenantId, session.userId);
    await audit(connection, session.tenantId, session.userId, "CHANGE_PASSWORD", "user_account", session.userId);
  });

  const response = NextResponse.json(
    { message: "Mot de passe modifié. Reconnectez-vous avec votre nouveau mot de passe." },
    { headers: { "Cache-Control": "no-store" } },
  );
  response.cookies.set(SESSION_COOKIE, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
  return response;
}, { roles: ["DENTIST"] });
