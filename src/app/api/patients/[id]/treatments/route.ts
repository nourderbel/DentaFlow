import { NextResponse } from "next/server";
import { z } from "zod";
import { withAuth, HttpError, withTransaction, WRITE_ROLES } from "@/server/http";
import { getPool } from "@/server/db";
import { audit } from "@/server/audit";
import { resolveDentalActs } from "@/server/modules/treatments/dental-act-catalog";
import * as appointmentService from "@/server/modules/appointments/appointments.service";

const treatmentSchema = z.object({
  phase: z.string().trim().min(1).max(80),
  treatment: z.string().trim().min(1).max(255),
  teeth: z.string().trim().max(120).default(""),
  amount: z.number().min(0),
  plannedConsultations: z.number().int().min(1).default(1),
  status: z.enum(["À faire", "En cours", "Terminé"]).default("À faire"),
  dentist: z.string().trim().min(1).max(160),
  plannedDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});
const treatmentStatusSchema = z.object({
  treatmentId: z.number().int().positive(),
  status: z.enum(["À faire", "En cours", "Terminé"]).optional(),
  plannedConsultations: z.number().int().min(1).optional(),
}).refine((data) => data.status !== undefined || data.plannedConsultations !== undefined, {
  message: "Indiquez le statut ou le nombre de consultations prévues.",
});

type Params = { id: string };

function patientId(raw: string) {
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0) throw new HttpError(400, "Identifiant patient invalide.");
  return id;
}

async function ensureTable() {
  await getPool().query(`
    CREATE TABLE IF NOT EXISTS patient_treatments (
      id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
      tenant_id BIGINT UNSIGNED NOT NULL,
      patient_id BIGINT UNSIGNED NOT NULL,
      phase VARCHAR(80) NOT NULL,
      treatment VARCHAR(255) NOT NULL,
      teeth VARCHAR(120) NULL,
      amount DECIMAL(12,3) NOT NULL DEFAULT 0,
      status VARCHAR(30) NOT NULL DEFAULT 'À faire',
      dentist VARCHAR(160) NOT NULL,
      planned_date DATE NOT NULL,
      planned_consultations INT UNSIGNED NOT NULL DEFAULT 1,
      created_by BIGINT UNSIGNED NOT NULL,
      created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      INDEX patient_treatments_lookup (tenant_id, patient_id)
    ) ENGINE=InnoDB
  `);
  const columns = await getPool().query(
    `SELECT COLUMN_NAME AS name FROM INFORMATION_SCHEMA.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'patient_treatments'
        AND COLUMN_NAME = 'planned_consultations'`,
  );
  if (!columns.length) {
    await getPool().query(
      "ALTER TABLE patient_treatments ADD COLUMN planned_consultations INT UNSIGNED NOT NULL DEFAULT 1 AFTER planned_date",
    );
  }
}

export const GET = withAuth<Params>(async (_request, session, { id }) => {
  await ensureTable();
  const rows = await getPool().query(
    `SELECT id, phase, treatment, teeth, amount, status, dentist, planned_date AS plannedDate,
            planned_consultations AS plannedConsultations
       FROM patient_treatments
      WHERE tenant_id = ? AND patient_id = ?
      ORDER BY planned_date, id`,
    [session.tenantId, patientId(id)],
  );
  return NextResponse.json({ data: rows });
});

export const POST = withAuth<Params>(
  async (request, session, { id }) => {
    const parsed = treatmentSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) throw new HttpError(400, parsed.error.issues[0]?.message ?? "Traitement invalide.");
    const [treatment] = await resolveDentalActs(session.tenantId, [parsed.data.treatment]);
    if (!treatment) throw new HttpError(400, "Choisissez un acte parmi les valeurs prédéfinies.");
    const practitioners = await appointmentService.listPractitioners(session) as Array<{ name: string }>;
    const practitioner = practitioners.find((item) =>
      item.name.trim().toLocaleLowerCase("fr") === parsed.data.dentist.trim().toLocaleLowerCase("fr"),
    );
    if (!practitioner) throw new HttpError(400, "Choisissez un praticien parmi les praticiens du cabinet.");
    await ensureTable();
    await getPool().query(
      `INSERT INTO patient_treatments
        (tenant_id, patient_id, phase, treatment, teeth, amount, status, dentist, planned_date,
         planned_consultations, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [session.tenantId, patientId(id), parsed.data.phase, treatment, parsed.data.teeth || null,
        parsed.data.amount, parsed.data.status, practitioner.name, parsed.data.plannedDate,
        parsed.data.plannedConsultations, session.userId],
    );
    return NextResponse.json({ ok: true }, { status: 201 });
  },
  { roles: WRITE_ROLES },
);

export const PATCH = withAuth<Params>(
  async (request, session, { id }) => {
    const parsed = treatmentStatusSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) throw new HttpError(400, parsed.error.issues[0]?.message ?? "Statut de l’acte invalide.");
    await ensureTable();
    const patientIdValue = patientId(id);
    await withTransaction(async (connection) => {
      const rows = await connection.query(
        `SELECT status, planned_consultations AS plannedConsultations FROM patient_treatments
          WHERE id = ? AND tenant_id = ? AND patient_id = ? LIMIT 1 FOR UPDATE`,
        [parsed.data.treatmentId, session.tenantId, patientIdValue],
      );
      if (!rows.length) throw new HttpError(404, "Acte introuvable pour ce patient.");
      const previousStatus = rows[0].status as string;
      const previousPlannedConsultations = Number(rows[0].plannedConsultations);
      if (
        (previousStatus === "En cours" && parsed.data.status === "À faire")
        || (previousStatus === "Terminé" && parsed.data.status !== undefined && parsed.data.status !== "Terminé")
      ) {
        throw new HttpError(400, "Le statut d’un acte ne peut pas revenir à une étape précédente.");
      }
      const statusChanged = parsed.data.status !== undefined && previousStatus !== parsed.data.status;
      const plannedConsultationsChanged = parsed.data.plannedConsultations !== undefined
        && previousPlannedConsultations !== parsed.data.plannedConsultations;
      if (!statusChanged && !plannedConsultationsChanged) return;
      if (statusChanged) {
        await connection.query(
          `UPDATE patient_treatments SET status = ?
            WHERE id = ? AND tenant_id = ? AND patient_id = ?`,
          [parsed.data.status, parsed.data.treatmentId, session.tenantId, patientIdValue],
        );
      }
      if (plannedConsultationsChanged) {
        await connection.query(
          `UPDATE patient_treatments SET planned_consultations = ?
            WHERE id = ? AND tenant_id = ? AND patient_id = ?`,
          [parsed.data.plannedConsultations, parsed.data.treatmentId, session.tenantId, patientIdValue],
        );
      }
      await audit(connection, session.tenantId, session.userId, "UPDATE", "patient_treatment", parsed.data.treatmentId, {
        ...(statusChanged ? { previous_status: previousStatus, status: parsed.data.status } : {}),
        ...(plannedConsultationsChanged ? {
          previous_planned_consultations: previousPlannedConsultations,
          planned_consultations: parsed.data.plannedConsultations,
        } : {}),
      });
    });
    return NextResponse.json({ ok: true });
  },
  { roles: WRITE_ROLES },
);
