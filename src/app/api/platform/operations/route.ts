import { NextResponse } from "next/server";
import { z } from "zod";
import { getPool } from "@/server/db";
import { withTransaction } from "@/server/http";
import { PlatformHttpError, withPlatformAdmin } from "@/server/platform/http";

const operationSchema = z.object({
  eventType: z.enum(["BACKUP", "INCIDENT"]),
  status: z.enum(["SCHEDULED", "RUNNING", "SUCCEEDED", "FAILED", "OPEN", "INVESTIGATING", "RESOLVED"]),
  summary: z.string().trim().min(3).max(240),
  details: z.string().trim().max(4000).default(""),
  source: z.string().trim().min(2).max(80).default("Saisie manuelle"),
});

export const GET = withPlatformAdmin(async () => {
  const events = await getPool().query(
    `SELECT e.id, e.event_type AS eventType, e.status, e.summary, e.details,
            e.source, e.occurred_at AS occurredAt, a.full_name AS recordedBy
       FROM platform_operations_events e
       LEFT JOIN platform_admins a ON a.id = e.recorded_by
      ORDER BY e.occurred_at DESC
      LIMIT 300`,
  );
  return NextResponse.json({ data: events }, { headers: { "Cache-Control": "no-store" } });
});

export const POST = withPlatformAdmin(async (request, session) => {
  const parsed = operationSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) throw new PlatformHttpError(400, "Événement d’infrastructure invalide.");
  const event = parsed.data;
  const eventId = await withTransaction(async (connection) => {
    const result = await connection.query(
      `INSERT INTO platform_operations_events
         (event_type, status, summary, details, source, recorded_by)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [event.eventType, event.status, event.summary, event.details || null, event.source, session.adminId],
    );
    await connection.query(
      `INSERT INTO platform_audit_logs (admin_id, action, resource, resource_id, metadata)
       VALUES (?, 'CREATE', 'operations_event', ?, ?)`,
      [session.adminId, String(result.insertId), JSON.stringify({ eventType: event.eventType, status: event.status })],
    );
    return Number(result.insertId);
  });
  return NextResponse.json({ data: { id: eventId } }, { status: 201 });
});
