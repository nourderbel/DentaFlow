"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";

export default function PlatformLoginPage() {
  const router = useRouter();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setLoading(true);
    const form = new FormData(event.currentTarget);
    try {
      const response = await fetch("/api/platform/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: form.get("email"), password: form.get("password") }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error ?? "Connexion impossible.");
      router.replace("/platform");
      router.refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Connexion impossible.");
      setLoading(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-gradient-to-br from-slate-950 via-slate-900 to-indigo-950 p-4">
      <form onSubmit={submit} className="w-full max-w-lg space-y-6 rounded-3xl border border-white/60 bg-white p-8 shadow-2xl shadow-slate-950/30 md:p-10">
        <div>
          <div className="mb-6 flex items-center gap-3">
            <span className="grid h-12 w-12 place-items-center rounded-2xl bg-accent text-base font-black text-white shadow-sm">DF</span>
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-accent">DentaClinic</p>
              <p className="mt-1 text-sm font-semibold text-slate-600">Administration plateforme</p>
            </div>
          </div>
          <h1 className="text-3xl font-bold tracking-tight text-slate-950">Portail super-admin</h1>
          <p className="mt-2 text-base leading-6 text-slate-600">Gérez les cabinets, les abonnements, le support et les opérations de la plateforme.</p>
        </div>
        <label className="block text-sm font-semibold text-slate-700">
          E-mail
          <input required type="email" name="email" autoComplete="username" className="mt-2 min-h-12 w-full rounded-xl border border-slate-200 px-4 py-3 text-base outline-none transition focus:border-accent focus:ring-2 focus:ring-accent/15" />
        </label>
        <label className="block text-sm font-semibold text-slate-700">
          Mot de passe
          <input required type="password" name="password" autoComplete="current-password" className="mt-2 min-h-12 w-full rounded-xl border border-slate-200 px-4 py-3 text-base outline-none transition focus:border-accent focus:ring-2 focus:ring-accent/15" />
        </label>
        {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{error}</p>}
        <button disabled={loading} className="min-h-12 w-full rounded-xl bg-accent px-4 py-3 text-base font-semibold text-white shadow-sm transition hover:bg-accent/90 disabled:opacity-50">
          {loading ? "Connexion…" : "Se connecter"}
        </button>
        <p className="rounded-xl bg-slate-50 px-4 py-3 text-sm leading-6 text-slate-600">Compte super-admin distinct des comptes de cabinet. Aucun accès aux dossiers patients.</p>
        <p className="text-center text-sm text-slate-600">Vous cherchez la connexion d’un cabinet ? <Link href="/login" className="font-semibold text-accent hover:underline">Connexion cabinet</Link></p>
      </form>
    </main>
  );
}
