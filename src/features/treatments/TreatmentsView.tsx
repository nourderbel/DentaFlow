"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Icon } from "@/components/ui/Icon";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { SearchableInput } from "@/components/ui/SearchableInput";
import { ToothPicker } from "@/components/ui/ToothPicker";
import { useI18n } from "@/lib/i18n";
import { formatDate, formatMoney } from "@/lib/format";
import { clinicDownloadFilename } from "@/lib/download-filename";
import { useClinicName } from "@/lib/clinic-name-context";
import type { PatientListItem } from "@/features/patients/types";

type Treatment = {
  id: number; patientId: number; patientName: string; patientNumber: string; phase: string;
  treatment: string; teeth: string | null; amount: string | number;
  status: "À faire" | "En cours" | "Terminé"; dentist: string; plannedDate: string; plannedConsultations: number;
};
type TreatmentCatalogGroup = { label: string; options: string[] };

const statusStyles: Record<Treatment["status"], string> = {
  "À faire": "bg-amber-50 text-amber-700",
  "En cours": "bg-blue-50 text-blue-700",
  "Terminé": "bg-emerald-50 text-emerald-700",
};

export function TreatmentsView() {
  const { locale, t } = useI18n();
  const clinicName = useClinicName();
  const [treatments, setTreatments] = useState<Treatment[]>([]);
  const [treatmentGroups, setTreatmentGroups] = useState<TreatmentCatalogGroup[]>([]);
  const [patients, setPatients] = useState<PatientListItem[]>([]);
  const [practitionerOptions, setPractitionerOptions] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [patientFilter, setPatientFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [importing, setImporting] = useState(false);
  const [message, setMessage] = useState("");
  const importInputRef = useRef<HTMLInputElement>(null);
  const [form, setForm] = useState({ patientId: "", phase: "Phase 1", treatment: "", teeth: "", amount: "", plannedConsultations: "1", status: "À faire" as Treatment["status"], dentist: "", plannedDate: new Date().toISOString().slice(0, 10) });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [treatmentResponse, patientResponse, practitionerResponse, catalogResponse] = await Promise.all([
        fetch("/api/treatments", { cache: "no-store" }),
        fetch("/api/patients", { cache: "no-store" }),
        fetch("/api/practitioners", { cache: "no-store" }),
        fetch("/api/treatment-catalog", { cache: "no-store" }),
      ]);
      const [treatmentBody, patientBody, practitionerBody, catalogBody] = await Promise.all([
        treatmentResponse.json(),
        patientResponse.json(),
        practitionerResponse.json(),
        catalogResponse.json(),
      ]);
      if (!treatmentResponse.ok || !patientResponse.ok || !practitionerResponse.ok || !catalogResponse.ok) {
        throw new Error(treatmentBody.error ?? patientBody.error ?? practitionerBody.error ?? catalogBody.error ?? "Chargement impossible.");
      }
      setTreatments(treatmentBody.data);
      setTreatmentGroups(catalogBody.data);
      setPatients(patientBody.data);
      const practitioners = [...new Set((practitionerBody.data as Array<{ name: string }>).map((item) => item.name).filter(Boolean))].sort((a, b) => a.localeCompare(b, "fr"));
      setPractitionerOptions(practitioners);
      setForm((current) => ({
        ...current,
        dentist: practitioners.length === 1
          ? practitioners[0]
          : practitioners.includes(current.dentist) ? current.dentist : "",
      }));
      setError("");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Chargement impossible.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => { void load(); }, 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const filtered = useMemo(
    () => treatments.filter((item) => (!patientFilter || String(item.patientId) === patientFilter) && (!statusFilter || item.status === statusFilter)),
    [patientFilter, statusFilter, treatments],
  );
  const phases = useMemo(() => [...new Set(filtered.map((item) => item.phase))], [filtered]);
  const treatmentOptions = useMemo(() => treatmentGroups.flatMap((group) => group.options), [treatmentGroups]);
  const completed = treatments.filter((item) => item.status === "Terminé").length;
  const inProgress = treatments.filter((item) => item.status === "En cours").length;
  const plannedAmount = treatments.reduce((sum, item) => sum + Number(item.amount || 0), 0);
  const progress = treatments.length ? Math.round((completed / treatments.length) * 100) : 0;
  const phaseCounts = useMemo(() => phases.map((phase) => ({ phase, count: filtered.filter((item) => item.phase === phase).length })), [filtered, phases]);

  async function saveTreatment(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!form.patientId) return;
    if (!treatmentOptions.includes(form.treatment)) {
      setError(label("Choisissez un acte parmi les valeurs prédéfinies.", "يرجى اختيار علاج من القائمة المحددة مسبقاً."));
      return;
    }
    if (!practitionerOptions.includes(form.dentist)) {
      setError(label("Sélectionnez un praticien dans la liste.", "يرجى اختيار ممارس من القائمة."));
      return;
    }
    setSaving(true);
    try {
      const response = await fetch(`/api/patients/${form.patientId}/treatments`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...form, amount: Number(form.amount) || 0, plannedConsultations: Number(form.plannedConsultations) }) });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? "Enregistrement impossible.");
      setModalOpen(false);
      setForm((current) => ({ ...current, treatment: "", teeth: "", amount: "", plannedConsultations: "1" }));
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Enregistrement impossible.");
    } finally {
      setSaving(false);
    }
  }

  const label = (fr: string, ar: string) => locale === "ar" ? ar : fr;

  function parseCsv(content: string): Record<string, string>[] {
    const rows: string[][] = [];
    let row: string[] = [];
    let cell = "";
    let quoted = false;
    const delimiter = content.includes(";") ? ";" : ",";

    for (let index = 0; index < content.length; index += 1) {
      const character = content[index];
      const next = content[index + 1];
      if (character === '"' && quoted && next === '"') {
        cell += '"';
        index += 1;
      } else if (character === '"') {
        quoted = !quoted;
      } else if (character === delimiter && !quoted) {
        row.push(cell.trim());
        cell = "";
      } else if ((character === "\n" || character === "\r") && !quoted) {
        if (character === "\r" && next === "\n") index += 1;
        row.push(cell.trim());
        if (row.some(Boolean)) rows.push(row);
        row = [];
        cell = "";
      } else {
        cell += character;
      }
    }

    if (quoted) throw new Error(label("Le fichier CSV contient un guillemet non fermé.", "يحتوي ملف CSV على علامة اقتباس غير مغلقة."));
    if (cell || row.length) {
      row.push(cell.trim());
      if (row.some(Boolean)) rows.push(row);
    }
    const headers = rows.shift()?.map((header, index) =>
      (index === 0 ? header.replace(/^\uFEFF/, "") : header).trim().toLowerCase(),
    ) ?? [];
    return rows.map((values) =>
      Object.fromEntries(headers.map((header, index) => [header, values[index] ?? ""])),
    );
  }

  function exportCsv() {
    const headers = ["patientNumber", "phase", "treatment", "teeth", "amount", "plannedConsultations", "status", "dentist", "plannedDate"];
    const escapeCsv = (value: string | number) => {
      let text = String(value ?? "");
      if (/^[=+\-@]/.test(text)) text = `'${text}`;
      return `"${text.replace(/"/g, '""')}"`;
    };
    const rows = filtered.map((item) => [
      item.patientNumber,
      item.phase,
      item.treatment,
      item.teeth ?? "",
      item.amount,
      item.plannedConsultations,
      item.status,
      item.dentist,
      item.plannedDate,
    ]);
    const csv = [headers, ...rows].map((row) => row.map(escapeCsv).join(";")).join("\r\n");
    const url = URL.createObjectURL(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = clinicDownloadFilename(`traitements-${new Date().toISOString().slice(0, 10)}.csv`, clinicName);
    link.click();
    URL.revokeObjectURL(url);
  }

  async function importCsv(file?: File) {
    if (!file) return;
    setImporting(true);
    setError("");
    setMessage("");
    try {
      const rows = parseCsv(await file.text());
      if (!rows.length) throw new Error(label("Le fichier CSV est vide.", "ملف CSV فارغ."));

      let imported = 0;
      const errors: string[] = [];
      for (const [index, row] of rows.entries()) {
        try {
          const patientNumber = row.patientnumber ?? "";
          const patientId = row.patientid;
          const patient = patientId
            ? patients.find((item) => String(item.id) === String(patientId))
            : patients.find((item) => item.patientNumber === patientNumber);
          const phase = row.phase;
          const treatment = row.treatment;
          const amount = Number(String(row.amount ?? "").replace(",", "."));
          const status = row.status as Treatment["status"];
          const dentist = row.dentist;
          const plannedDate = row.planneddate ?? row.date;
          const plannedConsultations = Number(row.plannedconsultations || "1");

          if (!patient) throw new Error(label("Patient introuvable.", "المريض غير موجود."));
          if (!phase || !treatment || !dentist || !plannedDate || !/^\d{4}-\d{2}-\d{2}$/.test(plannedDate)) {
            throw new Error(label("Données obligatoires invalides.", "بيانات إلزامية غير صالحة."));
          }
          if (!Number.isFinite(amount) || amount < 0) throw new Error(label("Montant invalide.", "المبلغ غير صالح."));
          if (!Number.isInteger(plannedConsultations) || plannedConsultations < 1) {
            throw new Error(label("Nombre de consultations prévues invalide.", "عدد الاستشارات المخطط لها غير صالح."));
          }
          if (!["À faire", "En cours", "Terminé"].includes(status)) {
            throw new Error(label("Statut invalide.", "الحالة غير صالحة."));
          }

          const response = await fetch(`/api/patients/${patient.id}/treatments`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              phase,
              treatment,
              teeth: row.teeth ?? "",
              amount,
              status,
              dentist,
              plannedDate,
              plannedConsultations,
            }),
          });
          const body = await response.json();
          if (!response.ok) throw new Error(body.error ?? label("Import impossible.", "تعذر الاستيراد."));
          imported += 1;
        } catch (reason) {
          errors.push(label(`Ligne ${index + 2} : ${reason instanceof Error ? reason.message : "données invalides"}`, `السطر ${index + 2}: ${reason instanceof Error ? reason.message : "بيانات غير صالحة"}`));
        }
      }

      await load();
      setMessage(errors.length
        ? label(`${imported} traitement(s) importé(s). ${errors.join(" ")}`, `تم استيراد ${imported} علاج. ${errors.join(" ")}`)
        : label(`${imported} traitement(s) importé(s) avec succès.`, `تم استيراد ${imported} علاج بنجاح.`));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : label("Import CSV impossible.", "تعذر استيراد CSV."));
    } finally {
      if (importInputRef.current) importInputRef.current.value = "";
      setImporting(false);
    }
  }

  return <div className="space-y-5">
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div><h1 className="text-2xl font-bold tracking-tight text-ink">{label("Traitements", "العلاجات")}</h1><p className="mt-1 text-sm text-slate-500">{label("Plans de traitement par patient, par phase et par dent.", "خطط العلاج حسب المريض والمرحلة والسن.")}</p></div>
      <div className="flex gap-2">
        <input ref={importInputRef} type="file" accept=".csv,text/csv" className="hidden" onChange={(event) => void importCsv(event.target.files?.[0])} />
        <Button onClick={() => importInputRef.current?.click()} disabled={importing || loading}><Icon name="upload" size={15} /> {importing ? label("Importation…", "جار الاستيراد...") : label("Importer", "استيراد")}</Button>
        <Button onClick={exportCsv} disabled={loading || filtered.length === 0}><Icon name="download" size={15} /> CSV</Button>
        <Button variant="primary" onClick={() => setModalOpen(true)}><Icon name="plus" size={15} /> {label("Ajouter un acte", "إضافة علاج")}</Button>
      </div>
    </div>
    {error && <p className="rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-600">{error}</p>}
    {message && <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">{message}</p>}
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <Metric icon="activity" label={label("Actes au programme", "العلاجات المبرمجة")} value={String(treatments.length)} detail={label("Tous les patients", "كل المرضى")} tone="violet" />
      <Metric icon="check" label={label("Actes terminés", "العلاجات المكتملة")} value={String(completed)} detail={`${progress}% ${label("de progression", "من التقدم")}`} tone="green" />
      <Metric icon="clock" label={label("En cours", "قيد التنفيذ")} value={String(inProgress)} detail={label("À suivre en consultation", "تحتاج إلى متابعة")} tone="amber" />
      <Metric icon="creditCard" label={label("Montant planifié", "المبلغ المخطط")} value={formatMoney(plannedAmount)} detail={label("Tarifs du cabinet", "تعريفات العيادة")} tone="violet" />
    </div>
    <section className="rounded-2xl border border-line bg-white p-5 shadow-sm"><div className="flex justify-between"><div><h2 className="font-bold text-ink">{label("Progression des traitements", "تقدم العلاجات")}</h2><p className="mt-1 text-xs text-slate-400">{label("Vue d'ensemble du cabinet", "نظرة عامة على العيادة")}</p></div><strong className="text-accent">{progress}%</strong></div><div className="mt-4 h-2 overflow-hidden rounded-full bg-slate-100">    <div className="h-full rounded-full bg-linear-to-r from-blue-500 to-emerald-400 transition-all" style={{ width: `${progress}%` }} /></div></section>
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1.7fr)_minmax(280px,0.8fr)]">
      <section className="overflow-hidden rounded-2xl border border-line bg-white shadow-sm"><div className="flex flex-wrap items-center justify-between gap-3 border-b border-line p-5"><div><h2 className="font-bold text-ink">{label("Plan de traitement", "خطة العلاج")}</h2><p className="mt-1 text-xs text-slate-400">{label("Par patient · statut · praticien", "حسب المريض · الحالة · الممارس")}</p></div><div className="flex gap-2"><select value={patientFilter} onChange={(event) => setPatientFilter(event.target.value)} className="rounded-lg border border-line px-3 py-2 text-xs"><option value="">{label("Tous les patients", "كل المرضى")}</option>{patients.map((patient) => <option key={patient.id} value={patient.id}>{patient.firstName} {patient.lastName}</option>)}</select><select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} className="rounded-lg border border-line px-3 py-2 text-xs"><option value="">{label("Tous les statuts", "كل الحالات")}</option>{["À faire", "En cours", "Terminé"].map((status) => <option key={status}>{status}</option>)}</select></div></div>{loading ? <p className="p-8 text-center text-sm text-slate-400">{t("common.loading")}</p> : filtered.length === 0 ? <p className="p-8 text-center text-sm text-slate-400">{label("Aucun traitement enregistré.", "لا توجد علاجات مسجلة.")}</p> : <div>{phases.map((phase) => <div key={phase}><div className="flex justify-between border-b border-line bg-slate-50 px-5 py-3 text-xs font-semibold text-ink"><span>{phase}</span><span className="text-slate-400">{filtered.filter((item) => item.phase === phase).length} acte(s)</span></div>{filtered.filter((item) => item.phase === phase).map((item) => <div key={item.id} className="grid items-center gap-3 border-b border-line px-5 py-4 text-xs md:grid-cols-[minmax(180px,1.5fr)_70px_100px_80px_100px]"><div><p className="font-semibold text-ink">{item.treatment}</p><p className="mt-1 text-[10px] text-slate-400">{item.patientName} · {item.dentist}</p></div><span className="text-slate-500">{item.teeth || "—"}</span><span className={`rounded-full px-2 py-1 text-center font-semibold ${statusStyles[item.status]}`}>{item.status}</span><span className="font-semibold text-slate-600">{formatMoney(Number(item.amount))}</span><span className="text-slate-500">{formatDate(item.plannedDate, undefined, locale)}</span></div>)}</div>)}</div>}</section>
      <section className="rounded-2xl border border-line bg-white p-5 shadow-sm"><h2 className="font-bold text-ink">{label("Phases types", "مراحل العلاج")}</h2><p className="mt-1 text-xs text-slate-400">{label("Progression des soins", "تقدم الرعاية")}</p><div className="mt-5 space-y-3">{phaseCounts.map((item, index) => <div key={item.phase} className="flex items-center gap-3 border-b border-line pb-3"><span className="grid h-6 w-6 place-items-center rounded-md bg-accent/10 text-[10px] font-bold text-accent">{String(index + 1).padStart(2, "0")}</span><div className="min-w-0 flex-1"><p className="text-xs font-semibold text-ink">{item.phase}</p><p className="mt-1 text-[10px] text-slate-400">{item.count} acte(s)</p></div></div>)}{phaseCounts.length === 0 && <p className="py-6 text-sm text-slate-400">{label("Aucune phase.", "لا توجد مراحل.")}</p>}</div><p className="mt-5 rounded-lg border border-blue-100 bg-blue-50 px-3 py-2 text-xs text-blue-700">{label("Les plans et tarifs sont établis et validés par le praticien.", "يتم إعداد الخطط والتعريفات واعتمادها من قبل الممارس.")}</p></section>
    </div>
    {modalOpen && <Modal title={label("Ajouter un acte", "إضافة علاج")} onClose={() => setModalOpen(false)}><form onSubmit={saveTreatment} className="space-y-4"><Field label={label("Patient", "المريض")}><select required value={form.patientId} onChange={(event) => setForm({ ...form, patientId: event.target.value })} className="input"><option value="">{label("Sélectionner", "اختر")}</option>{patients.map((patient) => <option key={patient.id} value={patient.id}>{patient.firstName} {patient.lastName}</option>)}</select></Field><div className="grid gap-3 sm:grid-cols-2"><Field label={label("Phase", "المرحلة")}><input required maxLength={80} className="input" value={form.phase} onChange={(event) => setForm({ ...form, phase: event.target.value })} /></Field><Field label={label("Acte / traitement", "العلاج")}><SearchableInput required allowCustom={false} className="input" value={form.treatment} onChange={(treatment) => setForm((current) => ({ ...current, treatment }))} options={[]} groups={treatmentGroups} placeholder={label("Rechercher un acte", "ابحث عن علاج")} /></Field><Field label={label("Dent(s)", "السن")}><ToothPicker value={form.teeth} onChange={(teeth) => setForm((current) => ({ ...current, teeth }))} /></Field>    <Field label={label("Montant", "المبلغ")}><input required type="number" min="0" step="0.001" className="input" value={form.amount} onChange={(event) => setForm({ ...form, amount: event.target.value })} /></Field><Field label={label("Consultations prévues", "الاستشارات المخطط لها")}><input required type="number" min="1" step="1" className="input" value={form.plannedConsultations} onChange={(event) => setForm({ ...form, plannedConsultations: event.target.value })} /></Field><Field label={label("Statut", "الحالة")}><select className="input" value={form.status} onChange={(event) => setForm({ ...form, status: event.target.value as Treatment["status"] })}>{["À faire", "En cours", "Terminé"].map((status) => <option key={status}>{status}</option>)}</select></Field><Field label={label("Date prévue", "التاريخ المتوقع")}><input required type="date" className="input" value={form.plannedDate} onChange={(event) => setForm({ ...form, plannedDate: event.target.value })} /></Field></div><Field label={label("Praticien", "الممارس")}><select required className="input" value={form.dentist} onChange={(event) => setForm((current) => ({ ...current, dentist: event.target.value }))} disabled={loading || practitionerOptions.length === 0}><option value="">{label(loading ? "Chargement…" : practitionerOptions.length ? "Sélectionner un praticien" : "Aucun praticien disponible", loading ? "جارٍ التحميل..." : practitionerOptions.length ? "اختر ممارساً" : "لا يوجد ممارسون")}</option>{practitionerOptions.map((practitioner) => <option key={practitioner}>{practitioner}</option>)}</select></Field><div className="flex justify-end gap-2"><Button type="button" onClick={() => setModalOpen(false)}>{t("common.cancel")}</Button><Button type="submit" variant="primary" disabled={saving}>{saving ? t("form.saving") : t("common.save")}</Button></div></form></Modal>}
  </div>;
}

function Field({ label, children }: { label: string; children: ReactNode }) { return <label className="block text-xs font-semibold text-slate-500">{label}<span className="mt-1 block">{children}</span></label>; }
function Metric({ icon, label, value, detail, tone }: { icon: string; label: string; value: string; detail: string; tone: "violet" | "green" | "amber" }) { const colors = { violet: "bg-violet-50 text-violet-600", green: "bg-emerald-50 text-emerald-600", amber: "bg-amber-50 text-amber-600" }; return <div className="rounded-2xl border border-line bg-white p-4 shadow-sm transition hover:-translate-y-1 hover:shadow-lg"><div className="flex justify-between"><span className="text-xs text-slate-500">{label}</span><span className={`rounded-lg p-2 ${colors[tone]}`}><Icon name={icon} size={16} /></span></div><p className="mt-4 text-2xl font-bold text-ink">{value}</p><p className="mt-1 text-[11px] text-slate-400">{detail}</p></div>; }
