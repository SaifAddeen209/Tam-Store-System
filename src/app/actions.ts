"use server";
import { cookies, headers } from "next/headers";
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import * as subs from "@/lib/admin/subs";
import { authClient, loginEnabled } from "@/lib/auth";
import { rememberOrder } from "@/lib/device";
import { isLang, type Lang } from "@/lib/i18n";
import { hashIp, orderToken, readToken } from "@/lib/links";
import { flushOutbox, site, tellTeam } from "@/lib/notify";
import { db } from "@/lib/db";
import type { Secret } from "@/lib/secrets";
import { cancelOrder, createOrder, getOrder, type OrderError } from "@/lib/orders";

const asLang = (v: unknown): Lang => (typeof v === "string" && isLang(v) ? v : "ar");

export async function startOrder(_: { error?: OrderError }, form: FormData): Promise<{ error?: OrderError }> {
  const lang = asLang(form.get("lang"));
  const optionId = Number(form.get("option"));
  if (!Number.isSafeInteger(optionId) || optionId < 1) return { error: "option" };
  const h = await headers();
  // On Vercel the first address is the visitor's own; a client cannot forge it there.
  const ip = h.get("x-forwarded-for")?.split(",")[0].trim() || "unknown";
  const region = form.get("region");
  const made = await createOrder({ optionId, regionId: typeof region === "string" ? region : null, lang, ipHash: hashIp(ip) });
  if ("error" in made) return made;
  const token = orderToken(made.id);
  await rememberOrder(token);
  after(() => flushOutbox());
  redirect(`/${lang}/order/${token}`);
}

/** Cancels an unpaid order. `next` says where the customer goes after it. */
export async function dropOrder(form: FormData) {
  const lang = asLang(form.get("lang"));
  const token = String(form.get("token"));
  const id = readToken(token);
  if (!id) redirect(`/${lang}`);
  await cancelOrder(id);
  const order = form.get("next") === "product" ? await getOrder(id) : null;
  redirect(order ? `/${lang}/p/${order.productId}` : `/${lang}/order/${token}`);
}

export async function signInGoogle(form: FormData) {
  const lang = asLang(form.get("lang"));
  if (!loginEnabled) redirect(`/${lang}/orders`);
  const site = process.env.NEXT_PUBLIC_SITE_URL;
  const { data, error } = await (await authClient()).auth.signInWithOAuth({
    provider: "google", options: { redirectTo: `${site}/auth/callback?lang=${lang}` },
  });
  redirect(error || !data.url ? `/${lang}/orders?login=failed` : data.url);
}

export async function signOut(form: FormData) {
  const lang = asLang(form.get("lang"));
  if (loginEnabled) await (await authClient()).auth.signOut();
  // A shared device must not keep showing the orders of whoever left.
  (await cookies()).delete("tam_orders");
  redirect(`/${lang}/orders`);
}

/** Opens a renewal order for the subscription behind this order. */
export async function renewOrder(form: FormData) {
  const lang = asLang(form.get("lang"));
  const token = String(form.get("token"));
  const id = readToken(token);
  const made = id ? await subs.renew(id) : null;
  if (!made || "error" in made) redirect(`/${lang}/order/${token}?renew=off`);
  const next = orderToken(made.id);
  await rememberOrder(next);
  redirect(`/${lang}/order/${next}`);
}

/** The password leaves the server only when the customer asks to see it. */
export async function showAccount(token: string): Promise<(Secret & { seat: string }) | null> {
  const id = readToken(String(token));
  const account = id ? await subs.revealToCustomer(id) : null;
  if (!account) refresh(); // the plan ended or its account stopped while the page was open
  return account;
}

export async function reportBroken(form: FormData) {
  const id = readToken(String(form.get("token")));
  const s = id ? await subs.reportProblem(id) : null;
  if (s) {
    await tellTeam(db(), ["manager", "activator"], `عميل الطلب T-${s.number} (${s.product}) يقول إن الحساب ${s.label} لا يعمل.\n${site()}/admin/accounts`, `problem:${id}:${Date.now()}`);
    after(() => flushOutbox());
  }
  refresh();
}
