import { timingSafeEqual } from "node:crypto";
import { syncAll } from "@/lib/sync";

export const maxDuration = 300;

// Called by the scheduler. Needs "Authorization: Bearer <CRON_SECRET>".
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  const given = req.headers.get("authorization") ?? "";
  const want = `Bearer ${secret}`;
  if (!secret || given.length !== want.length || !timingSafeEqual(Buffer.from(given), Buffer.from(want))) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  const results = await syncAll();
  return Response.json({ ran: results.length, failed: results.filter((r) => !r.ok).length });
}
