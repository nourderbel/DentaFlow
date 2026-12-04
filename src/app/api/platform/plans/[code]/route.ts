import { NextResponse } from "next/server";
import { z } from "zod";
import { withTransaction } from "@/server/http";
import { PlatformHttpError, withPlatformAdmin } from "@/server/platform/http";

const updatePlanSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  monthlyPrice: z.number().finite().min(0).max(10000000).optional(),
  currency: z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/).optional(),
  isActive: z.boolean().optional(),
}).refine((value) => Object.keys(value).length > 0);

export const PATCH = withPlatformAdmin(async (request, session) => {
  const code = decodeURIComponent(new URL(request.url).pathname.split("/").filter(Boolean).pop() ?? "").toUpperCase();
  const parsed = updatePlanSchema.safeParse(await request.json().catch(() => null));
  if (!/^[A-Z0-9_-]{2,40}$/.test(code) || !parsed.success) {
    throw new PlatformHttpError(400, "Modification de formule invalide.");
  }
  const fields: string[] = [];
  const values: (string | number)[] = [];
  if (parsed.data.name !== undefined) { fields.push("name = ?"); values.push(parsed.data.name); }
  if (parsed.data.monthlyPrice !== undefined) { fields.push("monthly_price = ?"); values.push(parsed.data.monthlyPrice); }
  if (parsed.data.currency !== undefined) { fields.push("currency = ?"); values.push(parsed.data.currency); }
  if (parsed.data.isActive !== undefined) { fields.push("is_active = ?"); values.push(parsed.data.isActive ? 1 : 0); }
  await withTransaction(async (connection) => {
    const rows = await connection.query("SELECT plan_code FROM platform_plans WHERE plan_code = ? LIMIT 1 FOR UPDATE", [code]);
    if (!rows.length) throw new PlatformHttpError(404, "Formule introuvable.");
    await connection.query(`UPDATE platform_plans SET ${fields.join(", ")} WHERE plan_code = ?`, [...values, code]);
    await connection.query(
      `INSERT INTO platform_audit_logs (admin_id, action, resource, resource_id, metadata)
       VALUES (?, 'UPDATE', 'plan', ?, ?)`,
      [session.adminId, code, JSON.stringify(parsed.data)],
    );
  });
  return NextResponse.json({ ok: true });
});
