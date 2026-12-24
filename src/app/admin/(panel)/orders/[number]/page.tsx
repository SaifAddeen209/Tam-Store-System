import Link from "next/link";
import { notFound } from "next/navigation";
import { returnToReview } from "@/app/admin/actions";
import { Act } from "@/components/admin/act";
import { deliveryName, Head, kindName, Row, statusName, Tag } from "@/components/admin/bits";
import { orderHistory, orderIdByNumber, orderReceipts } from "@/lib/admin/manage";
import { requireStaff } from "@/lib/admin/staff";
import { getSubscription } from "@/lib/admin/subs";
import { showDate, showTime } from "@/lib/dates";
import { format } from "@/lib/money";
import { orderUrl, whatsappUrl } from "@/lib/notify";
import { getOrder } from "@/lib/orders";

export const metadata = { title: "تفاصيل الطلب" };
const events: Record<string, string> = {
  created: "أُنشئ الطلب", cancelled: "ألغى العميل الطلب", receipt_sent: "أرسل العميل السند", review_undone: "أعاد السند إلى المراجعة", activated: "فعّل الاشتراك",
};
const decisions: Record<string, string> = { accept: "قبل السند", reject: "رفض السند", short: "سجّل مبلغًا ناقصًا" };

export default async function OrderPage({ params }: PageProps<"/admin/orders/[number]">) {
  const staff = await requireStaff();
  const n = Number((await params).number);
  const id = Number.isSafeInteger(n) ? await orderIdByNumber(n) : null;
  const o = id ? await getOrder(id) : null;
  if (!o) notFound();
  const [history, receipts, sub] = await Promise.all([orderHistory(o.id), orderReceipts(o.id), getSubscription(o.id)]);
  const region = o.rates.find((r) => r.id === o.regionId);
  const money = (x: number | null) => (x === null || !region ? "لم يُحدد بعد" : format(x, region.decimals, region.symbolAr));
  const [status, tone] = statusName[o.status];
  // A customer's own link opens the account details, so payment reviewers do not get it.
  const link = staff.role === "reviewer" ? null : orderUrl(o.id, "ar");
  return (
    <>
      <Head title={`طلب T-${o.number}`}><Tag tone={tone}>{status}</Tag></Head>
      <div className="two a">
        <section className="box">
          <h2><bdi>{o.product}</bdi></h2>
          <dl>
            <Row name="النوع">{kindName[o.kind]}، {deliveryName[o.delivery]}</Row>
            <Row name="السعر">{format(o.price, 2, "ر.س")}</Row>
            <Row name="المطلوب">{money(o.amount)}</Row>
            {o.received !== null && <Row name="وصل">{money(o.received)}</Row>}
            {o.note && <Row name="سبب الرفض">{o.note}</Row>}
            {o.phone && <Row name="الجوال"><bdi dir="ltr">{o.phone}</bdi></Row>}
            {o.email && <Row name="البريد"><bdi dir="ltr">{o.email}</bdi></Row>}
            {sub && <Row name={sub.endsAt > new Date() ? "ينتهي" : "انتهى"}>{showDate(sub.endsAt)}</Row>}
          </dl>
          <div className="acts" style={{ marginTop: 14 }}>
            {o.phone && <a className="btn line" target="_blank" rel="noreferrer" href={whatsappUrl(o.phone, `مرحبًا، بخصوص طلبك T-${o.number} (${o.product}).${link ? `\n${link}` : ""}`)}>واتساب</a>}
            {link && <a className="btn line" target="_blank" rel="noreferrer" href={link}>صفحة العميل</a>}
          </div>
          {o.status === "activating" && staff.role !== "activator" && (
            <details>
              <summary>قُبل السند بالخطأ؟</summary>
              <Act action={returnToReview} label="إعادة السند إلى المراجعة" kind="bad"><input type="hidden" name="order" value={o.id} /></Act>
            </details>
          )}
        </section>
        <div className="stack">
          <section className="box">
            <h2>ما حدث</h2>
            <ol>
              {history.map((e, i) => (
                <li className="kv" key={i} style={{ display: "block" }}>
                  <strong>{e.type === "reviewed" ? decisions[e.data.decision ?? ""] : events[e.type] ?? e.type}</strong>{e.data.tx && <> <bdi dir="ltr">{e.data.tx}</bdi></>}
                  <span className="mute small" style={{ display: "block" }}>{e.who ?? "العميل"}، {showTime(e.at)}</span>
                </li>
              ))}
            </ol>
          </section>
          {receipts.length > 0 && staff.role !== "activator" && (
            <section className="box stack-s">
              <h2>السندات</h2>
              {receipts.map((r) => (
                <a key={r.id} className="receipt" href={`/api/admin/receipts/${r.id}`} target="_blank" rel="noreferrer">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={`/api/admin/receipts/${r.id}`} alt={`سند رقم عمليته ${r.tx}`} loading="lazy" />
                </a>
              ))}
            </section>
          )}
        </div>
      </div>
      <p><Link href="/admin/orders">كل الطلبات</Link></p>
    </>
  );
}
