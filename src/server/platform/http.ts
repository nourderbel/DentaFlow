import { NextResponse } from "next/server";
import { getPlatformSession, type PlatformSession } from "@/server/platform/session";
import { getPool } from "@/server/db";
import { ensurePlatformTables } from "@/server/platform/schema";

export class PlatformHttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export async function logPlatformAction(
  adminId: number,
  action: string,
  resource: string,
  resourceId?: number | string,
  metadata?: Record<string, unknown>,
) {
  await getPool().query(
    `INSERT INTO platform_audit_logs (admin_id, action, resource, resource_id, metadata)
     VALUES (?, ?, ?, ?, ?)`,
    [adminId, action, resource, resourceId === undefined ? null : String(resourceId), metadata ? JSON.stringify(metadata) : null],
  );
}

export function withPlatformAdmin(handler: (request: Request, session: PlatformSession) => Promise<Response>) {
  return async (request: Request) => {
    try {
      await ensurePlatformTables();
      const admin = await getPlatformSession();
      if (!admin) throw new PlatformHttpError(401, "Session super-admin invalide ou expirée.");
      return await handler(request, admin);
    } catch (error) {
      if (error instanceof PlatformHttpError) {
        return NextResponse.json({ error: error.message }, { status: error.status });
      }
      console.error("Platform API error", error);
      return NextResponse.json({ error: "Erreur interne de la plateforme." }, { status: 500 });
    }
  };
}
