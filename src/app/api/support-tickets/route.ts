import { NextResponse } from "next/server";
import { z } from "zod";
import { getPool } from "@/server/db";
import { HttpError, withAuth } from "@/server/http";
import { ensurePlatformTables } from "@/server/platform/schema";

const ticketSchema = z.object({
  subject: z.string().trim().min(4).max(180),
  description: z.string().trim().min(10).max(4000),
});

export const GET = withAuth(async (_request, session) => {
  await ensurePlatformTables();
  const tickets = await getPool().query(
    `SELECT id, subject, description, status, priority,
            admin_response AS adminResponse, created_at AS createdAt, updated_at AS updatedAt
       FROM platform_support_tickets
      WHERE tenant_id = ?
      ORDER BY updated_at DESC
      LIMIT 100`,
    [session.tenantId],
  );
  return NextResponse.json({ data: tickets }, { headers: { "Cache-Control": "no-store" } });
});

export const POST = withAuth(async (request, session) => {
  const parsed = ticketSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) throw new HttpError(400, "Sujet ou description de la demande invalide.");
  await ensurePlatformTables();
  const result = await getPool().query(
    `INSERT INTO platform_support_tickets (tenant_id, created_by, subject, description)
     VALUES (?, ?, ?, ?)`,
    [session.tenantId, session.userId, parsed.data.subject, parsed.data.description],
  );
  return NextResponse.json({ data: { id: Number(result.insertId) } }, { status: 201 });
});
