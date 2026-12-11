import { notFound, redirect } from "next/navigation";
import { getSession } from "@/server/auth/session";
import { HttpError } from "@/server/http";
import { canAccess } from "@/server/auth/access-control";
import * as service from "@/server/modules/patients/patients.service";
import { PatientConsultationsView } from "@/features/patients/components/PatientConsultationsView";
import type { PatientDetail } from "@/features/patients/types";

type PageProps = {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function PatientConsultationsPage({ params, searchParams }: PageProps) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const patientId = Number(id);
  if (!Number.isSafeInteger(patientId) || patientId < 1) notFound();
  const consultationQuery = query.consultationId;
  const rawConsultationId = Array.isArray(consultationQuery) ? consultationQuery[0] : consultationQuery;
  const parsedConsultationId = Number(rawConsultationId);
  const initialConsultationId = Number.isSafeInteger(parsedConsultationId) && parsedConsultationId > 0
    ? parsedConsultationId
    : null;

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

  return <PatientConsultationsView patient={patient} initialConsultationId={initialConsultationId} />;
}
