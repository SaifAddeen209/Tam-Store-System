"use server";
import { refresh, updateTag } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { after } from "next/server";
import * as manage from "@/lib/admin/manage";
import { Refusal, Warning, type Result } from "@/lib/admin/result";
import { decide, undoReview } from "@/lib/admin/review";
import * as people from "@/lib/admin/staff";
import type { Role, Staff } from "@/lib/admin/staff";
import * as subs from "@/lib/admin/subs";
import { arCount } from "@/lib/dates";
import { hashIp } from "@/lib/links";
import { connectBot, flushOutbox, whatsappUrl } from "@/lib/notify";
import type { Secret } from "@/lib/secrets";
import { cleanEmail, latin, okEmail } from "@/lib/validate";

const text = (f: FormData, k: string, max = 200) => {
  const v = f.get(k);
  return typeof v === "string" ? v.trim().slice(0, max) : "";
};
const id = (f: FormData, k = "id") => {
  const n = Number(text(f, k));
  if (!Number.isSafeInteger(n) || n < 1) throw new Refusal("اختر من القائمة.");
  return n;
};
/** A positive number typed in Arabic or Latin digits. Null when empty. */
const amount = (f: FormData, k: string, max = 1_000_000_000) => {
  const raw = latin(text(f, k, 30)).replace(/[,٬\s]/g, "").replace("٫", ".");
  if (!raw) return null;
  const n = Number(raw);
  if (!/^\d+(\.\d+)?$/.test(raw) || !(n > 0) || n > max) throw new Refusal(`«${text(f, k, 30)}» ليس رقمًا صحيحًا.`);
  return n;
};
const whole = (f: FormData, k: string, max: number, message: string) => {
  const n = amount(f, k);
  if (n === null || !Number.isInteger(n) || n > max) throw new Refusal(message);
  return n;
};
const confirmed = (f: FormData) => f.get("confirm") === "1";
const customers = (n: number) => arCount(n, "مشترك واحد", "مشتركين", "مشتركين", "مشتركًا");

/** Every action checks the role again: a page that hides a button protects nothing. */
async function act(roles: Role[], work: (staff: Staff) => Promise<Result>): Promise<Result> {
  const staff = await people.currentStaff();
  if (!staff) return { error: "انتهت جلستك. ادخل من جديد." };
  if (roles.length && !roles.includes(staff.role)) return { error: "دورك لا يسمح بهذا." };
  try {
    const result = await work(staff);
    after(() => flushOutbox());
    refresh();
    return result;
  } catch (e) {
    if (e instanceof Warning) return { warn: e.message };
    if (e instanceof Refusal) {
      refresh(); // someone else may have changed what this person sees
      return { error: e.message };
    }
    console.error(e);
    return { error: "حدث خطأ عندنا ولم يُحفظ شيء. حاول مرة أخرى." };
  }
}

/** Shows new prices, rates and products in the store. */
function showCatalog() {
  updateTag("catalog");
}

// ---- Sign-in ----

export async function signIn(_: { error?: string }, form: FormData): Promise<{ error?: string }> {
  const h = await headers();
  const ip = h.get("x-forwarded-for")?.split(",")[0].trim() || "unknown";
  const password = form.get("password");
  const done = await people.login(cleanEmail(text(form, "email", 254)), typeof password === "string" ? password.slice(0, 200) : "", hashIp(ip));
  if ("error" in done) return done;
  await people.setSessionCookie(done.token);
  redirect("/admin");
}
export async function signOutStaff() {
  await people.closeSession();
  redirect("/admin/login");
}
export async function join(_: { error?: string }, form: FormData): Promise<{ error?: string }> {
  const password = form.get("password");
  if (typeof password !== "string" || password !== form.get("again")) return { error: "كلمتا المرور غير متطابقتين." };
  try {
    await people.setSessionCookie(await people.acceptInvite(text(form, "token"), password.slice(0, 200)));
  } catch (e) {
    if (e instanceof Refusal) return { error: e.message };
    throw e;
  }
  redirect("/admin");
}

// ---- Receipts ----

const REVIEW: Role[] = ["manager", "reviewer"];
export const acceptReceipt = async (f: FormData) => act(REVIEW, async (s) => {
  const o = await decide(s, id(f), { kind: "accept", confirmed: confirmed(f) });
  return { ok: `قبلت سند T-${o.number}.`, undo: { kind: "review", id: o.orderId } };
});
export const rejectReceipt = async (f: FormData) => act(REVIEW, async (s) => {
  const o = await decide(s, id(f), { kind: "reject", reason: text(f, "other", 300) || text(f, "reason", 300) });
  return { ok: `رفضت سند T-${o.number}.`, undo: { kind: "review", id: o.orderId } };
});
export const shortReceipt = async (f: FormData) => act(REVIEW, async (s) => {
  const o = await decide(s, id(f), { kind: "short", received: amount(f, "received") ?? 0 });
  return { ok: `طلبنا الباقي من عميل T-${o.number}.`, undo: { kind: "review", id: o.orderId } };
});
export const returnToReview = async (f: FormData) => act(REVIEW, async (s) => ({ ok: `عاد T-${await undoReview(s, text(f, "order"))} إلى المراجعة.` }));

export const undo = async (f: FormData) => act([], async (s) => {
  const kind = text(f, "kind"), key = text(f, "id");
  const may = (...roles: Role[]) => { if (!roles.includes(s.role)) throw new Refusal("دورك لا يسمح بهذا."); };
  if (kind === "review") { may(...REVIEW); await undoReview(s, key); }
  else if (kind === "move") { may(...SEATS); await subs.undoMove(s, key); }
  else if (kind === "rates") { may("manager"); await manage.undoRates(s, Number(key)); showCatalog(); }
  else throw new Refusal("لا يمكن التراجع عن هذا.");
  return { ok: "تراجعنا عن آخر خطوة." };
});

// ---- Activation, accounts and seats ----

const SEATS: Role[] = ["manager", "activator"];
export const activateOrder = async (f: FormData) => act(SEATS, async (s) => {
  const account = text(f, "account");
  const o = await subs.activate(s, text(f, "order"), { accountId: account ? id(f, "account") : null, seatNote: text(f, "seat") });
  return { ok: `فعّلت T-${o.number}، وبدأ العد الآن.`, link: { href: whatsappUrl(o.phone, o.text), label: "إبلاغه بواتساب" } };
});

const accountInput = (f: FormData) => {
  const label = text(f, "label", 60);
  const on = text(f, "supplier");
  if (!label) throw new Refusal("اكتب اسمًا للحساب، مثل ChatGPT-03.");
  if (on && !/^\d{4}-\d{2}-\d{2}$/.test(on)) throw new Refusal("اختر تاريخًا صحيحًا.");
  return {
    label, seats: whole(f, "seats", 100, "اكتب عدد المقاعد، من 1 إلى 100."), supplierEndsOn: on || null,
    secret: { login: text(f, "login"), password: String(f.get("password") ?? "").slice(0, 200), note: text(f, "note", 500) },
  };
};
export const createAccount = async (f: FormData) => act(SEATS, async (s) => {
  const a = accountInput(f);
  if (!a.secret.login || !a.secret.password) throw new Refusal("اكتب بريد الحساب وكلمة مروره.");
  await subs.addAccount(s, { ...a, productId: text(f, "product") });
  return { ok: `أضفت الحساب ${a.label}.` };
});
export const editAccount = async (f: FormData) => act(SEATS, async (s) => {
  const a = accountInput(f);
  await subs.updateAccount(s, id(f), a);
  return { ok: `حفظت الحساب ${a.label}.` };
});
export const accountStatus = async (f: FormData) => act(SEATS, async (s) => {
  const to = text(f, "status");
  if (to !== "active" && to !== "banned" && to !== "retired") throw new Refusal("اختر من القائمة.");
  await subs.setAccountStatus(s, id(f), to);
  return { ok: to === "active" ? "عاد الحساب للعمل." : to === "banned" ? "أوقفت الحساب. انقل مشتركيه الآن." : "أزلت الحساب من القائمة." };
});
export async function readAccount(accountId: number): Promise<{ secret: Secret } | { error: string }> {
  const staff = await people.currentStaff();
  if (!staff || !SEATS.includes(staff.role)) return { error: "دورك لا يسمح بهذا." };
  try {
    return { secret: await subs.revealAccount(staff, Number(accountId)) };
  } catch (e) {
    if (e instanceof Refusal) return { error: e.message };
    throw e;
  }
}

const moved = (d: { batch: string; moved: number; waiting: number }): Result => ({
  ok: [d.moved && `نقلت ${customers(d.moved)}، وتاريخ الانتهاء ثابت.`, d.waiting && `${customers(d.waiting)} بانتظار مقعد.`].filter(Boolean).join(" "),
  undo: { kind: "move", id: d.batch },
});
export const moveSeat = async (f: FormData) => act(SEATS, async (s) => moved(await subs.moveOne(s, id(f), id(f, "to"), text(f, "reason") || "problem")));
export const moveAccount = async (f: FormData) => act(SEATS, async (s) => moved(await subs.moveAll(s, id(f), "banned")));
export const seatWaiting = async (f: FormData) => act(SEATS, async (s) => moved(await subs.placeWaiting(s, text(f, "product"))));
export const offerRestart = async (f: FormData) => act(SEATS, async (s) => {
  const o = await subs.offerRestart(s, id(f));
  return { ok: `أنشأت طلب الدفع T-${o.number}.`, link: o.phone ? { href: whatsappUrl(o.phone, o.text), label: "إرساله بواتساب" } : undefined };
});
export const freeSeat = async (f: FormData) => act(SEATS, async (s) => {
  if (f.get("removed") !== "1") throw new Refusal("أخرج العميل من الحساب أولًا، ثم ضع العلامة.");
  await subs.releaseSeat(s, id(f), String(f.get("password") ?? "").trim().slice(0, 200), confirmed(f));
  return { ok: "تحرر المقعد، ووصلت كلمة المرور الجديدة إلى صفحات الباقين." };
});

// ---- Products, rates, wallets and staff: managers only ----

const catalog = (work: (staff: Staff) => Promise<Result>) => act(["manager"], async (s) => {
  const result = await work(s);
  showCatalog();
  return result;
});
export const saveProduct = async (f: FormData) => {
  let slug = "";
  const isNew = !text(f, "id");
  const result = await catalog(async (s) => {
    const name = text(f, "name", 80);
    if (!name) throw new Refusal("اكتب اسم المنتج.");
    slug = await manage.saveProduct(s, text(f, "id") || null, {
      name, categoryId: text(f, "category"), taglineAr: text(f, "taglineAr") || null, taglineEn: text(f, "taglineEn") || null,
      featured: text(f, "featured") ? whole(f, "featured", 99, "ترتيب المختارة رقم من 1 إلى 99.") : null,
      inStock: f.get("inStock") === "1", active: f.get("active") === "1",
    });
    return { ok: `حفظت ${name}.` };
  });
  if (isNew && slug) redirect(`/admin/products/${slug}`);
  return result;
};
const delivery = (f: FormData) => (text(f, "delivery") === "email" ? "email" as const : "shared" as const);
export const savePrice = async (f: FormData) => catalog(async (s) => {
  const price = amount(f, "price", 100_000);
  if (price === null) throw new Refusal("اكتب السعر بالريال السعودي.");
  await manage.savePrice(s, text(f, "id"), delivery(f), whole(f, "months", 24, "المدة من شهر إلى 24 شهرًا."), Math.round(price * 100) / 100, confirmed(f));
  return { ok: "حفظت السعر، وظهر في المتجر. الطلبات المفتوحة تبقى بسعرها." };
});
export const removePrice = async (f: FormData) => catalog(async (s) => {
  await manage.savePrice(s, text(f, "id"), delivery(f), whole(f, "months", 24, "المدة غير صحيحة."), null, true);
  return { ok: "أزلت هذا السعر من المتجر." };
});
export const saveRates = async (f: FormData) => catalog(async (s) => {
  const rates: Record<string, number | null> = {};
  for (const [k] of f) if (k.startsWith("rate-")) rates[k.slice(5)] = amount(f, k, 1_000_000);
  const logId = await manage.saveRates(s, rates, confirmed(f));
  return { ok: "حفظت الأسعار. الطلبات المفتوحة تبقى بسعرها.", undo: { kind: "rates", id: String(logId) } };
});
export const saveWallet = async (f: FormData) => act(["manager"], async (s) => {
  const name = text(f, "name", 80), number = text(f, "number", 60);
  if (!name || !number) throw new Refusal("اكتب اسم المحفظة ورقمها.");
  await manage.saveWallet(s, text(f, "id") ? id(f) : null, {
    name, number, holder: text(f, "holder", 80) || null, regions: f.getAll("region").map(String), active: f.get("active") === "1",
  });
  return { ok: `حفظت ${name}.` };
});

const role = (f: FormData): Role => {
  const r = text(f, "role");
  if (r !== "manager" && r !== "reviewer" && r !== "activator") throw new Refusal("اختر الدور.");
  return r;
};
const inviteLink = (path: string) => `${process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000"}${path}`;
export const createStaff = async (f: FormData) => act(["manager"], async (s) => {
  const name = text(f, "name", 60), email = cleanEmail(text(f, "email", 254));
  if (!name || !okEmail(email)) throw new Refusal("اكتب الاسم وبريدًا صحيحًا.");
  const path = await people.addStaff(s, { name, email, role: role(f) });
  return { ok: `أضفت ${name}. انسخ رابط الدخول وأرسله إليه، ويعمل مرة واحدة خلال 48 ساعة.`, link: { href: inviteLink(path), label: "copy" } };
});
export const linkBot = async () => act(["manager"], async () => {
  const problem = await connectBot();
  if (problem) throw new Refusal(problem);
  return { ok: "ارتبط البوت بالمتجر. فعّل الآن تنبيهاتك." };
});
export const editStaff = async (f: FormData) => act(["manager"], async (s) => {
  await people.updateStaff(s, id(f), { role: role(f), active: f.get("active") === "1" });
  return { ok: "حفظت التغيير." };
});
export const resetStaff = async (f: FormData) => act(["manager"], async (s) => {
  const path = await people.resetStaff(s, id(f));
  return { ok: "انتهت جلساته وكلمة مروره القديمة. انسخ الرابط الجديد وأرسله إليه.", link: { href: inviteLink(path), label: "copy" } };
});
