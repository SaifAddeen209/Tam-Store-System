import { createHash, timingSafeEqual } from "node:crypto";
import { flushOutbox, runMinute } from "@/lib/notify";

const digest = (s: string) => createHash("sha256").update(s).digest();

/** Runs every minute: late receipts, renewal reminders, expired orders, and waiting messages. */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || !timingSafeEqual(digest(request.headers.get("authorization") ?? ""), digest(`Bearer ${secret}`))) return new Response(null, { status: 404 });
  await runMinute();
  return Response.json({ sent: await flushOutbox(10) });
}
