import { redirect } from "next/navigation";
import { getSession } from "@/server/auth/session";
import { getPool } from "@/server/db";
import { AppShell } from "@/components/layout/AppShell";
import { getPlatformMaintenanceStatus } from "@/server/platform/schema";

const ROLE_LABELS: Record<string, string> = {
  DENTIST: "Dentiste",
  SECRETARY: "Secrétaire",
};

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const maintenance = await getPlatformMaintenanceStatus();
  if (maintenance.enabled) redirect("/maintenance");
  const session = await getSession();
  if (!session) redirect("/login");

  const rows = await getPool().query(
    `SELECT u.full_name, u.role,
            COALESCE(NULLIF(c.name, ''), t.name, 'DentaClinic') AS clinic_name
       FROM users u
       JOIN tenants t ON t.id = u.tenant_id
       LEFT JOIN clinics c ON c.id = (
         SELECT primary_clinic.id
           FROM clinics primary_clinic
          WHERE primary_clinic.tenant_id = t.id
            AND primary_clinic.is_active = 1
            AND primary_clinic.deleted_at IS NULL
          ORDER BY primary_clinic.is_primary DESC, primary_clinic.id
          LIMIT 1
       )
      WHERE u.id = ? AND u.tenant_id = ? AND u.is_active = 1 AND u.deleted_at IS NULL`,
    [session.userId, session.tenantId],
  );
  if (!rows[0]) redirect("/login"); // compte supprimé ou désactivé depuis la création du cookie

  const clinicName = /dentaflow|dentalflow/i.test(rows[0].clinic_name)
    ? "DentaClinic"
    : String(rows[0].clinic_name || "DentaClinic").trim();

  return (
    <AppShell userName={rows[0].full_name} role={ROLE_LABELS[rows[0].role] ?? rows[0].role} roleCode={rows[0].role} clinicName={clinicName}>
      {children}
    </AppShell>
  );
}