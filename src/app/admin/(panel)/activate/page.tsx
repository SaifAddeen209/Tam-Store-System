import Link from "next/link";
import { activateOrder } from "@/app/admin/actions";
import { Act } from "@/components/admin/act";
import { deliveryName, Head, kindName, No, Row, Table, Tag } from "@/components/admin/bits";
import { AppIcon } from "@/components/app-icon";
import { requireStaff } from "@/lib/admin/staff";
import { listAccounts, recentlyDelivered, suggest, toActivate, type Account, type ToActivate } from "@/lib/admin/subs";
import { addDays, arCount, arDays, showDate, showTime } from "@/lib/dates";
import { customerText, whatsappUrl } from "@/lib/notify";

export const metadata = { title: "التفعيل" };

export default async function Activate() {
  await requireStaff("manager", "activator");
  const [list, accounts, recent] = await Promise.all([toActivate(), listAccounts(), recentlyDelivered()]);
  return (
    <>
      <Head title="التفعيل" text="يبدأ عدّ الأيام من لحظة الضغط على تم التفعيل." />
      {!list.length && <p className="box">لا توجد طلبات تنتظر التفعيل.</p>}
      {list.map((o) => <Order key={o.orderId} o={o} accounts={accounts.filter((a) => a.productId === o.productId)} />)}
      {recent.length > 0 && (
        <section className="box">
          <h2>آخر ما سُلّم</h2>
          <Table cols={["الطلب", "الاشتراك", { name: "الوقت", opt: true }, ""]}>
            {recent.map((o) => (
              <tr key={o.orderId}>
                <th scope="row"><Link href={`/admin/orders/${o.number}`} prefetch={false}><No n={o.number} /></Link></th>
                <td><bdi>{o.product}</bdi></td>
                <td className="opt">{showTime(o.at)}</td>
                <td className="end"><a className="btn line" href={whatsappUrl(o.phone, customerText("ready", o.lang, o.product, o.orderId))} target="_blank" rel="noreferrer">واتساب</a></td>
              </tr>
            ))}
          </Table>
        </section>
      )}
    </>
  );
}

function Order({ o, accounts }: { o: ToActivate; accounts: Account[] }) {
  const now = new Date();
  const from = o.kind === "renewal" && o.endsAt && o.endsAt > now ? o.endsAt : now;
  const end = addDays(from, o.termDays);
  const free = accounts.filter((a) => a.status === "active" && (a.used < a.seats || a.id === o.accountId));
  const best = suggest(free, end);
  const needsSeat = o.delivery === "shared" && !o.keeps;
  return (
    <section className="box det">
      <div>
        <h2 className="who"><AppIcon id={o.productId} name={o.product} size={40} /><span><bdi>{o.product}</bdi>، طلب <No n={o.number} /></span></h2>
        <dl>
          <Row name="النوع">{kindName[o.kind]}، {deliveryName[o.delivery]}</Row>
          <Row name="المدة">{arDays(o.termDays)}</Row>
          <Row name="ينتهي">{showDate(end)}</Row>
          {o.delivery === "email" && <Row name="بريد العميل"><bdi dir="ltr">{o.email}</bdi></Row>}
          <Row name="ينتظر منذ"><Tag tone={o.minutes >= 20 ? "r" : ""}>{arCount(o.minutes, "دقيقة", "دقيقتين", "دقائق", "دقيقة")}</Tag></Row>
        </dl>
      </div>
      {needsSeat && !free.length ? (
        <div className="stack-s">
          <p className="note y" style={{ margin: 0 }}>لا يوجد مقعد متاح لهذا الاشتراك.</p>
          <Link className="btn gold" href={`/admin/accounts?p=${o.productId}`}>إضافة حساب</Link>
        </div>
      ) : (
        <Act action={activateOrder} label="تم التفعيل" kind="gold" className="stack-s">
          <input type="hidden" name="order" value={o.orderId} />
          {o.delivery === "email" && <p>فعّل الاشتراك على بريد العميل عند المزوّد، ثم اضغط الزر.</p>}
          {o.keeps && <p>يبقى العميل في حسابه <bdi dir="ltr"><strong>{o.account}</strong></bdi>، وتضاف الأيام إلى تاريخه.</p>}
          {needsSeat && (
            <>
              <div>
                <label className="lab" htmlFor={`a-${o.number}`}>الحساب</label>
                <select className="f" id={`a-${o.number}`} name="account" defaultValue={best?.id}>
                  {free.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.label}، {arCount(a.seats - a.used, "مقعد واحد", "مقعدان", "مقاعد", "مقعدًا")}{a.supplierEndsOn && new Date(a.supplierEndsOn) < end ? "، ينتهي قبل العميل" : ""}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="lab" htmlFor={`s-${o.number}`}>ملف العميل أو رمزه (اختياري)</label>
                <input className="f" id={`s-${o.number}`} name="seat" maxLength={200} autoComplete="off" placeholder="مثل: الملف 3، الرمز 1234" />
              </div>
            </>
          )}
        </Act>
      )}
    </section>
  );
}
