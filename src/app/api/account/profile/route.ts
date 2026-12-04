import { NextResponse } from "next/server";
import { z } from "zod";
import { audit } from "@/server/audit";
import { HttpError, withAuth, withTransaction } from "@/server/http";

const profileSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
});

export const PATCH = withAuth(
  async (request, session) => {
    const parsed = profileSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) throw new HttpError(400, "Adresse e-mail invalide.");
    await withTransaction(async (connection) => {
      const users = await connection.query(
        `SELECT email FROM users
          WHERE id = ? AND tenant_id = ? AND role = 'DENTIST'
            AND is_active = 1 AND deleted_at IS NULL
          LIMIT 1 FOR UPDATE`,
        [session.userId, session.tenantId],
      );
      if (!users[0]) throw new HttpError(404, "Compte médecin introuvable.");
      if (String(users[0].email).toLowerCase() === parsed.data.email) return;

      const conflicts = await connection.query(
        `SELECT id FROM users
          WHERE tenant_id = ? AND LOWER(email) = LOWER(?) AND id <> ?
            AND deleted_at IS NULL
          LIMIT 1`,
        [session.tenantId, parsed.data.email, session.userId],
      );
      if (conflicts.length) throw new HttpError(409, "Cette adresse e-mail est déjà utilisée dans le cabinet.");

      await connection.query(
        "UPDATE users SET email = ? WHERE id = ? AND tenant_id = ? AND role = 'DENTIST'",
        [parsed.data.email, session.userId, session.tenantId],
      );
      await audit(connection, session.tenantId, session.userId, "UPDATE_EMAIL", "user_account", session.userId);
    });

    return NextResponse.json({ data: { email: parsed.data.email } }, { headers: { "Cache-Control": "no-store" } });
  },
  { roles: ["DENTIST"] },
);
