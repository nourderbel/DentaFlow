import { HttpError, withTransaction } from "@/server/http";
import { nextDocumentNumber } from "@/server/numbering";
import { audit } from "@/server/audit";
import type { SessionClaims } from "@/server/auth/session";
import { getEffectiveUserId } from "@/server/auth/access-control";
import type { PatientInput } from "./patients.schema";
import * as repo from "./patients.repository";
import { ensureTreatmentFinanceTables } from "./treatment-finances";

export async function listPatients(session: SessionClaims, search: string, archived = false) {
  await ensureTreatmentFinanceTables();
  const ownerUserId = await getEffectiveUserId(session);
  return repo.listPatients(session.tenantId, search.trim(), ownerUserId, archived);
}

export async function listReceivables(session: SessionClaims, practitionerId?: number) {
  await ensureTreatmentFinanceTables();
  if (practitionerId !== undefined && !(await repo.isActiveDentist(session.tenantId, practitionerId))) {
    throw new HttpError(404, "Praticien introuvable.");
  }
  const patientOwnerId = practitionerId ?? await getEffectiveUserId(session);
  const [rows, activePatientCount] = await Promise.all([
    repo.listReceivables(session.tenantId, patientOwnerId),
    repo.countActivePatients(session.tenantId, patientOwnerId),
  ]);
  const firstRow = rows[0] as { totalReceivable?: string | number; debtorCount?: number } | undefined;
  return {
    data: rows.map((row: Record<string, unknown>) => ({
      id: row.id,
      patientNumber: row.patientNumber,
      firstName: row.firstName,
      lastName: row.lastName,
      balance: row.balance,
    })),
    totalReceivable: firstRow?.totalReceivable ?? 0,
    debtorCount: firstRow?.debtorCount ?? 0,
    activePatientCount,
    canOpenPatients: practitionerId === undefined || practitionerId === patientOwnerId,
  };
}

export async function getPatient(session: SessionClaims, id: number) {
  const patient = await repo.findPatient(session.tenantId, id, await getEffectiveUserId(session));
  if (!patient) throw new HttpError(404, "Patient introuvable.");
  return patient;
}

export async function createPatient(session: SessionClaims, input: PatientInput) {
  const ownerUserId = await getEffectiveUserId(session);
  return withTransaction(async (connection) => {
    if (input.nationalId && (await repo.nationalIdTaken(connection, session.tenantId, input.nationalId))) {
      throw new HttpError(409, "Un patient avec cette CIN existe déjà.");
    }
    const number = await nextDocumentNumber(connection, session.tenantId, "patient", "PAT");
    const id = await repo.insertPatient(connection, session.tenantId, ownerUserId, number, input);
    await audit(connection, session.tenantId, session.userId, "CREATE", "patient", id, { patient_number: number });
    return { id, patientNumber: number };
  });
}

export async function updatePatient(session: SessionClaims, id: number, input: PatientInput) {
  const ownerUserId = await getEffectiveUserId(session);
  return withTransaction(async (connection) => {
    if (input.nationalId && (await repo.nationalIdTaken(connection, session.tenantId, input.nationalId, id))) {
      throw new HttpError(409, "Un autre patient a déjà cette CIN.");
    }
    if (!(await repo.updatePatient(connection, session.tenantId, id, ownerUserId, input))) {
      throw new HttpError(404, "Patient introuvable.");
    }
    await audit(connection, session.tenantId, session.userId, "UPDATE", "patient", id);
  });
}

export async function archivePatient(session: SessionClaims, id: number) {
  const ownerUserId = await getEffectiveUserId(session);
  return withTransaction(async (connection) => {
    if (!(await repo.softDeletePatient(connection, session.tenantId, id, ownerUserId))) {
      throw new HttpError(404, "Patient introuvable.");
    }
    await audit(connection, session.tenantId, session.userId, "SOFT_DELETE", "patient", id);
  });
}

export async function restorePatient(session: SessionClaims, id: number) {
  const ownerUserId = await getEffectiveUserId(session);
  return withTransaction(async (connection) => {
    if (!(await repo.restorePatient(connection, session.tenantId, id, ownerUserId))) {
      throw new HttpError(404, "Patient archivé introuvable.");
    }
    await audit(connection, session.tenantId, session.userId, "RESTORE", "patient", id);
  });
}