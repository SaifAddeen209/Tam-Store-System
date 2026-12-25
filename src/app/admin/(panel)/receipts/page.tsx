import Link from "next/link";
import { acceptReceipt, rejectReceipt, shortReceipt } from "@/app/admin/actions";
import { Act } from "@/components/admin/act";
import { Head, kindName, No, Row, Tag } from "@/components/admin/bits";
import { AppIcon } from "@/components/app-icon";
import { pendingReceipts } from "@/lib/admin/review";
import { requireStaff } from "@/lib/admin/staff";
import { arCount } from "@/lib/dates";

export const metadata = { title: "مراجعة السندات" };
const reasons = [
  "رقم العملية غير واضح. صوّر السند كاملًا بحيث يظهر المبلغ ورقم العملية.",
  "هذا السند مستخدم في طلب آخر. أرسل سند هذا الطلب.",
  "لم يصل المبلغ إلى محفظتنا بعد. تأكد من رقم المحفظة ثم أرسل السند.",
];

export default async function Receipts({ searchParams }: PageProps<"/admin/receipts">) {
  await requireStaff("manager", "reviewer");
  const [list, { r }] = await Promise.all([pendingReceipts(), searchParams]);
  const now = list.find((x) => String(x.receiptId) === r) ?? list[0];
  return (
    <>
      <Head title="مراجعة السندات" text="الأقدم أولًا. الوعد للعميل من 10 إلى 30 دقيقة." />
      {!now ? <p className="box">راجعت كل السندات. يظهر الجديد هنا وحده.</p> : (
        <div className="two q">
          <div className="stack-s" style={{ gap: 10 }}>
            {list.map((x) => (
              <Link key={x.receiptId} className="pick" scroll={false} prefetch={false} href={`/admin/receipts?r=${x.receiptId}`} aria-current={x === now}>
                <span><strong><No n={x.number} /></strong><span className={x.minutes >= 10 ? "tag r" : "mute small"}>{x.minutes < 1 ? "الآن" : `قبل ${arCount(x.minutes, "دقيقة", "دقيقتين", "دقائق", "دقيقة")}`}</span></span>
                <span><bdi>{x.product}</bdi>{x.duplicates.length > 0 ? <Tag tone="r">رقم مكرر</Tag> : <span className="mute small">{x.due}</span>}</span>
              </Link>
            ))}
          </div>
          <section className="box det" key={now.receiptId}>
            <a className="receipt" href={`/api/admin/receipts/${now.receiptId}`} target="_blank" rel="noreferrer">
              {/* Private and already small, so it skips the public image optimizer. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/api/admin/receipts/${now.receiptId}`} alt={`صورة سند الطلب T-${now.number}. افتحها بالحجم الكامل`} />
            </a>
            <div className="stack-s">
              <h2 className="who" style={{ fontSize: 21 }}><AppIcon id={now.productId} name={now.product} size={44} /><span><bdi>{now.product}</bdi>، طلب <No n={now.number} /></span></h2>
              {now.duplicates.length > 0
                ? <p className="note r" style={{ margin: 0 }}>رقم العملية مستخدم في {now.duplicates.map((n, i) => <span key={n}>{i > 0 && "، "}<Link href={`/admin/orders/${n}`}><No n={n} /></Link></span>)}.</p>
                : <p className="note g" style={{ margin: 0 }}>رقم العملية جديد. طابق المبلغ مع محفظتك.</p>}
              <dl>
                <Row name="المطلوب"><span style={{ fontSize: 20 }}>{now.due}</span></Row>
                {now.received && <Row name="وصل قبله">{now.received}</Row>}
                <Row name="رقم العملية"><bdi dir="ltr">{now.tx}</bdi></Row>
                <Row name="المحفظة">{now.wallet} <bdi dir="ltr" className="mute">{now.walletNumber}</bdi></Row>
                <Row name="الدولة">{now.region}</Row>
                <Row name="النوع">{kindName[now.kind]}</Row>
                <Row name="العميل"><bdi dir="ltr">{now.phone}</bdi></Row>
              </dl>
              <Act action={acceptReceipt} label="قبول والانتقال إلى التالي" kind="gold"><input type="hidden" name="id" value={now.receiptId} /></Act>
              <details>
                <summary className="btn line">المبلغ ناقص</summary>
                <Act action={shortReceipt} label="طلب الباقي من العميل">
                  <input type="hidden" name="id" value={now.receiptId} />
                  <label className="lab" htmlFor="received">المبلغ الذي وصل في هذا السند ({now.symbol})</label>
                  <input className="f" id="received" name="received" inputMode="decimal" dir="ltr" autoComplete="off" required />
                </Act>
              </details>
              <details>
                <summary className="btn bad">رفض السند</summary>
                <Act action={rejectReceipt} label="تأكيد الرفض" kind="bad" className="stack-s">
                  <input type="hidden" name="id" value={now.receiptId} />
                  <div>
                    <label className="lab" htmlFor="reason">السبب، ويراه العميل</label>
                    <select className="f" id="reason" name="reason">{reasons.map((x) => <option key={x}>{x}</option>)}</select>
                  </div>
                  <div>
                    <label className="lab" htmlFor="other">سبب آخر (اختياري)</label>
                    <input className="f" id="other" name="other" maxLength={300} autoComplete="off" />
                  </div>
                </Act>
              </details>
            </div>
          </section>
        </div>
      )}
    </>
  );
}
