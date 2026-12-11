"use client";

import { useCallback, useEffect, useRef, useState, type ChangeEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Icon } from "@/components/ui/Icon";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { Modal } from "@/components/ui/Modal";
import { formatDate, formatMoney, initials } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { clinicDownloadFilename } from "@/lib/download-filename";
import { useClinicName } from "@/lib/clinic-name-context";
import { fetchPatients, restorePatient } from "../api";
import type { PatientListItem } from "../types";
import { PatientForm } from "./PatientForm";

type ImportReport = { imported: number; rejected: string[] };

function csvEscape(value: unknown) {
  const text = String(value ?? "");
  return /[",;\r\n]/.test(text) ? `"${text.replace(/"/g, "\"\"")}"` : text;
}

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;

  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    const next = text[i + 1];
    if (char === '"' && quoted && next === '"') {
      cell += '"';
      i += 1;
    } else if (char === '"') {
      quoted = !quoted;
    } else if (!quoted && (char === "," || char === ";")) {
      row.push(cell.trim());
      cell = "";
    } else if (!quoted && (char === "\n" || char === "\r")) {
      if (char === "\r" && next === "\n") i += 1;
      row.push(cell.trim());
      if (row.some(Boolean)) rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += char;
    }
  }
  row.push(cell.trim());
  if (row.some(Boolean)) rows.push(row);
  return rows;
}

function csvBoolean(value: string | undefined) {
  return ["1", "true", "oui", "yes", "vrai"].includes((value ?? "").trim().toLowerCase());
}

const CSV_HEADERS: Record<string, string[]> = {
  firstName: ["firstName", "first name", "prenom"],
  lastName: ["lastName", "last name", "nom", "nom de famille"],
  phone: ["phone", "telephone", "tel"],
  whatsapp: ["whatsapp", "telephone whatsapp"],
  dateOfBirth: ["dateOfBirth", "date of birth", "date de naissance", "naissance"],
  sex: ["sex", "sexe"],
  nationalId: ["nationalId", "national id", "cin", "numero cin"],
  email: ["email", "e-mail", "courriel"],
  address: ["address", "adresse"],
  city: ["city", "ville"],
  governorate: ["governorate", "gouvernorat"],
  profession: ["profession", "metier"],
  maritalStatus: ["maritalStatus", "marital status", "situation familiale"],
  emergencyContact: ["emergencyContact", "emergency contact", "personne a contacter", "contact urgence"],
  medications: ["medications", "medicaments", "medicaments en cours"],
  pregnancyStatus: ["pregnancyStatus", "pregnancy status", "grossesse"],
  diabetes: ["diabetes", "diabete"],
  hypertension: ["hypertension"],
  anticoagulants: ["anticoagulants"],
  lastVisit: ["lastVisit", "last visit", "derniere visite"],
  balance: ["balance", "reste a payer", "solde", "creance"],
  allergies: ["allergies", "allergie"],
  chronicConditions: ["chronicConditions", "chronic conditions", "antecedents", "antecedents medicaux", "maladies chroniques"],
  anamnesis: ["anamnesis", "anamnese"],
  medicalNotes: ["medicalNotes", "medical notes", "notes", "observations"],
};

function normalizeCsvHeader(header: string) {
  return header
    .replace(/^\uFEFF/, "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

function normalizeCsvDate(value: string) {
  const trimmed = value.trim();
  if (!trimmed || /^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  const match = trimmed.match(/^(\d{1,2})[/. -](\d{1,2})[/. -](\d{4})$/);
  if (!match) return trimmed;
  return `${match[3]}-${match[2].padStart(2, "0")}-${match[1].padStart(2, "0")}`;
}

function normalizeCsvAmount(value: string) {
  const cleaned = value.trim().replace(/\s/g, "").replace(",", ".");
  return cleaned ? Number(cleaned) : 0;
}

function toCsvRow(patient: PatientListItem) {
  return [
    patient.patientNumber, patient.firstName, patient.lastName, patient.phone, patient.nationalId,
    patient.dateOfBirth, patient.sex, patient.whatsapp, patient.email, patient.city,
    patient.governorate, patient.allergies, patient.chronicConditions, patient.balance, patient.lastVisit,
  ].map(csvEscape).join(",");
}

export function PatientsView() {
  const { t, locale } = useI18n();
  const clinicName = useClinicName();
  const router = useRouter();
  const searchParams = useSearchParams();
  const [patients, setPatients] = useState<PatientListItem[]>([]);
  const [archivedView, setArchivedView] = useState(false);
  const [restoringPatientId, setRestoringPatientId] = useState<number | null>(null);
  const [search, setSearch] = useState(() => searchParams.get("q") ?? "");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [creating, setCreating] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importReport, setImportReport] = useState<ImportReport | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async (query: string, archived = false) => {
    setLoading(true);
    try {
      setPatients(await fetchPatients(query, archived));
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Chargement impossible.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => load(search, archivedView), 300);
    return () => clearTimeout(timer);
  }, [search, archivedView, load]);

  useEffect(() => {
    const query = searchParams.get("q") ?? "";
    const timer = window.setTimeout(() => {
      setSearch((current) => current === query ? current : query);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [searchParams]);

  async function exportCsv() {
    try {
      const allPatients = await fetchPatients("");
      const content = [
        ["patientNumber", "firstName", "lastName", "phone", "nationalId", "dateOfBirth", "sex", "whatsapp", "email", "city", "governorate", "allergies", "chronicConditions", "balance", "lastVisit"].join(","),
        ...allPatients.map(toCsvRow),
      ].join("\r\n");
      const blob = new Blob(["\ufeff", content], { type: "text/csv;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = clinicDownloadFilename(`patients-${new Date().toISOString().slice(0, 10)}.csv`, clinicName);
      anchor.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Export CSV impossible.");
    }
  }

  async function restoreArchivedPatient(patient: PatientListItem) {
    if (!window.confirm(`Restaurer le dossier de ${patient.firstName} ${patient.lastName} ? Il réapparaîtra dans la liste active.`)) return;
    setRestoringPatientId(patient.id);
    setError("");
    try {
      await restorePatient(patient.id);
      setImportReport(null);
      await load(search, true);
    } catch (restoreError) {
      setError(restoreError instanceof Error ? restoreError.message : "Restauration du patient impossible.");
    } finally {
      setRestoringPatientId(null);
    }
  }

  async function importCsv(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setImporting(true);
    setImportReport(null);
    const rejected: string[] = [];
    try {
      const rows = parseCsv(await file.text());
      if (rows.length < 2) throw new Error("Le fichier CSV ne contient aucune ligne patient.");
      const headers = rows[0].map(normalizeCsvHeader);
      const index = (name: string) => {
        const aliases = CSV_HEADERS[name] ?? [name];
        return headers.findIndex((header) => aliases.some((alias) => normalizeCsvHeader(alias) === header));
      };
      const value = (row: string[], name: string) => {
        const position = index(name);
        return position >= 0 ? row[position] ?? "" : "";
      };
      if (index("firstName") < 0 || index("lastName") < 0 || index("phone") < 0) {
        throw new Error("Colonnes obligatoires manquantes : firstName, lastName et phone.");
      }
      const importRows = rows.slice(1).map((row, rowIndex) => ({
        lineNumber: rowIndex + 2,
        patient: {
          firstName: value(row, "firstName"),
          lastName: value(row, "lastName"),
          phone: value(row, "phone"),
          nationalId: value(row, "nationalId"),
          dateOfBirth: normalizeCsvDate(value(row, "dateOfBirth")),
          sex: value(row, "sex"),
          whatsapp: value(row, "whatsapp"),
          email: value(row, "email"),
          address: value(row, "address"),
          city: value(row, "city"),
          governorate: value(row, "governorate"),
          profession: value(row, "profession"),
          maritalStatus: value(row, "maritalStatus"),
          emergencyContact: value(row, "emergencyContact"),
          allergies: value(row, "allergies"),
          chronicConditions: value(row, "chronicConditions"),
          medications: value(row, "medications"),
          anamnesis: value(row, "anamnesis"),
          pregnancyStatus: value(row, "pregnancyStatus"),
          medicalNotes: value(row, "medicalNotes"),
          diabetes: csvBoolean(value(row, "diabetes")),
          hypertension: csvBoolean(value(row, "hypertension")),
          anticoagulants: csvBoolean(value(row, "anticoagulants")),
          balance: normalizeCsvAmount(value(row, "balance")),
          lastVisit: normalizeCsvDate(value(row, "lastVisit")),
        },
      }));
      const response = await fetch("/api/patients/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rows: importRows }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error ?? "Import CSV impossible.");
      const report = (body as { data: ImportReport }).data;
      rejected.push(...report.rejected);
      setImportReport({ imported: report.imported, rejected });
      await load(search);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Import CSV impossible.");
    } finally {
      setImporting(false);
    }
  }

  return (
    <>
      <div className="mb-7 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-ink">{t("patients.title")}</h1>
          <p className="mt-2 text-base text-slate-600">{patients.length} {t("patients.records")} · {t("patients.dataNotice")}</p>
        </div>
        {!archivedView && <div className="flex flex-wrap gap-2">
          <input ref={fileInputRef} type="file" accept=".csv,text/csv" onChange={importCsv} className="hidden" />
          <Button onClick={() => fileInputRef.current?.click()} disabled={importing}>
            <Icon name="upload" size={16} /> {importing ? t("patients.importing") : t("patients.import")}
          </Button>
          <Button onClick={exportCsv}>
            <Icon name="download" size={16} /> CSV
          </Button>
          <Button variant="primary" onClick={() => setCreating(true)}>
            <Icon name="userPlus" size={16} /> {t("patients.new")}
          </Button>
        </div>}
      </div>

      <div className="mb-5 flex flex-wrap gap-2 border-b border-line">
        <button
          type="button"
          onClick={() => { setArchivedView(false); setSearch(""); setError(""); }}
          className={`inline-flex items-center gap-2 border-b-2 px-4 py-3 text-base font-semibold transition ${!archivedView ? "border-accent text-accent" : "border-transparent text-slate-600 hover:text-ink"}`}
        >
          <Icon name="patients" size={16} /> Patients actifs
        </button>
        <button
          type="button"
          onClick={() => { setArchivedView(true); setSearch(""); setError(""); }}
          className={`inline-flex items-center gap-2 border-b-2 px-4 py-3 text-base font-semibold transition ${archivedView ? "border-accent text-accent" : "border-transparent text-slate-600 hover:text-ink"}`}
        >
          <Icon name="file" size={16} /> Patients archivés
          {archivedView && <span className="rounded-full bg-accent/10 px-2.5 py-0.5 text-sm font-semibold text-accent">{patients.length}</span>}
        </button>
      </div>

      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <label className="relative block w-full max-w-md">
          <Icon name="search" size={18} className="pointer-events-none absolute inset-s-3.5 top-1/2 -translate-y-1/2 text-slate-500" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t("patients.search")}
            className="search-with-icon w-full rounded-xl border border-line bg-white py-3 ps-11 pe-4 text-base text-ink outline-none transition placeholder:text-slate-500 focus:border-accent focus:ring-4 focus:ring-accent/10"
          />
        </label>
        <span className="text-sm font-medium text-slate-600">{patients.length} {archivedView ? "dossier(s) archivé(s)" : t("patients.records")}</span>
      </div>

      {importReport && (
        <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-base text-emerald-900">
          <p className="font-semibold">{importReport.imported} patient(s) importé(s).</p>
          {importReport.rejected.length > 0 && (
            <p className="mt-1 text-rose-800">{importReport.rejected.length} ligne(s) rejetée(s) : {importReport.rejected.slice(0, 3).join(" · ")}</p>
          )}
        </div>
      )}

      <Card className="overflow-hidden p-0!">
        {error && <p role="alert" className="bg-rose-50 px-5 py-3 text-base font-medium text-rose-800">{error}</p>}
        {loading ? <EmptyState title="Chargement…" /> : patients.length === 0 ? (
          <EmptyState
            title={archivedView ? "Aucun patient archivé" : "Aucun patient"}
            hint={archivedView ? "Les dossiers archivés apparaîtront ici. Vous pourrez les restaurer à tout moment." : "Créez votre premier dossier avec « Nouveau patient »."}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-245 text-left text-base">
              <thead className="bg-slate-100 text-xs font-bold uppercase tracking-wide text-slate-700">
                <tr>
                  <th className="whitespace-nowrap px-5 py-4">Patient</th>
                  <th className="whitespace-nowrap px-5 py-4">Numéro / CIN</th>
                  <th className="whitespace-nowrap px-5 py-4">Téléphone</th>
                  <th className="whitespace-nowrap px-5 py-4">{archivedView ? "Date d’archivage" : "Dernière visite"}</th>
                  <th className="whitespace-nowrap px-5 py-4">Antécédents médicaux</th>
                  <th className="whitespace-nowrap px-5 py-4">Solde</th>
                  <th className="whitespace-nowrap px-5 py-4">{archivedView ? "Actions" : "Action"}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {patients.map((p) => (
                  <tr
                    key={p.id}
                    className={`group transition-colors ${archivedView ? "bg-slate-50/50" : "cursor-pointer hover:bg-accent/5 focus-visible:bg-accent/5 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent"}`}
                    onClick={() => { if (!archivedView) router.push(`/patients/${p.id}`); }}
                    onKeyDown={(event) => {
                      if (!archivedView && (event.key === "Enter" || event.key === " ")) {
                        event.preventDefault();
                        router.push(`/patients/${p.id}`);
                      }
                    }}
                    tabIndex={archivedView ? undefined : 0}
                    role={archivedView ? undefined : "link"}
                  >
                    <td className="px-5 py-4">
                      <div className="flex items-center gap-3">
                        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-accent/10 text-sm font-bold text-accent">{initials(p.firstName, p.lastName)}</span>
                        <div><p className="font-semibold text-ink">{p.firstName} {p.lastName}</p><p className="mt-0.5 text-sm text-slate-600">{p.city ?? p.governorate ?? "—"}</p></div>
                      </div>
                    </td>
                    <td className="px-5 py-4"><p className="font-semibold text-accent">{p.patientNumber}</p><p className="mt-0.5 text-sm text-slate-600">CIN {p.nationalId ?? "—"}</p></td>
                    <td className="whitespace-nowrap px-5 py-4 font-medium text-slate-800">{p.phone}</td>
                    <td className="whitespace-nowrap px-5 py-4 text-slate-700">
                      {archivedView
                        ? <span className="rounded-full bg-slate-100 px-2.5 py-1 text-sm font-semibold text-slate-700">{formatDate(p.archivedAt, undefined, locale)}</span>
                        : formatDate(p.lastVisit, undefined, locale)}
                    </td>
                    <td className="px-5 py-4">{p.allergies ? <span className="inline-flex max-w-64 items-center rounded-full bg-rose-100 px-3 py-1 text-sm font-semibold text-rose-800">• {p.allergies}</span> : <span className="text-sm text-slate-600">Aucun signalement</span>}</td>
                    <td className={`whitespace-nowrap px-5 py-4 font-bold ${Number(p.balance) > 0 ? "text-amber-800" : "text-ink"}`}>{formatMoney(Number(p.balance))}</td>
                    <td className="whitespace-nowrap px-5 py-4">
                      {archivedView
                        ? <Button className="px-3 py-2 text-sm" disabled={restoringPatientId === p.id} onClick={() => restoreArchivedPatient(p)}>
                          <Icon name="check" size={16} /> {restoringPatientId === p.id ? "Restauration…" : "Restaurer"}
                        </Button>
                        : <Link href={`/patients/${p.id}`} aria-label={`Voir le dossier de ${p.firstName} ${p.lastName}`} onClick={(e) => e.stopPropagation()} className="inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold text-accent transition hover:bg-accent/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
                          <Icon name="eye" size={16} /> Voir le dossier
                        </Link>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {creating && <Modal title={t("patients.new")} onClose={() => setCreating(false)}><PatientForm onCancel={() => setCreating(false)} onSaved={() => { setCreating(false); load(search, false); }} /></Modal>}
    </>
  );
}
