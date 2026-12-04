"use client";

import { useRouter } from "next/navigation";
import type { ReactNode } from "react";

export function PlatformShell({ adminName, adminEmail, children }: {
  adminName: string;
  adminEmail: string;
  children: ReactNode;
}) {
  const router = useRouter();

  async function logout() {
    await fetch("/api/platform/auth/logout", { method: "POST" });
    router.replace("/platform/login");
    router.refresh();
  }

  return (
    <main className="min-h-screen bg-slate-50">
      <header className="border-b border-line bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-accent">DentaClinic · Plateforme</p>
            <p className="mt-1 text-sm font-semibold text-ink">{adminName} <span className="font-normal text-slate-500">({adminEmail})</span></p>
          </div>
          <button onClick={logout} className="min-h-10 rounded-lg border border-line px-3 text-sm font-semibold text-slate-600 hover:bg-slate-50">Déconnexion</button>
        </div>
      </header>
      <div className="mx-auto max-w-7xl p-4 md:p-8">{children}</div>
    </main>
  );
}
