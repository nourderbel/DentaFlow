import { notFound, redirect } from "next/navigation";
import { getSession } from "@/server/auth/session";
import { HttpError } from "@/server/http";
import { canAccess } from "@/server/auth/access-control";
import * as service from "@/server/modules/patients/patients.service";
import { PatientConsultationsView } from "@/features/patients/components/PatientConsultationsView";
import type { PatientDetail } from "@/features/patients/types";

export default async function PatientConsultationsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const patientId = Number(id);
  if (!Number.isSafeInteger(patientId) || patientId < 1) notFound();

  const session = await getSession();
  if (!session) redirect("/login");
  if (!(await canAccess(session, { module: "patients", action: "view" }))) redirect("/");

  let patient: PatientDetail;
  try {
    patient = (await service.getPatient(session, patientId)) as PatientDetail;
  } catch (error) {
    if (error instanceof HttpError) notFound();
    throw error;
  }

  return <PatientConsultationsView patient={patient} />;
}
