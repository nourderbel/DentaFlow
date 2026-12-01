import { NextResponse } from "next/server";
import { getPool } from "@/server/db";
import { HttpError, withAuth, WRITE_ROLES } from "@/server/http";

export const GET = withAuth(async (_request, session) => {
  const pool = getPool();
  await pool.query(`
    CREATE TABLE IF NOT EXISTS patient_document_categories (
      id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
      tenant_id BIGINT UNSIGNED NOT NULL,
      name VARCHAR(120) NOT NULL,
      is_active TINYINT(1) NOT NULL DEFAULT 1,
      sort_order INT NOT NULL DEFAULT 0,
      created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      UNIQUE KEY tenant_document_category_name (tenant_id, name),
      INDEX tenant_document_category_lookup (tenant_id, is_active, sort_order)
    ) ENGINE=InnoDB
  `);
  await pool.query(
    "UPDATE patient_document_categories SET is_active = 0 WHERE tenant_id = ? AND LOWER(name) = 'autre'",
    [session.tenantId],
  );

  const defaults = [
    "Analyse",
    "Scanner / imagerie",
    "Radiographie",
    "Panoramique",
    "Cone Beam",
    "Photographie clinique",
    "Ordonnance",
    "Compte rendu",
    "Certificat médical",
    "Consentement éclairé",
    "Document laboratoire",
    "Document dentaire",
    "Facture / paiement",
  ];

  for (const [index, name] of defaults.entries()) {
    await pool.query(
      `INSERT INTO patient_document_categories (tenant_id, name, is_active, sort_order)
       VALUES (?, ?, 1, ?)
       ON DUPLICATE KEY UPDATE is_active = 1`,
      [session.tenantId, name, index],
    );
  }

  const rows = await pool.query(
    `SELECT name
       FROM patient_document_categories
      WHERE tenant_id = ? AND is_active = 1
      ORDER BY sort_order, name`,
    [session.tenantId],
  );

  return NextResponse.json(
    { data: (rows as Array<{ name: string }>).map((row) => row.name) },
    { headers: { "Cache-Control": "no-store" } },
  );
});

export const POST = withAuth(
  async (request, session) => {
    const body = await request.json().catch(() => null) as { name?: unknown } | null;
    const name = typeof body?.name === "string" ? body.name.trim().replace(/\s+/g, " ") : "";
    if (!name) throw new HttpError(400, "Saisissez le nom de la catégorie.");
    if (name.length > 120) throw new HttpError(400, "Le nom de la catégorie ne doit pas dépasser 120 caractères.");

    const pool = getPool();
    await pool.query(`
      CREATE TABLE IF NOT EXISTS patient_document_categories (
        id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
        tenant_id BIGINT UNSIGNED NOT NULL,
        name VARCHAR(120) NOT NULL,
        is_active TINYINT(1) NOT NULL DEFAULT 1,
        sort_order INT NOT NULL DEFAULT 0,
        created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        UNIQUE KEY tenant_document_category_name (tenant_id, name),
        INDEX tenant_document_category_lookup (tenant_id, is_active, sort_order)
      ) ENGINE=InnoDB
    `);

    const existing = await pool.query(
      `SELECT id, is_active AS isActive
         FROM patient_document_categories
        WHERE tenant_id = ? AND LOWER(name) = LOWER(?)
        LIMIT 1`,
      [session.tenantId, name],
    ) as Array<{ id: number; isActive: number }>;

    if (existing.length) {
      if (!Number(existing[0].isActive)) {
        await pool.query(
          "UPDATE patient_document_categories SET is_active = 1 WHERE id = ? AND tenant_id = ?",
          [existing[0].id, session.tenantId],
        );
      }
      return NextResponse.json({ data: { name } }, { headers: { "Cache-Control": "no-store" } });
    }

    const sortRows = await pool.query(
      "SELECT COALESCE(MAX(sort_order), -1) AS sortOrder FROM patient_document_categories WHERE tenant_id = ?",
      [session.tenantId],
    ) as Array<{ sortOrder: number }>;
    const sortOrder = Number(sortRows[0]?.sortOrder ?? -1) + 1;
    await pool.query(
      `INSERT INTO patient_document_categories (tenant_id, name, is_active, sort_order)
       VALUES (?, ?, 1, ?)`,
      [session.tenantId, name, sortOrder],
    );

    return NextResponse.json({ data: { name } }, { status: 201, headers: { "Cache-Control": "no-store" } });
  },
  { roles: WRITE_ROLES },
);
