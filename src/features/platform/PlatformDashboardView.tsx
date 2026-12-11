"use client";

import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react";
import { TUNISIAN_GOVERNORATES } from "@/lib/tunisian-governorates";

type Overview = {
  tenants: { total: number; active: number };
  clinicUsers: number;
  subscriptions: { status: string; count: number }[];
  openTickets: number;
  openIncidents: number;
};
type Tenant = {
  id: number;
  name: string;
  isActive: number | boolean;
  ownerName: string | null;
  ownerEmail: string | null;
  planCode: string | null;
  subscriptionStatus: string | null;
};
type Plan = { planCode: string; name: string; monthlyPrice: number | string; currency: string; isActive: number | boolean };
type Ticket = {
  id: number;
  tenantName: string;
  createdByName: string | null;
  createdByEmail: string | null;
  subject: string;
  description: string;
  status: string;
  priority: string;
  adminResponse: string | null;
  createdAt: string;
};
type Operation = {
  id: number;
  eventType: string;
  status: string;
  summary: string;
  details: string | null;
  source: string;
  occurredAt: string;
  recordedBy: string | null;
};
type Settings = { supportEmail: string; maintenanceMode: boolean; maintenanceMessage: string };
type Tab = "overview" | "tenants" | "plans" | "support" | "operations" | "settings";

const tabs: { key: Tab; label: string }[] = [
  { key: "overview", label: "Vue globale" },
  { key: "tenants", label: "Cabinets & abonnements" },
  { key: "plans", label: "Formules tarifaires" },
  { key: "support", label: "Support" },
  { key: "operations", label: "Sauvegardes & incidents" },
  { key: "settings", label: "Paramètres généraux" },
];

async function request<T>(path: string, method = "GET", data?: unknown): Promise<T> {
  const response = await fetch(path, {
    method,
    cache: "no-store",
    headers: data === undefined ? undefined : { "Content-Type": "application/json" },
    body: data === undefined ? undefined : JSON.stringify(data),
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error ?? "Opération impossible.");
  return body as T;
}

function Panel({ title, children }: { title: string; children: ReactNode }) {
  return <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm shadow-slate-200/60">
    <h2 className="mb-5 text-lg font-bold text-ink">{title}</h2>
    {children}
  </section>;
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="block text-sm font-medium text-slate-700">{label}{children}</label>;
}

const inputClass = "mt-1 min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm outline-none transition focus:border-accent focus:ring-2 focus:ring-accent/15";
const buttonClass = "min-h-11 rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-accent/90 disabled:opacity-50";

export function PlatformDashboardView() {
  const [tab, setTab] = useState<Tab>("overview");
  const [overview, setOverview] = useState<Overview | null>(null);
  const [tenants, setTenants] = useState<Tenant[]>([]);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [operations, setOperations] = useState<Operation[]>([]);
  const [settings, setSettings] = useState<Settings>({ supportEmail: "", maintenanceMode: false, maintenanceMessage: "" });
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(true);

  const fetchDashboardData = useCallback(() => Promise.all([
        request<{ data: Overview }>("/api/platform/overview"),
        request<{ data: Tenant[] }>("/api/platform/tenants"),
        request<{ data: Plan[] }>("/api/platform/plans"),
        request<{ data: Ticket[] }>("/api/platform/support"),
        request<{ data: Operation[] }>("/api/platform/operations"),
        request<{ data: Settings }>("/api/platform/settings"),
      ]), []);

  const applyDashboardData = useCallback(([overviewBody, tenantsBody, plansBody, ticketsBody, operationsBody, settingsBody]: Awaited<ReturnType<typeof fetchDashboardData>>) => {
      setOverview(overviewBody.data);
      setTenants(tenantsBody.data);
      setPlans(plansBody.data);
      setTickets(ticketsBody.data);
      setOperations(operationsBody.data);
      setSettings(settingsBody.data);
  }, []);

  const load = useCallback(async () => {
    setError("");
    try {
      applyDashboardData(await fetchDashboardData());
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Chargement de la plateforme impossible.");
    } finally {
      setLoading(false);
    }
  }, [applyDashboardData, fetchDashboardData]);

  useEffect(() => {
    let active = true;
    fetchDashboardData().then((data) => {
      if (active) applyDashboardData(data);
    }).catch((reason: unknown) => {
      if (active) setError(reason instanceof Error ? reason.message : "Chargement de la plateforme impossible.");
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [applyDashboardData, fetchDashboardData]);

  async function perform(action: () => Promise<unknown>, success: string): Promise<boolean> {
    setError("");
    setMessage("");
    try {
      await action();
      setMessage(success);
      await load();
      return true;
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Opération impossible.");
      return false;
    }
  }

  async function createTenant(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const saved = await perform(() => request("/api/platform/tenants", "POST", {
      name: form.get("name"),
      country: form.get("country"),
      governorate: form.get("governorate"),
      address: form.get("address"),
      phone: form.get("phone"),
      ownerName: form.get("ownerName"),
      ownerEmail: form.get("ownerEmail"),
      ownerPassword: form.get("ownerPassword"),
      planCode: form.get("planCode"),
    }), "Cabinet créé.");
    if (saved) formElement.reset();
  }

  async function createPlan(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const saved = await perform(() => request("/api/platform/plans", "POST", {
      planCode: form.get("planCode"),
      name: form.get("name"),
      monthlyPrice: Number(form.get("monthlyPrice")),
      currency: form.get("currency"),
      isActive: true,
    }), "Formule créée.");
    if (saved) formElement.reset();
  }

  async function saveTicket(ticket: Ticket, form: HTMLFormElement) {
    const data = new FormData(form);
    await perform(() => request(`/api/platform/support/${ticket.id}`, "PATCH", {
      status: data.get("status"),
      adminResponse: data.get("adminResponse"),
    }), "Ticket mis à jour.");
  }

  async function createOperation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    await perform(() => request("/api/platform/operations", "POST", {
      eventType: form.get("eventType"),
      status: form.get("status"),
      summary: form.get("summary"),
      details: form.get("details"),
      source: form.get("source"),
    }), "Événement enregistré.");
    event.currentTarget.reset();
  }

  async function saveSettings(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    await perform(() => request("/api/platform/settings", "PATCH", {
      supportEmail: form.get("supportEmail"),
      maintenanceMode: form.get("maintenanceMode") === "on",
      maintenanceMessage: form.get("maintenanceMessage"),
    }), "Paramètres enregistrés.");
  }

  if (loading) return <p className="py-16 text-center text-sm text-slate-500">Chargement du portail…</p>;

  return <div className="space-y-6">
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div>
        <p className="text-xs font-bold uppercase tracking-[0.18em] text-accent">Console d’administration</p>
        <h1 className="mt-1 text-3xl font-bold tracking-tight text-slate-950">Administration de DentaClinic</h1>
        <p className="mt-2 max-w-3xl text-base leading-6 text-slate-600">Gestion commerciale, support et suivi opérationnel — sans accès aux dossiers médicaux.</p>
      </div>
      <span className="inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-800">
        <span className="h-2 w-2 rounded-full bg-emerald-500" />
        Portail sécurisé
      </span>
    </div>
    {error && <p role="alert" className="rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</p>}
    {message && <p role="status" className="rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-700">{message}</p>}
    <div className="grid items-start gap-5 lg:grid-cols-[15rem_minmax(0,1fr)]">
      <nav aria-label="Sections d’administration" className="flex gap-2 overflow-x-auto rounded-2xl border border-slate-200 bg-white p-2 shadow-sm lg:sticky lg:top-24 lg:flex-col lg:overflow-visible">
        {tabs.map((item, index) => (
          <button
            key={item.key}
            type="button"
            aria-current={tab === item.key ? "page" : undefined}
            onClick={() => setTab(item.key)}
            className={`flex min-h-12 shrink-0 items-center gap-3 rounded-xl px-3 py-2 text-left text-sm font-semibold transition lg:w-full ${
              tab === item.key ? "bg-accent text-white shadow-sm" : "text-slate-600 hover:bg-slate-50 hover:text-ink"
            }`}
          >
            <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg text-xs font-bold ${
              tab === item.key ? "bg-white/20 text-white" : "bg-slate-100 text-slate-500"
            }`}>{String(index + 1).padStart(2, "0")}</span>
            <span>{item.label}</span>
          </button>
        ))}
      </nav>

      <div className="min-w-0 space-y-5">

    {tab === "overview" && overview && <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <Stat label="Cabinets inscrits" value={overview.tenants.total} />
      <Stat label="Cabinets actifs" value={overview.tenants.active} />
      <Stat label="Comptes utilisateurs cabinet" value={overview.clinicUsers} />
      <Stat label="Tickets ouverts" value={overview.openTickets} />
      <Stat label="Incidents non résolus" value={overview.openIncidents} />
      <Panel title="Abonnements par statut">
        {overview.subscriptions.length === 0 ? (
          <p className="text-sm text-slate-500">Aucun abonnement enregistré.</p>
        ) : (
          <ul className="space-y-3 text-sm text-slate-700">{overview.subscriptions.map((item) => <li key={item.status} className="flex justify-between border-b border-slate-100 pb-2 last:border-0"><span>{item.status}</span><strong>{item.count}</strong></li>)}</ul>
        )}
      </Panel>
      <Panel title="Périmètre des statistiques">
        <p className="text-sm leading-6 text-slate-600">Les indicateurs portent sur les cabinets, les utilisateurs de cabinet, les abonnements, les tickets et les incidents. Aucune donnée patient n’est interrogée.</p>
      </Panel>
    </div>}

    {tab === "tenants" && <div className="space-y-5">
      <Panel title="Créer un cabinet et son compte médecin principal">
        <form onSubmit={createTenant} className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          <Field label="Nom du cabinet"><input required minLength={2} maxLength={160} name="name" className={inputClass} /></Field>
          <Field label="Pays du cabinet">
            <select name="country" className={inputClass} defaultValue="Tunisie">
              <option value="Tunisie">Tunisie</option>
            </select>
          </Field>
          <Field label="Région / gouvernorat">
            <select required name="governorate" className={inputClass} defaultValue="">
              <option value="" disabled>Choisir un gouvernorat</option>
              {TUNISIAN_GOVERNORATES.map((governorate) => <option key={governorate} value={governorate}>{governorate}</option>)}
            </select>
          </Field>
          <Field label="Adresse du cabinet"><input required maxLength={500} name="address" className={inputClass} /></Field>
          <Field label="Téléphone du cabinet"><input required type="tel" minLength={6} maxLength={40} name="phone" className={inputClass} /></Field>
          <Field label="Nom du médecin"><input required minLength={2} maxLength={160} name="ownerName" className={inputClass} /></Field>
          <Field label="E-mail du cabinet et du compte médecin"><input required type="email" maxLength={190} name="ownerEmail" className={inputClass} /></Field>
          <Field label="Mot de passe initial (6 caractères min.)"><input required type="password" minLength={6} maxLength={128} name="ownerPassword" className={inputClass} /></Field>
          <Field label="Formule">
            <select name="planCode" className={inputClass}>{plans.filter((plan) => Boolean(plan.isActive)).map((plan) => <option key={plan.planCode} value={plan.planCode}>{plan.name} ({plan.planCode})</option>)}</select>
          </Field>
          <div className="flex items-end"><button className={buttonClass}>Créer le cabinet</button></div>
        </form>
      </Panel>
      <Panel title="Cabinets, activation et abonnements">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[900px] text-left text-sm">
            <thead className="border-b border-line text-sm font-semibold uppercase text-slate-600"><tr><th className="py-3 pr-3">Cabinet / médecin principal</th><th className="py-3 pr-3">Formule</th><th className="py-3 pr-3">Abonnement</th><th className="py-3 pr-3">Accès cabinet</th><th className="py-3">Action</th></tr></thead>
            <tbody>
              {tenants.length === 0
                ? <tr><td colSpan={5} className="py-8 text-center text-sm text-slate-500">Aucun cabinet n’est encore enregistré.</td></tr>
                : tenants.map((tenant) => <TenantRow key={tenant.id} tenant={tenant} plans={plans} save={(patch) => perform(() => request(`/api/platform/tenants/${tenant.id}`, "PATCH", patch), "Cabinet mis à jour.")} />)}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>}

    {tab === "plans" && <div className="space-y-5">
      <Panel title="Créer une formule tarifaire">
        <form onSubmit={createPlan} className="grid gap-3 md:grid-cols-2 xl:grid-cols-5">
          <Field label="Code (unique)"><input required name="planCode" pattern="[A-Za-z0-9_-]{2,40}" className={inputClass} /></Field>
          <Field label="Nom"><input required minLength={2} name="name" className={inputClass} /></Field>
          <Field label="Prix mensuel"><input required type="number" min="0" step="0.01" name="monthlyPrice" className={inputClass} /></Field>
          <Field label="Devise ISO"><input required minLength={3} maxLength={3} defaultValue="TND" name="currency" className={inputClass} /></Field>
          <div className="flex items-end"><button className={buttonClass}>Ajouter la formule</button></div>
        </form>
      </Panel>
      <Panel title="Formules disponibles">
        {plans.length === 0 ? (
          <p className="text-sm text-slate-500">Aucune formule disponible. Créez-en une pour pouvoir l’attribuer aux cabinets.</p>
        ) : (
          <div className="divide-y divide-line">{plans.map((plan) => <div key={plan.planCode} className="flex flex-wrap items-center justify-between gap-3 py-3">
            <div><p className="font-semibold text-ink">{plan.name} <span className="text-sm text-slate-500">({plan.planCode})</span></p><p className="text-sm text-slate-500">{Number(plan.monthlyPrice).toFixed(2)} {plan.currency} / mois</p></div>
            <button className="min-h-10 rounded-lg border border-line px-3 text-sm font-semibold" onClick={() => void perform(() => request(`/api/platform/plans/${encodeURIComponent(plan.planCode)}`, "PATCH", { isActive: !Boolean(plan.isActive) }), "Formule mise à jour.")}>{plan.isActive ? "Désactiver" : "Réactiver"}</button>
          </div>)}</div>
        )}
      </Panel>
    </div>}

    {tab === "support" && <Panel title="Tickets de support des cabinets">
      {tickets.length === 0 ? <p className="text-sm text-slate-500">Aucun ticket.</p> : <div className="space-y-4">{tickets.map((ticket) => <form key={ticket.id} onSubmit={(event) => { event.preventDefault(); void saveTicket(ticket, event.currentTarget); }} className="space-y-3 rounded-xl border border-line p-4">
        <div className="flex flex-wrap justify-between gap-2"><div><p className="font-bold text-ink">{ticket.subject}</p><p className="text-sm text-slate-600">{ticket.tenantName} · {ticket.createdByName ?? ticket.createdByEmail ?? "Compte cabinet"} · {formatDate(ticket.createdAt)}</p></div><span className="rounded-full bg-slate-100 px-2.5 py-1 text-sm font-medium text-slate-700">{ticket.priority} · {ticket.status}</span></div>
        <p className="whitespace-pre-wrap text-sm text-slate-700">{ticket.description}</p>
        <div className="grid gap-3 md:grid-cols-[12rem_1fr_auto]">
          <Field label="Statut"><select name="status" defaultValue={ticket.status} className={inputClass}><option value="OPEN">Ouvert</option><option value="IN_PROGRESS">En cours</option><option value="CLOSED">Clos</option></select></Field>
          <Field label="Réponse au cabinet"><textarea name="adminResponse" defaultValue={ticket.adminResponse ?? ""} rows={2} maxLength={4000} className={inputClass} /></Field>
          <div className="flex items-end"><button className={buttonClass}>Enregistrer</button></div>
        </div>
      </form>)}</div>}
    </Panel>}

    {tab === "operations" && <div className="space-y-5">
      <Panel title="Enregistrer un rapport d’infrastructure">
        <p className="mb-4 text-sm text-amber-800">Ce journal n’exécute pas de sauvegardes et ne surveille pas automatiquement l’hébergeur. Il consigne les statuts saisis par l’équipe ou transmis par une intégration future.</p>
        <form onSubmit={createOperation} className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          <Field label="Type"><select name="eventType" className={inputClass}><option value="BACKUP">Sauvegarde</option><option value="INCIDENT">Incident</option></select></Field>
          <Field label="Statut"><select name="status" className={inputClass}><option value="SUCCEEDED">Réussi</option><option value="FAILED">Échec</option><option value="SCHEDULED">Planifié</option><option value="RUNNING">En cours</option><option value="OPEN">Ouvert</option><option value="INVESTIGATING">En investigation</option><option value="RESOLVED">Résolu</option></select></Field>
          <Field label="Source"><input name="source" defaultValue="Saisie manuelle" maxLength={80} className={inputClass} /></Field>
          <Field label="Résumé"><input required minLength={3} name="summary" maxLength={240} className={inputClass} /></Field>
          <Field label="Détails"><input name="details" maxLength={4000} className={inputClass} /></Field>
          <div className="flex items-end"><button className={buttonClass}>Enregistrer l’événement</button></div>
        </form>
      </Panel>
      <Panel title="Historique des sauvegardes et incidents">
        {operations.length === 0 ? (
          <p className="text-sm text-slate-500">Aucun rapport d’incident ou de sauvegarde enregistré.</p>
        ) : (
          <div className="space-y-3">{operations.map((event) => <article key={event.id} className="rounded-xl border border-slate-200 bg-slate-50/60 p-4">
            <div className="flex flex-wrap justify-between gap-2"><p className="font-semibold text-ink">{event.eventType === "BACKUP" ? "Sauvegarde" : "Incident"} · {event.summary}</p><span className="text-sm font-medium text-slate-600">{event.status}</span></div>
            <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-slate-700">{event.details || "Aucun détail fourni."}</p><p className="mt-2 text-sm text-slate-600">{formatDate(event.occurredAt)} · {event.source} · {event.recordedBy ?? "Opérateur"}</p>
          </article>)}</div>
        )}
      </Panel>
    </div>}

    {tab === "settings" && <Panel title="Paramètres généraux de la plateforme">
      <form onSubmit={saveSettings} className="max-w-2xl space-y-4">
        <Field label="E-mail du support"><input type="email" name="supportEmail" defaultValue={settings.supportEmail} className={inputClass} /></Field>
        <label className="flex min-h-11 items-center gap-3 text-sm font-medium text-slate-700"><input type="checkbox" name="maintenanceMode" defaultChecked={settings.maintenanceMode} /> Activer le mode maintenance (bloque les sessions et nouvelles connexions cabinet)</label>
        <Field label="Message de maintenance"><textarea name="maintenanceMessage" rows={3} maxLength={1000} defaultValue={settings.maintenanceMessage} className={inputClass} /></Field>
        <button className={buttonClass}>Enregistrer les paramètres</button>
      </form>
    </Panel>}
      </div>
    </div>
  </div>;
}

function Stat({ label, value }: { label: string; value: number }) {
  return <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm shadow-slate-200/60"><p className="text-sm font-medium text-slate-600">{label}</p><p className="mt-3 text-3xl font-bold text-slate-950">{value}</p></div>;
}

function TenantRow({ tenant, plans, save }: {
  tenant: Tenant;
  plans: Plan[];
  save: (patch: Record<string, unknown>) => Promise<unknown>;
}) {
  const [name, setName] = useState(tenant.name);
  const [planCode, setPlanCode] = useState(tenant.planCode ?? "FREE");
  const [subscriptionStatus, setSubscriptionStatus] = useState(tenant.subscriptionStatus ?? "TRIAL");
  const [isActive, setIsActive] = useState(Boolean(tenant.isActive));
  return <tr className="border-b border-line/70 align-top last:border-0">
    <td className="py-3 pr-3"><input aria-label="Nom du cabinet" value={name} onChange={(event) => setName(event.target.value)} className={`${inputClass} mt-0`} /><p className="mt-1 text-sm text-slate-600">{tenant.ownerName ?? "Médecin non renseigné"} · {tenant.ownerEmail ?? ""}</p></td>
    <td className="py-3 pr-3"><select value={planCode} onChange={(event) => setPlanCode(event.target.value)} className={inputClass}>{plans.map((plan) => <option key={plan.planCode} value={plan.planCode}>{plan.planCode}{plan.isActive ? "" : " (inactive)"}</option>)}</select></td>
    <td className="py-3 pr-3"><select value={subscriptionStatus} onChange={(event) => setSubscriptionStatus(event.target.value)} className={inputClass}><option value="TRIAL">Essai</option><option value="ACTIVE">Actif</option><option value="PAST_DUE">Impayé</option><option value="CANCELED">Annulé</option></select></td>
    <td className="py-3 pr-3"><label className="flex items-center gap-2 pt-2 text-sm"><input type="checkbox" checked={isActive} onChange={(event) => setIsActive(event.target.checked)} />Actif</label></td>
    <td className="py-3"><button className="min-h-10 rounded-lg border border-line px-3 text-sm font-semibold" onClick={() => void save({ name, planCode, subscriptionStatus, isActive })}>Enregistrer</button></td>
  </tr>;
}

function formatDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium", timeStyle: "short" }).format(date);
}
