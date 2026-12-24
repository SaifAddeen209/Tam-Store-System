import Link from "next/link";
import { Head, Row, Table } from "@/components/admin/bits";
import { report } from "@/lib/admin/manage";
import { requireStaff } from "@/lib/admin/staff";
import { format } from "@/lib/money";

export const metadata = { title: "التقارير" };
const periods = [[1, "اليوم"], [7, "7 أيام"], [30, "30 يومًا"]] as const;

export default async function Reports({ searchParams }: PageProps<"/admin/reports">) {
  await requireStaff("manager");
  const { d } = await searchParams;
  const days = periods.find(([n]) => String(n) === d)?.[0] ?? 7;
  const r = await report(days);
  return (
    <>
      <Head title="التقارير" text="المبالغ بالريال السعودي، بأسعار بيعك وقبل أي تكلفة.">
        <div className="acts">{periods.map(([n, name]) => <Link key={n} className={`btn ${n === days ? "ink" : "line"}`} aria-current={n === days ? "page" : undefined} prefetch={false} href={`/admin/reports?d=${n}`}>{name}</Link>)}</div>
      </Head>
      <div className="two a">
        <section className="box">
          <h2>الأكثر مبيعًا</h2>
          {!r.products.length ? <p className="mute">لا توجد مبيعات في هذه المدة.</p> : (
            <Table cols={["المنتج", "الطلبات", "المبيعات"]}>
              {r.products.map((p) => <tr key={p.product}><th scope="row"><bdi>{p.product}</bdi></th><td>{p.orders}</td><td>{format(p.sar, 2, "ر.س")}</td></tr>)}
            </Table>
          )}
        </section>
        <section className="box">
          <h2>الملخص</h2>
          <dl>
            <Row name="المبيعات">{format(r.sar, 2, "ر.س")}</Row>
            <Row name="طلبات سُلّمت">{r.orders}</Row>
            <Row name="منها تجديد">{r.renewals}</Row>
            <Row name="أُلغيت أو انتهت دون دفع">{r.cancelled}</Row>
            <Row name="الوقت المعتاد من السند إلى التسليم">{r.middle === null ? "لا يوجد" : `${Math.round(r.middle)} د`}</Row>
            <Row name="تأخرت عن 30 دقيقة">{r.late}</Row>
          </dl>
        </section>
      </div>
    </>
  );
}
