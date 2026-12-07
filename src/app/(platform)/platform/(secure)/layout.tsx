import { redirect } from "next/navigation";
import { getPlatformSession } from "@/server/platform/session";
import { getPlatformLoginPath } from "@/server/platform/login-path";
import { PlatformShell } from "@/features/platform/PlatformShell";

export default async function PlatformLayout({ children }: LayoutProps<"/platform">) {
  const admin = await getPlatformSession();
  if (!admin) redirect(getPlatformLoginPath());
  return <PlatformShell adminName={admin.fullName} adminEmail={admin.email}>{children}</PlatformShell>;
}
