import { after } from "next/server";
import { readToken } from "@/lib/links";
import { flushOutbox } from "@/lib/notify";
import { canPay, getOrder, submitReceipt, type OrderError } from "@/lib/orders";
import { cleanImage, dropReceipt, MAX_UPLOAD, saveReceipt } from "@/lib/receipts";
import { cleanEmail, cleanPhone, cleanTx, okEmail, okPhone, okTx } from "@/lib/validate";

const fail = (error: OrderError, status = 400) => Response.json({ error }, { status });

export async function POST(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const id = readToken((await params).token);
  if (!id) return fail("state", 404);
  if (Number(request.headers.get("content-length") ?? 0) > MAX_UPLOAD + 64_000) return fail("fileSize", 413);

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return fail("file");
  }
  const text = (k: string) => { const v = form.get(k); return typeof v === "string" ? v : ""; };
  const tx = cleanTx(text("tx"));
  const phone = cleanPhone(text("phone"));
  const email = cleanEmail(text("email"));
  const walletId = Number(text("wallet"));
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) return fail("file");
  if (file.size > MAX_UPLOAD) return fail("fileSize", 413);
  if (!okTx(tx)) return fail("tx");
  if (!okPhone(phone)) return fail("phone");
  if (email && !okEmail(email)) return fail("email");
  if (!Number.isSafeInteger(walletId)) return fail("wallet");

  // Checked before the picture is stored, then again under a lock.
  const order = await getOrder(id);
  if (!order) return fail("state", 404);
  if (order.status === "expired") return fail("expired", 409);
  if (!canPay(order.status)) return fail("state", 409);

  const image = await cleanImage(Buffer.from(await file.arrayBuffer()));
  if (!image) return fail("fileType");
  const storageKey = await saveReceipt(id, image);
  try {
    const result = await submitReceipt(id, {
      regionId: text("region"), walletId, tx, phone, email, consent: text("consent") === "1", emailSure: text("emailSure") === "1", storageKey,
    });
    if ("error" in result) {
      await dropReceipt(storageKey);
      return fail(result.error, 409);
    }
    after(() => flushOutbox());
    return Response.json({ ok: true });
  } catch (e) {
    await dropReceipt(storageKey).catch(() => {});
    throw e;
  }
}
