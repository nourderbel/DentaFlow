import { NextResponse } from "next/server";
import { getPool } from "@/server/db";
import { withPlatformAdmin } from "@/server/platform/http";

export const GET = withPlatformAdmin(async () => {
  const tickets = await getPool().query(
    `SELECT t.id, t.tenant_id AS tenantId, tenants.name AS tenantName,
            t.created_by AS createdBy, users.full_name AS createdByName,
            users.email AS createdByEmail, t.subject, t.description, t.status,
            t.priority, t.admin_response AS adminResponse, t.created_at AS createdAt,
            t.updated_at AS updatedAt
       FROM platform_support_tickets t
       JOIN tenants ON tenants.id = t.tenant_id
       LEFT JOIN users ON users.id = t.created_by AND users.tenant_id = t.tenant_id
      ORDER BY FIELD(t.status, 'OPEN', 'IN_PROGRESS', 'CLOSED'), t.updated_at DESC
      LIMIT 500`,
  );
  return NextResponse.json({ data: tickets }, { headers: { "Cache-Control": "no-store" } });
});
