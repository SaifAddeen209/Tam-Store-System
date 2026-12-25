import "server-only";
import type postgres from "postgres";
import type { Role } from "./admin/staff";
import { arCount, dayOf, daysUntil, showDate } from "./dates";
import { db } from "./db";
import type { Lang } from "./i18n";
import { orderToken, readChatToken } from "./links";

type Db = postgres.Sql | postgres.TransactionSql;
export const site = () => process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";
export const orderUrl = (id: string, lang: string) => `${site()}/${lang}/order/${orderToken(id)}`;

/** Staff can take a decision back for this long before the customer hears of it. */
export const UNDO_SECONDS = 60;

export async function queue(sql: Db, chat: number | string | null, body: string, dedupe: string, delaySeconds = 0) {
  if (chat === null) return;
  await sql`insert into outbox (chat_id, body, dedupe, due_at)
    values (${chat}, ${body}, ${dedupe}, now() + ${`${delaySeconds} seconds`}::interval) on conflict (dedupe) do nothing`;
}

export async function tellTeam(sql: Db, roles: Role[], body: string, dedupe: string) {
  await sql`insert into outbox (chat_id, body, dedupe)
    select telegram_chat_id, ${body}, ${dedupe} || ':' || id from staff
    where active and telegram_chat_id is not null and role::text = any(${roles}) on conflict (dedupe) do nothing`;
}

const messages = {
  accepted: { ar: "قبلنا دفعتك، ونفعّل اشتراكك الآن.", en: "We accepted your payment and are activating your plan now." },
  rejected: { ar: "لم نتمكن من قبول السند. افتح طلبك لترى السبب وترفع سندًا جديدًا.", en: "We could not accept the receipt. Open your order to see why and upload a new one." },
  short: { ar: "وصلنا جزء من المبلغ. افتح طلبك لترى الباقي وتكمل الدفع.", en: "We received part of the amount. Open your order to see the rest and complete the payment." },
  ready: { ar: "اشتراكك جاهز. تجد التفاصيل في صفحة طلبك.", en: "Your subscription is ready. The details are on your order page." },
  moved: { ar: "نقلناك إلى حساب آخر، وتاريخ انتهائك لم يتغير. البيانات الجديدة في صفحة طلبك.", en: "We moved you to another account. Your end date has not changed. The new details are on your order page." },
  password: { ar: "تغيّرت كلمة مرور حسابك المشترك. الجديدة في صفحة طلبك.", en: "The password of your shared account has changed. The new one is on your order page." },
  replacement: { ar: "جهّزنا لك طلب البداية الجديدة. افتحه لترى المبلغ وترسل السند.", en: "Your fresh start is ready. Open it to see the amount and send the receipt." },
} as const;
export type Message = keyof typeof messages;

export const customerText = (what: Message, lang: Lang, product: string, orderId: string) =>
  `${product}: ${messages[what][lang]}\n${orderUrl(orderId, lang)}`;

/** A WhatsApp chat with the message already written. Staff press send themselves. */
export const whatsappUrl = (phone: string, text: string) => `https://wa.me/${phone.replace(/\D/g, "")}?text=${encodeURIComponent(text)}`;

const renewalText = (product: string, ends: Date, days: number, lang: Lang, orderId: string) =>
  lang === "ar"
    ? `ينتهي اشتراكك في ${product} ${days === 0 ? "اليوم" : days === 1 ? "غدًا" : `بعد ${days} أيام`}، ${showDate(ends)}. للتجديد افتح صفحة طلبك:\n${orderUrl(orderId, lang)}`
    : `Your ${product} plan ends ${days === 0 ? "today" : days === 1 ? "tomorrow" : `in ${days} days`}, ${showDate(ends, "en")}. To renew, open your order page:\n${orderUrl(orderId, lang)}`;
export const renewalMessage = (s: { product: string; endsAt: Date; lang: Lang; orderId: string }) => {
  const days = daysUntil(s.endsAt);
  if (days >= 0) return renewalText(s.product, s.endsAt, days, s.lang, s.orderId);
  return s.lang === "ar"
    ? `انتهى اشتراكك في ${s.product} يوم ${showDate(s.endsAt)}. للتجديد افتح صفحة طلبك:\n${orderUrl(s.orderId, s.lang)}`
    : `Your ${s.product} plan ended on ${showDate(s.endsAt, "en")}. To renew, open your order page:\n${orderUrl(s.orderId, s.lang)}`;
};

// ---- Telegram ----

export const botName = () => process.env.TELEGRAM_BOT_USERNAME || null;
const api = (method: string, body: object) =>
  fetch(`${process.env.TELEGRAM_API_BASE || "https://api.telegram.org"}/bot${process.env.TELEGRAM_BOT_TOKEN}/${method}`, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(6000), cache: "no-store",
  });

/** Points the bot at this store, so that its messages arrive here. Safe to repeat. Returns what went wrong, or null. */
export async function connectBot(): Promise<string | null> {
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (!process.env.TELEGRAM_BOT_TOKEN || !secret) return "أضف مفتاح البوت إلى إعدادات الاستضافة أولًا.";
  try {
    const res = await api("setWebhook", { url: `${site()}/api/telegram`, secret_token: secret, allowed_updates: ["message"] });
    if (res.ok) return null;
    return res.status === 401 || res.status === 404 ? "مفتاح البوت غير صحيح. انسخه من BotFather مرة أخرى." : "رفض تيليجرام الربط. تأكد من عنوان المتجر ثم أعد المحاولة.";
  } catch {
    return "لم يصلنا رد من تيليجرام. أعد المحاولة بعد قليل.";
  }
}

/** Sends what is due. Each message is leased first, so two runs never send it twice at once. */
export async function flushOutbox(rounds = 3): Promise<number> {
  if (!process.env.TELEGRAM_BOT_TOKEN) return 0;
  const sql = db();
  let sent = 0;
  for (let i = 0; i < rounds; i++) {
    const batch = await sql<{ id: number; chat_id: string; body: string; tries: number }[]>`
      update outbox set tries = tries + 1, due_at = now() + interval '2 minutes' where id in (
        select id from outbox where sent_at is null and failed_at is null and due_at <= now() order by due_at limit 20 for update skip locked)
      returning id::int, chat_id::text, body, tries`;
    if (!batch.length) break;
    await Promise.all(batch.map(async (m) => {
      let wait = 60 * 2 ** m.tries;
      try {
        // No preview: Telegram must not open a customer's private link.
        const res = await api("sendMessage", { chat_id: m.chat_id, text: m.body, link_preview_options: { is_disabled: true } });
        if (res.ok) {
          await sql`update outbox set sent_at = now() where id = ${m.id}`;
          sent++;
          return;
        }
        if (res.status === 403) { // the person blocked the bot
          await dropChat(m.chat_id);
          await sql`update outbox set failed_at = now() where id = ${m.id}`;
          return;
        }
        const answer = (await res.json().catch(() => null)) as { parameters?: { retry_after?: number } } | null;
        wait = answer?.parameters?.retry_after ?? wait;
      } catch {
        // No answer in time: try later.
      }
      await sql`update outbox set due_at = now() + ${`${wait} seconds`}::interval, failed_at = ${m.tries >= 8 ? sql`now()` : null} where id = ${m.id}`;
    }));
  }
  return sent;
}

async function dropChat(chat: number | string) {
  await db().begin(async (tx) => {
    await tx`update staff set telegram_chat_id = null where telegram_chat_id = ${chat}`;
    await tx`update orders set telegram_chat_id = null where telegram_chat_id = ${chat}`;
    await tx`update subscriptions set telegram_chat_id = null where telegram_chat_id = ${chat}`;
    await tx`delete from outbox where chat_id = ${chat} and sent_at is null and failed_at is null`;
  });
}

/** Handles one message sent to the bot: /start with a link's code, or /stop. */
export async function readTelegram(update: unknown) {
  const m = (update as { message?: { text?: string; chat?: { id?: number; type?: string } } })?.message;
  const chat = m?.chat?.id;
  if (!chat || m.chat?.type !== "private" || !m.text) return;
  const sql = db();
  const say = (text: string) => queue(sql, chat, text, `chat:${chat}:${crypto.randomUUID()}`);
  if (/^\/stop\b/.test(m.text)) {
    await dropChat(chat);
    return say("أوقفنا التنبيهات. لتشغيلها من جديد استخدم الزر في صفحة طلبك.\nNotifications are off.");
  }
  const code = /^\/start\s+(\S+)$/.exec(m.text)?.[1];
  const link = code ? readChatToken(code) : null;
  if (link?.kind === "s") {
    const [s] = await sql`update staff set telegram_chat_id = ${chat} where id = ${link.id} and active returning name`;
    return say(s ? `أهلًا ${s.name}. ستصلك تنبيهات متجر تم هنا.` : "هذا الرابط لم يعد يعمل.");
  }
  if (link?.kind === "o") {
    const [o] = await sql<{ lang: Lang; number: string; subscription_id: string | null }[]>`
      update orders set telegram_chat_id = ${chat} where id = ${link.id} returning lang, number::text, subscription_id::text`;
    if (o?.subscription_id) await sql`update subscriptions set telegram_chat_id = ${chat} where id = ${o.subscription_id}`;
    if (o) {
      return say(o.lang === "ar"
        ? `تم. ستصلك هنا حالة الطلب T-${o.number} وتذكير التجديد. لإيقافها أرسل /stop`
        : `Done. Updates for order T-${o.number} and renewal reminders will arrive here. Send /stop to turn them off.`);
    }
  }
  return say("افتح صفحة طلبك في متجر تم، ثم اضغط زر تنبيهات تيليجرام.\nOpen your order page in Tam store, then press the Telegram button.");
}

// ---- Every minute ----

export async function runMinute(now = new Date()) {
  const sql = db();
  await sql`update orders set status = 'expired', updated_at = ${now} where status = 'awaiting_payment' and expires_at <= ${now}`;
  await sql`delete from staff_sessions where expires_at < ${now}`;
  await sql`delete from login_attempts where at < ${now}::timestamptz - interval '1 day'`;
  // A customer who lost a seat and whose time then ended holds nothing any more.
  await sql`update subscriptions set released_at = ${now} where delivery = 'shared' and account_id is null and released_at is null and ends_at <= ${now}`;

  // The promise is 10 to 30 minutes from the receipt.
  const late = await sql<{ receipt: number; number: number; product: string; status: string; minutes: number }[]>`
    select r.id::int as receipt, o.number::int, o.product_name as product, o.status::text,
      floor(extract(epoch from ${now}::timestamptz - r.submitted_at) / 60)::int as minutes
    from orders o join lateral (select id, submitted_at from receipts where order_id = o.id order by id desc limit 1) r on true
    where o.status in ('reviewing', 'activating') and r.submitted_at between ${now}::timestamptz - interval '1 day' and ${now}::timestamptz - interval '10 minutes'`;
  for (const o of late) {
    const review = o.status === "reviewing";
    const text = `تأخر الطلب T-${o.number} (${o.product}): ${review ? "سنده ينتظر المراجعة" : "ينتظر التفعيل"} منذ ${o.minutes} دقيقة.\n${site()}/admin/${review ? "receipts" : "activate"}`;
    await tellTeam(sql, [review ? "reviewer" : "activator"], text, `late10:${o.status}:${o.receipt}`);
    if (o.minutes >= 20) await tellTeam(sql, ["manager"], text, `late20:${o.receipt}`);
  }

  const ending = await sql<{ id: number; product: string; endsAt: Date; lang: Lang; chat: string | null; orderId: string }[]>`
    select id::int, product_name as product, ends_at as "endsAt", lang, telegram_chat_id::text as chat, last_order_id as "orderId"
    from subscriptions where released_at is null and ends_at > ${now} and ends_at < ${now}::timestamptz + interval '4 days'`;
  const byDay: Record<number, number> = {};
  for (const s of ending) {
    const days = daysUntil(s.endsAt, now);
    if (![0, 1, 3].includes(days)) continue;
    byDay[days] = (byDay[days] ?? 0) + 1;
    await queue(sql, s.chat, renewalText(s.product, s.endsAt, days, s.lang, s.orderId), `renew:${s.id}:${dayOf(s.endsAt)}:${days}`);
  }
  if (Object.keys(byDay).length) {
    const people = (n = 0) => arCount(n, "اشتراك واحد", "اشتراكان", "اشتراكات", "اشتراكًا");
    const lines = [[0, "اليوم"], [1, "غدًا"], [3, "بعد 3 أيام"]].flatMap(([d, name]) => (byDay[d as number] ? [`${name}: ${people(byDay[d as number])}`] : []));
    await tellTeam(sql, ["manager", "activator"], `اشتراكات تنتهي قريبًا\n${lines.join("\n")}\n${site()}/admin/renewals`, `digest:${dayOf(now)}`);
  }

  const supplier = await sql<{ id: number; label: string; on: string; n: number }[]>`
    select a.id::int, a.label, a.supplier_ends_on::text as on, count(*)::int as n
    from accounts a join subscriptions s on s.account_id = a.id and s.released_at is null
      and (s.ends_at at time zone 'Asia/Riyadh')::date > a.supplier_ends_on
    where a.status = 'active' and a.supplier_ends_on <= (${now}::timestamptz at time zone 'Asia/Riyadh')::date + 3 group by a.id`;
  for (const a of supplier)
    await tellTeam(sql, ["manager", "activator"], `الحساب ${a.label} ينتهي عند المورّد في ${a.on}، قبل اشتراك ${arCount(a.n, "عميل واحد", "عميلين", "عملاء", "عميلًا")}.\n${site()}/admin/accounts?a=${a.id}`, `supplier:${a.id}:${a.on}`);
}
