import { execFileSync } from "node:child_process";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { amountDue, cancelOrder, createOrder, getOrder, listOrders, submitReceipt } from "@/lib/orders";

const url = process.env.DATABASE_URL!;
if (!new URL(url).pathname.endsWith("_test")) throw new Error("These tests erase data: use a database whose name ends in _test");

let shared = 0, email = 0, wallets: { id: number; region_ids: string[] }[] = [];

beforeAll(async () => {
  await db().unsafe("drop schema public cascade; create schema public; drop type if exists order_status");
  execFileSync("node", ["scripts/migrate.mjs", "--demo"], { env: { ...process.env, DATABASE_URL: url } });
  const options = await db()`select id::int, delivery from product_options where product_id = 'chatgpt' and months = 1`;
  shared = options.find((o) => o.delivery === "shared")!.id;
  email = options.find((o) => o.delivery === "email")!.id;
  wallets = await db()`select id::int, region_ids from wallets order by id`;
});
beforeEach(() => db()`truncate orders cascade`.then(() => {}));
afterAll(() => db().end());

async function make(optionId = shared, ipHash = "ip") {
  const r = await createOrder({ optionId, regionId: "san", lang: "ar", ipHash });
  if ("error" in r) throw new Error(r.error);
  return r.id;
}
const receipt = (over = {}) => ({
  regionId: "san", walletId: wallets[0].id, tx: "77120458", phone: "+967771234567", email: "", consent: true,
  storageKey: `k-${Math.random()}`, ...over,
});

describe("orders", () => {
  it("copies the product, price and rates", async () => {
    const o = (await getOrder(await make()))!;
    expect(o).toMatchObject({ status: "awaiting_payment", product: "ChatGPT", price: 30, months: 1, regionId: "san" });
    expect(o.number).toBeGreaterThan(1000);
    expect(o.rates).toHaveLength(8);
  });

  it("keeps the rate when the manager changes it", async () => {
    const id = await make();
    await db()`update regions set rate = 200 where id = 'san'`;
    try {
      expect(amountDue((await getOrder(id))!, "san")).toBe(4200);
    } finally {
      await db()`update regions set rate = 140 where id = 'san'`;
    }
  });

  it("refuses an option that is off or out of stock", async () => {
    await db()`update products set in_stock = false where id = 'chatgpt'`;
    try {
      expect(await createOrder({ optionId: shared, regionId: "san", lang: "ar", ipHash: "x" })).toEqual({ error: "option" });
    } finally {
      await db()`update products set in_stock = true where id = 'chatgpt'`;
    }
  });

  it("limits how many orders one address makes in an hour", async () => {
    for (let i = 0; i < 40; i++) await make(shared, "busy");
    expect(await createOrder({ optionId: shared, regionId: "san", lang: "ar", ipHash: "busy" })).toEqual({ error: "limit" });
    await make(shared, "other");
  });

  it("records one receipt when it is sent twice at once", async () => {
    const id = await make();
    const results = await Promise.all([submitReceipt(id, receipt()), submitReceipt(id, receipt()), submitReceipt(id, receipt())]);
    expect(results.filter((r) => "ok" in r)).toHaveLength(1);
    expect(await db()`select 1 from receipts where order_id = ${id}`).toHaveLength(1);
    expect(await getOrder(id)).toMatchObject({ status: "reviewing", amount: 4200, phone: "+967771234567" });
  });

  it("refuses a wallet of another country", async () => {
    const gulf = wallets.find((w) => w.region_ids.includes("sar"))!;
    expect(await submitReceipt(await make(), receipt({ walletId: gulf.id }))).toEqual({ error: "wallet" });
  });

  it("needs an email when the plan goes on the customer's own account", async () => {
    const id = await make(email);
    expect(await submitReceipt(id, receipt())).toEqual({ error: "email" });
    expect(await submitReceipt(id, receipt({ email: "a@b.co" }))).toEqual({ ok: true });
  });

  it("expires after 24 hours without a receipt", async () => {
    const id = await make();
    await db()`update orders set expires_at = now() - interval '1 minute' where id = ${id}`;
    expect((await getOrder(id))!.status).toBe("expired");
    expect(await submitReceipt(id, receipt())).toEqual({ error: "expired" });
  });

  it("does not expire once a receipt was sent, even if it is rejected", async () => {
    const id = await make();
    await submitReceipt(id, receipt());
    await db()`update orders set status = 'rejected', expires_at = now() - interval '1 day' where id = ${id}`;
    expect((await getOrder(id))!.status).toBe("rejected");
    expect(await submitReceipt(id, receipt())).toEqual({ ok: true });
  });

  it("asks only for the rest of a short payment, in the same currency", async () => {
    const id = await make();
    await submitReceipt(id, receipt());
    await db()`update orders set status = 'underpaid', amount_received = 4000 where id = ${id}`;
    const o = (await getOrder(id))!;
    expect(amountDue(o, "san")).toBe(200);
    expect(amountDue(o, "sar")).toBeNull();
    expect(await submitReceipt(id, receipt({ tx: "99999" }))).toEqual({ ok: true });
    expect((await getOrder(id))!.amount).toBe(4200);
    const [last] = await db()`select amount::float8 from receipts where order_id = ${id} order by id desc limit 1`;
    expect(last.amount).toBe(200);
  });

  it("cancels only before a receipt", async () => {
    const a = await make();
    expect(await cancelOrder(a)).toBe(true);
    expect(await submitReceipt(a, receipt())).toEqual({ error: "state" });
    const b = await make();
    await submitReceipt(b, receipt());
    expect(await cancelOrder(b)).toBe(false);
  });

  it("lists only the orders asked for", async () => {
    const a = await make();
    await make();
    expect((await listOrders([a], null)).map((o) => o.id)).toEqual([a]);
    expect(await listOrders([], null)).toHaveLength(0);
  });

  it("leaves every table closed to the public API", async () => {
    expect(await db()`select relname from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and not relrowsecurity`).toHaveLength(0);
  });
});
