import { NextResponse } from "next/server";
import { z } from "zod";
import { withAuth, HttpError, WRITE_ROLES } from "@/server/http";
import { getPool } from "@/server/db";

type Params = { id: string };

const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}, "Date invalide.");

const optionalDateSchema = z.union([z.literal(""), dateSchema]).default("");

const medicalCertificateSchema = z.object({
  certificateNumber: z.string().trim().max(80).default(""),
  date: dateSchema,
  examinationDate: dateSchema,
  practitioner: z.string().trim().min(1).max(160),
  registrationNumber: z.string().trim().min(1).max(80),
  clinicName: z.string().trim().max(160).default(""),
  practitionerAddress: z.string().trim().max(255).default(""),
  practitionerPhone: z.string().trim().max(40).default(""),
  practitionerEmail: z.string().trim().max(190).default(""),
  patientName: z.string().trim().min(1).max(240),
  patientNumber: z.string().trim().min(1).max(40),
  patientDateOfBirth: z.string().trim().max(10).default(""),
  patientAddress: z.string().trim().max(255).default(""),
  purpose: z.string().trim().min(1).max(300),
  statement: z.string().trim().min(1).max(8000),
  validFrom: optionalDateSchema,
  validUntil: optionalDateSchema,
  recommendations: z.string().trim().max(4000).default(""),
}).superRefine((data, context) => {
  if (data.validFrom && data.validUntil && data.validUntil < data.validFrom) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["validUntil"],
      message: "La fin de validité doit être postérieure ou égale au début.",
    });
  }
});

function parsePatientId(raw: string) {
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0) throw new HttpError(400, "Identifiant patient invalide.");
  return id;
}

async function ensureTable() {
  await getPool().query(`
    CREATE TABLE IF NOT EXISTS patient_medical_certificates (
      id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
      tenant_id BIGINT UNSIGNED NOT NULL,
      patient_id BIGINT UNSIGNED NOT NULL,
      certificate_number VARCHAR(80) NOT NULL,
      certificate_date DATE NOT NULL,
      examination_date DATE NOT NULL,
      practitioner VARCHAR(160) NOT NULL,
      registration_number VARCHAR(80) NOT NULL,
      clinic_name VARCHAR(160) NOT NULL DEFAULT 'DentaClinic',
      practitioner_address VARCHAR(255) NULL,
      practitioner_phone VARCHAR(40) NULL,
      practitioner_email VARCHAR(190) NULL,
      patient_name VARCHAR(240) NOT NULL,
      patient_number VARCHAR(40) NOT NULL,
      patient_date_of_birth VARCHAR(10) NULL,
      patient_address VARCHAR(255) NULL,
      purpose VARCHAR(300) NOT NULL,
      statement TEXT NOT NULL,
      valid_from DATE NULL,
      valid_until DATE NULL,
      recommendations TEXT NULL,
      created_by BIGINT UNSIGNED NOT NULL,
      created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      INDEX patient_medical_certificates_lookup (tenant_id, patient_id, certificate_date)
    ) ENGINE=InnoDB
  `);
  await getPool().query(
    "ALTER TABLE patient_medical_certificates ADD COLUMN IF NOT EXISTS clinic_name VARCHAR(160) NOT NULL DEFAULT 'DentaClinic'",
  );
  await getPool().query(
    "ALTER TABLE patient_medical_certificates ADD COLUMN IF NOT EXISTS practitioner_email VARCHAR(190) NULL",
  );
}

async function ensurePatientExists(tenantId: number, patientId: number) {
  const rows = await getPool().query(
    "SELECT id FROM patients WHERE id = ? AND tenant_id = ? AND deleted_at IS NULL LIMIT 1",
    [patientId, tenantId],
  );
  if (!rows.length) throw new HttpError(404, "Patient introuvable.");
}

export const GET = withAuth<Params>(async (_request, session, { id }) => {
  const patientId = parsePatientId(id);
  await ensureTable();
  await ensurePatientExists(session.tenantId, patientId);
  const rows = await getPool().query(
    `SELECT id, certificate_number AS certificateNumber,
            DATE_FORMAT(certificate_date, '%Y-%m-%d') AS date,
            DATE_FORMAT(examination_date, '%Y-%m-%d') AS examinationDate,
            practitioner, registration_number AS registrationNumber,
            clinic_name AS clinicName, practitioner_address AS practitionerAddress,
            practitioner_phone AS practitionerPhone, practitioner_email AS practitionerEmail,
            patient_name AS patientName, patient_number AS patientNumber,
            patient_date_of_birth AS patientDateOfBirth, patient_address AS patientAddress,
            purpose, statement,
            DATE_FORMAT(valid_from, '%Y-%m-%d') AS validFrom,
            DATE_FORMAT(valid_until, '%Y-%m-%d') AS validUntil,
            recommendations, created_at AS createdAt
       FROM patient_medical_certificates
      WHERE tenant_id = ? AND patient_id = ?
      ORDER BY certificate_date DESC, id DESC`,
    [session.tenantId, patientId],
  );
  return NextResponse.json({ data: rows }, { headers: { "Cache-Control": "no-store" } });
});

export const POST = withAuth<Params>(
  async (request, session, { id }) => {
    const parsed = medicalCertificateSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      throw new HttpError(400, parsed.error.issues[0]?.message ?? "Dispense médicale invalide.");
    }
    const patientId = parsePatientId(id);
    await ensureTable();
    await ensurePatientExists(session.tenantId, patientId);

    const result = await getPool().query(
      `INSERT INTO patient_medical_certificates
        (tenant_id, patient_id, certificate_number, certificate_date, examination_date,
         practitioner, registration_number, clinic_name, practitioner_address, practitioner_phone, practitioner_email,
         patient_name, patient_number, patient_date_of_birth, patient_address,
         purpose, statement, valid_from, valid_until, recommendations, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        session.tenantId, patientId, parsed.data.certificateNumber || "À générer",
        parsed.data.date, parsed.data.examinationDate, parsed.data.practitioner,
        parsed.data.registrationNumber, parsed.data.clinicName || "DentaClinic",
        parsed.data.practitionerAddress || null, parsed.data.practitionerPhone || null,
        parsed.data.practitionerEmail || null, parsed.data.patientName, parsed.data.patientNumber,
        parsed.data.patientDateOfBirth || null, parsed.data.patientAddress || null,
        parsed.data.purpose, parsed.data.statement, parsed.data.validFrom || null,
        parsed.data.validUntil || null, parsed.data.recommendations || null, session.userId,
      ],
    );
    const certificateNumber = parsed.data.certificateNumber
      || `${parsed.data.patientNumber}-${parsed.data.date.replaceAll("-", "")}-${result.insertId}`;
    if (!parsed.data.certificateNumber) {
      await getPool().query(
        "UPDATE patient_medical_certificates SET certificate_number = ? WHERE id = ? AND tenant_id = ?",
        [certificateNumber, result.insertId, session.tenantId],
      );
    }
    return NextResponse.json({
      data: {
        id: result.insertId,
        ...parsed.data,
        certificateNumber,
        createdAt: new Date().toISOString(),
      },
    }, { status: 201 });
  },
  { roles: WRITE_ROLES },
);
