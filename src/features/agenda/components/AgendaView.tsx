"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "@/components/ui/Icon";
import {
  createAppointment,
  fetchRescheduleHistory,
  fetchAppointments,
  fetchPatients,
  fetchPractitioners,
  rescheduleAppointment,
  updateAppointment,
  updateAppointmentStatus,
} from "../api";
import type { RescheduleHistoryItem } from "../api";
import type {
  Appointment,
  AppointmentFormValues,
  AppointmentRecordStatus,
  AppointmentStatus,
  Patient,
  Practitioner,
} from "../types";
import { APPOINTMENT_STATUS_COLOR_DEFAULTS } from "../status-colors";
import { useI18n } from "@/lib/i18n";
import { createPatient } from "@/features/patients/api";
import { EMPTY_PATIENT_FORM, type PatientFormValues } from "@/features/patients/types";
import { SearchableInput } from "@/components/ui/SearchableInput";
import { PatientCombobox } from "./PatientCombobox";

const HOURS = Array.from({ length: 11 }, (_, i) => i + 8);
type AgendaViewMode = "day" | "week" | "month" | "list";

const STATUS_LABELS: Record<AppointmentStatus, string> = {
  PENDING: "En attente",
  ARRIVED: "Arrivé",
  IN_CONSULTATION: "En consultation",
  COMPLETED: "Terminé",
  CANCELLED: "Annulé",
  NO_SHOW: "Absent",
};

const STATUS_ACTIONS: AppointmentStatus[] = [
  "PENDING",
  "ARRIVED",
  "IN_CONSULTATION",
  "COMPLETED",
  "CANCELLED",
  "NO_SHOW",
];

const APPOINTMENT_TYPES = [
  "Consultation",
  "Contrôle",
  "Détartrage",
  "Urgence",
  "Extraction",
  "Soins",
  "Prothèse",
  "Couronne",
  "Bridge",
  "Implant",
  "Désinclusion",
  "Root planing",
  "Dévitalisation",
  "Radiographie",
  "Panoramique",
  "Bilan",
  "Blanchiment",
  "Orthodontie",
  "Pose d'appareil",
  "Contrôle orthodontique",
  "Chirurgie",
  "Greffe gingivale",
  "Comblement",
  "Traitement parodontal",
  "Pose de facette",
  "Inlay / Onlay",
  "Pose d'attelle",
  "Douleur / Infection",
  "Reprise de rendez-vous",
  "Autre",
] as const;

function formatDate(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
}

function startOfWeek(date: Date) {
  const result = new Date(date);
  const day = result.getDay();
  const diff = day === 0 ? -6 : 1 - day;

  result.setDate(result.getDate() + diff);
  result.setHours(0, 0, 0, 0);

  return result;
}

function addDays(date: Date, days: number) {
  const result = new Date(date);
  result.setDate(result.getDate() + days);
  return result;
}

function formatMonthTitle(date: Date) {
  return new Intl.DateTimeFormat("fr-FR", {
    month: "long",
    year: "numeric",
  }).format(date);
}

function statusClass(status: AppointmentStatus) {
  switch (status) {
    case "PENDING":
      return "border border-[#dfe9ff] bg-[#edf5ff] text-[#2d5fcb]";

    case "ARRIVED":
      return "border border-[#fbe7ba] bg-[#fff9e8] text-[#a76507]";

    case "IN_CONSULTATION":
      return "border border-[#eadcff] bg-[#f6f0ff] text-[#7b5ee8]";

    case "CANCELLED":
      return "border border-[#fecaca] bg-[#fff1f2] text-[#b42318]";

    case "NO_SHOW":
      return "border border-[#e5e7eb] bg-[#f3f4f6] text-[#4b5563]";

    default:
      return "border border-[#dfeaed] bg-[#edf7ff] text-[#1873ae]";
  }
}

function displayStatus(status: AppointmentRecordStatus): AppointmentStatus {
  return status === "CONFIRMED" ? "PENDING" : status;
}

function statusStyle(status: AppointmentStatus, colors: Record<AppointmentStatus, string>) {
  const color = colors[status];
  return {
    color,
    backgroundColor: `color-mix(in srgb, ${color} 12%, white)`,
    borderColor: `color-mix(in srgb, ${color} 32%, white)`,
  };
}

export default function AgendaView() {
  const { t } = useI18n();
  const [weekStart, setWeekStart] = useState(startOfWeek(new Date()));
  const minDate = formatDate(new Date());
  const todayDate = formatDate(new Date());

  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [appointmentStatusColors, setAppointmentStatusColors] = useState(APPOINTMENT_STATUS_COLOR_DEFAULTS);
  const [patients, setPatients] = useState<Patient[]>([]);
  const [practitioners, setPractitioners] = useState<Practitioner[]>([]);

  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [patientModalOpen, setPatientModalOpen] = useState(false);
  const [newPatient, setNewPatient] = useState<PatientFormValues>(EMPTY_PATIENT_FORM);
  const [patientSaving, setPatientSaving] = useState(false);
  const [error, setError] = useState("");
  const [selectedChair, setSelectedChair] = useState("Tous les fauteuils");
  const [selectedDentist, setSelectedDentist] = useState("ALL");
  const [rescheduleTarget, setRescheduleTarget] = useState<Appointment | null>(null);
  const [rescheduleForm, setRescheduleForm] = useState({ date: minDate, time: "09:00" });
  const [historyTarget, setHistoryTarget] = useState<Appointment | null>(null);
  const [history, setHistory] = useState<RescheduleHistoryItem[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [editTarget, setEditTarget] = useState<Appointment | null>(null);
  const [detailTarget, setDetailTarget] = useState<Appointment | null>(null);
  const [followUpTarget, setFollowUpTarget] = useState<Appointment | null>(null);
  const [practitionerQuery, setPractitionerQuery] = useState("");
  const [appointmentTypeQuery, setAppointmentTypeQuery] = useState("");
  const [notificationAppointmentId, setNotificationAppointmentId] = useState<number | null>(null);
  const handledNotificationAppointment = useRef(false);
  const [viewMode, setViewMode] = useState<AgendaViewMode>("week");

  useEffect(() => {
    const syncStatusColors = () => {
      try {
        const settings = JSON.parse(window.localStorage.getItem("dentaclinic-settings") ?? "{}");
        const storedColors = settings.appointmentStatusColors;
        if (!storedColors || typeof storedColors !== "object") return;
        const nextColors = { ...APPOINTMENT_STATUS_COLOR_DEFAULTS };
        for (const status of Object.keys(nextColors) as AppointmentStatus[]) {
          const value = storedColors[status];
          if (typeof value === "string" && /^#[0-9a-fA-F]{6}$/.test(value)) {
            nextColors[status] = value;
          }
        }
        setAppointmentStatusColors(nextColors);
      } catch (cause) {
        setError(cause instanceof Error ? `Impossible de charger les couleurs des rendez-vous : ${cause.message}` : "Impossible de charger les couleurs des rendez-vous.");
      }
    };

    syncStatusColors();
    window.addEventListener("storage", syncStatusColors);
    return () => window.removeEventListener("storage", syncStatusColors);
  }, []);

  const [form, setForm] = useState<AppointmentFormValues>({
    patientId: "",
    dentistId: "",
    chairId: "Fauteuil 1",
    date: formatDate(new Date()),
    time: "09:00",
    durationMinutes: "30",
    type: "",
    notes: "",
  });

  const weekDates = useMemo(
    () => Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)),
    [weekStart],
  );

  const monthDates = useMemo(() => {
    const first = new Date(weekStart.getFullYear(), weekStart.getMonth(), 1);
    const firstGridDay = startOfWeek(first);
    const last = new Date(weekStart.getFullYear(), weekStart.getMonth() + 1, 0);
    const lastGridDay = addDays(startOfWeek(addDays(last, 1)), -1);
    const count = Math.round(
      (lastGridDay.getTime() - firstGridDay.getTime()) / 86400000,
    ) + 1;

    return Array.from({ length: count }, (_, index) => addDays(firstGridDay, index));
  }, [weekStart]);

  const activeDates = useMemo(
    () => viewMode === "day"
      ? [weekStart]
      : viewMode === "month"
        ? monthDates
        : weekDates,
    [monthDates, viewMode, weekDates, weekStart],
  );

  const chairOptions = useMemo(() => {
    const items = new Set(["Fauteuil 1", "Fauteuil 2", "Fauteuil 3"]);

    appointments.forEach((appointment) => {
      items.add(appointment.chairId);
    });

    return Array.from(items).sort((left, right) => left.localeCompare(right, "fr", { numeric: true }));
  }, [appointments]);

  const filteredAppointments = useMemo(
    () => appointments.filter((appointment) =>
      (selectedChair === "Tous les fauteuils" || appointment.chairId === selectedChair)
      && (selectedDentist === "ALL" || String(appointment.dentistId) === selectedDentist),
    ),
    [appointments, selectedChair, selectedDentist],
  );

  const summaryDate = useMemo(() => {
    const today = formatDate(new Date());
    const activeDateStrings = activeDates.map(formatDate);

    return activeDateStrings.includes(today)
      ? today
      : formatDate(activeDates[0] ?? new Date());
  }, [activeDates]);

  const daySummaryAppointments = useMemo(
    () =>
      filteredAppointments.filter(
        (appointment) => appointment.date === summaryDate,
      ),
    [filteredAppointments, summaryDate],
  );

  const summaryCounts = useMemo(() => {
    const counts = Object.fromEntries(
      Object.keys(STATUS_LABELS).map((status) => [status, 0]),
    ) as Record<AppointmentStatus, number>;

    for (const appointment of daySummaryAppointments) {
      counts[displayStatus(appointment.status)] += 1;
    }

    return counts;
  }, [daySummaryAppointments]);

  const statusSummary = useMemo(
    () =>
      (Object.entries(STATUS_LABELS) as [AppointmentStatus, string][]).map(
        ([status, label]) => ({
          status,
          label,
          count: summaryCounts[status],
        }),
      ),
    [summaryCounts],
  );

  const pendingAppointments = useMemo(
    () =>
      filteredAppointments
        .filter((appointment) => displayStatus(appointment.status) === "PENDING")
        .sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time))
        ,
    [filteredAppointments],
  );

  async function loadData() {
    try {
      setLoading(true);
      setError("");

      const rangeStart =
        viewMode === "month"
          ? new Date(weekStart.getFullYear(), weekStart.getMonth(), 1)
          : viewMode === "day"
            ? weekStart
            : weekStart;
      const rangeEnd =
        viewMode === "month"
          ? new Date(weekStart.getFullYear(), weekStart.getMonth() + 1, 0)
          : viewMode === "day"
            ? weekStart
            : addDays(weekStart, 6);
      const from = formatDate(rangeStart);
      const to = formatDate(rangeEnd);

      const [appointmentsData, patientsData, practitionersData] = await Promise.all([
        fetchAppointments(from, to),
        fetchPatients(),
        fetchPractitioners(),
      ]);

      setAppointments(appointmentsData);
      setPatients(patientsData);
      setPractitioners(practitionersData);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Impossible de charger l'agenda.",
      );
    } finally {
      setLoading(false);
    }

  }

  useEffect(() => {
    let cancelled = false;

    const run = async () => {
      await Promise.resolve();

      if (cancelled) return;

      try {
        setLoading(true);
        setError("");

        const rangeStart =
          viewMode === "month"
            ? new Date(weekStart.getFullYear(), weekStart.getMonth(), 1)
            : weekStart;
        const rangeEnd =
          viewMode === "month"
            ? new Date(weekStart.getFullYear(), weekStart.getMonth() + 1, 0)
            : viewMode === "day"
              ? weekStart
              : addDays(weekStart, 6);
        const from = formatDate(rangeStart);
        const to = formatDate(rangeEnd);

        const [appointmentsData, patientsData, practitionersData] = await Promise.all([
          fetchAppointments(from, to),
          fetchPatients(),
          fetchPractitioners(),
        ]);

        if (cancelled) return;

        setAppointments(appointmentsData);
        setPatients(patientsData);
        setPractitioners(practitionersData);
      } catch (err) {
        if (cancelled) return;

        setError(
          err instanceof Error
            ? err.message
            : "Impossible de charger l'agenda.",
        );
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    void run();

    return () => {
      cancelled = true;
    };
  }, [weekStart, viewMode]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (handledNotificationAppointment.current) return;
      const params = new URLSearchParams(window.location.search);
      const appointmentId = Number(params.get("appointmentId"));
      const date = params.get("date") ?? "";
      if (!Number.isSafeInteger(appointmentId) || appointmentId <= 0) return;
      handledNotificationAppointment.current = true;
      setNotificationAppointmentId(appointmentId);
      if (/^\d{4}-\d{2}-\d{2}$/.test(date) && formatDate(new Date(`${date}T00:00:00`)) === date) {
        setWeekStart(startOfWeek(new Date(`${date}T00:00:00`)));
        setViewMode("week");
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (notificationAppointmentId === null) return;
    const appointment = appointments.find((item) => item.id === notificationAppointmentId);
    if (!appointment) return;
    const timer = window.setTimeout(() => {
      setDetailTarget(appointment);
      setNotificationAppointmentId(null);
      const url = new URL(window.location.href);
      url.searchParams.delete("appointmentId");
      url.searchParams.delete("date");
      window.history.replaceState({}, "", `${url.pathname}${url.search}${url.hash}`);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [appointments, notificationAppointmentId]);

  function openCreateModal(date?: Date, time?: string) {
    const nextDate = date || new Date();
    const safeDate = formatDate(nextDate);

    setFollowUpTarget(null);
    setForm({
      patientId: "",
      dentistId: "",
      chairId: "Fauteuil 1",
      date: safeDate >= minDate ? safeDate : minDate,
      time: time || "09:00",
      durationMinutes: "30",
      type: "",
      notes: "",
    });
    setPractitionerQuery("");
    setAppointmentTypeQuery("");

    setModalOpen(true);
  }

  async function handleCreatePatient(event: React.FormEvent) {
    event.preventDefault();
    setPatientSaving(true);
    try {
      const result = await createPatient(newPatient);
      const refreshedPatients = await fetchPatients();
      setPatients(refreshedPatients);
      setForm((current) => ({ ...current, patientId: String(result.data.id) }));
      setNewPatient(EMPTY_PATIENT_FORM);
      setPatientModalOpen(false);
      setError("");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Impossible de créer le patient.");
    } finally {
      setPatientSaving(false);
    }
  }

  function openEditModal(appointment: Appointment) {
    setDetailTarget(null);
    setFollowUpTarget(null);
    setEditTarget(appointment);
    const selectedPractitioner = practitioners.find((practitioner) => practitioner.id === appointment.dentistId);
    setForm({
      patientId: String(appointment.patientId),
      dentistId: String(appointment.dentistId),
      chairId: appointment.chairId,
      date: appointment.date >= minDate ? appointment.date : minDate,
      time: appointment.time,
      durationMinutes: String(appointment.durationMinutes),
      type: appointment.type,
      notes: appointment.notes ?? "",
    });
    setPractitionerQuery(selectedPractitioner?.name ?? appointment.dentistName);
    setAppointmentTypeQuery(appointment.type);
    setModalOpen(true);
  }

  async function handleCreate(event: React.FormEvent) {
    event.preventDefault();

    try {
      setError("");
      if (!form.patientId) {
        setError("Veuillez sélectionner un patient.");
        return;
      }
      if (!form.dentistId) {
        setError("Veuillez sélectionner un praticien dans la liste.");
        return;
      }
      if (!(APPOINTMENT_TYPES as readonly string[]).includes(form.type)) {
        setError("Veuillez sélectionner un type de rendez-vous dans la liste.");
        return;
      }
      if (editTarget) {
        await updateAppointment(editTarget.id, form);
      } else {
        await createAppointment(form);
      }
      setModalOpen(false);
      setEditTarget(null);
      setFollowUpTarget(null);
      await loadData();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : editTarget
            ? "Impossible de modifier le rendez-vous."
            : "Impossible de créer le rendez-vous.",
      );
    }
  }

  async function changeStatus(appointment: Appointment, status: AppointmentStatus) {
    try {
      await updateAppointmentStatus(appointment.id, status);
      await loadData();
      return true;
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Impossible de modifier le statut.",
      );
      return false;
    }
  }

  async function changeDetailStatus(status: AppointmentStatus) {
    if (!detailTarget) return;

    const appointment = detailTarget;
    const shouldScheduleFollowUp = status === "COMPLETED" && appointment.status !== "COMPLETED";
    const updated = await changeStatus(appointment, status);
    if (!updated) return;
    setDetailTarget(null);
    if (shouldScheduleFollowUp) openFollowUpModal(appointment);
  }

  function openFollowUpModal(appointment: Appointment) {
    const baseDate = appointment.date >= minDate
      ? new Date(`${appointment.date}T00:00:00`)
      : new Date();
    const nextDate = formatDate(addDays(baseDate, 1));
    const nextType = (APPOINTMENT_TYPES as readonly string[]).includes(appointment.type)
      ? appointment.type
      : "Contrôle";

    setDetailTarget(null);
    setEditTarget(null);
    setFollowUpTarget(appointment);
    setForm({
      patientId: String(appointment.patientId),
      dentistId: String(appointment.dentistId),
      chairId: appointment.chairId,
      date: nextDate,
      time: appointment.time,
      durationMinutes: String(appointment.durationMinutes),
      type: nextType,
      notes: "",
    });
    setPractitionerQuery(appointment.dentistName);
    setAppointmentTypeQuery(nextType);
    setModalOpen(true);
  }

  function openRescheduleModal(appointment: Appointment) {
    setDetailTarget(null);
    setRescheduleTarget(appointment);
    setRescheduleForm({
      date: appointment.date >= minDate ? appointment.date : minDate,
      time: appointment.time,
    });
  }

  async function handleReschedule(event: React.FormEvent) {
    event.preventDefault();
    if (!rescheduleTarget) return;

    try {
      setError("");
      await rescheduleAppointment(
        rescheduleTarget.id,
        rescheduleForm.date,
        rescheduleForm.time,
      );
      setRescheduleTarget(null);
      await loadData();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Impossible de reporter le rendez-vous.",
      );
    }

  }

  async function openHistory(appointment: Appointment) {
    try {
      setError("");
      setHistoryTarget(appointment);
      setHistoryLoading(true);
      setHistory(await fetchRescheduleHistory(appointment.id));
    } catch (err) {
      setHistoryTarget(null);
      setError(
        err instanceof Error
          ? err.message
          : "Impossible de charger l'historique des reports.",
      );
    } finally {
      setHistoryLoading(false);
    }
  }

  function appointmentsFor(date: Date, hour: number) {
    const dateString = formatDate(date);

    return filteredAppointments.filter((appointment) => {
      const appointmentHour = Number(appointment.time.slice(0, 2));
      return appointment.date === dateString && appointmentHour === hour;
    });
  }

  function movePeriod(direction: number) {
    if (viewMode === "month") {
      setWeekStart(new Date(weekStart.getFullYear(), weekStart.getMonth() + direction, 1));
      return;
    }

    setWeekStart(addDays(weekStart, viewMode === "day" ? direction : direction * 7));
  }

  return (
    <div className="min-h-screen bg-[#f4f7fb] p-5 text-slate-800">
      <div className="mx-auto max-w-[1600px]">
        <header className="mb-6 flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <h1 className="text-[2rem] font-semibold tracking-tight text-[#1f2a37]">
              Agenda
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              {t("agenda.week")} des praticiens, fauteuils et rendez-vous en attente.
            </p>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => openCreateModal()}
              className="inline-flex items-center gap-2 rounded-xl bg-[#6b5ce7] px-4 py-2.5 text-sm font-semibold text-white shadow-[0_10px_20px_rgba(107,92,231,0.22)] transition hover:brightness-105"
            >
              <Icon name="plus" size={16} />
              {t("agenda.new")}
            </button>
          </div>
        </header>

        <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
          <section className="overflow-hidden rounded-[22px] border border-[#dfe7f2] bg-white shadow-[0_1px_0_rgba(15,23,42,0.03)]">
            <div className="flex flex-col gap-3 border-b border-[#edf1f7] p-4 md:flex-row md:items-center md:justify-between">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => movePeriod(-1)}
                  className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#dfe3ea] bg-white text-slate-500 transition hover:bg-slate-50"
                  aria-label="Semaine précédente"
                >
                  <Icon name="arrowLeft" size={16} />
                </button>

                <button
                  type="button"
                  onClick={() =>
                    setWeekStart(viewMode === "day" ? new Date() : startOfWeek(new Date()))
                  }
                  className="rounded-lg border border-[#dfe3ea] bg-[#f5f7fb] px-3 py-2 text-sm font-medium text-slate-600 transition hover:bg-slate-100"
                >
                  {t("agenda.today")}
                </button>

                <button
                  type="button"
                  onClick={() => movePeriod(1)}
                  className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#dfe3ea] bg-white text-slate-500 transition hover:bg-slate-50"
                  aria-label="Semaine suivante"
                >
                  <Icon name="arrowRight" size={16} />
                </button>
              </div>

              <div className="flex items-center gap-2 rounded-xl bg-[#f3f4f7] p-1">
                {[
                  [t("agenda.day"), "day"],
                  [t("agenda.week"), "week"],
                  [t("agenda.month"), "month"],
                  [t("agenda.list"), "list"],
                ].map(([tab, mode]) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => {
                      if (mode === "day") setWeekStart(new Date());
                      setViewMode(mode as AgendaViewMode);
                    }}
                    className={`rounded-lg px-3 py-2 text-sm font-medium transition ${
                      viewMode === mode
                        ? 'bg-white text-slate-700 shadow-sm'
                        : 'text-slate-500 hover:text-slate-700'
                    }`}
                  >
                    {tab}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 border-b border-[#edf1f7] bg-[#fbfcfe] px-4 py-3">
              <div className="flex items-center gap-3">
                <div className="text-2xl font-semibold text-[#1f2a37]">
                  {formatMonthTitle(weekStart)}
                </div>
              </div>

              <span className="text-xs text-slate-500">
                {filteredAppointments.length} rendez-vous affiché{filteredAppointments.length > 1 ? "s" : ""}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-x-5 gap-y-3 border-b border-[#edf1f7] bg-[#f9fafc] px-4 py-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="mr-1 text-xs font-semibold text-slate-500">Fauteuil :</span>
                <button
                  type="button"
                  onClick={() => setSelectedChair("Tous les fauteuils")}
                  aria-pressed={selectedChair === "Tous les fauteuils"}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    selectedChair === "Tous les fauteuils"
                      ? "bg-[#e9e4ff] text-[#4d3cd2] ring-1 ring-[#d9d0ff]"
                      : "bg-white text-slate-600 ring-1 ring-[#e5eaf2] hover:text-slate-800"
                  }`}
                >
                  {t("agenda.allChairs")}
                </button>
                {chairOptions.map((chair) => (
                  <button
                    key={chair}
                    type="button"
                    onClick={() => setSelectedChair(chair)}
                    aria-pressed={selectedChair === chair}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                      selectedChair === chair
                        ? "bg-[#e9e4ff] text-[#4d3cd2] ring-1 ring-[#d9d0ff]"
                        : "bg-white text-slate-600 ring-1 ring-[#e5eaf2] hover:text-slate-800"
                    }`}
                  >
                    {chair}
                  </button>
                ))}
              </div>
              <label className="flex items-center gap-2 text-xs font-semibold text-slate-500">
                Médecin :
                <select
                  value={selectedDentist}
                  onChange={(event) => setSelectedDentist(event.target.value)}
                  className="min-w-44 rounded-lg border border-[#e5eaf2] bg-white px-3 py-2 text-xs font-medium text-slate-700 outline-none focus:border-accent"
                >
                  <option value="ALL">Tous les médecins</option>
                  {practitioners.map((practitioner) => (
                    <option key={practitioner.id} value={String(practitioner.id)}>{practitioner.name}</option>
                  ))}
                </select>
              </label>
            </div>

            {(viewMode === "week" || viewMode === "day") && (
            <div className="overflow-x-auto">
              <div className="min-w-245">
                <div
                  className={`grid border-b border-[#edf1f7] bg-white ${
                    viewMode === "day"
                      ? "grid-cols-[68px_minmax(0,1fr)]"
                      : "grid-cols-[68px_repeat(7,minmax(120px,1fr))]"
                  }`}
                >
                  <div className="border-r border-[#edf1f7] bg-[#fbfcfe] text-sm text-slate-400" />

                  {activeDates.map((date) => {
                    const isToday = formatDate(date) === todayDate;

                    return (
                      <div
                        key={formatDate(date)}
                        className={`border-r border-[#edf1f7] px-2 py-3 text-center ${
                          isToday ? 'bg-[#f7f5ff]' : 'bg-white'
                        }`}
                      >
                        <div className="text-[11px] font-medium uppercase tracking-[0.08em] text-slate-400">
                          {new Intl.DateTimeFormat('fr-FR', { weekday: 'short' }).format(date)}
                        </div>

                        <div className="mt-1.5 flex items-center justify-center gap-2">
                          <span className={`text-lg font-semibold ${isToday ? "text-[#6b5ce7]" : "text-[#1f2a37]"}`}>
                            {date.getDate()}
                          </span>
                          {isToday && (
                            <span className="rounded-full bg-[#6b5ce7] px-2 py-0.5 text-[9px] font-bold uppercase tracking-wide text-white">
                              {t("agenda.currentDay")}
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {HOURS.map((hour) => (
                  <div
                    key={hour}
                    className={`grid min-h-29.5 border-b border-[#edf1f7] last:border-b-0 ${
                      viewMode === "day"
                        ? "grid-cols-[68px_minmax(0,1fr)]"
                        : "grid-cols-[68px_repeat(7,minmax(120px,1fr))]"
                    }`}
                  >
                    <div className="border-r border-[#edf1f7] bg-[#fbfcfe] px-2 py-3 text-xs font-medium text-slate-400">
                      {String(hour).padStart(2, '0')}:00
                    </div>

                    {activeDates.map((date) => {
                      const items = appointmentsFor(date, hour);

                      return (
                        <div
                          key={`${formatDate(date)}-${hour}`}
                          onClick={() => openCreateModal(date, `${String(hour).padStart(2, '0')}:00`)}
                          className="relative min-h-29.5 border-r border-[#edf1f7] bg-white p-1.5 transition hover:bg-slate-50"
                        >
                          {items.map((appointment) => (
                            <div
                              key={appointment.id}
                              onClick={(event) => {
                                event.stopPropagation();
                                setDetailTarget(appointment);
                              }}
                              role="button"
                              tabIndex={0}
                              onKeyDown={(event) => {
                                if (event.key === "Enter" || event.key === " ") {
                                  setDetailTarget(appointment);
                                }
                              }}
                              className={`mb-1.5 cursor-pointer rounded-xl border p-2 text-[11px] shadow-sm transition hover:brightness-[0.98] ${statusClass(displayStatus(appointment.status))}`}
                              style={statusStyle(displayStatus(appointment.status), appointmentStatusColors)}
                            >
                              <div className="flex items-start justify-between gap-1">
                                <div className="font-semibold leading-tight">
                                  {appointment.time} · {appointment.patientName}
                                </div>
                                <span className="mt-0.5 h-2 w-2 rounded-full bg-current opacity-70" />
                              </div>

                              <div className="mt-1 text-[10px] opacity-80">{appointment.type}</div>

                              <div className="mt-2 flex items-center justify-between gap-2 text-[10px] opacity-80">
                                <span>{appointment.dentistName}</span>
                                <span>{appointment.chairId}</span>
                              </div>

                            </div>
                          ))}
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>
            )}

            {viewMode === "month" && (
              <div className="grid grid-cols-7 border-l border-t border-[#edf1f7]">
                {monthDates.map((date) => {
                  const isCurrentMonth = date.getMonth() === weekStart.getMonth();
                  const isToday = formatDate(date) === todayDate;
                  const dayAppointments = filteredAppointments.filter(
                    (appointment) => appointment.date === formatDate(date),
                  );

                  return (
                    <div
                      key={formatDate(date)}
                      onDoubleClick={() => openCreateModal(date, "09:00")}
                      className={`min-h-37.5 border-b border-r border-[#edf1f7] p-2 ${
                        isToday ? "bg-[#f3efff] ring-2 ring-inset ring-[#6b5ce7]/45" : isCurrentMonth ? "bg-white" : "bg-[#fafbfc]"
                      }`}
                    >
                      <div className="mb-2 flex min-h-6 items-center justify-between gap-1">
                        <span className={`grid h-6 min-w-6 place-items-center rounded-full px-1 text-sm font-semibold ${
                          isToday ? "bg-[#6b5ce7] text-white" : isCurrentMonth ? "text-slate-700" : "text-slate-300"
                        }`}>
                          {date.getDate()}
                        </span>
                        {isToday && (
                          <span className="rounded-full bg-[#6b5ce7]/10 px-2 py-1 text-[9px] font-bold uppercase tracking-wide text-[#5b49d6]">
                            {t("agenda.currentDay")}
                          </span>
                        )}
                      </div>
                      <div className="space-y-1">
                        {dayAppointments.slice(0, 4).map((appointment) => (
                          <button
                            key={appointment.id}
                            type="button"
                            onClick={(event) => {
                              event.stopPropagation();
                              setDetailTarget(appointment);
                            }}
                            className={`block w-full truncate rounded-lg border px-2 py-1.5 text-left text-[11px] font-medium ${statusClass(
                              displayStatus(appointment.status),
                            )}`}
                            style={statusStyle(displayStatus(appointment.status), appointmentStatusColors)}
                          >
                            {appointment.time} · {appointment.patientName || "Patient"}
                          </button>
                        ))}
                        {dayAppointments.length > 4 && (
                          <div className="px-2 text-[11px] font-medium text-slate-400">
                            +{dayAppointments.length - 4} autres
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {viewMode === "list" && (
              <div className="divide-y divide-[#edf1f7]">
                {filteredAppointments.length === 0 ? (
                  <div className="px-6 py-12 text-center text-sm text-slate-500">
                    Aucun rendez-vous pour cette période.
                  </div>
                ) : (
                  filteredAppointments.map((appointment) => (
                    <button
                      key={appointment.id}
                      type="button"
                      onClick={(event) => {
                        event.stopPropagation();
                        setDetailTarget(appointment);
                      }}
                      className="flex w-full flex-col gap-3 px-5 py-4 text-left transition hover:bg-slate-50 md:flex-row md:items-center md:justify-between"
                    >
                      <div className="flex items-center gap-3">
                        <span className="h-3 w-3 rounded-full" style={{ backgroundColor: appointmentStatusColors[displayStatus(appointment.status)] }} />
                        <div>
                          <div className="font-semibold text-slate-800">
                            {appointment.patientName || "Patient"}
                          </div>
                          <div className="mt-1 text-xs text-slate-500">
                            {appointment.type} · {appointment.dentistName} · {appointment.chairId}
                          </div>
                        </div>
                      </div>
                      <div className="text-sm text-slate-600">
                        <span className="font-semibold">{appointment.date}</span>
                        <span className="mx-2">·</span>
                        <span>{appointment.time}</span>
                      </div>
                    </button>
                  ))
                )}
              </div>
            )}
          </section>

          <aside className="space-y-4">
            <section className="rounded-[22px] border border-[#dfe7f2] bg-[#f8f9fc] p-4 shadow-[0_1px_0_rgba(15,23,42,0.03)]">
            <div className="mb-4 flex items-center justify-between gap-3">
              <h2 className="text-[1.15rem] font-semibold text-slate-800">
                Rendez-vous en attente
              </h2>

              <span className="inline-flex h-6 min-w-6 items-center justify-center rounded-full bg-[#f1eefe] px-1.5 text-xs font-semibold text-[#6b5ce7]">
                {pendingAppointments.length}
              </span>
            </div>

            <div className="mb-4 rounded-xl bg-[#f1f5f9] px-3 py-2 text-xs font-medium text-slate-500">
              Confirmation et suivi
            </div>

            <div className="space-y-3">
              {pendingAppointments.length > 0 ? (
                pendingAppointments.map((appointment) => (
                  <div
                    key={appointment.id}
                    className="rounded-2xl border border-[#e6eaf2] bg-white p-3 shadow-sm"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-2 rounded-full bg-[#ede9fe] px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.08em] text-[#6b5ce7]">
                        {STATUS_LABELS[displayStatus(appointment.status)]}
                      </span>

                      <button
                        type="button"
                        onClick={() => openCreateModal(new Date(`${appointment.date}T00:00:00`), appointment.time)}
                        className="text-slate-400 transition hover:text-slate-700"
                        aria-label="Modifier le rendez-vous"
                      >
                        <Icon name="plus" size={16} />
                      </button>
                    </div>

                    <div className="mt-3 flex items-center justify-between gap-3">
                      <div>
                        <div className="text-sm font-semibold text-slate-700">
                          {appointment.patientName}
                        </div>
                        <div className="mt-1 text-xs text-slate-500">
                          {appointment.type} · {appointment.chairId}
                        </div>
                      </div>

                      <div className="text-right">
                        <div className="text-xs font-semibold text-slate-700">
                          {appointment.time}
                        </div>
                        <div className="text-[10px] text-slate-500">
                          {new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short' }).format(new Date(`${appointment.date}T00:00:00`))}
                        </div>
                      </div>
                    </div>
                  </div>
                ))
              ) : (
                <button
                  type="button"
                  onClick={() => openCreateModal()}
                  className="flex w-full items-center justify-center gap-2 rounded-2xl border border-dashed border-[#d8ddec] bg-white px-3 py-4 text-sm font-medium text-slate-600 transition hover:border-[#cdd8ee] hover:bg-slate-50"
                >
                  <Icon name="plus" size={16} />
                  Ajouter un rendez-vous
                </button>
              )}
            </div>

            </section>

            <section className="rounded-[22px] border border-[#dfe7f2] bg-[#f8f9fc] p-4 shadow-[0_1px_0_rgba(15,23,42,0.03)]">
              <div className="mb-4">
                <h2 className="text-[1.15rem] font-semibold text-slate-800">
                  Résumé de la journée
                </h2>
                <p className="mt-1 text-xs text-slate-500">
                  {new Intl.DateTimeFormat("fr-FR", {
                    weekday: "long",
                    day: "numeric",
                    month: "long",
                  }).format(new Date(`${summaryDate}T00:00:00`))}
                </p>
              </div>

              <div className="rounded-2xl border border-[#e6eaf2] bg-white p-3 shadow-sm">
                <div className="space-y-3 text-sm">
                  {statusSummary.map(({ status, label, count }) => (
                    <div
                      key={status}
                      className="flex items-center justify-between text-slate-600"
                    >
                      <span className="inline-flex items-center gap-2">
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{ backgroundColor: appointmentStatusColors[status] }}
                        />
                        {label}
                      </span>
                      <span className="font-semibold text-slate-800">{count}</span>
                    </div>
                  ))}
                </div>
              </div>
            </section>
          </aside>
        </div>

        {loading && (
          <div className="mt-4 text-center text-sm text-slate-500">
            Chargement de l&apos;agenda...
          </div>
        )}

        {error && (
          <div className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {error}
          </div>
        )}

        {detailTarget && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/35 p-4"
            onClick={() => setDetailTarget(null)}
          >
            <div
              className="w-full max-w-2xl overflow-hidden rounded-3xl bg-white shadow-[0_30px_80px_rgba(15,23,42,0.25)]"
              onClick={(event) => event.stopPropagation()}
            >
              <div className="flex items-start justify-between border-b border-[#edf1f7] px-6 py-5">
                <div>
                  <h2 className="text-xl font-semibold text-slate-800">
                    Détail du rendez-vous
                  </h2>
                  <p className="mt-1 text-sm text-slate-500">
                    {detailTarget.appointmentNumber} ·{" "}
                    {new Intl.DateTimeFormat("fr-FR", {
                      dateStyle: "full",
                    }).format(new Date(`${detailTarget.date}T00:00:00`))}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => setDetailTarget(null)}
                  className="text-2xl leading-none text-slate-400 transition hover:text-slate-700"
                  aria-label="Fermer le détail du rendez-vous"
                >
                  ×
                </button>
              </div>

              <div className="space-y-5 px-6 py-6">
                <div className="flex items-center gap-3">
                  <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-[#f0eaff] text-lg font-semibold uppercase text-[#7359d9]">
                    {(detailTarget.patientName || "Patient")
                      .split(" ")
                      .map((part) => part[0])
                      .slice(0, 2)
                      .join("")}
                  </div>

                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-3">
                      <h3 className="text-lg font-semibold text-slate-800">
                        {detailTarget.patientName}
                      </h3>
                      <span
                        className={`rounded-full border px-3 py-1 text-xs font-semibold ${statusClass(
                          displayStatus(detailTarget.status),
                        )}`}
                        style={statusStyle(displayStatus(detailTarget.status), appointmentStatusColors)}
                      >
                        {STATUS_LABELS[displayStatus(detailTarget.status)]}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-500">
                      {detailTarget.appointmentNumber} · Patient #{detailTarget.patientId}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="rounded-2xl bg-[#f8fafc] p-4">
                    <div className="text-xs font-medium text-slate-400">
                      Heure et durée
                    </div>
                    <div className="mt-2 text-sm font-semibold text-slate-700">
                      {detailTarget.time} · {detailTarget.durationMinutes} min
                    </div>
                  </div>

                  <div className="rounded-2xl bg-[#f8fafc] p-4">
                    <div className="text-xs font-medium text-slate-400">
                      Type de rendez-vous
                    </div>
                    <div className="mt-2 text-sm font-semibold text-slate-700">
                      {detailTarget.type}
                    </div>
                  </div>

                  <div className="rounded-2xl bg-[#f8fafc] p-4">
                    <div className="text-xs font-medium text-slate-400">
                      Praticien
                    </div>
                    <div className="mt-2 text-sm font-semibold text-slate-700">
                      {detailTarget.dentistName}
                    </div>
                  </div>

                  <div className="rounded-2xl bg-[#f8fafc] p-4">
                    <div className="text-xs font-medium text-slate-400">
                      Salle / fauteuil
                    </div>
                    <div className="mt-2 text-sm font-semibold text-slate-700">
                      {detailTarget.chairId}
                    </div>
                  </div>
                </div>

                {detailTarget.notes && (
                  <div className="rounded-2xl border border-[#edf1f7] px-4 py-3">
                    <div className="text-xs font-medium text-slate-400">Notes</div>
                    <p className="mt-1 text-sm text-slate-600">{detailTarget.notes}</p>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => openEditModal(detailTarget)}
                  className="text-sm font-semibold text-[#6b5ce7] transition hover:text-[#5141c9]"
                >
                  Modifier les informations du rendez-vous
                </button>
                <button
                  type="button"
                  onClick={() => void openHistory(detailTarget)}
                  className="ml-4 text-sm font-semibold text-slate-500 transition hover:text-slate-700"
                >
                  Voir l&apos;historique des reports
                </button>
              </div>

              <div className="flex flex-wrap justify-end gap-3 border-t border-[#edf1f7] px-6 py-5">
                {STATUS_ACTIONS.map((status) => (
                  <button
                    key={status}
                    type="button"
                    onClick={() => void changeDetailStatus(status)}
                    className="rounded-xl border px-4 py-2.5 text-sm font-semibold transition"
                    style={statusStyle(status, appointmentStatusColors)}
                  >
                    {STATUS_LABELS[status]}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => openRescheduleModal(detailTarget)}
                  className="inline-flex items-center gap-2 rounded-xl border border-[#bfdbfe] bg-[#eff6ff] px-4 py-2.5 text-sm font-semibold text-[#2563eb] transition hover:bg-[#dbeafe]"
                >
                  <Icon name="calendarClock" size={16} />
                  Reporter
                </button>
                <button
                  type="button"
                  onClick={() => openEditModal(detailTarget)}
                  className="inline-flex items-center gap-2 rounded-xl border border-[#c7d2fe] bg-[#eef2ff] px-4 py-2.5 text-sm font-semibold text-[#4f46e5] transition hover:bg-[#e0e7ff]"
                >
                  <Icon name="edit" size={16} />
                  Modifier
                </button>
              </div>
            </div>
          </div>
        )}

        {historyTarget && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/35 p-4">
            <div className="w-full max-w-lg rounded-3xl bg-white p-6 shadow-[0_30px_80px_rgba(15,23,42,0.25)]">
              <div className="mb-5 flex items-start justify-between gap-4">
                <div>
                  <h2 className="text-xl font-semibold text-slate-800">
                    Historique des reports
                  </h2>
                  <p className="mt-1 text-sm text-slate-500">
                    {historyTarget.patientName} · {historyTarget.appointmentNumber}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setHistoryTarget(null)}
                  className="text-2xl text-slate-400 transition hover:text-slate-600"
                  aria-label="Fermer"
                >
                  ×
                </button>
              </div>

              {historyLoading ? (
                <p className="py-6 text-center text-sm text-slate-500">
                  Chargement de l&apos;historique...
                </p>
              ) : history.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[#dfe7f2] bg-[#f8f9fc] px-4 py-6 text-center text-sm text-slate-500">
                  Aucun report enregistré pour ce rendez-vous.
                </div>
              ) : (
                <div className="max-h-80 space-y-3 overflow-y-auto pr-1">
                  {history.map((item) => (
                    <div
                      key={item.id}
                      className="rounded-xl border border-[#e6eaf2] bg-[#f8f9fc] p-3"
                    >
                      <div className="flex items-center justify-between gap-3">
                        <span className="text-xs font-semibold text-slate-700">
                          {item.userName}
                        </span>
                        <span className="text-[10px] text-slate-500">
                          {new Intl.DateTimeFormat("fr-FR", {
                            dateStyle: "medium",
                            timeStyle: "short",
                          }).format(new Date(item.createdAt))}
                        </span>
                      </div>
                      <div className="mt-2 text-sm text-slate-600">
                        <span className="line-through opacity-70">
                          {item.fromDate} à {item.fromTime}
                        </span>
                        <span className="mx-2 font-semibold text-[#6b5ce7]">→</span>
                        <span className="font-semibold text-slate-800">
                          {item.date} à {item.time}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {rescheduleTarget && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/35 p-4">
            <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-[0_30px_80px_rgba(15,23,42,0.25)]">
              <div className="mb-5 flex items-start justify-between gap-4">
                <div>
                  <h2 className="text-xl font-semibold text-slate-800">
                    Reporter le rendez-vous
                  </h2>
                  <p className="mt-1 text-sm text-slate-500">
                    {rescheduleTarget.patientName} · {rescheduleTarget.type}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => setRescheduleTarget(null)}
                  className="text-2xl text-slate-400 transition hover:text-slate-600"
                  aria-label="Fermer"
                >
                  ×
                </button>
              </div>

              <form onSubmit={handleReschedule} className="space-y-4">
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-slate-700">
                    Nouvelle date
                  </label>
                  <input
                    required
                    type="date"
                    min={minDate}
                    value={rescheduleForm.date}
                    onChange={(event) =>
                      setRescheduleForm({
                        ...rescheduleForm,
                        date: event.target.value,
                      })
                    }
                    className="w-full rounded-xl border border-[#dfe7f2] bg-white px-3 py-2.5 text-sm text-slate-700 outline-none transition focus:border-[#b9c9f3]"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-sm font-medium text-slate-700">
                    Nouvelle heure
                  </label>
                  <input
                    required
                    type="time"
                    value={rescheduleForm.time}
                    onChange={(event) =>
                      setRescheduleForm({
                        ...rescheduleForm,
                        time: event.target.value,
                      })
                    }
                    className="w-full rounded-xl border border-[#dfe7f2] bg-white px-3 py-2.5 text-sm text-slate-700 outline-none transition focus:border-[#b9c9f3]"
                  />
                </div>

                <div className="flex justify-end gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setRescheduleTarget(null)}
                    className="rounded-xl border border-[#dfe7f2] bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
                  >
                    Annuler
                  </button>
                  <button
                    type="submit"
                    className="inline-flex items-center gap-2 rounded-xl bg-[#6b5ce7] px-4 py-2.5 text-sm font-semibold text-white transition hover:brightness-105"
                  >
                    <Icon name="calendarClock" size={16} />
                    Confirmer le report
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {patientModalOpen && (
          <div className="fixed inset-0 z-60 flex items-center justify-center bg-slate-950/35 p-4">
            <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-[0_30px_80px_rgba(15,23,42,0.25)]">
              <div className="mb-5 flex items-start justify-between gap-4">
                <div>
                  <h2 className="text-xl font-semibold text-slate-800">Nouveau patient</h2>
                  <p className="mt-1 text-sm text-slate-500">Créez le dossier avant d’enregistrer le rendez-vous.</p>
                </div>
                <button type="button" onClick={() => setPatientModalOpen(false)} className="text-2xl text-slate-400 hover:text-slate-600" aria-label="Fermer">×</button>
              </div>
              <form onSubmit={handleCreatePatient} className="space-y-4">
                <div className="grid grid-cols-2 gap-3">
                  <label className="text-sm font-medium text-slate-700">Prénom
                    <input required value={newPatient.firstName} onChange={(event) => setNewPatient({ ...newPatient, firstName: event.target.value })} className="mt-1 w-full rounded-xl border border-[#dfe7f2] px-3 py-2.5 text-sm outline-none focus:border-[#b9c9f3]" />
                  </label>
                  <label className="text-sm font-medium text-slate-700">Nom
                    <input required value={newPatient.lastName} onChange={(event) => setNewPatient({ ...newPatient, lastName: event.target.value })} className="mt-1 w-full rounded-xl border border-[#dfe7f2] px-3 py-2.5 text-sm outline-none focus:border-[#b9c9f3]" />
                  </label>
                </div>
                <label className="block text-sm font-medium text-slate-700">Téléphone
                  <input required value={newPatient.phone} onChange={(event) => setNewPatient({ ...newPatient, phone: event.target.value })} className="mt-1 w-full rounded-xl border border-[#dfe7f2] px-3 py-2.5 text-sm outline-none focus:border-[#b9c9f3]" />
                </label>
                <label className="block text-sm font-medium text-slate-700">Date de naissance
                  <input type="date" value={newPatient.dateOfBirth} onChange={(event) => setNewPatient({ ...newPatient, dateOfBirth: event.target.value })} className="mt-1 w-full rounded-xl border border-[#dfe7f2] px-3 py-2.5 text-sm outline-none focus:border-[#b9c9f3]" />
                </label>
                <div className="flex justify-end gap-3 pt-2">
                  <button type="button" onClick={() => setPatientModalOpen(false)} className="rounded-xl border border-[#dfe7f2] px-4 py-2.5 text-sm font-medium text-slate-700">Annuler</button>
                  <button type="submit" disabled={patientSaving} className="rounded-xl bg-[#6b5ce7] px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">{patientSaving ? "Création..." : "Créer et sélectionner"}</button>
                </div>
              </form>
            </div>
          </div>
        )}

        {modalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/35 p-4">
            <div className="w-full max-w-xl rounded-3xl bg-white p-6 shadow-[0_30px_80px_rgba(15,23,42,0.25)]">
              <div className="mb-5 flex items-center justify-between">
                <div>
                  <h2 className="text-xl font-semibold text-slate-800">
                    {editTarget
                      ? "Modifier le rendez-vous"
                      : followUpTarget
                        ? "Planifier le prochain rendez-vous"
                        : "Nouveau rendez-vous"}
                  </h2>
                  <p className="mt-1 text-sm text-slate-500">
                    {editTarget
                      ? "Modifier les informations sans créer un historique de report"
                      : followUpTarget
                        ? `Le rendez-vous de ${followUpTarget.patientName} est terminé. Vérifiez la date et les informations du prochain rendez-vous.`
                        : "Ajouter un rendez-vous à l'agenda"}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setModalOpen(false);
                    setEditTarget(null);
                    setFollowUpTarget(null);
                  }}
                  className="text-2xl text-slate-400 transition hover:text-slate-600"
                >
                  ×
                </button>
              </div>

              <form onSubmit={handleCreate} className="space-y-4">
                {followUpTarget ? (
                  <div className="rounded-xl border border-[#dfe7f2] bg-[#f8fafc] px-3 py-2.5">
                    <p className="text-sm font-medium text-slate-500">Patient</p>
                    <p className="mt-1 text-sm font-semibold text-slate-800">{followUpTarget.patientName}</p>
                  </div>
                ) : (
                  <div>
                    <label className="mb-1.5 block text-sm font-medium text-slate-700">
                      Patient <span className="text-rose-500">*</span>
                    </label>

                    <PatientCombobox
                      patients={patients}
                      selectedPatientId={form.patientId}
                      onSelectPatient={(patientId) => setForm({ ...form, patientId })}
                      onNewPatientClick={() => setPatientModalOpen(true)}
                    />
                  </div>
                )}

                <div>
                  <label className="mb-1.5 block text-sm font-medium text-slate-700">
                    Praticien
                  </label>

                  <SearchableInput
                    required
                    value={practitionerQuery}
                    onChange={(value) => {
                      setPractitionerQuery(value);
                      const selected = practitioners.find(
                        (practitioner) => practitioner.name.localeCompare(value, "fr", { sensitivity: "base" }) === 0,
                      );
                      setForm({ ...form, dentistId: selected ? String(selected.id) : "" });
                    }}
                    options={practitioners.map((practitioner) => practitioner.name)}
                    placeholder="Rechercher un praticien..."
                    className="w-full rounded-xl border border-[#dfe7f2] bg-white px-3 py-2.5 text-sm text-slate-700 outline-none transition focus:border-[#b9c9f3]"
                  />
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="mb-1.5 block text-sm font-medium text-slate-700">
                      Date
                    </label>

                    <input
                      required
                      type="date"
                        min={minDate}
                        value={form.date}
                        onChange={(e) => {
                          const nextDate = e.target.value;
                          if (!nextDate || nextDate >= minDate) {
                            setForm({ ...form, date: nextDate });
                          }
                        }}
                        className="w-full rounded-xl border border-[#dfe7f2] bg-white px-3 py-2.5 text-sm text-slate-700 outline-none transition focus:border-[#b9c9f3]"
                      />
                  </div>

                  <div>
                    <label className="mb-1.5 block text-sm font-medium text-slate-700">
                      Heure
                    </label>

                    <input
                      required
                      type="time"
                      value={form.time}
                      onChange={(e) => setForm({ ...form, time: e.target.value })}
                      className="w-full rounded-xl border border-[#dfe7f2] bg-white px-3 py-2.5 text-sm text-slate-700 outline-none transition focus:border-[#b9c9f3]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="mb-1.5 block text-sm font-medium text-slate-700">
                      Fauteuil
                    </label>

                    <select
                      required
                      value={form.chairId}
                      onChange={(e) => setForm({ ...form, chairId: e.target.value })}
                      className="w-full rounded-xl border border-[#dfe7f2] bg-white px-3 py-2.5 text-sm text-slate-700 outline-none transition focus:border-[#b9c9f3]"
                    >
                      <option>Fauteuil 1</option>
                      <option>Fauteuil 2</option>
                      <option>Fauteuil 3</option>
                    </select>
                  </div>

                  <div>
                    <label className="mb-1.5 block text-sm font-medium text-slate-700">
                      Durée
                    </label>

                    <select
                      required
                      value={form.durationMinutes}
                      onChange={(e) => setForm({ ...form, durationMinutes: e.target.value })}
                      className="w-full rounded-xl border border-[#dfe7f2] bg-white px-3 py-2.5 text-sm text-slate-700 outline-none transition focus:border-[#b9c9f3]"
                    >
                      <option value="15">15 min</option>
                      <option value="30">30 min</option>
                      <option value="45">45 min</option>
                      <option value="60">1 heure</option>
                      <option value="90">1h30</option>
                      <option value="120">2 heures</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="mb-1.5 block text-sm font-medium text-slate-700">
                    Type de rendez-vous
                  </label>

                  <SearchableInput
                    required
                    value={appointmentTypeQuery}
                    onChange={(value) => {
                      setAppointmentTypeQuery(value);
                      setForm({
                        ...form,
                        type: (APPOINTMENT_TYPES as readonly string[]).includes(value) ? value : "",
                      });
                    }}
                    options={[...APPOINTMENT_TYPES]}
                    placeholder="Rechercher un type de rendez-vous..."
                    className="w-full rounded-xl border border-[#dfe7f2] bg-white px-3 py-2.5 text-sm text-slate-700 outline-none transition focus:border-[#b9c9f3]"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-sm font-medium text-slate-700">
                    Notes
                  </label>

                  <textarea
                    value={form.notes}
                    onChange={(e) => setForm({ ...form, notes: e.target.value })}
                    rows={3}
                    className="w-full rounded-xl border border-[#dfe7f2] bg-white px-3 py-2.5 text-sm text-slate-700 outline-none transition focus:border-[#b9c9f3]"
                    placeholder="Informations complémentaires..."
                  />
                </div>

                <div className="flex justify-end gap-3 pt-2">
                  {followUpTarget && error && (
                    <p role="alert" className="me-auto self-center text-sm text-red-700">{error}</p>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setModalOpen(false);
                      setEditTarget(null);
                      setFollowUpTarget(null);
                    }}
                    className="rounded-xl border border-[#dfe7f2] bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
                  >
                    Annuler
                  </button>

                  <button
                    type="submit"
                    className="rounded-xl bg-[#6b5ce7] px-4 py-2.5 text-sm font-semibold text-white transition hover:brightness-105"
                  >
                    {editTarget
                      ? "Enregistrer les modifications"
                      : followUpTarget
                        ? "Planifier le prochain rendez-vous"
                        : "Créer le rendez-vous"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}