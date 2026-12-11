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
    router.replace("/platform");
    router.refresh();
  }

  return (
    <main className="min-h-screen bg-slate-100">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 shadow-sm backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3 md:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-accent text-sm font-black text-white shadow-sm">DF</span>
            <div className="min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-accent">DentaClinic</p>
              <p className="text-base font-bold text-ink">Console plateforme</p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <div className="hidden text-right sm:block">
              <p className="text-sm font-semibold text-ink">{adminName}</p>
              <p className="text-xs text-slate-500">{adminEmail}</p>
            </div>
            <span className="hidden rounded-full border border-accent/20 bg-accent/5 px-3 py-1.5 text-xs font-semibold text-accent md:inline-flex">Super-admin</span>
            <button onClick={logout} className="min-h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-700 transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700">
              Déconnexion
            </button>
          </div>
        </div>
      </header>
      <div className="mx-auto max-w-7xl px-4 py-6 md:px-8 md:py-8">{children}</div>
    </main>
  );
}
