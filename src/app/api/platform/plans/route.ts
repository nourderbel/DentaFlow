import { NextResponse } from "next/server";
import { z } from "zod";
import { getPool } from "@/server/db";
import { withTransaction } from "@/server/http";
import { PlatformHttpError, withPlatformAdmin } from "@/server/platform/http";

const planSchema = z.object({
  planCode: z.string().trim().toUpperCase().regex(/^[A-Z0-9_-]{2,40}$/),
  name: z.string().trim().min(2).max(120),
  monthlyPrice: z.number().finite().min(0).max(10000000),
  currency: z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/).default("TND"),
  isActive: z.boolean().default(true),
});

export const GET = withPlatformAdmin(async () => {
  const plans = await getPool().query(
    `SELECT plan_code AS planCode, name, monthly_price AS monthlyPrice, currency, is_active AS isActive
       FROM platform_plans
      ORDER BY monthly_price, name`,
  );
  return NextResponse.json({ data: plans });
});

export const POST = withPlatformAdmin(async (request, session) => {
  const parsed = planSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) throw new PlatformHttpError(400, "Formule invalide.");
  const plan = parsed.data;
  try {
    await withTransaction(async (connection) => {
      await connection.query(
        `INSERT INTO platform_plans (plan_code, name, monthly_price, currency, is_active)
         VALUES (?, ?, ?, ?, ?)`,
        [plan.planCode, plan.name, plan.monthlyPrice, plan.currency, plan.isActive ? 1 : 0],
      );
      await connection.query(
        `INSERT INTO platform_audit_logs (admin_id, action, resource, resource_id, metadata)
         VALUES (?, 'CREATE', 'plan', ?, ?)`,
        [session.adminId, plan.planCode, JSON.stringify(plan)],
      );
    });
  } catch (error) {
    if (typeof error === "object" && error !== null && "code" in error && error.code === "ER_DUP_ENTRY") {
      throw new PlatformHttpError(409, "Cette formule existe déjà.");
    }
    throw error;
  }
  return NextResponse.json({ data: plan }, { status: 201 });
});
