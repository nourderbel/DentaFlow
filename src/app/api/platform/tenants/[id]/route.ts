import { NextResponse } from "next/server";
import { z } from "zod";
import { getPool } from "@/server/db";
import { withTransaction } from "@/server/http";
import { ensureSessionVersionTable } from "@/server/auth/session-version";
import { PlatformHttpError, withPlatformAdmin } from "@/server/platform/http";

const updateTenantSchema = z.object({
  name: z.string().trim().min(2).max(160).optional(),
  isActive: z.boolean().optional(),
  planCode: z.string().trim().toUpperCase().regex(/^[A-Z0-9_-]{2,40}$/).optional(),
  subscriptionStatus: z.enum(["TRIAL", "ACTIVE", "PAST_DUE", "CANCELED"]).optional(),
}).refine((value) => Object.keys(value).length > 0);

export const PATCH = withPlatformAdmin(async (request, session) => {
  const id = Number(new URL(request.url).pathname.split("/").filter(Boolean).pop());
  if (!Number.isSafeInteger(id) || id < 1) throw new PlatformHttpError(400, "Identifiant de cabinet invalide.");
  const parsed = updateTenantSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) throw new PlatformHttpError(400, "Modification du cabinet invalide.");
  const input = parsed.data;
  const tenantExists = await getPool().query("SELECT id FROM tenants WHERE id = ? LIMIT 1", [id]);
  if (!tenantExists.length) throw new PlatformHttpError(404, "Cabinet introuvable.");
  if (input.isActive !== undefined) await ensureSessionVersionTable();
  if (input.planCode !== undefined) {
    const currentSubscription = await getPool().query(
      "SELECT plan_code AS planCode FROM tenant_subscriptions WHERE tenant_id = ? LIMIT 1",
      [id],
    );
    const plans = await getPool().query(
      `SELECT plan_code FROM platform_plans
        WHERE plan_code = ? AND (is_active = 1 OR plan_code = ?)
        LIMIT 1`,
      [input.planCode, currentSubscription[0]?.planCode ?? ""],
    );
    if (!plans.length) throw new PlatformHttpError(400, "Formule inconnue ou désactivée.");
  }

  await withTransaction(async (connection) => {
    const rows = await connection.query(
      "SELECT id, is_active AS isActive FROM tenants WHERE id = ? LIMIT 1 FOR UPDATE",
      [id],
    );
    if (!rows.length) throw new PlatformHttpError(404, "Cabinet introuvable.");
    if (input.name !== undefined) {
      await connection.query("UPDATE tenants SET name = ? WHERE id = ?", [input.name, id]);
      await connection.query("UPDATE clinics SET name = ? WHERE tenant_id = ? AND is_primary = 1", [input.name, id]);
    }
    if (input.isActive !== undefined) {
      const wasActive = Boolean(Number(rows[0].isActive));
      if (wasActive !== input.isActive) {
        await connection.query("UPDATE tenants SET is_active = ? WHERE id = ?", [input.isActive ? 1 : 0, id]);
        await connection.query(
          `INSERT INTO user_session_versions (tenant_id, user_id, session_version)
           SELECT tenant_id, id, 1 FROM users
            WHERE tenant_id = ? AND deleted_at IS NULL
           ON DUPLICATE KEY UPDATE session_version = session_version + 1`,
          [id],
        );
      }
    }
    if (input.planCode !== undefined || input.subscriptionStatus !== undefined) {
      const current = await connection.query(
        "SELECT plan_code AS planCode, status FROM tenant_subscriptions WHERE tenant_id = ? LIMIT 1 FOR UPDATE",
        [id],
      );
      if (!current.length) {
        await connection.query(
          `INSERT INTO tenant_subscriptions (tenant_id, plan_code, status, started_at)
           VALUES (?, ?, ?, CURDATE())`,
          [id, input.planCode ?? "FREE", input.subscriptionStatus ?? "TRIAL"],
        );
      } else {
        await connection.query(
          `UPDATE tenant_subscriptions SET plan_code = ?, status = ? WHERE tenant_id = ?`,
          [input.planCode ?? current[0].planCode, input.subscriptionStatus ?? current[0].status, id],
        );
      }
    }
    await connection.query(
      `INSERT INTO platform_audit_logs (admin_id, action, resource, resource_id, metadata)
       VALUES (?, 'UPDATE', 'tenant', ?, ?)`,
      [session.adminId, String(id), JSON.stringify(input)],
    );
  });
  const rows = await getPool().query("SELECT id, name, is_active AS isActive FROM tenants WHERE id = ?", [id]);
  return NextResponse.json({ data: rows[0] });
});
