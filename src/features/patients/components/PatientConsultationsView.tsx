"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { SearchableInput } from "@/components/ui/SearchableInput";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Icon } from "@/components/ui/Icon";
import { formatDate } from "@/lib/format";
import type { PatientDetail } from "../types";

type Consultation = {
  id: number;
  consultationNumber: string;
  consultationDate: string;
  consultationTime: string | null;
  consultationType: string;
  source: "appointment" | "clinical";
  treatmentId: number | null;
  linkedTreatment: string | null;
  treatmentStatus: string | null;
  diagnosis: string | null;
  anamnesis: string | null;
  treatment: string | null;
  recommendations: string | null;
  nextAppointmentDate: string | null;
  status: string;
  practitioner: string;
  recordings: Array<{ id: number; mimeType: string; sizeBytes: number; durationMs: number; createdAt: string }>;
};

type Document = { id: number; category: string; fileName: string; mimeType: string; fileSize: number; uploadedAt: string };
type PatientDocument = Document & { consultationId: number | null };
type Practitioner = { id: number; name: string };
type Treatment = { id: number; treatment: string; phase: string; teeth: string | null; status: string };

export function PatientConsultationsView({ patient }: { patient: PatientDetail }) {
  const [consultations, setConsultations] = useState<Consultation[]>([]);
  const [documents, setDocuments] = useState<PatientDocument[]>([]);
  const [documentCategories, setDocumentCategories] = useState<string[]>([]);
  const [documentCategory, setDocumentCategory] = useState("");
  const [addingDocumentCategory, setAddingDocumentCategory] = useState(false);
  const [newDocumentCategory, setNewDocumentCategory] = useState("");
  const [documentFile, setDocumentFile] = useState<File | null>(null);
  const [documentSaving, setDocumentSaving] = useState(false);
  const documentInputRef = useRef<HTMLInputElement>(null);
  const [practitioners, setPractitioners] = useState<Practitioner[]>([]);
  const [treatments, setTreatments] = useState<Treatment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [clinicalOpen, setClinicalOpen] = useState(false);
  const [clinicalSaving, setClinicalSaving] = useState(false);
  const [nextOpen, setNextOpen] = useState(false);
  const [nextSaving, setNextSaving] = useState(false);
  const [clinical, setClinical] = useState({
    date: new Date().toISOString().slice(0, 10),
    treatmentId: "",
    reason: "",
    diagnosis: "",
    anamnesis: "",
    treatment: "",
    recommendations: "",
    nextAppointmentDate: "",
  });
  const [nextAppointment, setNextAppointment] = useState({
    date: new Date().toISOString().slice(0, 10),
    time: "09:00",
    dentistId: "",
    durationMinutes: "30",
    type: "Consultation",
  });
  const [consent, setConsent] = useState(false);
  const [recording, setRecording] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [selectedConsultationId, setSelectedConsultationId] = useState<number | null>(null);
  const [documentConsultationId, setDocumentConsultationId] = useState("");
  const [audioBlob, setAudioBlob] = useState<Blob | null>(null);
  const [audioUrl, setAudioUrl] = useState("");
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const elapsedRef = useRef(0);
  function formatFileSize(bytes: number) {
    return bytes < 1024 * 1024
      ? `${Math.max(1, Math.round(bytes / 1024))} Ko`
      : `${(bytes / (1024 * 1024)).toFixed(1)} Mo`;
  }
  const selectedConsultation = consultations.find((item) =>
    item.source === "clinical" && item.id === selectedConsultationId,
  );

  useEffect(() => {
    Promise.all([
      fetch(`/api/consultations?patientId=${patient.id}`, { cache: "no-store" }).then((r) => r.json()),
      fetch(`/api/patients/${patient.id}/documents`, { cache: "no-store" }).then((r) => r.json()),
      fetch("/api/practitioners", { cache: "no-store" }).then((r) => r.json()),
      fetch("/api/document-categories", { cache: "no-store" }).then((r) => r.json()),
      fetch(`/api/patients/${patient.id}/treatments`, { cache: "no-store" }).then((r) => r.json()),
    ]).then(([consultationsBody, documentsBody, practitionersBody, categoriesBody, treatmentsBody]) => {
      setConsultations(consultationsBody.data ?? []);
      setDocuments(documentsBody.data ?? []);
      setPractitioners(practitionersBody.data ?? []);
      setDocumentCategories(categoriesBody.data ?? []);
      setTreatments(treatmentsBody.data ?? []);
    }).catch((reason) => setError(reason instanceof Error ? reason.message : "Chargement impossible."))
      .finally(() => setLoading(false));
  }, [patient.id]);

  async function saveClinical(event: FormEvent) {
    event.preventDefault();
    setClinicalSaving(true);
    setError("");
    try {
      const response = await fetch("/api/consultations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          patientId: patient.id,
          ...clinical,
          treatmentId: clinical.treatmentId ? Number(clinical.treatmentId) : null,
        }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error ?? "Enregistrement impossible.");
      const createdConsultation = body.data as { id: number };
      setSelectedConsultationId(createdConsultation.id);
      setDocumentConsultationId(String(createdConsultation.id));
      if (clinical.treatmentId) {
        const treatmentId = Number(clinical.treatmentId);
        setTreatments((current) => current.map((item) =>
          item.id === treatmentId && item.status === "À faire" ? { ...item, status: "En cours" } : item,
        ));
      }
      setClinicalOpen(false);
      setSuccess("Consultation enregistrée.");
      const refresh = await fetch(`/api/consultations?patientId=${patient.id}`, { cache: "no-store" });
      setConsultations((await refresh.json()).data ?? []);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Enregistrement impossible.");
    } finally {
      setClinicalSaving(false);
    }
  }

  async function addDocumentCategory() {
    const name = newDocumentCategory.trim().replace(/\s+/g, " ");
    if (!name) {
      setError("Saisissez le nom de la nouvelle catégorie.");
      return;
    }
    setDocumentSaving(true);
    setError("");
    try {
      const response = await fetch("/api/document-categories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error ?? "Ajout de la catégorie impossible.");
      const refreshed = await fetch("/api/document-categories", { cache: "no-store" });
      const refreshedBody = await refreshed.json().catch(() => ({ data: [] })) as { data: string[] };
      setDocumentCategories(refreshedBody.data ?? []);
      setDocumentCategory(name);
      setNewDocumentCategory("");
      setAddingDocumentCategory(false);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Ajout de la catégorie impossible.");
    } finally {
      setDocumentSaving(false);
    }
  }

  async function uploadDocument(event: FormEvent) {
    event.preventDefault();
    if (!documentFile) {
      setError("Sélectionnez un document avant l’ajout.");
      return;
    }
    if (!documentCategory) {
      setError("Sélectionnez une catégorie.");
      return;
    }
    setDocumentSaving(true);
    setError("");
    try {
      const formData = new FormData();
      formData.set("file", documentFile);
      formData.set("category", documentCategory);
      if (documentConsultationId) formData.set("consultationId", documentConsultationId);
      const response = await fetch(`/api/patients/${patient.id}/documents`, { method: "POST", body: formData });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error ?? "Ajout du document impossible.");
      setDocuments((current) => [body.data as PatientDocument, ...current]);
      setDocumentFile(null);
      setDocumentCategory("");
      if (documentInputRef.current) documentInputRef.current.value = "";
      setSuccess("Document médical ajouté.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Ajout du document impossible.");
    } finally {
      setDocumentSaving(false);
    }
  }

  async function reserveNext(event: FormEvent) {
    event.preventDefault();
    setNextSaving(true);
    setError("");
    try {
      const response = await fetch("/api/appointments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          patientId: patient.id,
          dentistId: Number(nextAppointment.dentistId),
          chairId: "Fauteuil 1",
          date: nextAppointment.date,
          time: nextAppointment.time,
          durationMinutes: Number(nextAppointment.durationMinutes),
          type: nextAppointment.type,
          status: "PENDING",
        }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error ?? "Réservation impossible.");
      setNextOpen(false);
      setSuccess("Prochaine consultation réservée.");
      const refresh = await fetch(`/api/consultations?patientId=${patient.id}`, { cache: "no-store" });
      setConsultations((await refresh.json()).data ?? []);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Réservation impossible.");
    } finally {
      setNextSaving(false);
    }
  }

  async function startRecording() {
    if (!consent || !window.isSecureContext) return;
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true }).catch(() => null);
    if (!stream) {
      setError("Impossible d’accéder au microphone.");
      return;
    }
    streamRef.current = stream;
    const recorder = new MediaRecorder(stream);
    recorderRef.current = recorder;
    chunksRef.current = [];
    elapsedRef.current = Date.now();
    recorder.ondataavailable = (event) => { if (event.data.size) chunksRef.current.push(event.data); };
    recorder.onstop = () => {
      stream.getTracks().forEach((track) => track.stop());
      const blob = new Blob(chunksRef.current, { type: recorder.mimeType || "audio/webm" });
      setAudioBlob(blob);
      setAudioUrl(URL.createObjectURL(blob));
      setRecording(false);
    };
    recorder.start();
    setRecording(true);
  }

  function stopRecording() {
    recorderRef.current?.stop();
  }

  async function saveRecording() {
    if (!audioBlob) return;
    if (!selectedConsultationId) {
      setError("Sélectionnez une consultation avant d’enregistrer l’audio.");
      return;
    }
    setUploading(true);
    setError("");
    try {
      const durationMs = Math.max(1000, Date.now() - elapsedRef.current);
      const mimeType = audioBlob.type.split(";")[0];
      const formData = new FormData();
      formData.set("file", new File([audioBlob], "consultation-audio", { type: mimeType }));
      formData.set("durationMs", String(durationMs));
      formData.set("consent", "true");
      const response = await fetch(`/api/consultations/${selectedConsultationId}/recordings`, { method: "POST", body: formData });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error ?? "Enregistrement audio impossible.");
      setAudioBlob(null);
      if (audioUrl) URL.revokeObjectURL(audioUrl);
      setAudioUrl("");
      setConsent(false);
      setSuccess("Enregistrement audio ajouté à la consultation.");
      const refresh = await fetch(`/api/consultations?patientId=${patient.id}`, { cache: "no-store" });
      setConsultations((await refresh.json()).data ?? []);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Enregistrement audio impossible.");
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link href={`/patients/${patient.id}`} className="mb-2 inline-flex items-center gap-1 text-xs font-semibold text-accent">
            ← Retour au dossier patient
          </Link>
          <h1 className="text-2xl font-bold text-ink">Historique des consultations</h1>
          <p className="mt-1 text-sm text-slate-500">{patient.firstName} {patient.lastName} · {patient.patientNumber}</p>
        </div>
        <div className="flex gap-2">
          <Button onClick={() => setNextOpen(true)}><Icon name="calendar" size={14} /> Réserver une consultation</Button>
          <Button variant="primary" onClick={() => setClinicalOpen(true)}><Icon name="plus" size={14} /> Nouvelle consultation</Button>
        </div>
      </header>

      {error && <p role="alert" className="rounded-lg bg-rose-50 px-4 py-3 text-sm text-rose-600">{error}</p>}
      {success && <p role="status" className="rounded-lg bg-emerald-50 px-4 py-3 text-sm text-emerald-700">{success}</p>}

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.7fr)_minmax(280px,0.8fr)]">
        <Card>
          <h2 className="font-bold text-ink">Historique des consultations</h2>
          {loading ? <p className="py-8 text-center text-sm text-slate-400">Chargement…</p> : consultations.length === 0 ? (
            <p className="mt-4 rounded-lg bg-slate-50 px-4 py-8 text-center text-sm text-slate-500">Aucune consultation enregistrée.</p>
          ) : (
            <div className="mt-4 space-y-3">
              {consultations.map((item) => (
                <article key={`${item.source}-${item.id}`} className={`rounded-xl border p-4 ${selectedConsultationId === item.id ? "border-accent bg-accent/5" : "border-line bg-white"}`}>
                  <button
                    type="button"
                    className="w-full text-left"
                    onClick={() => {
                      const consultationId = item.source === "clinical" ? item.id : null;
                      setSelectedConsultationId(consultationId);
                      setDocumentConsultationId(consultationId ? String(consultationId) : "");
                    }}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <strong className="text-sm text-ink">{item.consultationType}</strong>
                      <span className="text-xs text-slate-400">{formatDate(item.consultationDate)}{item.consultationTime ? ` · ${item.consultationTime}` : ""}</span>
                    </div>
                    <p className="mt-2 text-xs text-slate-500">Praticien : {item.practitioner} · {item.consultationNumber}</p>
                    {item.source === "clinical" && (
                      <p className="mt-1 text-[11px] font-semibold text-accent">
                        {selectedConsultationId === item.id ? "Sélectionnée pour audio et documents" : "Sélectionner pour audio et documents"}
                      </p>
                    )}
                  </button>
                  {item.source === "clinical" && (
                    <div className="mt-3 grid gap-2 text-xs text-slate-600 sm:grid-cols-2">
                      {item.linkedTreatment && <p className="sm:col-span-2"><strong>Acte suivi :</strong> {item.linkedTreatment}{item.treatmentStatus ? ` · ${item.treatmentStatus}` : ""}</p>}
                      {item.diagnosis && <p><strong>Diagnostic :</strong> {item.diagnosis}</p>}
                      {item.anamnesis && <p><strong>Anamnèse :</strong> {item.anamnesis}</p>}
                      {item.treatment && <p><strong>Traitement :</strong> {item.treatment}</p>}
                      {item.recommendations && <p><strong>Recommandations :</strong> {item.recommendations}</p>}
                      {item.nextAppointmentDate && <p><strong>Prochain rendez-vous :</strong> {formatDate(item.nextAppointmentDate)}</p>}
                      <div className="sm:col-span-2">
                        <p className="font-semibold">Documents liés à cette consultation</p>
                        {documents.filter((document) => document.consultationId === item.id).length === 0 ? (
                          <p className="mt-1 text-slate-400">Aucun document associé.</p>
                        ) : (
                          <ul className="mt-1 space-y-1">
                            {documents.filter((document) => document.consultationId === item.id).map((document) => (
                              <li key={document.id}>
                                <a href={`/api/patients/${patient.id}/documents/${document.id}`} target="_blank" rel="noopener noreferrer" className="text-accent hover:underline">
                                  {document.category} · {document.fileName}
                                </a>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                      {item.recordings.map((audio) => (
                        <div key={audio.id} className="sm:col-span-2">
                          <audio controls preload="none" className="w-full" src={`/api/consultations/${item.id}/recordings/${audio.id}`} />
                          <p className="mt-1 text-[10px] text-slate-400">{formatFileSize(audio.sizeBytes)} · {formatDate(audio.createdAt.slice(0, 10))}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </article>
              ))}
            </div>
          )}
        </Card>

        <aside className="space-y-4">
          <Card>
            <h2 className="font-bold text-ink">Enregistrement de consultation</h2>
            <p className="mt-1 text-xs text-slate-500">Sélectionnez une consultation clinique, puis confirmez le consentement.</p>
            {selectedConsultation && <p className="mt-2 rounded-lg bg-accent/5 px-3 py-2 text-xs font-semibold text-accent">{selectedConsultation.consultationNumber} · {selectedConsultation.consultationType}</p>}
            <label className="mt-3 flex items-start gap-2 text-xs text-slate-600">
              <input type="checkbox" checked={consent} disabled={recording || uploading} onChange={(event) => setConsent(event.target.checked)} className="mt-1" />
              Consentement explicite du patient obtenu.
            </label>
            <div className="mt-3 flex flex-wrap gap-2">
              {!recording ? (
                <Button type="button" variant="primary" disabled={!consent || !selectedConsultationId || uploading} onClick={() => void startRecording()}>
                  Démarrer
                </Button>
              ) : (
                <Button type="button" onClick={stopRecording}>Arrêter</Button>
              )}
              {audioUrl && <audio controls src={audioUrl} className="w-full" />}
              {audioBlob && <Button type="button" disabled={uploading} onClick={() => void saveRecording()}>{uploading ? "Envoi…" : "Enregistrer l’audio"}</Button>}
            </div>
          </Card>

          <Card>
            <h2 className="font-bold text-ink">Documents médicaux</h2>
            <p className="mt-1 text-xs text-slate-500">{documents.length} document(s)</p>
            <form onSubmit={uploadDocument} className="mt-3 space-y-3 rounded-lg border border-dashed border-line bg-slate-50/60 p-3">
              <label className="block text-xs font-semibold text-slate-600">
                Consultation associée
                <select
                  value={documentConsultationId}
                  onChange={(event) => setDocumentConsultationId(event.target.value)}
                  className="mt-1 block w-full rounded-lg border border-line bg-white px-3 py-2 text-sm"
                >
                  <option value="">Dossier médical général</option>
                  {consultations.filter((item) => item.source === "clinical").map((item) => (
                    <option key={item.id} value={item.id}>{formatDate(item.consultationDate)} · {item.consultationType} · {item.consultationNumber}</option>
                  ))}
                </select>
              </label>
              <label className="block text-xs font-semibold text-slate-600">
                Choisir un document
                <input
                  ref={documentInputRef}
                  type="file"
                  accept=".pdf,.png,.jpg,.jpeg,.webp,.dcm"
                  required
                  onChange={(event) => setDocumentFile(event.target.files?.[0] ?? null)}
                  className="mt-1 block w-full rounded-lg border border-line bg-white text-xs file:border-0 file:bg-accent/10 file:px-3 file:py-2 file:text-accent"
                />
              </label>
              <div>
                <span className="text-xs font-semibold text-slate-600">Catégorie</span>
                <div className="mt-1 flex gap-2">
                  <div className="min-w-0 flex-1">
                    <SearchableInput
                      required
                      value={documentCategory}
                      onChange={setDocumentCategory}
                      options={documentCategories}
                      allowCustom={false}
                      placeholder="Rechercher une catégorie…"
                      className="h-10 w-full rounded-lg border border-line bg-white px-3 text-sm"
                    />
                  </div>
                  <button type="button" onClick={() => setAddingDocumentCategory((current) => !current)} className="grid h-10 w-10 shrink-0 place-items-center rounded-lg border border-accent/30 bg-accent/10 text-accent" title="Ajouter une catégorie">
                    <Icon name="plus" size={16} />
                  </button>
                </div>
              </div>
              {addingDocumentCategory && (
                <div className="flex items-end gap-2">
                  <label className="min-w-0 flex-1 text-xs font-semibold text-slate-600">
                    Nouvelle catégorie
                    <input value={newDocumentCategory} onChange={(event) => setNewDocumentCategory(event.target.value)} maxLength={120} className="mt-1 h-10 w-full rounded-lg border border-line px-3 text-sm" />
                  </label>
                  <Button type="button" onClick={() => void addDocumentCategory()} disabled={documentSaving} className="h-10 px-3">{documentSaving ? "Ajout…" : "Ajouter"}</Button>
                </div>
              )}
              <Button type="submit" variant="primary" className="w-full" disabled={documentSaving || !documentFile || !documentCategory}>
                {documentSaving ? "Envoi…" : "Ajouter le document"}
              </Button>
            </form>
            <div className="mt-3 space-y-2">
              {documents.map((document) => (
                <a key={document.id} href={`/api/patients/${patient.id}/documents/${document.id}`} target="_blank" rel="noopener noreferrer" className="flex items-center justify-between gap-2 rounded-lg border border-line px-3 py-2 text-xs hover:bg-slate-50">
                  <span className="min-w-0 truncate"><strong className="text-ink">{document.category}</strong><br /><span className="text-slate-400">{document.fileName}{document.consultationId ? ` · ${consultations.find((item) => item.id === document.consultationId)?.consultationNumber ?? "Consultation"}` : " · Dossier général"}</span></span>
                  <Icon name="eye" size={14} />
                </a>
              ))}
            </div>
          </Card>
        </aside>
      </div>

      {clinicalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/35 p-4">
          <form onSubmit={saveClinical} className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl">
            <h2 className="text-lg font-bold text-ink">Nouvelle consultation</h2>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <label className="text-xs font-semibold text-slate-600">Date<input required type="date" value={clinical.date} onChange={(e) => setClinical((v) => ({ ...v, date: e.target.value }))} className="mt-1 block w-full rounded-lg border border-line px-3 py-2 text-sm" /></label>
              <div>
                <label htmlFor="clinical-treatment" className="text-xs font-semibold text-slate-600">Acte suivi</label>
                <select id="clinical-treatment" value={clinical.treatmentId} onChange={(e) => setClinical((v) => ({ ...v, treatmentId: e.target.value }))} className="mt-1 block w-full rounded-lg border border-line bg-white px-3 py-2 text-sm"><option value="">Consultation générale</option>{treatments.map((item) => <option key={item.id} value={item.id}>{item.treatment}{item.teeth ? ` · Dent(s) ${item.teeth}` : ""} · {item.status}</option>)}</select>
                <p className="mt-1 text-[11px] text-slate-400">La liste contient les actes déjà ajoutés au plan de soins du patient.</p>
                {!loading && treatments.length === 0 && <p className="mt-1 text-[11px] text-slate-500">Aucun acte n’est planifié. <Link href={`/patients/${patient.id}`} className="font-semibold text-accent hover:underline">Ajoutez un acte prédéfini au plan de soins</Link>.</p>}
              </div>
              <label className="text-xs font-semibold text-slate-600">Motif<input required value={clinical.reason} onChange={(e) => setClinical((v) => ({ ...v, reason: e.target.value }))} className="mt-1 block w-full rounded-lg border border-line px-3 py-2 text-sm" /></label>
              <label className="text-xs font-semibold text-slate-600 sm:col-span-2">Diagnostic<input value={clinical.diagnosis} onChange={(e) => setClinical((v) => ({ ...v, diagnosis: e.target.value }))} className="mt-1 block w-full rounded-lg border border-line px-3 py-2 text-sm" /></label>
              <label className="text-xs font-semibold text-slate-600">Anamnèse<textarea rows={3} value={clinical.anamnesis} onChange={(e) => setClinical((v) => ({ ...v, anamnesis: e.target.value }))} className="mt-1 block w-full rounded-lg border border-line px-3 py-2 text-sm" /></label>
              <label className="text-xs font-semibold text-slate-600">Traitement<textarea rows={3} value={clinical.treatment} onChange={(e) => setClinical((v) => ({ ...v, treatment: e.target.value }))} className="mt-1 block w-full rounded-lg border border-line px-3 py-2 text-sm" /></label>
              <label className="text-xs font-semibold text-slate-600 sm:col-span-2">Recommandations<textarea rows={3} value={clinical.recommendations} onChange={(e) => setClinical((v) => ({ ...v, recommendations: e.target.value }))} className="mt-1 block w-full rounded-lg border border-line px-3 py-2 text-sm" /></label>
              <label className="text-xs font-semibold text-slate-600">Prochaine consultation<input type="date" value={clinical.nextAppointmentDate} onChange={(e) => setClinical((v) => ({ ...v, nextAppointmentDate: e.target.value }))} className="mt-1 block w-full rounded-lg border border-line px-3 py-2 text-sm" /></label>
            </div>
            <div className="mt-5 flex justify-end gap-2"><Button type="button" onClick={() => setClinicalOpen(false)}>Annuler</Button><Button type="submit" variant="primary" disabled={clinicalSaving}>{clinicalSaving ? "Enregistrement…" : "Enregistrer"}</Button></div>
          </form>
        </div>
      )}

      {nextOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/35 p-4">
          <form onSubmit={reserveNext} className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl">
            <h2 className="text-lg font-bold text-ink">Réserver la prochaine consultation</h2>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <label className="text-xs font-semibold text-slate-600">Date<input required type="date" value={nextAppointment.date} onChange={(e) => setNextAppointment((v) => ({ ...v, date: e.target.value }))} className="mt-1 block w-full rounded-lg border border-line px-3 py-2 text-sm" /></label>
              <label className="text-xs font-semibold text-slate-600">Heure<input required type="time" value={nextAppointment.time} onChange={(e) => setNextAppointment((v) => ({ ...v, time: e.target.value }))} className="mt-1 block w-full rounded-lg border border-line px-3 py-2 text-sm" /></label>
              <label className="text-xs font-semibold text-slate-600 sm:col-span-2">Praticien<select required value={nextAppointment.dentistId} onChange={(e) => setNextAppointment((v) => ({ ...v, dentistId: e.target.value }))} className="mt-1 block w-full rounded-lg border border-line px-3 py-2 text-sm"><option value="">Sélectionner un praticien</option>{practitioners.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
              <label className="text-xs font-semibold text-slate-600">Type<select value={nextAppointment.type} onChange={(e) => setNextAppointment((v) => ({ ...v, type: e.target.value }))} className="mt-1 block w-full rounded-lg border border-line px-3 py-2 text-sm">{["Consultation","Contrôle","Détartrage","Urgence","Extraction","Soins","Prothèse","Autre"].map((type) => <option key={type}>{type}</option>)}</select></label>
              <label className="text-xs font-semibold text-slate-600">Durée<select value={nextAppointment.durationMinutes} onChange={(e) => setNextAppointment((v) => ({ ...v, durationMinutes: e.target.value }))} className="mt-1 block w-full rounded-lg border border-line px-3 py-2 text-sm">{["15","30","45","60","90","120"].map((duration) => <option key={duration} value={duration}>{duration} min</option>)}</select></label>
            </div>
            <div className="mt-5 flex justify-end gap-2"><Button type="button" onClick={() => setNextOpen(false)}>Annuler</Button><Button type="submit" variant="primary" disabled={nextSaving}>{nextSaving ? "Réservation…" : "Réserver"}</Button></div>
          </form>
        </div>
      )}
    </div>
  );
}
