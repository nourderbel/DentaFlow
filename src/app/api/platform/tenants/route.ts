import { NextResponse } from "next/server";
import { z } from "zod";
import { hashPassword } from "@/server/auth/password";
import { getPool } from "@/server/db";
import { withTransaction } from "@/server/http";
import { PlatformHttpError, withPlatformAdmin } from "@/server/platform/http";
import { getClinicLocaleDefaults } from "@/lib/clinic-locale";
import { TUNISIAN_GOVERNORATES } from "@/lib/tunisian-governorates";
import { ensureTenantClinicSettingsTable, saveTenantClinicLocaleSettings } from "@/server/modules/tenants/clinic-settings";

const createTenantSchema = z.object({
  name: z.string().trim().min(2).max(160),
  country: z.string().trim().min(2).max(120).default("Tunisie"),
  governorate: z.enum(TUNISIAN_GOVERNORATES),
  address: z.string().trim().min(1).max(500),
  phone: z.string().trim().min(6).max(40),
  ownerName: z.string().trim().min(2).max(160),
  ownerEmail: z.string().trim().toLowerCase().email().max(190),
  ownerPassword: z.string().min(6).max(128),
  planCode: z.string().trim().toUpperCase().regex(/^[A-Z0-9_-]{2,40}$/),
});

function slugify(value: string) {
  return value.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 100);
}

export const GET = withPlatformAdmin(async () => {
  const tenants = await getPool().query(
    `SELECT t.id, t.name, t.slug, t.is_active AS isActive,
            c.name AS clinicName,
            owner.full_name AS ownerName, owner.email AS ownerEmail,
            s.plan_code AS planCode, s.status AS subscriptionStatus,
            s.started_at AS subscriptionStartedAt
       FROM tenants t
       LEFT JOIN clinics c ON c.tenant_id = t.id AND c.is_primary = 1
       LEFT JOIN users owner ON owner.id = (
         SELECT u.id FROM users u
          WHERE u.tenant_id = t.id AND u.role = 'DENTIST' AND u.deleted_at IS NULL
          ORDER BY u.id LIMIT 1
       )
       LEFT JOIN tenant_subscriptions s ON s.tenant_id = t.id
      ORDER BY t.id DESC`,
  );
  return NextResponse.json({ data: tenants }, { headers: { "Cache-Control": "no-store" } });
});

export const POST = withPlatformAdmin(async (request, session) => {
  const parsed = createTenantSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) throw new PlatformHttpError(400, "Vérifiez les informations du cabinet et le mot de passe (6 caractères minimum).");
  const input = parsed.data;
  const pool = getPool();
  const [existingEmail, plan] = await Promise.all([
    pool.query("SELECT id FROM users WHERE LOWER(email) = LOWER(?) AND deleted_at IS NULL LIMIT 1", [input.ownerEmail]),
    pool.query("SELECT plan_code FROM platform_plans WHERE plan_code = ? AND is_active = 1 LIMIT 1", [input.planCode]),
  ]);
  if (existingEmail.length) throw new PlatformHttpError(409, "Cette adresse e-mail est déjà utilisée par un compte de cabinet.");
  if (!plan.length) throw new PlatformHttpError(400, "Formule inconnue ou désactivée.");

  const passwordHash = await hashPassword(input.ownerPassword);
  await ensureTenantClinicSettingsTable();
  const tenantId = await withTransaction(async (connection) => {
    const baseSlug = slugify(input.name) || "cabinet";
    let slug = baseSlug;
    let suffix = 1;
    while ((await connection.query("SELECT id FROM tenants WHERE slug = ? LIMIT 1", [slug])).length) {
      suffix += 1;
      slug = `${baseSlug}-${suffix}`;
    }
    const tenant = await connection.query(
      "INSERT INTO tenants (name, slug, is_active) VALUES (?, ?, 1)",
      [input.name, slug],
    );
    const createdTenantId = Number(tenant.insertId);
    const clinic = await connection.query(
      `INSERT INTO clinics (tenant_id, name, governorate, address, phone, email, is_primary)
       VALUES (?, ?, ?, ?, ?, ?, 1)`,
      [createdTenantId, input.name, input.governorate, input.address, input.phone, input.ownerEmail],
    );
    await saveTenantClinicLocaleSettings(connection, createdTenantId, getClinicLocaleDefaults(input.country));
    const owner = await connection.query(
      `INSERT INTO users
         (tenant_id, full_name, email, password_hash, role, is_active, mfa_enabled,
          last_login_at, deleted_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'DENTIST', 1, 0, NULL, NULL, CURRENT_TIMESTAMP(3), CURRENT_TIMESTAMP(3))`,
      [createdTenantId, input.ownerName, input.ownerEmail, passwordHash],
    );
    await connection.query(
      "INSERT INTO user_clinics (tenant_id, user_id, clinic_id) VALUES (?, ?, ?)",
      [createdTenantId, Number(owner.insertId), Number(clinic.insertId)],
    );
    await connection.query(
      `INSERT INTO tenant_subscriptions (tenant_id, plan_code, status, started_at)
       VALUES (?, ?, 'TRIAL', CURDATE())`,
      [createdTenantId, input.planCode],
    );
    await connection.query(
      `INSERT INTO platform_audit_logs (admin_id, action, resource, resource_id, metadata)
       VALUES (?, 'CREATE', 'tenant', ?, ?)`,
      [session.adminId, String(createdTenantId), JSON.stringify({ planCode: input.planCode, country: input.country })],
    );
    return createdTenantId;
  });

  return NextResponse.json({ data: { id: tenantId } }, { status: 201 });
});
