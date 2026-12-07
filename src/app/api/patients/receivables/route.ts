import { NextResponse } from "next/server";
import { HttpError, withAuth } from "@/server/http";
import { listReceivables } from "@/server/modules/patients/patients.service";

export const GET = withAuth(async (request, session) => {
  const practitionerIdValue = new URL(request.url).searchParams.get("practitionerId");
  const practitionerId = practitionerIdValue === null ? undefined : Number(practitionerIdValue);
  if (practitionerId !== undefined && (!Number.isSafeInteger(practitionerId) || practitionerId < 1)) {
    throw new HttpError(400, "Praticien invalide.");
  }
  return NextResponse.json(await listReceivables(session, practitionerId), {
    headers: { "Cache-Control": "no-store" },
  });
});
