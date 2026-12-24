import { freeSeat } from "@/app/admin/actions";
import { Act } from "@/components/admin/act";
import { Ends, Head, Table, Tag } from "@/components/admin/bits";
import { requireStaff } from "@/lib/admin/staff";
import { seatsEnded, seatsEnding, type Seat } from "@/lib/admin/subs";
import { inDays, daysUntil, showDate } from "@/lib/dates";
import { renewalMessage, whatsappUrl } from "@/lib/notify";

export const metadata = { title: "التجديد" };
const Wa = ({ s }: { s: Seat }) => (s.phone
  ? <a className="btn line" href={whatsappUrl(s.phone, renewalMessage(s))} target="_blank" rel="noreferrer">واتساب</a> : null);

export default async function Renewals() {
  await requireStaff("manager", "activator");
  const [soon, ended] = await Promise.all([seatsEnding(), seatsEnded()]);
  return (
    <>
      <Head title="التجديد" text="تيليجرام يذكّر تلقائيًا من فعّله، وواتساب بضغطة منك." />
      <section className="box">
        <h2>ينتهي قريبًا</h2>
        {!soon.length ? <p className="mute">لا ينتهي أي اشتراك خلال 3 أيام.</p> : (
          <Table cols={["العميل", "الاشتراك", { name: "الحساب", opt: true }, "ينتهي", { name: "تيليجرام", opt: true }, ""]}>
            {soon.map((s) => (
              <tr key={s.id}>
                <th scope="row"><bdi dir="ltr">{s.name}</bdi></th>
                <td><bdi>{s.product}</bdi></td>
                <td className="opt"><bdi dir="ltr">{s.account ?? "على بريده"}</bdi></td>
                <td><Ends at={s.endsAt} /></td>
                <td className="opt">{s.telegram ? "مفعّل" : "غير مفعّل"}</td>
                <td className="end"><Wa s={s} /></td>
              </tr>
            ))}
          </Table>
        )}
      </section>
      <section className="box">
        <h2>انتهى ولم يجدد</h2>
        <p className="mute">يتحرر المقعد بعد إخراج العميل وتغيير كلمة المرور.</p>
        {!ended.length && <p style={{ marginTop: 10 }}>لا توجد مقاعد تنتظر التحرير.</p>}
        {ended.map((s) => (
          <div key={s.id} className="two a" style={{ borderTop: "1px solid var(--rule)", paddingBlock: 16, marginTop: 14 }}>
            <div className="stack-s">
              <h3><bdi dir="ltr">{s.name}</bdi>، <bdi dir="ltr">{s.account}</bdi></h3>
              <p>انتهى {inDays(daysUntil(s.endsAt))}، {showDate(s.endsAt)}. {s.accountStatus === "banned" && <Tag tone="r">الحساب موقوف</Tag>}</p>
              <div><Wa s={s} /></div>
            </div>
            <Act action={freeSeat} label="تحرير المقعد" kind="gold">
              <input type="hidden" name="id" value={s.id} />
              <label className="check"><input type="checkbox" name="removed" value="1" /><span>أخرجت العميل من الحساب</span></label>
              {s.accountStatus === "active" && (
                <>
                  <label className="lab" htmlFor={`p-${s.id}`}>كلمة المرور الجديدة</label>
                  <input className="f" id={`p-${s.id}`} name="password" dir="ltr" maxLength={200} autoComplete="off" />
                  <p className="mute small">تظهر للباقين في صفحات طلباتهم فور الحفظ.</p>
                </>
              )}
            </Act>
          </div>
        ))}
      </section>
    </>
  );
}
