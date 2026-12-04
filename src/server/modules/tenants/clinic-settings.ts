import type { PoolConnection } from "mariadb";
import { z } from "zod";
import { getPool } from "@/server/db";
import { getClinicLocaleDefaults, type ClinicLocaleSettings } from "@/lib/clinic-locale";

const localeSettingsSchema = z.object({
  country: z.string().trim().min(2).max(120),
  currency: z.string().trim().max(80),
  dateFormat: z.enum(["DD/MM/YYYY", "YYYY-MM-DD", "MM/DD/YYYY"]),
  phoneMask: z.string().trim().max(80),
  cinLength: z.string().trim().max(4),
  taxProfile: z.string().trim().max(120),
});

let tableReady: Promise<void> | null = null;

export function ensureTenantClinicSettingsTable() {
  if (!tableReady) {
    tableReady = getPool().query(`
      CREATE TABLE IF NOT EXISTS tenant_clinic_settings (
        tenant_id BIGINT UNSIGNED NOT NULL PRIMARY KEY,
        settings_json LONGTEXT NOT NULL,
        created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        updated_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
          ON UPDATE CURRENT_TIMESTAMP(3)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `).then(() => undefined).catch((error: unknown) => {
      tableReady = null;
      throw error;
    });
  }
  return tableReady;
}

export async function getTenantClinicLocaleSettings(tenantId: number, fallbackCountry = "Tunisie"): Promise<ClinicLocaleSettings> {
  await ensureTenantClinicSettingsTable();
  const rows = await getPool().query(
    "SELECT settings_json AS settingsJson FROM tenant_clinic_settings WHERE tenant_id = ? LIMIT 1",
    [tenantId],
  ) as Array<{ settingsJson: string }>;
  if (!rows[0]) return getClinicLocaleDefaults(fallbackCountry);

  let decoded: unknown;
  try {
    decoded = JSON.parse(rows[0].settingsJson);
  } catch {
    throw new Error(`Configuration locale invalide pour le cabinet ${tenantId}.`);
  }
  const parsed = localeSettingsSchema.safeParse(decoded);
  if (!parsed.success) throw new Error(`Configuration locale invalide pour le cabinet ${tenantId}.`);
  return parsed.data;
}

export async function saveTenantClinicLocaleSettings(
  connection: PoolConnection,
  tenantId: number,
  settings: ClinicLocaleSettings,
) {
  await connection.query(
    `INSERT INTO tenant_clinic_settings (tenant_id, settings_json)
     VALUES (?, ?)
     ON DUPLICATE KEY UPDATE settings_json = VALUES(settings_json)`,
    [tenantId, JSON.stringify(localeSettingsSchema.parse(settings))],
  );
}
