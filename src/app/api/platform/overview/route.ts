import { NextResponse } from "next/server";
import { getPool } from "@/server/db";
import { withPlatformAdmin } from "@/server/platform/http";

export const GET = withPlatformAdmin(async () => {
  const pool = getPool();
  const [tenants, users, subscriptions, tickets, operations] = await Promise.all([
    pool.query(`SELECT COUNT(*) AS total,
                       SUM(CASE WHEN is_active = 1 THEN 1 ELSE 0 END) AS active
                  FROM tenants`),
    pool.query(`SELECT COUNT(*) AS total FROM users WHERE deleted_at IS NULL AND role <> 'SUPER_ADMIN'`),
    pool.query(`SELECT status, COUNT(*) AS count
                  FROM tenant_subscriptions
                 GROUP BY status`),
    pool.query(`SELECT COUNT(*) AS open
                  FROM platform_support_tickets
                 WHERE status <> 'CLOSED'`),
    pool.query(`SELECT COUNT(*) AS openIncidents
                  FROM platform_operations_events
                 WHERE event_type = 'INCIDENT' AND status <> 'RESOLVED'`),
  ]);
  return NextResponse.json({
    data: {
      tenants: { total: Number(tenants[0]?.total ?? 0), active: Number(tenants[0]?.active ?? 0) },
      clinicUsers: Number(users[0]?.total ?? 0),
      subscriptions: subscriptions.map((item: { status: string; count: number }) => ({
        status: item.status,
        count: Number(item.count),
      })),
      openTickets: Number(tickets[0]?.open ?? 0),
      openIncidents: Number(operations[0]?.openIncidents ?? 0),
    },
  }, { headers: { "Cache-Control": "no-store" } });
});
