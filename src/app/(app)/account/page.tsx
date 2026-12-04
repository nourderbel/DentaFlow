import { redirect } from "next/navigation";
import { AccountView } from "@/features/account/AccountView";
import { getSession } from "@/server/auth/session";
import { getPool } from "@/server/db";

export default async function AccountPage() {
  const session = await getSession();
  if (!session) redirect("/login");
  if (session.role !== "DENTIST") redirect("/");

  const rows = await getPool().query(
    `SELECT email FROM users
      WHERE id = ? AND tenant_id = ? AND role = 'DENTIST'
        AND is_active = 1 AND deleted_at IS NULL
      LIMIT 1`,
    [session.userId, session.tenantId],
  );
  if (!rows[0]) redirect("/login");
  return <AccountView initialEmail={rows[0].email} />;
}
