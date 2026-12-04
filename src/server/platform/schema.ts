import { getPool } from "@/server/db";

let tablesReady: Promise<void> | null = null;

export function ensurePlatformTables() {
  if (!tablesReady) {
    tablesReady = (async () => {
      const pool = getPool();
      await pool.query(`
        CREATE TABLE IF NOT EXISTS platform_admins (
          id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
          full_name VARCHAR(160) NOT NULL,
          email VARCHAR(254) NOT NULL,
          password_hash VARCHAR(255) NOT NULL,
          is_active TINYINT(1) NOT NULL DEFAULT 1,
          session_version INT UNSIGNED NOT NULL DEFAULT 0,
          last_login_at TIMESTAMP(3) NULL,
          created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
          updated_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
          UNIQUE KEY uq_platform_admin_email (email)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
      `);
      await pool.query(`
        CREATE TABLE IF NOT EXISTS platform_plans (
          plan_code VARCHAR(40) NOT NULL PRIMARY KEY,
          name VARCHAR(120) NOT NULL,
          monthly_price DECIMAL(12,2) NOT NULL DEFAULT 0,
          currency VARCHAR(8) NOT NULL DEFAULT 'TND',
          is_active TINYINT(1) NOT NULL DEFAULT 1,
          created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
          updated_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
      `);
      await pool.query(`
        CREATE TABLE IF NOT EXISTS platform_support_tickets (
          id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
          tenant_id BIGINT UNSIGNED NOT NULL,
          created_by BIGINT UNSIGNED NOT NULL,
          subject VARCHAR(180) NOT NULL,
          description TEXT NOT NULL,
          status VARCHAR(24) NOT NULL DEFAULT 'OPEN',
          priority VARCHAR(16) NOT NULL DEFAULT 'NORMAL',
          admin_response TEXT NULL,
          responded_by BIGINT UNSIGNED NULL,
          created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
          updated_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
          KEY idx_platform_tickets_tenant (tenant_id, created_at),
          KEY idx_platform_tickets_status (status, created_at)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
      `);
      await pool.query(`
        CREATE TABLE IF NOT EXISTS platform_operations_events (
          id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
          event_type VARCHAR(24) NOT NULL,
          status VARCHAR(24) NOT NULL,
          summary VARCHAR(240) NOT NULL,
          details TEXT NULL,
          source VARCHAR(80) NOT NULL DEFAULT 'Saisie manuelle',
          recorded_by BIGINT UNSIGNED NOT NULL,
          occurred_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
          created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
          KEY idx_platform_operations_type (event_type, occurred_at)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
      `);
      await pool.query(`
        CREATE TABLE IF NOT EXISTS platform_settings (
          setting_key VARCHAR(64) NOT NULL PRIMARY KEY,
          setting_value TEXT NOT NULL,
          updated_by BIGINT UNSIGNED NOT NULL,
          updated_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
      `);
      await pool.query(`
        CREATE TABLE IF NOT EXISTS platform_audit_logs (
          id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
          admin_id BIGINT UNSIGNED NOT NULL,
          action VARCHAR(64) NOT NULL,
          resource VARCHAR(64) NOT NULL,
          resource_id VARCHAR(80) NULL,
          metadata JSON NULL,
          created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
          KEY idx_platform_audit_admin (admin_id, created_at),
          KEY idx_platform_audit_resource (resource, resource_id, created_at)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
      `);
      await pool.query(`
        INSERT INTO platform_plans (plan_code, name, monthly_price, currency, is_active)
        VALUES ('FREE', 'Gratuit', 0, 'TND', 1)
        ON DUPLICATE KEY UPDATE plan_code = VALUES(plan_code)
      `);
      await pool.query(`
        INSERT INTO platform_plans (plan_code, name, monthly_price, currency, is_active)
        SELECT DISTINCT UPPER(plan_code), UPPER(plan_code), 0, 'TND', 1
          FROM tenant_subscriptions
         WHERE plan_code IS NOT NULL AND TRIM(plan_code) <> ''
        ON DUPLICATE KEY UPDATE plan_code = VALUES(plan_code)
      `);
      await pool.query(`
        INSERT INTO platform_settings (setting_key, setting_value, updated_by)
        VALUES ('support_email', '', 0), ('maintenance_mode', '0', 0), ('maintenance_message', '', 0)
        ON DUPLICATE KEY UPDATE setting_key = VALUES(setting_key)
      `);
    })().catch((error) => {
      tablesReady = null;
      throw error;
    });
  }
  return tablesReady;
}

export async function getPlatformMaintenanceStatus() {
  await ensurePlatformTables();
  const rows = await getPool().query(
    `SELECT setting_key AS settingKey, setting_value AS settingValue
       FROM platform_settings
      WHERE setting_key IN ('maintenance_mode', 'maintenance_message')`,
  ) as Array<{ settingKey: string; settingValue: string }>;
  const settings = Object.fromEntries(rows.map((row) => [row.settingKey, row.settingValue]));
  return {
    enabled: settings.maintenance_mode === "1",
    message: settings.maintenance_message ?? "",
  };
}
