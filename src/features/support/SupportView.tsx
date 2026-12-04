"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";

type Ticket = {
  id: number;
  subject: string;
  description: string;
  status: string;
  adminResponse: string | null;
  createdAt: string;
  updatedAt: string;
};

function formatDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium", timeStyle: "short" }).format(date);
}

export function SupportView() {
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [subject, setSubject] = useState("");
  const [description, setDescription] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const fetchTickets = useCallback(async () => {
    const response = await fetch("/api/support-tickets", { cache: "no-store" });
    const body = await response.json();
    if (!response.ok) throw new Error(body.error ?? "Chargement des demandes impossible.");
    return (body.data ?? []) as Ticket[];
  }, []);

  useEffect(() => {
    let active = true;
    fetchTickets().then((rows) => {
      if (active) setTickets(rows);
    }).catch((reason: unknown) => {
      if (active) setError(reason instanceof Error ? reason.message : "Chargement des demandes impossible.");
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [fetchTickets]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch("/api/support-tickets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ subject, description }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? "Envoi de la demande impossible.");
      setSubject("");
      setDescription("");
      setMessage("Votre demande a été envoyée au support.");
      try {
        setTickets(await fetchTickets());
      } catch {
        setError("Votre demande est bien envoyée, mais la liste n’a pas pu être actualisée.");
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Envoi de la demande impossible.");
    } finally {
      setSaving(false);
    }
  }

  return <div className="mx-auto max-w-4xl space-y-5">
    <header>
      <h1 className="text-2xl font-bold tracking-tight text-ink">Support technique</h1>
      <p className="mt-1 text-sm text-slate-500">Envoyez une demande à l’équipe DentaClinic et consultez ses réponses.</p>
    </header>
    {error && <p role="alert" className="rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</p>}
    {message && <p role="status" className="rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-700">{message}</p>}
    <section className="rounded-2xl border border-line bg-white p-5 shadow-sm">
      <h2 className="font-bold text-ink">Nouvelle demande</h2>
      <p className="mt-1 rounded-lg bg-amber-50 px-3 py-2 text-xs leading-5 text-amber-900">Ne transmettez pas de nom, document, donnée médicale ou autre information permettant d’identifier un patient. Le support n’a pas accès aux dossiers patients.</p>
      <form onSubmit={submit} className="mt-4 space-y-4">
        <label className="block text-sm font-medium text-slate-700">Sujet
          <input required minLength={4} maxLength={180} value={subject} onChange={(event) => setSubject(event.target.value)} className="mt-1 w-full rounded-lg border border-line px-3 py-2.5 text-sm outline-none focus:border-accent" />
        </label>
        <label className="block text-sm font-medium text-slate-700">Description
          <textarea required minLength={10} maxLength={4000} rows={4} value={description} onChange={(event) => setDescription(event.target.value)} className="mt-1 w-full rounded-lg border border-line px-3 py-2.5 text-sm outline-none focus:border-accent" />
        </label>
        <div className="flex justify-end"><button disabled={saving} className="min-h-11 rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{saving ? "Envoi…" : "Envoyer la demande"}</button></div>
      </form>
    </section>
    <section className="rounded-2xl border border-line bg-white p-5 shadow-sm">
      <h2 className="mb-4 font-bold text-ink">Demandes du cabinet</h2>
      {loading ? <p className="text-sm text-slate-500">Chargement…</p> : tickets.length === 0 ? <p className="text-sm text-slate-500">Aucune demande envoyée.</p> : <div className="space-y-3">
        {tickets.map((ticket) => <article key={ticket.id} className="rounded-xl border border-line p-4">
          <div className="flex flex-wrap items-start justify-between gap-2"><div><h3 className="font-semibold text-ink">{ticket.subject}</h3><p className="mt-1 text-xs text-slate-500">Créée le {formatDate(ticket.createdAt)}</p></div><span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium">{ticket.status === "OPEN" ? "Ouverte" : ticket.status === "IN_PROGRESS" ? "En cours" : "Clôturée"}</span></div>
          <p className="mt-3 whitespace-pre-wrap text-sm text-slate-600">{ticket.description}</p>
          {ticket.adminResponse && <div className="mt-3 rounded-lg bg-blue-50 p-3"><p className="text-xs font-bold text-blue-900">Réponse du support</p><p className="mt-1 whitespace-pre-wrap text-sm text-blue-900">{ticket.adminResponse}</p></div>}
        </article>)}
      </div>}
    </section>
  </div>;
}
