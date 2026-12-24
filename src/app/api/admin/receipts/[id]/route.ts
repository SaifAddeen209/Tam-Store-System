import { receiptKey } from "@/lib/admin/review";
import { currentStaff } from "@/lib/admin/staff";
import { readReceipt } from "@/lib/receipts";

/** Receipt pictures are private: only those who review payments open them. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const staff = await currentStaff();
  if (!staff || staff.role === "activator") return new Response(null, { status: 404 });
  const id = Number((await params).id);
  const key = Number.isSafeInteger(id) ? await receiptKey(id) : null;
  const image = key ? await readReceipt(key) : null;
  if (!image) return new Response(null, { status: 404 });
  return new Response(image, { headers: { "content-type": "image/webp", "cache-control": "private, no-store" } });
}
