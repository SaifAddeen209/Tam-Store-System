import { execFileSync } from "node:child_process";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { savePrice, saveRates, undoRates } from "@/lib/admin/manage";
import { decide, pendingReceipts, undoReview } from "@/lib/admin/review";
import { acceptInvite, addStaff, login, staffByToken, updateStaff, type Staff } from "@/lib/admin/staff";
import { parts, periods, productSales, series, service, summary } from "@/lib/admin/stats";
import * as subs from "@/lib/admin/subs";
import { DAY } from "@/lib/dates";
import { db } from "@/lib/db";
import { chatToken, readChatToken, readToken } from "@/lib/links";
import { connectBot, flushOutbox, readTelegram, runMinute } from "@/lib/notify";
import { amountDue, createOrder, getOrder, submitReceipt } from "@/lib/orders";
import { seal, unseal } from "@/lib/secrets";
import { standingOf } from "@/lib/standing";

const url = process.env.DATABASE_URL!;
if (!new URL(url).pathname.endsWith("_test")) throw new Error("These tests erase data: use a database whose name ends in _test");
let boss: Staff, sharedOption = 0, emailOption = 0, wallet = 0;
const sql = db();

beforeAll(async () => {
  await sql.unsafe("drop schema public cascade; create schema public");
  execFileSync("node", ["scripts/migrate.mjs", "--demo"], { env: { ...process.env, DATABASE_URL: url } });
  const options = await sql`select id::int, delivery from product_options where product_id = 'chatgpt' and months = 1`;
  sharedOption = options.find((o) => o.delivery === "shared")!.id;
  emailOption = options.find((o) => o.delivery === "email")!.id;
  wallet = (await sql`select id::int from wallets order by id`)[0].id;
});
beforeEach(async () => {
  await sql`truncate staff, accounts, subscriptions, orders, outbox, audit_log, login_attempts restart identity cascade`;
  [boss] = await sql<Staff[]>`insert into staff (name, email, role, telegram_chat_id) values ('مدير', 'boss@example.com', 'manager', 1) returning id::int, name, email, role`;
});
afterEach(() => vi.unstubAllGlobals());
afterAll(() => sql.end());

let n = 0;
async function paid(option = sharedOption, tx = `TX${10000 + ++n}`) {
  const o = await createOrder({ optionId: option, regionId: "san", lang: "ar", ipHash: `ip${n}` });
  if ("error" in o) throw new Error(o.error);
  await send(o.id, tx);
  return o.id;
}
const send = async (id: string, tx = `TX${10000 + ++n}`) =>
  expect(await submitReceipt(id, { regionId: "san", walletId: wallet, tx, phone: "+967771234567", email: "c@example.com", consent: true, storageKey: `k${Math.random()}` })).toEqual({ ok: true });
const receiptOf = async (id: string) => (await sql`select max(id)::int as id from receipts where order_id = ${id}`)[0].id as number;
const accept = async (id: string) => decide(boss, await receiptOf(id), { kind: "accept", confirmed: false });
const account = (label: string, seats = 5, supplierEndsOn: string | null = null) =>
  subs.addAccount(boss, { productId: "chatgpt", label, seats, supplierEndsOn, secret: { login: `${label}@example.com`, password: `pw-${label}`, note: "" } });
async function active(accountId: number, at = new Date()) {
  const id = await paid();
  await accept(id);
  return { order: id, sub: (await subs.activate(boss, id, { accountId, seatNote: "" }, at)).subscriptionId };
}
const sub = async (id: number) => (await sql`select *, account_id::int as acc from subscriptions where id = ${id}`)[0];
const ago = (days: number) => new Date(Date.now() - days * DAY);

describe("staff", () => {
  it("signs in through a one-time link, then with the password", async () => {
    const path = await addStaff(boss, { name: "سارة", email: "sara@example.com", role: "reviewer" });
    const token = path.split("/").pop()!;
    await expect(acceptInvite(token, "short")).rejects.toThrow();
    expect(await staffByToken(await acceptInvite(token, "a long password"))).toMatchObject({ role: "reviewer" });
    await expect(acceptInvite(token, "another password")).rejects.toThrow("انتهى");
    expect(await login("sara@example.com", "wrong password", "x")).toHaveProperty("error");
    const ok = await login("sara@example.com", "a long password", "x");
    expect(ok).toHaveProperty("token");
    const { id } = (await staffByToken((ok as { token: string }).token))!;
    await updateStaff(boss, id, { role: "reviewer", active: false });
    expect(await staffByToken((ok as { token: string }).token)).toBeNull();
    expect(await login("sara@example.com", "a long password", "x")).toHaveProperty("error");
  });
  it("stops guessing", async () => {
    for (let i = 0; i < 8; i++) await login("boss@example.com", "guess", "bad");
    expect(await login("boss@example.com", "guess", "bad")).toEqual({ error: expect.stringContaining("محاولات كثيرة") });
  });
  it("keeps one manager", () => expect(updateStaff(boss, boss.id, { role: "reviewer", active: true })).rejects.toThrow("مدير واحد"));
});

describe("receipts", () => {
  it("accepts once, even when two people press together", async () => {
    const id = await paid();
    const r = await Promise.allSettled([accept(id), accept(id)]);
    expect(r.map((x) => x.status).sort()).toEqual(["fulfilled", "rejected"]);
    expect((await getOrder(id))!.status).toBe("activating");
  });
  it("warns about a used transaction number", async () => {
    await paid(sharedOption, "SAME12345");
    const second = await paid(sharedOption, "SAME12345");
    expect((await pendingReceipts())[1].duplicates).toHaveLength(1);
    await expect(accept(second)).rejects.toThrow("مستخدم في");
    await decide(boss, await receiptOf(second), { kind: "accept", confirmed: true });
    expect((await getOrder(second))!.status).toBe("activating");
  });
  it("asks for the rest, and a refused second receipt still owes only the rest", async () => {
    const id = await paid(); // 4,200
    await expect(decide(boss, await receiptOf(id), { kind: "short", received: 4200 })).rejects.toThrow("كاملًا");
    await decide(boss, await receiptOf(id), { kind: "short", received: 3000 });
    expect(amountDue((await getOrder(id))!, "san")).toBe(1200);
    await send(id);
    expect((await pendingReceipts())[0].due).toContain("1,200");
    await decide(boss, await receiptOf(id), { kind: "reject", reason: "غير واضح" });
    const o = (await getOrder(id))!;
    expect(o).toMatchObject({ status: "underpaid", note: "غير واضح" });
    expect(amountDue(o, "san")).toBe(1200);
    await send(id);
    await accept(id);
    expect((await getOrder(id))!).toMatchObject({ status: "activating", received: 4200 });
  });
  it("takes a decision back before the customer hears of it", async () => {
    const id = await paid();
    await sql`update orders set telegram_chat_id = 55 where id = ${id}`;
    await decide(boss, await receiptOf(id), { kind: "reject", reason: "خطأ" });
    expect(await sql`select 1 from outbox where chat_id = 55 and due_at > now() + interval '50 seconds'`).toHaveLength(1);
    await undoReview(boss, id);
    expect(await sql`select 1 from outbox where chat_id = 55`).toHaveLength(0);
    expect((await getOrder(id))!).toMatchObject({ status: "reviewing", note: null, received: null });
    await accept(id);
    await subs.activate(boss, id, { accountId: await account("A"), seatNote: "" });
    await expect(undoReview(boss, id)).rejects.toThrow();
  });
});

describe("subscriptions", () => {
  it("starts 30 days at activation and shows the account only while it runs", async () => {
    const a = await account("A");
    const { order, sub: id } = await active(a);
    const s = await sub(id);
    expect(s.ends_at.getTime() - s.starts_at.getTime()).toBe(30 * DAY);
    expect(await subs.revealToCustomer(order)).toMatchObject({ login: "A@example.com", password: "pw-A" });
    expect((await sql`select secret from accounts`)[0].secret).not.toContain("pw-A");
    await sql`update subscriptions set starts_at = ${ago(40)}, ends_at = ${ago(10)}`;
    expect(await subs.revealToCustomer(order)).toBeNull();
  });
  it("gives the last seat to one customer", async () => {
    const a = await account("A", 1);
    const orders = [await paid(), await paid()];
    for (const o of orders) await accept(o);
    const r = await Promise.allSettled(orders.map((o) => subs.activate(boss, o, { accountId: a, seatNote: "" })));
    expect(r.map((x) => x.status).sort()).toEqual(["fulfilled", "rejected"]);
  });
  it("activates on the customer's email without an account", async () => {
    const id = await paid(emailOption);
    await accept(id);
    const { subscriptionId } = await subs.activate(boss, id, { accountId: null, seatNote: "" });
    expect(await sub(subscriptionId)).toMatchObject({ account_id: null, customer_email: "c@example.com" });
  });

  async function renewed(startedDaysAgo: number) {
    const a = await account("A");
    const { order, sub: id } = await active(a, ago(startedDaysAgo));
    const before = await sub(id);
    const r = await subs.renew(order) as { id: string };
    expect(await subs.renew(order)).toEqual({ id: r.id }); // pressing twice opens one order
    await send(r.id);
    await accept(r.id);
    await subs.activate(boss, r.id, { accountId: null, seatNote: "" });
    return { before, now: await sub(id), a };
  }
  it("adds days to the current end when renewed early", async () => {
    const { before, now, a } = await renewed(20);
    expect(now.ends_at.getTime() - before.ends_at.getTime()).toBe(30 * DAY);
    expect(now.acc).toBe(a);
  });
  it("starts from the new activation when renewed late", async () => {
    const { now } = await renewed(35);
    expect(Math.abs(now.ends_at.getTime() - Date.now() - 30 * DAY)).toBeLessThan(10_000);
  });
});

describe("what the customer is told", () => {
  const seen = async (order: string) => (await subs.getSubscriptions([order]))[0];
  const stands = async (order: string) => standingOf(await seen(order));
  const receipt = (id: string, over: Partial<Parameters<typeof submitReceipt>[1]> = {}) =>
    submitReceipt(id, { regionId: "san", walletId: wallet, tx: `TX${10000 + ++n}`, phone: "+967771234567", email: "c@example.com", consent: true, storageKey: `k${Math.random()}`, ...over });

  it("never gives out a banned account, before the customer is moved, and then only the new one", async () => {
    const a = await account("A"), b = await account("B");
    const { order, sub: id } = await active(a);
    const first = await seen(order);
    expect(standingOf(first)).toBe("ready");
    await subs.setAccountStatus(boss, a, "banned");
    expect(await subs.revealToCustomer(order)).toBeNull();
    const banned = await seen(order);
    expect(standingOf(banned)).toBe("waiting");
    expect(banned.version).not.toBe(first.version);
    await subs.moveOne(boss, id, b, "banned");
    expect(await stands(order)).toBe("ready");
    expect(await subs.revealToCustomer(order)).toMatchObject({ password: "pw-B" });
    expect((await seen(order)).version).not.toBe(first.version);
  });
  it("tells a report, a wait, an end and a release apart, and every order of one plan says the same", async () => {
    const a = await account("A");
    const { order, sub: id } = await active(a, ago(12));
    await subs.reportProblem(order);
    expect(await stands(order)).toBe("problem");
    await subs.setAccountStatus(boss, a, "banned");
    expect(await stands(order)).toBe("waiting"); // a missing account comes before a report on it
    await subs.setAccountStatus(boss, a, "active");
    const r = await subs.renew(order) as { id: string };
    expect(await seen(order)).toMatchObject({ openOrder: r.id, openKind: "renewal" });
    await send(r.id);
    await accept(r.id);
    await subs.activate(boss, r.id, { accountId: null, seatNote: "" });
    const [old, now] = [await seen(order), await seen(r.id)];
    expect({ ...old, order: "" }).toEqual({ ...now, order: "" });
    expect(standingOf(old)).toBe("ready");
    expect(old.openOrder).toBeNull();
    await sql`update subscriptions set ends_at = now() - interval '1 minute' where id = ${id}`;
    expect([await stands(order), await stands(r.id)]).toEqual(["ended", "ended"]);
    await sql`update subscriptions set ends_at = now() + interval '1 day', released_at = now() where id = ${id}`;
    expect(await stands(order)).toBe("ended");
  });
  it("an account is never needed for a plan on the customer's email", async () => {
    const id = await paid(emailOption);
    await accept(id);
    await subs.activate(boss, id, { accountId: null, seatNote: "" });
    expect(await stands(id)).toBe("ready");
  });
  it("offers a paid replacement as its own kind, with a full term, and opens one only", async () => {
    const { order, sub: id } = await active(await account("A"), ago(12)); // 18 of 30 days left
    const offer = await subs.offerRestart(boss, id);
    expect(await seen(order)).toMatchObject({ openOrder: offer.id, openKind: "replacement" });
    expect(await getOrder(offer.id)).toMatchObject({ kind: "replacement", termDays: 30, price: 12 });
    expect(await subs.renew(order)).toEqual({ id: offer.id }); // a second follow-up is never made
    expect(await sql`select 1 from orders where subscription_id = ${id} and kind <> 'new'`).toHaveLength(1);
  });
  it("renews from an old order with the phone and email the plan has now", async () => {
    const id = await paid(emailOption);
    await accept(id);
    const { subscriptionId } = await subs.activate(boss, id, { accountId: null, seatNote: "" });
    const first = await subs.renew(id) as { id: string };
    expect(await receipt(first.id, { email: "new@example.com", phone: "+966501234567", emailSure: true })).toEqual({ ok: true });
    await accept(first.id);
    await subs.activate(boss, first.id, { accountId: null, seatNote: "" });
    expect(await sub(subscriptionId)).toMatchObject({ customer_email: "new@example.com", customer_phone: "+966501234567" });
    const again = await subs.renew(id) as { id: string }; // from the first order's link
    expect(await getOrder(again.id)).toMatchObject({ email: "new@example.com", phone: "+966501234567" });
    expect(await getOrder(id)).toMatchObject({ email: "c@example.com" }); // the old order keeps its own record
  });
  it("chooses the email and the phone of a renewal apart, and keeps the old order's where the plan has none", async () => {
    const [now, old] = [{ email: "now@example.com", phone: "+966501234567" }, { email: "c@example.com", phone: "+967771234567" }];
    for (const [email, phone] of [[now.email, null], [null, now.phone], [now.email, now.phone], [null, null]]) {
      const id = await paid(emailOption);
      await accept(id);
      const { subscriptionId } = await subs.activate(boss, id, { accountId: null, seatNote: "" });
      expect(await getOrder(id)).toMatchObject(old);
      await sql`update subscriptions set customer_email = ${email}, customer_phone = ${phone} where id = ${subscriptionId}`;
      const renewal = await subs.renew(id) as { id: string };
      expect(await getOrder(renewal.id), `email ${email}, phone ${phone}`).toMatchObject({ email: email ?? old.email, phone: phone ?? old.phone });
    }
  });
  it("asks before a renewal goes to another email, once for each, and never for a new order", async () => {
    const id = await paid(emailOption); // a new order takes any email
    await accept(id);
    await subs.activate(boss, id, { accountId: null, seatNote: "" });
    const r = await subs.renew(id) as { id: string };
    expect(await receipt(r.id, { email: "typo@example.com" })).toEqual({ error: "emailChange" });
    expect((await getOrder(r.id))!.status).toBe("awaiting_payment");
    expect(await sql`select 1 from receipts where order_id = ${r.id}`).toHaveLength(0);
    expect(await receipt(r.id, { email: "other@example.com", emailSure: true })).toEqual({ ok: true });
    await decide(boss, await receiptOf(r.id), { kind: "reject", reason: "غير واضح" });
    expect(await receipt(r.id, { email: "third@example.com" })).toEqual({ error: "emailChange" });
    expect(await receipt(r.id, { email: "other@example.com" })).toEqual({ ok: true }); // confirmed with the first receipt
    await decide(boss, await receiptOf(r.id), { kind: "reject", reason: "غير واضح" });
    expect(await receipt(r.id)).toEqual({ ok: true }); // back to the plan's own
  });
});

describe("shared accounts", () => {
  it("moves everyone from a banned account, keeps the dates, and queues who finds no seat", async () => {
    const a = await account("A"), b = await account("B", 1);
    const people = [await active(a, ago(12)), await active(a, ago(2))];
    const before = await Promise.all(people.map((p) => sub(p.sub)));
    await subs.setAccountStatus(boss, a, "banned");
    const done = await subs.moveAll(boss, a, "banned");
    expect(done).toMatchObject({ moved: 1, waiting: 1 });
    const after = await Promise.all(people.map((p) => sub(p.sub)));
    expect(after.map((s) => s.ends_at)).toEqual(before.map((s) => s.ends_at));
    expect(after[0].acc).toBe(b); // the plan that ends first moves first
    expect(await subs.revealToCustomer(people[0].order)).toMatchObject({ password: "pw-B" });
    expect(await subs.revealToCustomer(people[1].order)).toBeNull();
    await subs.undoMove(boss, done.batch);
    expect((await sub(people[1].sub)).acc).toBe(a);
    await subs.moveAll(boss, a, "banned");
    const c = await account("C");
    await subs.placeWaiting(boss, "chatgpt");
    expect(await sub(people[1].sub)).toMatchObject({ acc: c, waiting_since: null, ends_at: before[1].ends_at });
  });
  it("prefers an account that outlives the plan, then the fullest", () => {
    const end = new Date("2027-01-20");
    const a = (id: number, used: number, supplierEndsOn: string | null) => ({ id, used, supplierEndsOn, seats: 5, status: "active" as const });
    expect(subs.suggest([a(1, 4, "2027-01-05"), a(2, 1, null), a(3, 3, "2027-02-01"), a(4, 5, null)], end)!.id).toBe(3);
    expect(subs.suggest([a(4, 5, null)], end)).toBeNull();
  });
  it("restarts 30 days for the price of the days used", async () => {
    const a = await account("A"), b = await account("B");
    const { sub: id } = await active(a, ago(12)); // 30 riyals for 30 days
    const offer = await subs.offerRestart(boss, id);
    expect(offer).toMatchObject({ used: 12, left: 18, due: 12, total: 30 });
    await expect(subs.offerRestart(boss, id)).rejects.toThrow("طلب مفتوح");
    expect((await sub(id)).ends_at.getTime()).toBeLessThan(Date.now() + 19 * DAY); // nothing changes before payment
    await send(offer.id);
    await accept(offer.id);
    await subs.activate(boss, offer.id, { accountId: b, seatNote: "" });
    const s = await sub(id);
    expect(s.acc).toBe(b);
    expect(Math.abs(s.ends_at.getTime() - Date.now() - 30 * DAY)).toBeLessThan(10_000);
  });
  it("frees a seat only after the end and with a new password", async () => {
    const a = await account("A", 2);
    const gone = await active(a, ago(31)), stays = await active(a);
    await expect(subs.releaseSeat(boss, stays.sub, "new-password", false)).rejects.toThrow();
    await expect(subs.releaseSeat(boss, gone.sub, "pw-A", false)).rejects.toThrow("غيّر كلمة المرور");
    await subs.releaseSeat(boss, gone.sub, "new-password", false);
    expect((await subs.listAccounts())[0].used).toBe(1);
    expect(await subs.revealToCustomer(stays.order)).toMatchObject({ password: "new-password" });
  });
});

describe("rates and prices", () => {
  it("asks before a big change and can take it back", async () => {
    const [{ rate }] = await sql`select rate::float8 from regions where id = 'san'`;
    const rates = Object.fromEntries((await sql`select id, rate::float8 from regions`).map((r) => [r.id, r.rate]));
    await expect(saveRates(boss, { ...rates, san: 1400 }, false)).rejects.toThrow("تغيّر كبير");
    const id = await saveRates(boss, { ...rates, san: 1400 }, true);
    await undoRates(boss, id);
    expect((await sql`select rate::float8 from regions where id = 'san'`)[0].rate).toBe(rate);
    await expect(savePrice(boss, "chatgpt", "shared", 1, 300, false)).rejects.toThrow("تأكد");
  });
});

describe("notifications", () => {
  const telegram = (status = 200) => {
    const calls: { chat_id: string; text: string }[] = [];
    vi.stubGlobal("fetch", async (_: string, o: { body: string }) => { calls.push(JSON.parse(o.body)); return new Response("{}", { status }); });
    return calls;
  };
  const start = (chat: number, text: string) => readTelegram({ message: { text, chat: { id: chat, type: "private" } } });

  it("links a chat with a code that cannot open the order", async () => {
    const id = await paid();
    const code = chatToken("o", id);
    expect(code.length).toBeLessThanOrEqual(64);
    expect(readToken(code)).toBeNull();
    expect(readChatToken(code.slice(0, -1) + (code.endsWith("A") ? "B" : "A"))).toBeNull();
    await start(77, `/start ${code}`);
    expect((await getOrder(id))!.telegram).toBe(true);
    await start(77, "/stop");
    expect((await getOrder(id))!.telegram).toBe(false);
  });
  it("sends each message once and never a password", async () => {
    const calls = telegram();
    const a = await account("A");
    const id = await paid();
    await start(77, `/start ${chatToken("o", id)}`);
    await accept(id);
    await subs.activate(boss, id, { accountId: a, seatNote: "" });
    await sql`update outbox set due_at = now()`;
    await Promise.all([flushOutbox(), flushOutbox()]);
    await flushOutbox();
    expect(calls.filter((c) => c.text.includes("اشتراكك جاهز"))).toHaveLength(1);
    expect(JSON.stringify(calls)).not.toContain("pw-A");
  });
  it("points the bot at the store, and says why it could not", async () => {
    vi.stubEnv("TELEGRAM_WEBHOOK_SECRET", "hook");
    const calls = telegram();
    expect(await connectBot()).toBeNull();
    expect(JSON.stringify(calls)).toContain("/api/telegram");
    telegram(401);
    expect(await connectBot()).toContain("غير صحيح");
    vi.stubEnv("TELEGRAM_BOT_TOKEN", "");
    expect(await connectBot()).toContain("أضف مفتاح البوت");
    vi.unstubAllEnvs();
  });
  it("forgets a chat that blocked the bot, and retries when Telegram fails", async () => {
    telegram(500);
    await paid();
    await flushOutbox();
    expect((await sql`select count(*)::int as n from outbox where sent_at is null and failed_at is null and due_at > now()`)[0].n).toBeGreaterThan(0);
    await sql`update outbox set due_at = now()`;
    telegram(403);
    await flushOutbox();
    expect((await sql`select telegram_chat_id from staff`)[0].telegram_chat_id).toBeNull();
  });
  it("reminds at 3 days, 1 day and on the day, once each", async () => {
    const a = await account("A");
    const { sub: id, order } = await active(a);
    const noon = new Date(new Date(Date.now() + 30 * DAY).setUTCHours(12, 0, 0, 0));
    await sql`update subscriptions set telegram_chat_id = 88, ends_at = ${noon} where id = ${id}`;
    const end = (await sub(id)).ends_at.getTime();
    for (const h of [80, 72, 71, 48, 24, 23, 5, 4]) await runMinute(new Date(end - h * 3_600_000));
    const sent = await sql`select body from outbox where chat_id = 88`;
    expect(sent).toHaveLength(3);
    expect(sent[0].body).toContain(`/ar/order/`);
    expect(order).toBeTruthy();
  });
  it("alerts reviewers at 10 minutes and the manager at 20", async () => {
    await sql`insert into staff (name, email, role, telegram_chat_id) values ('م', 'r@example.com', 'reviewer', 2)`;
    await paid();
    const late = async (chat: number) => (await sql`select 1 from outbox where chat_id = ${chat} and dedupe like 'late%'`).length;
    await sql`update receipts set submitted_at = now() - interval '12 minutes'`;
    await runMinute(); await runMinute();
    expect([await late(1), await late(2)]).toEqual([0, 1]);
    await sql`update receipts set submitted_at = now() - interval '21 minutes'`;
    await runMinute(); await runMinute();
    expect([await late(1), await late(2)]).toEqual([1, 1]);
  });
});

it("refuses a secret that was changed", () => {
  const s = seal({ a: "سر" });
  expect(unseal(s)).toEqual({ a: "سر" });
  expect(() => unseal(s.slice(0, -4) + "AAAA")).toThrow();
});

describe("statistics", () => {
  it("counts only delivered orders, in the period they were delivered", async () => {
    const free = await productSales(7);
    expect(free.find((p) => p.id === "chatgpt")).toMatchObject({ orders: 0, sar: 0, total: 0, running: 0 });

    const today = await paid(emailOption), old = await paid(emailOption), waiting = await paid(emailOption);
    for (const id of [today, old]) {
      await decide(boss, (await pendingReceipts()).find((r) => r.orderId === id)!.receiptId, { kind: "accept", confirmed: true });
      await subs.activate(boss, id, { accountId: null, seatNote: "" });
    }
    await sql`update orders set updated_at = now() - interval '9 days' where id = ${old}`;
    const [{ price }] = await sql`select price_sar::float8 as price from orders where id = ${waiting}`;

    expect((await productSales(7)).find((p) => p.id === "chatgpt")).toMatchObject({ orders: 1, sar: price, total: 2, running: 2 });
    expect(await summary(7)).toMatchObject({ now: { orders: 1, sar: price, renewals: 0, customers: 1 }, before: { orders: 1, sar: price } });
    expect((await parts(30)).deliveries).toEqual([{ id: "email", name: "email", orders: 2, sar: price * 2 }]);
    expect(await service(7)).toMatchObject({ n: 1, late: 0, lost: 0 });
  });

  it("keeps every step of the period, and puts today last", async () => {
    const o = await paid(emailOption);
    await decide(boss, (await pendingReceipts())[0].receiptId, { kind: "accept", confirmed: true });
    await subs.activate(boss, o, { accountId: null, seatNote: "" });
    for (const p of periods) {
      const points = await series(p);
      expect(points).toHaveLength(p.step ? p.days / p.step : 24);
      expect(points.reduce((n, x) => n + x.orders, 0)).toBe(1);
      if (p.step) expect(points.at(-1)!.orders).toBe(1);
    }
  });
});
