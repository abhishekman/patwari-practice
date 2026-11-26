import { connection } from "next/server";
import { prisma } from "@/lib/prisma";

/**
 * Liveness + database reachability check, for uptime monitors and
 * post-deploy smoke tests. Returns no data beyond ok/error.
 */
export async function GET() {
  await connection(); // always run at request time, never prerendered
  try {
    await prisma.$queryRaw`SELECT 1`;
    return Response.json({ status: "ok", database: "ok" });
  } catch (error) {
    console.error("[health] database check failed", error);
    return Response.json({ status: "error", database: "unreachable" }, { status: 503 });
  }
}
