import { NextResponse } from "next/server";
import { withAuth } from "@/server/http";
import { getDentalActGroups } from "@/server/modules/treatments/dental-act-catalog";

export const GET = withAuth(async (_request, session) => {
  const groups = await getDentalActGroups(session.tenantId);
  const data = groups.map(({ label, acts }) => ({ label, options: acts }));
  return NextResponse.json({ data }, { headers: { "Cache-Control": "no-store" } });
});
