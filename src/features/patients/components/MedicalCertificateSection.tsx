"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { Modal } from "@/components/ui/Modal";
import { formatDate } from "@/lib/format";
import { clinicDownloadFilename } from "@/lib/download-filename";
import { useClinicName } from "@/lib/clinic-name-context";
import {
  createPatientMedicalCertificate,
  fetchPatientMedicalCertificates,
  type PatientMedicalCertificate,
} from "../api";
import type { PatientDetail } from "../types";

type Props = {
  patient: PatientDetail;
  practitionerName: string;
  onSuccess: (message: string) => void;
};

type CertificateForm = {
  certificateNumber: string;
  date: string;
  examinationDate: string;
  practitioner: string;
  registrationNumber: string;
  clinicName: string;
  practitionerAddress: string;
  practitionerPhone: string;
  practitionerEmail: string;
  purpose: string;
  statement: string;
  validFrom: string;
  validUntil: string;
  recommendations: string;
};

const today = () => new Date().toISOString().slice(0, 10);

function initialForm(practitionerName: string): CertificateForm {
  const date = today();
  return {
    certificateNumber: "",
    date,
    examinationDate: date,
    practitioner: practitionerName,
    registrationNumber: "",
    clinicName: "DentaClinic",
    practitionerAddress: "",
    practitionerPhone: "",
    practitionerEmail: "",
    purpose: "Certificat médical général",
    statement: "Je soussigné(e), certifie avoir examiné la personne identifiée ci-dessus et atteste que :\n[Préciser la constatation et la conclusion médicales vérifiées.]",
    validFrom: "",
    validUntil: "",
    recommendations: "",
  };
}

function pdfText(value: string) {
  return value
    .replace(/[œŒ]/g, (character) => character === "Œ" ? "OE" : "oe")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/°/g, "o")
    .replace(/[·•]/g, " | ")
    .replace(/[’‘]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—−]/g, "-")
    .replace(/…/g, "...")
    .replace(/\u00a0/g, " ")
    .replace(/[^\x20-\x7E]/g, "");
}

function escapePdf(value: string) {
  return pdfText(value).replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
}

function wrapText(value: string, maxLength: number) {
  const lines: string[] = [];
  for (const paragraph of value.replace(/\r/g, "").split("\n")) {
    let line = "";
    for (let word of paragraph.split(/\s+/).filter(Boolean)) {
      while (word.length > maxLength) {
        if (line) lines.push(line);
        line = "";
        lines.push(word.slice(0, maxLength));
        word = word.slice(maxLength);
      }
      if (line && line.length + word.length + 1 > maxLength) {
        lines.push(line);
        line = word;
      } else {
        line = line ? `${line} ${word}` : word;
      }
    }
    lines.push(line);
  }
  return lines;
}

function pdfTextAt(x: number, y: number, size: number, value: string, bold = false, color = "0.09 0.17 0.30 rg") {
  return `BT ${color} /${bold ? "F2" : "F1"} ${size} Tf ${x} ${y} Td (${escapePdf(value)}) Tj ET`;
}

type CertificatePdfData = PatientMedicalCertificate;

function buildMedicalCertificatePdf(data: CertificatePdfData) {
  const lines = [
    { text: `Certificat n° : ${data.certificateNumber}`, bold: true },
    { text: `Date du certificat : ${data.date}    Date de l’examen : ${data.examinationDate}` },
    { text: "PRATICIEN", bold: true },
    { text: `Dr ${data.practitioner} · N° d’inscription à l’Ordre : ${data.registrationNumber}` },
    ...wrapText([data.practitionerAddress, data.practitionerPhone].filter(Boolean).join(" · "), 88).map((text) => ({ text })),
    { text: "PERSONNE CONCERNÉE", bold: true },
    { text: `Nom et prénom : ${data.patientName} · N° dossier : ${data.patientNumber}` },
    { text: `Date de naissance : ${data.patientDateOfBirth || "Non renseignée"}` },
    ...wrapText(data.patientAddress || "Adresse non renseignée", 88).map((text) => ({ text })),
    { text: "OBJET DU CERTIFICAT", bold: true },
    ...wrapText(data.purpose, 88).map((text) => ({ text })),
    { text: "DÉCLARATION MÉDICALE", bold: true },
    ...wrapText(data.statement, 88).map((text) => ({ text })),
    ...(data.validFrom || data.validUntil
      ? [{ text: "PÉRIODE / VALIDITÉ", bold: true }, { text: `Du : ${data.validFrom || "—"}    Au : ${data.validUntil || "—"}` }]
      : []),
    ...(data.recommendations
      ? [{ text: "RECOMMANDATIONS / RÉSERVES", bold: true }, ...wrapText(data.recommendations, 88).map((text) => ({ text }))]
      : []),
  ];
  const pageSize = 25;
  const pages = Array.from({ length: Math.ceil(lines.length / pageSize) }, (_, index) =>
    lines.slice(index * pageSize, (index + 1) * pageSize),
  );
  const clinicContact = [data.practitionerAddress, data.practitionerPhone, data.practitionerEmail].filter(Boolean).join(" · ");
  const fontRegularId = 3 + pages.length * 2;
  const fontBoldId = fontRegularId + 1;
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    `<< /Type /Pages /Kids [${pages.map((_, index) => `${3 + (index * 2)} 0 R`).join(" ")}] /Count ${pages.length} >>`,
  ];

  pages.forEach((pageLines, index) => {
    const pageId = 3 + (index * 2);
    const contentId = pageId + 1;
    const content = [
      "0.45 0.35 0.85 rg", "0 760 595 82 re", "f",
      pdfTextAt(36, 812, 18, data.clinicName || "Cabinet médical", true, "1 1 1 rg"),
      pdfTextAt(36, 790, 9, clinicContact, false, "1 1 1 rg"),
      pdfTextAt(36, 733, 15, "CERTIFICAT MEDICAL", true),
      ...pageLines.map((line, lineIndex) =>
        pdfTextAt(line.bold ? 36 : 42, 704 - (lineIndex * 16), line.bold ? 10 : 9, line.text, line.bold),
      ),
      pdfTextAt(36, 25, 8, `Document genere le ${data.date} · Page ${index + 1}/${pages.length}`, false, "0.35 0.38 0.45 rg"),
      ...(index === pages.length - 1
        ? [
          pdfTextAt(36, 244, 10, "SIGNATURE ET CACHET", true),
          "0.88 0.89 0.93 RG", "1 w", "36 112 245 116 re", "S", "314 112 245 116 re", "S",
          pdfTextAt(45, 208, 9, "Signature du medecin"),
          pdfTextAt(323, 208, 9, "Cachet du cabinet"),
          pdfTextAt(36, 82, 7, "Modele a verifier et signer par le medecin avant remise.", false, "0.35 0.38 0.45 rg"),
        ]
        : []),
    ].join("\n");
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 ${fontRegularId} 0 R /F2 ${fontBoldId} 0 R >> >> /Contents ${contentId} 0 R >>`,
      `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    );
  });
  objects.push(
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>",
  );

  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  objects.forEach((object, index) => {
    offsets.push(pdf.length);
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
  });
  const xref = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  offsets.slice(1).forEach((offset) => { pdf += `${String(offset).padStart(10, "0")} 00000 n \n`; });
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return new Blob([pdf], { type: "application/pdf" });
}

function downloadCertificate(data: CertificatePdfData, clinicName: string) {
  const url = URL.createObjectURL(buildMedicalCertificatePdf(data));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = clinicDownloadFilename(`dispense-medicale-${data.patientNumber}-${data.date}.pdf`, clinicName);
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function openCertificate(data: CertificatePdfData) {
  const url = URL.createObjectURL(buildMedicalCertificatePdf(data));
  const tab = window.open(url, "_blank");
  if (!tab) {
    URL.revokeObjectURL(url);
    return false;
  }
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return true;
}

export function MedicalCertificateSection({ patient, practitionerName, onSuccess }: Props) {
  const clinicName = useClinicName();
  const [open, setOpen] = useState(false);
  const [opening, setOpening] = useState(false);
  const [saving, setSaving] = useState(false);
  const [history, setHistory] = useState<PatientMedicalCertificate[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState("");
  const [error, setError] = useState("");
  const [form, setForm] = useState<CertificateForm>(() => initialForm(practitionerName));

  useEffect(() => {
    if (!open) return;
    let active = true;
    fetchPatientMedicalCertificates(patient.id)
      .then(({ data }) => { if (active) setHistory(data); })
      .catch((loadError: unknown) => {
        if (active) setHistoryError(loadError instanceof Error ? loadError.message : "Chargement de l’historique impossible.");
      })
      .finally(() => { if (active) setHistoryLoading(false); });
    return () => { active = false; };
  }, [open, patient.id]);

  function toPdfData(certificate: PatientMedicalCertificate): CertificatePdfData {
    return certificate;
  }

  async function openForm() {
    setOpening(true);
    setError("");
    setHistory([]);
    setHistoryError("");
    setHistoryLoading(true);
    setForm(initialForm(practitionerName));
    try {
      const response = await fetch("/api/clinic-profile", { cache: "no-store" });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error ?? "Chargement des informations du cabinet impossible.");
      const { data } = body as {
        data: { name: string; address: string; city: string; governorate: string; phone: string; email: string };
      };
      const address = [data.address, data.city, data.governorate].filter(Boolean).join(" · ");
      setForm((current) => ({
        ...current,
        clinicName: data.name || "DentaClinic",
        practitionerAddress: address,
        practitionerPhone: data.phone || "",
        practitionerEmail: data.email || "",
      }));
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Chargement des informations du cabinet impossible.");
    } finally {
      setOpening(false);
      setOpen(true);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!form.practitioner.trim() || !form.registrationNumber.trim()) {
      setError("Le nom du praticien et son numéro d’inscription à l’Ordre sont obligatoires.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const { data } = await createPatientMedicalCertificate(patient.id, {
        ...form,
        patientName: `${patient.firstName} ${patient.lastName}`,
        patientNumber: patient.patientNumber,
        patientDateOfBirth: patient.dateOfBirth || "",
        patientAddress: [patient.address, patient.city, patient.governorate].filter(Boolean).join(", "),
      });
      setHistory((current) => [data, ...current]);
      downloadCertificate(toPdfData(data), clinicName);
      onSuccess("La dispense médicale a été enregistrée dans l’historique et téléchargée.");
      setOpen(false);
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Enregistrement de la dispense médicale impossible.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <Button type="button" className="px-3 py-2 text-sm" disabled={opening} onClick={openForm}>
        <Icon name="file" size={14} />{opening ? "Chargement…" : "Dispense médicale"}
      </Button>
      {open && (
        <Modal title="Modèle de dispense médicale" wide onClose={() => setOpen(false)}>
          <form className="space-y-4" onSubmit={submit}>
            <p className="rounded-lg border border-amber-100 bg-amber-50 px-3 py-2 text-xs text-amber-800">
              Le nom, l’adresse, le téléphone et l’e-mail du cabinet sont préremplis depuis ses paramètres et restent modifiables. Modèle de rédaction uniquement : le praticien doit vérifier les informations médicales, compléter le texte, puis signer et cacheter le document avant remise.
            </p>
            {error && <p role="alert" className="text-sm text-rose-600">{error}</p>}
            <section className="rounded-lg border border-line p-3">
              <h3 className="text-sm font-bold text-ink">Historique des dispenses</h3>
              {historyLoading ? <p className="mt-2 text-xs text-slate-500">Chargement de l’historique…</p>
                : historyError ? <p role="alert" className="mt-2 text-xs text-rose-600">{historyError}</p>
                  : history.length === 0 ? <p className="mt-2 text-xs text-slate-500">Aucune dispense enregistrée pour ce patient.</p>
                    : <ul className="mt-2 max-h-40 space-y-2 overflow-y-auto">
                      {history.map((item) => (
                        <li key={item.id} className="flex items-center justify-between gap-3 rounded-md bg-slate-50 px-3 py-2">
                          <div className="min-w-0">
                            <p className="truncate text-xs font-semibold text-ink">{formatDate(item.date)} · {item.certificateNumber}</p>
                            <p className="truncate text-xs text-slate-500">{item.purpose} · {item.practitioner}</p>
                          </div>
                          <div className="flex shrink-0 gap-1">
                            <Button type="button" className="px-2 py-1 text-xs" onClick={() => {
                              if (!openCertificate(toPdfData(item))) {
                                setError("La consultation a été bloquée par le navigateur. Autorisez les fenêtres contextuelles puis réessayez.");
                              }
                            }}>
                              <Icon name="eye" size={13} /> Consulter
                            </Button>
                            <Button type="button" className="px-2 py-1 text-xs" onClick={() => downloadCertificate(toPdfData(item), clinicName)}>
                              <Icon name="download" size={13} /> Télécharger
                            </Button>
                          </div>
                        </li>
                      ))}
                    </ul>}
            </section>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-xs font-semibold text-slate-700">Date du certificat
                <input type="date" className="mt-1 block h-11 w-full rounded-xl border-2 border-slate-200 bg-white px-3 text-sm text-ink shadow-sm outline-none transition hover:border-accent/50 focus:border-accent focus:ring-4 focus:ring-accent/10" value={form.date} onChange={(event) => setForm((current) => ({ ...current, date: event.target.value }))} required />
              </label>
              <label className="text-xs font-semibold text-slate-700">Date de l’examen
                <input type="date" className="mt-1 block h-11 w-full rounded-xl border-2 border-slate-200 bg-white px-3 text-sm text-ink shadow-sm outline-none transition hover:border-accent/50 focus:border-accent focus:ring-4 focus:ring-accent/10" value={form.examinationDate} onChange={(event) => setForm((current) => ({ ...current, examinationDate: event.target.value }))} required />
              </label>
              <label className="text-xs font-semibold text-slate-700">Numéro du certificat
                <input className="mt-1 block h-11 w-full rounded-xl border-2 border-slate-200 bg-white px-3 text-sm text-ink shadow-sm outline-none transition placeholder:text-slate-400 hover:border-accent/50 focus:border-accent focus:ring-4 focus:ring-accent/10" value={form.certificateNumber} onChange={(event) => setForm((current) => ({ ...current, certificateNumber: event.target.value }))} placeholder="Généré si vide" />
              </label>
              <label className="text-xs font-semibold text-slate-700">Nom et prénom du praticien
                <input className="mt-1 block h-11 w-full rounded-xl border-2 border-slate-200 bg-white px-3 text-sm text-ink shadow-sm outline-none transition placeholder:text-slate-400 hover:border-accent/50 focus:border-accent focus:ring-4 focus:ring-accent/10" value={form.practitioner} onChange={(event) => setForm((current) => ({ ...current, practitioner: event.target.value }))} required />
              </label>
              <label className="text-xs font-semibold text-slate-700">N° d’inscription à l’Ordre
                <input className="mt-1 block h-11 w-full rounded-xl border-2 border-slate-200 bg-white px-3 text-sm text-ink shadow-sm outline-none transition placeholder:text-slate-400 hover:border-accent/50 focus:border-accent focus:ring-4 focus:ring-accent/10" value={form.registrationNumber} onChange={(event) => setForm((current) => ({ ...current, registrationNumber: event.target.value }))} required />
              </label>
              <label className="text-xs font-semibold text-slate-700">Nom du cabinet
                <input className="mt-1 block h-11 w-full rounded-xl border-2 border-slate-200 bg-white px-3 text-sm text-ink shadow-sm outline-none transition placeholder:text-slate-400 hover:border-accent/50 focus:border-accent focus:ring-4 focus:ring-accent/10" value={form.clinicName} onChange={(event) => setForm((current) => ({ ...current, clinicName: event.target.value }))} />
              </label>
              <label className="text-xs font-semibold text-slate-700">Adresse du cabinet
                <input className="mt-1 block h-11 w-full rounded-xl border-2 border-slate-200 bg-white px-3 text-sm text-ink shadow-sm outline-none transition placeholder:text-slate-400 hover:border-accent/50 focus:border-accent focus:ring-4 focus:ring-accent/10" value={form.practitionerAddress} onChange={(event) => setForm((current) => ({ ...current, practitionerAddress: event.target.value }))} />
              </label>
              <label className="text-xs font-semibold text-slate-700">Téléphone du cabinet
                <input className="mt-1 block h-11 w-full rounded-xl border-2 border-slate-200 bg-white px-3 text-sm text-ink shadow-sm outline-none transition placeholder:text-slate-400 hover:border-accent/50 focus:border-accent focus:ring-4 focus:ring-accent/10" value={form.practitionerPhone} onChange={(event) => setForm((current) => ({ ...current, practitionerPhone: event.target.value }))} />
              </label>
              <label className="text-xs font-semibold text-slate-700">E-mail du cabinet
                <input type="email" className="mt-1 block h-11 w-full rounded-xl border-2 border-slate-200 bg-white px-3 text-sm text-ink shadow-sm outline-none transition placeholder:text-slate-400 hover:border-accent/50 focus:border-accent focus:ring-4 focus:ring-accent/10" value={form.practitionerEmail} onChange={(event) => setForm((current) => ({ ...current, practitionerEmail: event.target.value }))} />
              </label>
            </div>
            <div className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
              <strong>Patient :</strong> {patient.firstName} {patient.lastName} · {patient.patientNumber} · Né(e) le {patient.dateOfBirth || "à compléter"} · {patient.address || patient.city || "Adresse à compléter"}
            </div>
            <label className="block text-xs font-semibold text-slate-700">Objet du certificat
              <input className="mt-1 block h-11 w-full rounded-xl border-2 border-slate-200 bg-white px-3 text-sm text-ink shadow-sm outline-none transition placeholder:text-slate-400 hover:border-accent/50 focus:border-accent focus:ring-4 focus:ring-accent/10" value={form.purpose} onChange={(event) => setForm((current) => ({ ...current, purpose: event.target.value }))} required maxLength={300} />
            </label>
            <label className="block text-xs font-semibold text-slate-700">Constatation et déclaration médicale
              <textarea className="mt-1 min-h-32 w-full resize-y rounded-xl border-2 border-slate-200 bg-white p-3 text-sm text-ink shadow-sm outline-none transition placeholder:text-slate-400 hover:border-accent/50 focus:border-accent focus:ring-4 focus:ring-accent/10" value={form.statement} onChange={(event) => setForm((current) => ({ ...current, statement: event.target.value }))} required maxLength={8000} />
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-xs font-semibold text-slate-700">Valide à partir du (facultatif)
                <input type="date" className="mt-1 block h-11 w-full rounded-xl border-2 border-slate-200 bg-white px-3 text-sm text-ink shadow-sm outline-none transition hover:border-accent/50 focus:border-accent focus:ring-4 focus:ring-accent/10" value={form.validFrom} onChange={(event) => setForm((current) => ({ ...current, validFrom: event.target.value }))} />
              </label>
              <label className="text-xs font-semibold text-slate-700">Jusqu’au (facultatif)
                <input type="date" className="mt-1 block h-11 w-full rounded-xl border-2 border-slate-200 bg-white px-3 text-sm text-ink shadow-sm outline-none transition hover:border-accent/50 focus:border-accent focus:ring-4 focus:ring-accent/10" value={form.validUntil} onChange={(event) => setForm((current) => ({ ...current, validUntil: event.target.value }))} />
              </label>
            </div>
            <label className="block text-xs font-semibold text-slate-700">Recommandations ou réserves
              <textarea className="mt-1 min-h-20 w-full resize-y rounded-xl border-2 border-slate-200 bg-white p-3 text-sm text-ink shadow-sm outline-none transition placeholder:text-slate-400 hover:border-accent/50 focus:border-accent focus:ring-4 focus:ring-accent/10" value={form.recommendations} onChange={(event) => setForm((current) => ({ ...current, recommendations: event.target.value }))} maxLength={4000} />
            </label>
            <div className="flex justify-end gap-2">
              <Button type="button" onClick={() => setOpen(false)}>Annuler</Button>
              <Button variant="primary" type="submit" disabled={saving}>
                <Icon name="download" size={14} /> {saving ? "Enregistrement…" : "Enregistrer et télécharger"}
              </Button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}
