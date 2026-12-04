import { HomeView } from "@/features/home/HomeView";
import { getSession } from "@/server/auth/session";
import { getPool } from "@/server/db";
import { getPlatformMaintenanceStatus } from "@/server/platform/schema";
import { redirect } from "next/navigation";

export default async function HomePage() {
  if ((await getPlatformMaintenanceStatus()).enabled) redirect("/maintenance");
  const session = await getSession();
  const rows = session
    ? await getPool().query("SELECT full_name AS fullName FROM users WHERE id = ? AND tenant_id = ? LIMIT 1", [session.userId, session.tenantId])
    : [];
  return <HomeView userName={rows[0]?.fullName ?? "DentaClinic"} />;
}
