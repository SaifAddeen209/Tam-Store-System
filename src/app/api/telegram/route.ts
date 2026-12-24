import { createHash, timingSafeEqual } from "node:crypto";
import { after } from "next/server";
import { flushOutbox, readTelegram } from "@/lib/notify";

const digest = (s: string) => createHash("sha256").update(s).digest();

/** Telegram calls this for every message to the bot. */
export async function POST(request: Request) {
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
  const given = request.headers.get("x-telegram-bot-api-secret-token") ?? "";
  if (!secret || !timingSafeEqual(digest(given), digest(secret))) return new Response(null, { status: 404 });
  await readTelegram(await request.json().catch(() => null));
  after(() => flushOutbox());
  return new Response(null);
}
