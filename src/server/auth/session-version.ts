import type { PoolConnection } from "mariadb";
import { getPool } from "@/server/db";

let tableReady: Promise<void> | null = null;

export async function ensureSessionVersionTable() {
  if (!tableReady) {
    tableReady = getPool().query(`
      CREATE TABLE IF NOT EXISTS user_session_versions (
        tenant_id BIGINT UNSIGNED NOT NULL,
        user_id BIGINT UNSIGNED NOT NULL,
        session_version INT UNSIGNED NOT NULL DEFAULT 0,
        updated_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
          ON UPDATE CURRENT_TIMESTAMP(3),
        PRIMARY KEY (tenant_id, user_id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `).then(() => undefined).catch((error: unknown) => {
      tableReady = null;
      throw error;
    });
  }
  await tableReady;
}

export async function getSessionVersion(tenantId: number, userId: number) {
  await ensureSessionVersionTable();
  const rows = await getPool().query(
    `SELECT session_version AS sessionVersion
       FROM user_session_versions
      WHERE tenant_id = ? AND user_id = ?
      LIMIT 1`,
    [tenantId, userId],
  ) as Array<{ sessionVersion: number | string }>;
  return Number(rows[0]?.sessionVersion ?? 0);
}

export async function incrementSessionVersion(
  connection: PoolConnection,
  tenantId: number,
  userId: number,
) {
  await ensureSessionVersionTable();
  await connection.query(
    `INSERT INTO user_session_versions (tenant_id, user_id, session_version)
     VALUES (?, ?, 1)
     ON DUPLICATE KEY UPDATE session_version = session_version + 1`,
    [tenantId, userId],
  );
}
