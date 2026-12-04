import { getPool } from "@/server/db";
import { DEFAULT_DENTAL_ACT_CATALOG, type DentalActGroup } from "./dental-act-defaults";

type CatalogRow = { categoryName: string; name: string };

let tableReady: Promise<void> | null = null;

function normalizeAct(name: string) {
  return name.trim().toLocaleLowerCase("fr").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

async function ensureTable() {
  if (!tableReady) {
    tableReady = getPool().query(`
      CREATE TABLE IF NOT EXISTS dental_act_catalog (
        id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
        tenant_id BIGINT UNSIGNED NOT NULL,
        category_name VARCHAR(120) NOT NULL,
        name VARCHAR(180) NOT NULL,
        is_active TINYINT(1) NOT NULL DEFAULT 1,
        sort_order INT NOT NULL DEFAULT 0,
        created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        UNIQUE KEY tenant_dental_act_name (tenant_id, name),
        INDEX tenant_dental_act_lookup (tenant_id, is_active, sort_order)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `).then(() => undefined).catch((error: unknown) => {
      tableReady = null;
      throw error;
    });
  }
  await tableReady;
}

async function ensureCatalog(tenantId: number) {
  await ensureTable();
  const values: unknown[] = [];
  const entries: Array<{ category: string; name: string; sortOrder: number }> = [];
  const seen = new Set<string>();

  for (const group of DEFAULT_DENTAL_ACT_CATALOG) {
    for (const name of group.acts) {
      const normalized = normalizeAct(name);
      if (seen.has(normalized)) continue;
      seen.add(normalized);
      entries.push({ category: group.label, name, sortOrder: entries.length });
    }
  }

  const existingRows = await getPool().query(
    "SELECT COUNT(*) AS count FROM dental_act_catalog WHERE tenant_id = ?",
    [tenantId],
  ) as Array<{ count: number | string }>;
  if (Number(existingRows[0]?.count ?? 0) >= entries.length) return;

  const placeholders = entries.map(() => "(?, ?, ?, ?, 1)").join(", ");
  for (const entry of entries) {
    values.push(tenantId, entry.category, entry.name, entry.sortOrder);
  }
  await getPool().query(
    `INSERT INTO dental_act_catalog (tenant_id, category_name, name, sort_order, is_active)
     VALUES ${placeholders}
     ON DUPLICATE KEY UPDATE category_name = VALUES(category_name),
       sort_order = VALUES(sort_order), is_active = 1`,
    values,
  );
}

export async function getDentalActGroups(tenantId: number): Promise<DentalActGroup[]> {
  await ensureCatalog(tenantId);
  const rows = await getPool().query(
    `SELECT category_name AS categoryName, name
       FROM dental_act_catalog
      WHERE tenant_id = ? AND is_active = 1
      ORDER BY sort_order, name`,
    [tenantId],
  ) as CatalogRow[];
  const groups = new Map<string, string[]>();
  for (const row of rows) {
    const acts = groups.get(row.categoryName) ?? [];
    acts.push(row.name);
    groups.set(row.categoryName, acts);
  }
  return [...groups].map(([label, acts]) => ({ label, acts }));
}

export async function resolveDentalActs(tenantId: number, names: string[]) {
  const requestedNames = names.map((name) => name.trim());
  const uniqueNames = [...new Set(requestedNames.filter(Boolean))];
  if (uniqueNames.length === 0) return requestedNames.map(() => null);

  await ensureCatalog(tenantId);
  const rows = await getPool().query(
    `SELECT name
       FROM dental_act_catalog
      WHERE tenant_id = ? AND is_active = 1
        AND name IN (${uniqueNames.map(() => "?").join(", ")})`,
    [tenantId, ...uniqueNames],
  ) as Array<{ name: string }>;
  const canonicalNames = new Map(rows.map((row) => [normalizeAct(row.name), row.name]));
  return requestedNames.map((name) => canonicalNames.get(normalizeAct(name)) ?? null);
}
