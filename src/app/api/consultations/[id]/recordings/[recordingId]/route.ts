import { NextResponse } from "next/server";
import { HttpError, withAuth } from "@/server/http";
import { getPool } from "@/server/db";
import { readMedicalDocument } from "@/server/modules/patients/medical-documents";
import { ensureConsultationRecordingsTable } from "@/server/modules/consultations/recordings";
import { clinicContentDisposition, getTenantClinicName } from "@/server/modules/tenants/clinic-name";

type Params = { id: string; recordingId: string };

function parseId(value: string) {
  const id = Number(value);
  if (!Number.isSafeInteger(id) || id < 1) throw new HttpError(400, "Identifiant d’enregistrement invalide.");
  return id;
}

export const GET = withAuth<Params>(async (request, session, { id: rawConsultationId, recordingId: rawRecordingId }) => {
  const consultationId = parseId(rawConsultationId);
  const recordingId = parseId(rawRecordingId);
  await ensureConsultationRecordingsTable();
  const rows = await getPool().query(
    `SELECT r.storage_key AS storageKey, r.mime_type AS mimeType, r.size_bytes AS sizeBytes
       FROM consultation_recordings r
       INNER JOIN patient_consultations c ON c.id = r.consultation_id AND c.tenant_id = r.tenant_id
      WHERE r.id = ? AND r.consultation_id = ? AND r.tenant_id = ?
      LIMIT 1`,
    [recordingId, consultationId, session.tenantId],
  );
  const recording = rows[0] as { storageKey: string; mimeType: string; sizeBytes: number } | undefined;
  if (!recording) throw new HttpError(404, "Enregistrement introuvable.");

  const contents = await readMedicalDocument(recording.storageKey);
  const range = request.headers.get("range");
  const contentDisposition = clinicContentDisposition("inline", "consultation-audio", await getTenantClinicName(session.tenantId));
  const headers: Record<string, string> = {
    "Content-Type": recording.mimeType,
    "Accept-Ranges": "bytes",
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
  };

  if (range) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
    if (match) {
      const first = match[1] ? Number(match[1]) : 0;
      const last = match[2] ? Number(match[2]) : recording.sizeBytes - 1;
      if (Number.isSafeInteger(first) && Number.isSafeInteger(last) && first >= 0 && first <= last && first < recording.sizeBytes) {
        const end = Math.min(last, recording.sizeBytes - 1);
        headers["Content-Range"] = `bytes ${first}-${end}/${recording.sizeBytes}`;
        headers["Content-Length"] = String(end - first + 1);
        headers["Content-Disposition"] = contentDisposition;
        return new NextResponse(contents.subarray(first, end + 1), { status: 206, headers });
      }
    }
  }

  headers["Content-Length"] = String(recording.sizeBytes);
  headers["Content-Disposition"] = contentDisposition;
  return new NextResponse(new Uint8Array(contents), {
    headers,
  });
});
