import { NextResponse } from "next/server";
import { z } from "zod";
import { HttpError, withAuth, withTransaction } from "@/server/http";
import { getPool } from "@/server/db";
import { getTenantClinicLocaleSettings, ensureTenantClinicSettingsTable, saveTenantClinicLocaleSettings } from "@/server/modules/tenants/clinic-settings";
import { TUNISIAN_GOVERNORATES } from "@/lib/tunisian-governorates";

function normalizeLocation(value: string) {
  return value.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

const clinicProfileSchema = z.object({
  commercialName: z.string().trim().min(2).max(160),
  country: z.string().trim().min(2).max(120),
  address: z.string().trim().max(500),
  phone: z.string().trim().max(40),
  email: z.string().trim().max(190).refine((value) => !value || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)),
  governorate: z.string().trim().max(120),
  currency: z.string().trim().max(80),
  dateFormat: z.enum(["DD/MM/YYYY", "YYYY-MM-DD", "MM/DD/YYYY"]),
  phoneMask: z.string().trim().max(80),
  cinLength: z.string().trim().regex(/^\d{0,4}$/),
  taxProfile: z.string().trim().max(120),
});

export const GET = withAuth(async (_request, session) => {
  await ensureTenantClinicSettingsTable();
  const rows = await getPool().query(
    `SELECT COALESCE(NULLIF(c.name, ''), t.name, 'DentaClinic') AS name,
            c.address, c.city, c.governorate, c.phone,
            COALESCE(NULLIF(c.email, ''), (
              SELECT owner.email
                FROM users owner
               WHERE owner.tenant_id = t.id
                 AND owner.role = 'DENTIST'
                 AND owner.is_active = 1
                 AND owner.deleted_at IS NULL
               ORDER BY owner.id
               LIMIT 1
            ), '') AS email
       FROM tenants t
       LEFT JOIN clinics c ON c.id = (
         SELECT primary_clinic.id
           FROM clinics primary_clinic
          WHERE primary_clinic.tenant_id = t.id
            AND primary_clinic.is_active = 1
            AND primary_clinic.deleted_at IS NULL
          ORDER BY primary_clinic.is_primary DESC, primary_clinic.id
          LIMIT 1
       )
      WHERE t.id = ?
      LIMIT 1`,
    [session.tenantId],
  );
  const clinic = rows[0] as {
    name: string;
    address: string | null;
    city: string | null;
    governorate: string | null;
    phone: string | null;
    email: string | null;
  } | undefined;
  if (!clinic) throw new Error("Informations du cabinet introuvables pour ce compte.");
  const normalizedName = /dentaflow|dentalflow/i.test(clinic.name) ? "DentaClinic" : clinic.name;
  const governorateFromCity = TUNISIAN_GOVERNORATES.find(
    (governorate) => normalizeLocation(governorate) === normalizeLocation(clinic.city ?? ""),
  );
  const localeSettings = await getTenantClinicLocaleSettings(session.tenantId);

  return NextResponse.json({
    data: {
      name: normalizedName,
      country: localeSettings.country,
      address: clinic.address ?? "",
      city: clinic.city ?? "",
      governorate: clinic.governorate || governorateFromCity || "",
      phone: clinic.phone ?? "",
      email: clinic.email ?? "",
      currency: localeSettings.currency,
      dateFormat: localeSettings.dateFormat,
      phoneMask: localeSettings.phoneMask,
      cinLength: localeSettings.cinLength,
      taxProfile: localeSettings.taxProfile,
    },
  }, { headers: { "Cache-Control": "no-store" } });
});

export const PATCH = withAuth(async (request, session) => {
  const parsed = clinicProfileSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) throw new HttpError(400, "Vérifiez les coordonnées et la configuration locale du cabinet.");
  await ensureTenantClinicSettingsTable();

  await withTransaction(async (connection) => {
    const clinics = await connection.query(
      `SELECT id FROM clinics
        WHERE tenant_id = ? AND is_active = 1 AND deleted_at IS NULL
        ORDER BY is_primary DESC, id
        LIMIT 1 FOR UPDATE`,
      [session.tenantId],
    ) as Array<{ id: number }>;
    if (!clinics[0]) throw new HttpError(404, "Clinique principale introuvable.");

    await connection.query(
      `UPDATE clinics
          SET name = ?, address = ?, governorate = ?, phone = ?, email = ?
        WHERE id = ? AND tenant_id = ?`,
      [
        parsed.data.commercialName,
        parsed.data.address || null,
        parsed.data.governorate || null,
        parsed.data.phone || null,
        parsed.data.email || null,
        clinics[0].id,
        session.tenantId,
      ],
    );
    await saveTenantClinicLocaleSettings(connection, session.tenantId, {
      country: parsed.data.country,
      currency: parsed.data.currency,
      dateFormat: parsed.data.dateFormat,
      phoneMask: parsed.data.phoneMask,
      cinLength: parsed.data.cinLength,
      taxProfile: parsed.data.taxProfile,
    });
  });

  return NextResponse.json({ success: true });
}, { permission: { module: "settings", action: "edit" } });
