import { getPool } from "@/server/db";
import { clinicDownloadFilename } from "@/lib/download-filename";

export async function getTenantClinicName(tenantId: number) {
  const rows = await getPool().query(
    `SELECT COALESCE(NULLIF(c.name, ''), t.name, 'DentaClinic') AS name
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
    [tenantId],
  );
  const name = (rows[0] as { name?: string } | undefined)?.name?.trim();
  if (!name) throw new Error("Informations du cabinet introuvables pour ce compte.");
  return /dentaflow|dentalflow/i.test(name) ? "DentaClinic" : name;
}

export function clinicContentDisposition(disposition: "attachment" | "inline", filename: string, clinicName: string) {
  const safeName = clinicDownloadFilename(filename, clinicName);
  const fallbackName = safeName.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
  return `${disposition}; filename="${fallbackName}"; filename*=UTF-8''${encodeURIComponent(safeName)}`;
}
