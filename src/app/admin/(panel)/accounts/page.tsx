import Link from "next/link";
import { accountStatus, createAccount, editAccount, moveAccount, moveSeat, offerRestart, seatWaiting } from "@/app/admin/actions";
import { Act } from "@/components/admin/act";
import { Ends, Head, No, Row, Seats, Table, Tag } from "@/components/admin/bits";
import { ShowAccount } from "@/components/admin/secret";
import { listProducts } from "@/lib/admin/manage";
import { requireStaff } from "@/lib/admin/staff";
import { listAccounts, seatsInTrouble, seatsOf, suggest, usedValue, type Account, type Seat } from "@/lib/admin/subs";
import { arCount, arDays, daysUntil, showDate } from "@/lib/dates";
import { format } from "@/lib/money";

export const metadata = { title: "الحسابات المشتركة" };
const seatsLeft = (n: number) => arCount(n, "مقعد واحد", "مقعدان", "مقاعد", "مقعدًا");
const people = (n: number) => arCount(n, "مشترك واحد", "مشتركان", "مشتركين", "مشتركًا");

export default async function Accounts({ searchParams }: PageProps<"/admin/accounts">) {
  await requireStaff("manager", "activator");
  const [accounts, trouble, products, query] = await Promise.all([listAccounts(), seatsInTrouble(), listProducts(), searchParams]);
  const chosen = accounts.find((a) => String(a.id) === query.a);
  const seats = chosen ? await seatsOf(chosen.id) : [];
  const waiting = [...new Map(trouble.filter((s) => s.waiting).map((s) => [s.productId, s.product]))];
  return (
    <>
      <Head title="الحسابات المشتركة" text="تاريخ الانتهاء للعميل، ولا يتغير عند نقله." />
      {trouble.length > 0 && (
        <section className="box">
          <h2>عملاء يحتاجونك</h2>
          <Table cols={["العميل", "الاشتراك", "المشكلة", { name: "ينتهي", opt: true }]}>
            {trouble.map((s) => (
              <tr key={s.id}>
                <th scope="row"><bdi dir="ltr">{s.name}</bdi></th>
                <td><bdi>{s.product}</bdi></td>
                <td>{s.waiting ? <Tag tone="y">ينتظر مقعدًا</Tag> : <><Tag tone="r">لا يعمل</Tag>{s.accountId && <> <Link scroll={false} href={`/admin/accounts?a=${s.accountId}#seats`}><bdi dir="ltr">{s.account}</bdi></Link></>}</>}</td>
                <td className="opt">{showDate(s.endsAt)}</td>
              </tr>
            ))}
          </Table>
          <div className="acts" style={{ marginTop: 14 }}>
            {waiting.map(([id, name]) => <Act key={id} action={seatWaiting} label={`توزيع منتظري ${name}`}><input type="hidden" name="product" value={id} /></Act>)}
          </div>
        </section>
      )}
      <section className="box">
        <h2>كل الحسابات</h2>
        {!accounts.length ? <p className="mute">أضف أول حساب مشترك من النموذج بالأسفل.</p> : (
          <Table cols={["الحساب", "المقاعد", { name: "ينتهي عند المورّد", opt: true }, "الحالة"]}>
            {accounts.map((a) => (
              <tr key={a.id} aria-current={a === chosen}>
                <th scope="row"><Link scroll={false} prefetch={false} href={`/admin/accounts?a=${a.id}#seats`}><bdi dir="ltr">{a.label}</bdi></Link></th>
                <td><Seats used={a.used} seats={a.seats} /></td>
                <td className="opt">{a.supplierEndsOn ? showDate(new Date(a.supplierEndsOn)) : "غير محدد"}{a.early > 0 && <> <Tag tone="y">قبل {people(a.early)}</Tag></>}</td>
                <td>{a.status === "banned" ? <Tag tone="r">موقوف</Tag> : a.used >= a.seats ? <Tag>ممتلئ</Tag> : <Tag tone="g">{seatsLeft(a.seats - a.used)}</Tag>}</td>
              </tr>
            ))}
          </Table>
        )}
      </section>
      {chosen && <Chosen key={chosen.id} a={chosen} seats={[...seats]} others={accounts.filter((x) => x.productId === chosen.productId && x.id !== chosen.id)} />}
      <section className="box">
        <details open={!accounts.length || Boolean(query.p)}>
          <summary>إضافة حساب مشترك</summary>
          <Act action={createAccount} label="إضافة الحساب" kind="gold" clear className="stack-s">
            <div className="fields">
              <div>
                <label className="lab" htmlFor="new-product">المنتج</label>
                <select className="f" id="new-product" name="product" defaultValue={typeof query.p === "string" ? query.p : undefined}>
                  {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              </div>
              <Fields prefix="new" />
            </div>
          </Act>
        </details>
      </section>
    </>
  );
}

function Fields({ prefix, a }: { prefix: string; a?: Account }) {
  return (
    <>
      <div><label className="lab" htmlFor={`${prefix}-label`}>اسم الحساب عندكم</label><input className="f" id={`${prefix}-label`} name="label" dir="ltr" placeholder="ChatGPT-03" defaultValue={a?.label} maxLength={60} required autoComplete="off" /></div>
      <div><label className="lab" htmlFor={`${prefix}-seats`}>عدد المقاعد</label><input className="f" id={`${prefix}-seats`} name="seats" inputMode="numeric" defaultValue={a?.seats} required autoComplete="off" /></div>
      <div><label className="lab" htmlFor={`${prefix}-supplier`}>ينتهي عند المورّد</label><input className="f" id={`${prefix}-supplier`} name="supplier" type="date" defaultValue={a?.supplierEndsOn ?? undefined} /></div>
      <div><label className="lab" htmlFor={`${prefix}-login`}>{a ? "بريد جديد (اختياري)" : "بريد الحساب"}</label><input className="f" id={`${prefix}-login`} name="login" dir="ltr" maxLength={200} required={!a} autoComplete="off" /></div>
      <div><label className="lab" htmlFor={`${prefix}-password`}>{a ? "كلمة مرور جديدة (اختياري)" : "كلمة المرور"}</label><input className="f" id={`${prefix}-password`} name="password" dir="ltr" maxLength={200} required={!a} autoComplete="off" /></div>
      <div><label className="lab" htmlFor={`${prefix}-note`}>ملاحظة يراها العملاء (اختياري)</label><input className="f" id={`${prefix}-note`} name="note" maxLength={500} autoComplete="off" /></div>
    </>
  );
}

function Chosen({ a, seats, others }: { a: Account; seats: Seat[]; others: Account[] }) {
  const running = seats.filter((s) => s.endsAt > new Date());
  const free = others.filter((x) => x.status === "active").reduce((n, x) => n + Math.max(0, x.seats - x.used), 0);
  const short = running.length - free;
  return (
    <div className="two a" id="seats">
      <section className="box">
        <h2>مشتركو <bdi dir="ltr">{a.label}</bdi></h2>
        {!seats.length && <p className="mute">لا يوجد مشتركون في هذا الحساب.</p>}
        {seats.map((s) => <Person key={s.id} s={s} others={others} />)}
        {a.status === "banned" && running.length > 0 && (
          <>
            <p className="note y">{short > 0 ? `ينقصك ${seatsLeft(short)}. من لا يجد مقعدًا ينتظر حتى تضيف حسابًا.` : "توجد مقاعد للجميع. لا يتغير تاريخ انتهاء أي منهم."}</p>
            <Act action={moveAccount} label={`نقل ${arCount(running.length, "المشترك", "المشتركين", "مشتركين", "مشتركًا")} الآن`} kind="gold"><input type="hidden" name="id" value={a.id} /></Act>
          </>
        )}
      </section>
      <section className="box stack-s">
        <h2>الحساب</h2>
        <ShowAccount id={a.id} />
        {a.status === "active" ? (
          <Act action={accountStatus} label="توقف الحساب أو حُظر" kind="bad"><input type="hidden" name="id" value={a.id} /><input type="hidden" name="status" value="banned" /></Act>
        ) : (
          <Act action={accountStatus} label="عاد الحساب للعمل"><input type="hidden" name="id" value={a.id} /><input type="hidden" name="status" value="active" /></Act>
        )}
        <details>
          <summary>تعديل الحساب</summary>
          <Act action={editAccount} label="حفظ" kind="ink" className="stack-s">
            <input type="hidden" name="id" value={a.id} />
            <Fields prefix="edit" a={a} />
            <p className="mute small">اترك البريد وكلمة المرور فارغين ليبقيا كما هما. الملاحظة تُستبدل بما تكتبه.</p>
          </Act>
        </details>
        {!seats.length && <Act action={accountStatus} label="إزالة الحساب من القائمة"><input type="hidden" name="id" value={a.id} /><input type="hidden" name="status" value="retired" /></Act>}
      </section>
    </div>
  );
}

function Person({ s, others }: { s: Seat; others: Account[] }) {
  const ended = s.endsAt <= new Date();
  const free = others.filter((a) => a.status === "active" && a.used < a.seats);
  const v = usedValue(s);
  return (
    <div style={{ borderBottom: "1px solid var(--rule)", paddingBlock: 10 }}>
      <div className="head">
        <span><strong><bdi dir="ltr">{s.name}</bdi></strong> <Link href={`/admin/orders/${s.orderNumber}`} prefetch={false}><No n={s.orderNumber} /></Link> {s.problem && <Tag tone="r">يقول إنه لا يعمل</Tag>}</span>
        <span>{showDate(s.endsAt)} {(ended || daysUntil(s.endsAt) <= 3) && <Ends at={s.endsAt} />}</span>
      </div>
      {ended ? <p className="mute small">انتهى اشتراكه. حرّر المقعد من <Link href="/admin/renewals">صفحة التجديد</Link>.</p> : (
        <details>
          <summary>نقل أو بداية جديدة</summary>
          <dl><Row name="استخدم">{arDays(v.used)} من {v.total}</Row><Row name="باقي">{arDays(v.left)}</Row></dl>
          <div className="fields" style={{ marginTop: 14, alignItems: "end" }}>
            {free.length ? (
              <Act action={moveSeat} label="نقل مجاني، والتاريخ ثابت" kind="ink">
                <input type="hidden" name="id" value={s.id} />
                <input type="hidden" name="reason" value="problem" />
                <label className="lab" htmlFor={`to-${s.id}`}>إلى الحساب</label>
                <select className="f" id={`to-${s.id}`} name="to" defaultValue={suggest(free, s.endsAt)?.id}>
                  {free.map((a) => <option key={a.id} value={a.id}>{a.label}، {seatsLeft(a.seats - a.used)}</option>)}
                </select>
              </Act>
            ) : <p className="note y">لا يوجد مقعد متاح للنقل.</p>}
            {v.due > 0 && (
              <Act action={offerRestart} label={`إنشاء طلب دفع بقيمة ${format(v.due, 2, "ر.س")}`}>
                <input type="hidden" name="id" value={s.id} />
                <p>بداية جديدة: يدفع قيمة {arDays(v.used)} ويبدأ {arDays(v.total)} من جديد.</p>
              </Act>
            )}
          </div>
        </details>
      )}
    </div>
  );
}
