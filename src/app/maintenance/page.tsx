import Link from "next/link";
import { getPlatformMaintenanceStatus } from "@/server/platform/schema";

export default async function MaintenancePage() {
  const maintenance = await getPlatformMaintenanceStatus();
  if (!maintenance.enabled) {
    return <main className="grid min-h-screen place-items-center p-6 text-center">
      <div>
        <h1 className="text-2xl font-bold text-ink">La maintenance est terminée</h1>
        <Link href="/login" className="mt-4 inline-block text-sm font-semibold text-accent">Retour à la connexion</Link>
      </div>
    </main>;
  }
  return <main className="grid min-h-screen place-items-center bg-slate-50 p-6 text-center">
    <section className="max-w-xl rounded-2xl border border-line bg-white p-8 shadow-sm">
      <p className="text-sm font-bold uppercase tracking-widest text-accent">DentaClinic</p>
      <h1 className="mt-3 text-2xl font-bold text-ink">Maintenance en cours</h1>
      <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-slate-600">{maintenance.message || "Le service est temporairement indisponible. Veuillez réessayer ultérieurement."}</p>
    </section>
  </main>;
}
