import { NextResponse } from "next/server";
import { z } from "zod";
import { getPool } from "@/server/db";
import { withTransaction } from "@/server/http";
import { PlatformHttpError, withPlatformAdmin } from "@/server/platform/http";

const settingsSchema = z.object({
  supportEmail: z.string().trim().email().max(254).or(z.literal("")),
  maintenanceMode: z.boolean(),
  maintenanceMessage: z.string().trim().max(1000),
});

export const GET = withPlatformAdmin(async () => {
  const rows = await getPool().query(
    "SELECT setting_key AS settingKey, setting_value AS settingValue FROM platform_settings",
  ) as Array<{ settingKey: string; settingValue: string }>;
  const settings = Object.fromEntries(rows.map((row) => [row.settingKey, row.settingValue]));
  return NextResponse.json({
    data: {
      supportEmail: settings.support_email ?? "",
      maintenanceMode: settings.maintenance_mode === "1",
      maintenanceMessage: settings.maintenance_message ?? "",
    },
  });
});

export const PATCH = withPlatformAdmin(async (request, session) => {
  const parsed = settingsSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) throw new PlatformHttpError(400, "Paramètres généraux invalides.");
  const values: Record<string, string> = {
    support_email: parsed.data.supportEmail,
    maintenance_mode: parsed.data.maintenanceMode ? "1" : "0",
    maintenance_message: parsed.data.maintenanceMessage,
  };
  await withTransaction(async (connection) => {
    for (const [key, value] of Object.entries(values)) {
      await connection.query(
        `INSERT INTO platform_settings (setting_key, setting_value, updated_by)
         VALUES (?, ?, ?)
         ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value), updated_by = VALUES(updated_by)`,
        [key, value, session.adminId],
      );
    }
    await connection.query(
      `INSERT INTO platform_audit_logs (admin_id, action, resource, metadata)
       VALUES (?, 'UPDATE', 'platform_settings', ?)`,
      [session.adminId, JSON.stringify({ maintenanceMode: parsed.data.maintenanceMode })],
    );
  });
  return NextResponse.json({ ok: true });
});
