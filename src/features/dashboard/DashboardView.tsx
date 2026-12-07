"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Icon } from "@/components/ui/Icon";
import { useI18n } from "@/lib/i18n";
import { formatDate, formatMoney } from "@/lib/format";
import { fetchAppointments } from "@/features/agenda/api";
import type { Appointment } from "@/features/agenda/types";
import type { Practitioner } from "@/features/agenda/types";

type DashboardReceivables = {
  data: Array<{
    id: number;
    patientNumber: string;
    firstName: string;
    lastName: string;
    balance: string | number;
  }>;
  totalReceivable: string | number;
  debtorCount: number;
  canOpenPatients: boolean;
};

type DashboardReceivablesState =
  | { practitionerId: string; status: "loading" | "error" }
  | { practitionerId: string; status: "loaded"; data: DashboardReceivables };

const EMPTY_RECEIVABLES: DashboardReceivables = {
  data: [],
  totalReceivable: 0,
  debtorCount: 0,
  canOpenPatients: false,
};

function todayValue() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

function dateOffset(days: number) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function activityRange() {
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth() - 11, 1);
  const value = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const monthEnd = new Date(now.getFullYear(), now.getMonth() + 1, 0);
  return { from: value(start), to: value(monthEnd > tomorrow ? monthEnd : tomorrow) };
}

function isPendingAppointment(appointment: Appointment) {
  return appointment.status === "PENDING" || appointment.status === "CONFIRMED";
}

export function DashboardView({ userName }: { userName: string }) {
  const { t, locale } = useI18n();
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [selectedPractitionerId, setSelectedPractitionerId] = useState("all");
  const [receivablesState, setReceivablesState] = useState<DashboardReceivablesState>({
    practitionerId: "all",
    status: "loading",
  });
  const [practitioners, setPractitioners] = useState<Practitioner[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const today = todayValue();
  const tomorrow = dateOffset(1);
  const lastWeek = dateOffset(-7);
  const range = activityRange();

  useEffect(() => {
    let active = true;
    Promise.all([
      fetchAppointments(range.from, range.to),
      fetch("/api/practitioners", { cache: "no-store" }).then(async (response) => {
        const body = await response.json();
        if (!response.ok) throw new Error(body.error ?? "Chargement des praticiens impossible.");
        return body.data as Practitioner[];
      }),
    ]).then(([todayAppointments, practitionerRows]) => {
      if (!active) return;
      setAppointments(todayAppointments);
      setPractitioners(practitionerRows);
    }).catch((reason) => {
      if (active) setError(reason instanceof Error ? reason.message : "Chargement impossible.");
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [range.from, range.to]);

  useEffect(() => {
    let active = true;
    const query = selectedPractitionerId === "all" ? "" : `?practitionerId=${encodeURIComponent(selectedPractitionerId)}`;
    fetch(`/api/patients/receivables${query}`, { cache: "no-store" })
      .then(async (response) => {
        const body = await response.json();
        if (!response.ok) throw new Error(body.error ?? "Chargement des créances impossible.");
        return body as DashboardReceivables;
      })
      .then((summary) => {
        if (active) setReceivablesState({ practitionerId: selectedPractitionerId, status: "loaded", data: summary });
      })
      .catch((reason) => {
        if (active) {
          setError(reason instanceof Error ? reason.message : "Chargement des créances impossible.");
          setReceivablesState({ practitionerId: selectedPractitionerId, status: "error" });
        }
      });
    return () => { active = false; };
  }, [selectedPractitionerId]);

  const receivablesLoading = receivablesState.practitionerId !== selectedPractitionerId
    || receivablesState.status === "loading";
  const receivablesError = receivablesState.practitionerId === selectedPractitionerId
    && receivablesState.status === "error";
  const receivables = receivablesState.practitionerId === selectedPractitionerId
    && receivablesState.status === "loaded"
    ? receivablesState.data
    : EMPTY_RECEIVABLES;

  const selectedPractitioner = selectedPractitionerId === "all"
    ? null
    : practitioners.find((practitioner) => String(practitioner.id) === selectedPractitionerId) ?? null;
  const filteredAppointments = selectedPractitioner
    ? appointments.filter((item) => item.dentistId === selectedPractitioner.id)
    : appointments;
  const todayAppointments = filteredAppointments.filter((item) => item.date.slice(0, 10) === today);
  const pending = todayAppointments.filter(isPendingAppointment);
  const tomorrowAppointments = filteredAppointments.filter((item) => item.date.slice(0, 10) === tomorrow);
  const completed = todayAppointments.filter((item) => item.status === "COMPLETED").length;
  const cancelled = todayAppointments.filter((item) => item.status === "CANCELLED" || item.status === "NO_SHOW").length;
  const recentNoShows = filteredAppointments.filter((item) =>
    item.status === "NO_SHOW" && item.date.slice(0, 10) < today &&
    item.date.slice(0, 10) >= lastWeek,
  );
  const patientCount = new Set(filteredAppointments.map((item) => item.patientId)).size;
  const practitionerStats = practitioners.filter((practitioner) =>
    selectedPractitionerId === "all" || String(practitioner.id) === selectedPractitionerId,
  ).map((practitioner) => {
    const doctorAppointments = todayAppointments.filter((appointment) => appointment.dentistId === practitioner.id);
    const waiting = doctorAppointments.filter(isPendingAppointment);
    const inProgress = doctorAppointments.filter((appointment) => appointment.status === "IN_CONSULTATION");
    const completedForDoctor = doctorAppointments.filter((appointment) => appointment.status === "COMPLETED");
    const cancelledForDoctor = doctorAppointments.filter((appointment) => appointment.status === "CANCELLED" || appointment.status === "NO_SHOW");
    return {
      practitioner,
      appointments: doctorAppointments,
      waiting,
      inProgress,
      completed: completedForDoctor,
      cancelled: cancelledForDoctor,
      patientCount: new Set(doctorAppointments.map((appointment) => appointment.patientId)).size,
    };
  });
  const totalReceivable = Number(receivables.totalReceivable) || 0;
  const monthlyTrend = useMemo(() => {
    const now = new Date();
    return Array.from({ length: 12 }, (_, index) => {
      const month = new Date(now.getFullYear(), now.getMonth() - 11 + index, 1);
      const key = `${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, "0")}`;
      return {
        key,
        label: new Intl.DateTimeFormat(locale === "ar" ? "ar-TN" : "fr-FR", { month: "short" }).format(month),
        count: appointments.filter((item) =>
          item.date.startsWith(key) && (selectedPractitionerId === "all" || item.dentistId === Number(selectedPractitionerId)),
        ).length,
      };
    });
  }, [appointments, locale, selectedPractitionerId]);
  const maxTrend = Math.max(...monthlyTrend.map((item) => item.count));
  const dateLabel = new Intl.DateTimeFormat(locale === "ar" ? "ar-TN" : "fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(new Date());

  return (
    <div className="space-y-5">
      <section className="relative overflow-hidden rounded-2xl border border-accent/15 bg-linear-to-br from-white via-violet-50/70 to-sky-50/70 p-5 shadow-sm md:p-7">
        <div className="pointer-events-none absolute -right-12 -top-20 h-56 w-56 rounded-full bg-accent/10 blur-3xl" />
        <div className="relative flex flex-wrap items-center justify-between gap-5">
          <div>
            <p className="text-xs font-medium capitalize text-slate-400">{dateLabel}</p>
            <h1 className="mt-1 text-2xl font-bold tracking-tight text-ink md:text-3xl">{locale === "ar" ? `مرحباً، ${userName}` : `Bonjour, ${userName}`}</h1>
            <p className="mt-2 max-w-xl text-sm text-slate-500">{t("dashboard.subtitle")}</p>
          </div>
          <div className="flex flex-wrap items-end gap-2">
            {practitioners.length > 1 && <label className="text-xs font-semibold text-slate-600">
              {locale === "ar" ? "الطبيب" : "Médecin"}
              <select value={selectedPractitionerId} onChange={(event) => {
                const practitionerId = event.target.value;
                setSelectedPractitionerId(practitionerId);
                setReceivablesState({ practitionerId, status: "loading" });
                setError("");
              }} className="mt-1 block min-h-10 min-w-48 rounded-lg border border-line bg-white px-3 py-2 text-sm outline-none focus:border-accent">
                <option value="all">{locale === "ar" ? "جميع الأطباء" : "Tous les médecins"}</option>
                {practitioners.map((practitioner) => <option key={practitioner.id} value={practitioner.id}>{practitioner.name}</option>)}
              </select>
            </label>}
            <Link href="/agenda" className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-accent px-3.5 py-2 text-sm font-semibold text-white transition hover:brightness-105">
              <Icon name="plus" size={15} />{locale === "ar" ? "موعد جديد" : "Nouveau rendez-vous"}
            </Link>
            <Link href="/patients" className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-line bg-white px-3.5 py-2 text-sm font-semibold text-slate-600 transition hover:border-accent hover:text-accent">
              <Icon name="patients" size={15} />{locale === "ar" ? "المرضى" : "Patients"}
            </Link>
          </div>
        </div>
      </section>

      {error && <p className="rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-600">{error}</p>}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <Metric icon="calendar" label={locale === "ar" ? "مواعيد اليوم" : "Rendez-vous aujourd'hui"} value={loading ? "—" : String(todayAppointments.length)} detail={`${completed} ${locale === "ar" ? "مكتمل" : "terminé(s)"}`} tone="violet" />
        <Metric icon="patients" label={locale === "ar" ? "المرضى المنتظرون" : "Patients attendus"} value={loading ? "—" : String(pending.length)} detail={pending[0] ? `${pending[0].time} · ${pending[0].patientName}` : t("common.none")} tone="green" />
        <Metric icon="calendarClock" label={locale === "ar" ? "مواعيد الغد" : "Rendez-vous demain"} value={loading ? "—" : String(tomorrowAppointments.length)} detail={formatDate(tomorrow, undefined, locale)} tone="amber" />
        <Metric icon="patients" label={locale === "ar" ? "مرضى لديهم موعد خلال 12 شهراً" : "Patients avec RDV sur 12 mois"} value={loading ? "—" : String(patientCount)} detail={selectedPractitioner?.name ?? (locale === "ar" ? "جميع الأطباء" : "Tous les médecins")} tone="blue" />
        <Metric icon="file" label={locale === "ar" ? "المبالغ المستحقة" : "Créances accessibles"} value={receivablesLoading || receivablesError ? "—" : formatMoney(totalReceivable)} detail={receivablesLoading || receivablesError ? "—" : `${receivables.debtorCount} ${locale === "ar" ? "ملفات معنية" : "dossier(s) concerné(s)"}`} tone="rose" />
        <Metric icon="bell" label={locale === "ar" ? "تذكيرات" : "Rappels à traiter"} value={loading ? "—" : String(recentNoShows.length)} detail={locale === "ar" ? "مواعيد فائتة خلال 7 أيام" : "Rendez-vous manqués sur 7 jours"} tone="rose" />
      </div>

      <p className="text-xs text-slate-500">
        {locale === "ar"
          ? "يؤثر اختيار الطبيب على المواعيد ومؤشرات النشاط والديون. عند اختيار جميع الأطباء، تبقى الديون ضمن صلاحيات الحساب الحالي."
          : "Le filtre médecin s’applique aux rendez-vous, aux indicateurs et aux créances. Avec « Tous les médecins », les créances restent limitées au compte connecté."}
      </p>

      <section className="rounded-2xl border border-line bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-bold text-ink">{locale === "ar" ? "لوحة الأطباء" : "Suivi par médecin"}</h2>
            <p className="mt-1 text-xs text-slate-400">{locale === "ar" ? "مواعيد اليوم وحالة المرضى لكل طبيب" : "Rendez-vous du jour et état des patients pour chaque praticien"}</p>
          </div>
          <Link href="/agenda" className="text-xs font-semibold text-accent">{locale === "ar" ? "فتح الأجندة" : "Ouvrir l’agenda"} ›</Link>
        </div>
        {loading ? <p className="mt-5 text-sm text-slate-400">{t("common.loading")}</p> : practitionerStats.length === 0 ? <p className="mt-5 rounded-lg bg-slate-50 px-3 py-3 text-sm text-slate-500">{locale === "ar" ? "لا يوجد طبيب مسجل." : "Aucun médecin enregistré."}</p> : <div className="mt-5 grid gap-4 lg:grid-cols-2">{practitionerStats.map((stats) => <article key={stats.practitioner.id} className="rounded-xl border border-line p-4"><div className="flex items-center justify-between gap-3"><div><h3 className="font-semibold text-ink">{stats.practitioner.name}</h3><p className="text-[11px] text-slate-400">{stats.practitioner.role}</p></div><span className="rounded-full bg-accent/10 px-2.5 py-1 text-[10px] font-semibold text-accent">{stats.appointments.length} {locale === "ar" ? "موعد" : "RDV"}</span></div><div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-5"><DoctorMetric label={locale === "ar" ? "قيد الانتظار" : "En attente"} value={stats.waiting.length} tone="amber" /><DoctorMetric label={locale === "ar" ? "قيد المعالجة" : "En cours"} value={stats.inProgress.length} tone="violet" /><DoctorMetric label={locale === "ar" ? "المرضى" : "Patients"} value={stats.patientCount} tone="green" /><DoctorMetric label={locale === "ar" ? "استشارات" : "Consultations"} value={stats.completed.length} tone="blue" /><DoctorMetric label={locale === "ar" ? "ملغاة" : "Annulées"} value={stats.cancelled.length} tone="rose" /></div>{stats.waiting.length > 0 && <div className="mt-4 border-t border-line pt-3"><p className="mb-2 text-[10px] font-semibold uppercase tracking-wide text-slate-400">{locale === "ar" ? "المرضى المنتظرون" : "Patients en attente"}</p><div className="flex flex-wrap gap-2">{stats.waiting.slice(0, 5).map((appointment) => <span key={appointment.id} className="rounded-lg bg-amber-50 px-2.5 py-1.5 text-[10px] font-medium text-amber-700">{appointment.time} · {appointment.patientName}</span>)}</div>{stats.waiting.length > 5 && <p className="mt-2 text-[10px] text-slate-400">+{stats.waiting.length - 5} {locale === "ar" ? "آخرون" : "autre(s)"}</p>}</div>}</article>)}</div>}
      </section>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.6fr)_minmax(320px,0.9fr)]">
        <section className="rounded-2xl border border-line bg-white p-5 shadow-sm transition duration-200 ease-out hover:-translate-y-0.5 hover:border-accent/25 hover:shadow-[0_12px_28px_rgba(108,92,231,0.10)] motion-reduce:transition-none motion-reduce:hover:translate-y-0">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="font-bold text-ink">
                {locale === "ar" ? "نشاط المواعيد" : "Activité des rendez-vous"}
              </h2>
              <p className="mt-1 text-xs text-slate-400">
                {selectedPractitioner?.name ?? (locale === "ar" ? "العيادة كاملة" : "Cabinet complet")} · {locale === "ar" ? "آخر 12 شهراً" : "12 derniers mois"}
              </p>
            </div>
            <span className="rounded-lg bg-accent/10 px-2.5 py-1.5 text-xs font-semibold text-accent">{locale === "ar" ? "12 شهرا" : "12 mois"}</span>
          </div>
          <div className="mt-6 flex h-44 items-end gap-2 border-b border-line px-2" role="img" aria-label={locale === "ar" ? "عدد المواعيد لكل شهر خلال الاثني عشر شهرا الماضية" : "Nombre de rendez-vous par mois sur les douze derniers mois"}>
            {monthlyTrend.map(({ key, label: monthLabel, count }) => <div key={key} title={`${monthLabel} : ${count} ${locale === "ar" ? "موعد" : "rendez-vous"}`} aria-label={`${monthLabel} : ${count}`} className="group flex h-full min-w-0 flex-1 items-end justify-center"><div className="w-full max-w-8 rounded-t-md bg-accent/75 transition hover:bg-accent" style={{ height: maxTrend ? `${count ? Math.max(4, (count / maxTrend) * 100) : 0}%` : "0%" }} /></div>)}
          </div>
          <div className="mt-2 grid grid-cols-12 gap-2 text-center text-[9px] text-slate-400">
            {monthlyTrend.map(({ key, label: monthLabel }) => <span key={key}>{monthLabel}</span>)}
          </div>
        </section>

        <section className="rounded-2xl border border-line bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between gap-3">
            <div><h2 className="font-bold text-ink">{locale === "ar" ? "المواعيد القادمة" : "Prochains rendez-vous"}</h2><p className="mt-1 text-xs text-slate-400">{selectedPractitioner?.name ?? (locale === "ar" ? "جميع الأطباء" : "Tous les médecins")}</p></div>
            <Link href="/agenda" className="text-xs font-semibold text-accent">{locale === "ar" ? "فتح الأجندة" : "Ouvrir l’agenda"} ›</Link>
          </div>
          <div className="mt-5 grid gap-5 sm:grid-cols-2">
            <div>
              <h3 className="mb-2 text-xs font-semibold text-slate-500">{locale === "ar" ? "اليوم" : "Aujourd’hui"} · {formatDate(today, undefined, locale)}</h3>
              {loading ? <p className="py-3 text-sm text-slate-400">{t("common.loading")}</p> : todayAppointments.length === 0
                ? <p className="py-3 text-sm text-slate-400">{locale === "ar" ? "لا توجد مواعيد اليوم." : "Aucun rendez-vous aujourd’hui."}</p>
                : <div className="space-y-2">{todayAppointments.slice(0, 5).map((appointment) => <AppointmentRow key={appointment.id} appointment={appointment} />)}</div>}
            </div>
            <div>
              <h3 className="mb-2 text-xs font-semibold text-slate-500">{locale === "ar" ? "غداً" : "Demain"} · {formatDate(tomorrow, undefined, locale)}</h3>
              {loading ? <p className="py-3 text-sm text-slate-400">{t("common.loading")}</p> : tomorrowAppointments.length === 0
                ? <p className="py-3 text-sm text-slate-400">{locale === "ar" ? "لا توجد مواعيد غداً." : "Aucun rendez-vous demain."}</p>
                : <div className="space-y-2">{tomorrowAppointments.slice(0, 5).map((appointment) => <AppointmentRow key={appointment.id} appointment={appointment} />)}</div>}
            </div>
          </div>
        </section>
      </div>

      <div className="grid gap-5 xl:grid-cols-3">
        <section className="rounded-2xl border border-line bg-white p-5 shadow-sm transition duration-200 ease-out hover:-translate-y-0.5 hover:border-accent/25 hover:shadow-[0_12px_28px_rgba(108,92,231,0.10)] motion-reduce:transition-none motion-reduce:hover:translate-y-0">
          <div className="flex items-center justify-between"><div><h2 className="font-bold text-ink">{locale === "ar" ? "ملخص اليوم" : "Résumé de la journée"}</h2><p className="mt-1 text-xs text-slate-400">{selectedPractitioner?.name ?? (locale === "ar" ? "حالة مواعيد العيادة" : "État des rendez-vous du cabinet")}</p></div><Icon name="activity" size={18} className="text-accent" /></div>
          <div className="mt-5 grid grid-cols-3 gap-3"><Summary label={locale === "ar" ? "مكتملة" : "Terminés"} value={completed} color="green" /><Summary label={locale === "ar" ? "ملغاة" : "Annulés"} value={cancelled} color="rose" /><Summary label={locale === "ar" ? "قيد الانتظار" : "En attente"} value={pending.length} color="amber" /></div>
        </section>
        <section className="rounded-2xl border border-line bg-white p-5 shadow-sm transition duration-200 ease-out hover:-translate-y-0.5 hover:border-accent/25 hover:shadow-[0_12px_28px_rgba(108,92,231,0.10)] motion-reduce:transition-none motion-reduce:hover:translate-y-0">
          <div className="flex items-center justify-between gap-3"><div><h2 className="font-bold text-ink">{locale === "ar" ? "الديون المستحقة" : "Créances à suivre"}</h2><p className="mt-1 text-xs text-slate-400">{receivablesLoading ? t("common.loading") : receivablesError ? "—" : `${formatMoney(totalReceivable)} · ${receivables.debtorCount} ${locale === "ar" ? "ملفات" : "dossier(s)"}`}</p></div>{receivables.canOpenPatients && <Link href="/patients" className="text-xs font-semibold text-accent">{locale === "ar" ? "المرضى" : "Patients"} ›</Link>}</div>
          <div className="mt-4 space-y-2">
            {receivablesLoading ? <p className="py-3 text-sm text-slate-400">{t("common.loading")}</p> : receivablesError ? <p className="py-3 text-sm text-rose-600">{locale === "ar" ? "تعذر تحميل الديون." : "Impossible de charger les créances."}</p> : receivables.data.length === 0
              ? <p className="py-3 text-sm text-slate-400">{locale === "ar" ? "لا توجد ديون مستحقة." : "Aucune créance à suivre."}</p>
              : receivables.data.map((patient) => {
                const content = <>
                  <span className="min-w-0"><span className="block truncate text-sm font-semibold text-ink">{patient.firstName} {patient.lastName}</span><span className="block text-[11px] text-slate-400">{patient.patientNumber}</span></span>
                  <span className="shrink-0 text-xs font-bold text-amber-700">{formatMoney(Number(patient.balance) || 0)}</span>
                </>;
                return receivables.canOpenPatients
                  ? <Link key={patient.id} href={`/patients/${patient.id}`} className="flex items-center justify-between gap-3 rounded-lg px-2 py-2 transition hover:bg-amber-50/70">{content}</Link>
                  : <div key={patient.id} className="flex items-center justify-between gap-3 rounded-lg px-2 py-2">{content}</div>;
              })}
          </div>
        </section>
        <section className="rounded-2xl border border-line bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between gap-3"><div><h2 className="font-bold text-ink">{locale === "ar" ? "تذكيرات" : "Rappels à traiter"}</h2><p className="mt-1 text-xs text-slate-400">{locale === "ar" ? "مواعيد فائتة خلال 7 أيام" : "Rendez-vous manqués sur 7 jours"}</p></div><Icon name="bell" size={18} className="text-amber-500" /></div>
          <div className="mt-4 space-y-2">
            {loading ? <p className="py-3 text-sm text-slate-400">{t("common.loading")}</p> : recentNoShows.length === 0
              ? <p className="py-3 text-sm text-slate-400">{locale === "ar" ? "لا توجد مواعيد فائتة للتذكير." : "Aucun rendez-vous manqué à rappeler."}</p>
              : recentNoShows.slice(0, 5).map((appointment) => <Link key={appointment.id} href="/agenda" className="flex items-center justify-between gap-3 rounded-lg bg-rose-50/70 px-3 py-2">
                <span className="min-w-0"><span className="block truncate text-sm font-semibold text-ink">{appointment.patientName}</span><span className="block text-[11px] text-slate-400">{formatDate(appointment.date, undefined, locale)} · {appointment.dentistName}</span></span>
                <span className="shrink-0 text-[10px] font-semibold text-rose-700">{locale === "ar" ? "غائب" : "Absent"}</span>
              </Link>)}
          </div>
        </section>
      </div>
    </div>
  );
}

function Metric({ icon, label, value, detail, tone }: { icon: string; label: string; value: string; detail: string; tone: "violet" | "green" | "amber" | "blue" | "rose" }) {
  const toneClass = {
    violet: "bg-violet-50 text-violet-600",
    green: "bg-emerald-50 text-emerald-600",
    amber: "bg-amber-50 text-amber-600",
    blue: "bg-sky-50 text-sky-600",
    rose: "bg-rose-50 text-rose-600",
  }[tone];
  return <div className="group rounded-2xl border border-line bg-white p-4 shadow-sm transition duration-200 ease-out hover:-translate-y-1 hover:border-accent/30 hover:shadow-[0_12px_28px_rgba(108,92,231,0.14)] motion-reduce:transition-none motion-reduce:hover:translate-y-0"><div className="flex items-center justify-between"><p className="text-xs font-medium text-slate-500 transition-colors group-hover:text-accent">{label}</p><span className={`rounded-lg p-2 transition duration-200 group-hover:scale-110 ${toneClass} motion-reduce:transition-none motion-reduce:group-hover:scale-100`}><Icon name={icon} size={16} /></span></div><p className="mt-4 text-2xl font-bold text-ink">{value}</p><p className="mt-1 truncate text-[11px] text-slate-400">{detail}</p></div>;
}

function DoctorMetric({ label, value, tone }: { label: string; value: number; tone: "amber" | "violet" | "green" | "blue" | "rose" }) {
  const styles = {
    amber: "bg-amber-50 text-amber-700",
    violet: "bg-violet-50 text-violet-700",
    green: "bg-emerald-50 text-emerald-700",
    blue: "bg-blue-50 text-blue-700",
    rose: "bg-rose-50 text-rose-700",
  };
  return <div className={`rounded-lg px-2 py-2 text-center ${styles[tone]}`}><p className="text-lg font-bold">{value}</p><p className="mt-0.5 text-[9px] font-medium leading-tight">{label}</p></div>;
}

function Summary({ label, value, color }: { label: string; value: number; color: string }) {
  const colorClass = color === "green" ? "text-emerald-600" : color === "rose" ? "text-rose-600" : "text-amber-600";
  return <div className="rounded-xl bg-slate-50 p-4 transition duration-200 hover:bg-white hover:shadow-sm motion-reduce:transition-none"><p className="text-2xl font-bold text-ink">{value}</p><p className={`mt-1 text-xs ${colorClass}`}>{label}</p></div>;
}

function AppointmentRow({ appointment }: { appointment: Appointment }) {
  return <Link href={`/agenda?appointmentId=${appointment.id}`} className="flex items-center gap-2 rounded-lg border border-line/70 bg-slate-50/60 px-2.5 py-2 transition hover:border-accent/30 hover:bg-accent/5">
    <span className="min-w-10 rounded-md bg-accent/10 px-1.5 py-1 text-center text-[11px] font-bold text-accent">{appointment.time}</span>
    <span className="min-w-0 flex-1"><span className="block truncate text-xs font-semibold text-ink">{appointment.patientName}</span><span className="block truncate text-[10px] text-slate-400">{appointment.type}{appointment.dentistName ? ` · ${appointment.dentistName}` : ""}</span></span>
  </Link>;
}
