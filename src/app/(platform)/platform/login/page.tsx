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
    <main className="flex min-h-screen items-center justify-center bg-slate-50 p-4">
      <form onSubmit={submit} className="w-full max-w-md space-y-5 rounded-2xl border border-line bg-white p-7 shadow-sm">
        <div>
          <p className="text-sm font-bold uppercase tracking-widest text-accent">DentaClinic</p>
          <h1 className="mt-2 text-2xl font-bold text-ink">Portail super-admin</h1>
          <p className="mt-1 text-sm text-slate-500">Administration commerciale et infrastructure de la plateforme.</p>
        </div>
        <label className="block text-sm font-medium text-slate-700">
          E-mail
          <input required type="email" name="email" autoComplete="username" className="mt-1 w-full rounded-lg border border-line px-3 py-2.5 outline-none focus:border-accent" />
        </label>
        <label className="block text-sm font-medium text-slate-700">
          Mot de passe
          <input required type="password" name="password" autoComplete="current-password" className="mt-1 w-full rounded-lg border border-line px-3 py-2.5 outline-none focus:border-accent" />
        </label>
        {error && <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
        <button disabled={loading} className="min-h-11 w-full rounded-lg bg-accent px-4 py-2 font-semibold text-white disabled:opacity-50">
          {loading ? "Connexion…" : "Se connecter"}
        </button>
        <p className="text-xs text-slate-500">Compte super-admin distinct des comptes de cabinet. Aucun accès aux dossiers patients.</p>
        <p className="text-center text-sm text-slate-500">Vous cherchez la connexion d’un cabinet ? <Link href="/login" className="font-semibold text-accent hover:underline">Connexion cabinet</Link></p>
      </form>
    </main>
  );
}
