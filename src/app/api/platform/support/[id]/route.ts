import { NextResponse } from "next/server";
import { z } from "zod";
import { withTransaction } from "@/server/http";
import { PlatformHttpError, withPlatformAdmin } from "@/server/platform/http";

const ticketUpdateSchema = z.object({
  status: z.enum(["OPEN", "IN_PROGRESS", "CLOSED"]),
  adminResponse: z.string().trim().max(4000).default(""),
});

export const PATCH = withPlatformAdmin(async (request, session) => {
  const id = Number(new URL(request.url).pathname.split("/").filter(Boolean).pop());
  const parsed = ticketUpdateSchema.safeParse(await request.json().catch(() => null));
  if (!Number.isSafeInteger(id) || id < 1 || !parsed.success) {
    throw new PlatformHttpError(400, "Mise à jour du ticket invalide.");
  }
  await withTransaction(async (connection) => {
    const tickets = await connection.query("SELECT id FROM platform_support_tickets WHERE id = ? LIMIT 1 FOR UPDATE", [id]);
    if (!tickets.length) throw new PlatformHttpError(404, "Ticket introuvable.");
    await connection.query(
      `UPDATE platform_support_tickets
          SET status = ?, admin_response = ?, responded_by = ?
        WHERE id = ?`,
      [parsed.data.status, parsed.data.adminResponse || null, session.adminId, id],
    );
    await connection.query(
      `INSERT INTO platform_audit_logs (admin_id, action, resource, resource_id, metadata)
       VALUES (?, 'UPDATE', 'support_ticket', ?, ?)`,
      [session.adminId, String(id), JSON.stringify({ status: parsed.data.status })],
    );
  });
  return NextResponse.json({ ok: true });
});
