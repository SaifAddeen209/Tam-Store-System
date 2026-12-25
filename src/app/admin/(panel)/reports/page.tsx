import Link from "next/link";
import { deliveryName, Head, kindName, Row, Seats, Table } from "@/components/admin/bits";
import { Bars, Periods, riyals, Sales } from "@/components/admin/figures";
import { AppIcon } from "@/components/app-icon";
import { parts, periodOf, productSales, service, standing, type Part, type ProductSales } from "@/lib/admin/stats";
import { requireStaff } from "@/lib/admin/staff";

export const metadata = { title: "الإحصائيات" };
const share = (rows: Part[], names: Record<string, string> = {}) => {
  const all = rows.reduce((n, r) => n + r.orders, 0);
  return rows.map((r) => ({ id: r.id, name: names[r.id] ?? r.name, value: r.orders, text: `${r.orders} (${Math.round((r.orders / all) * 100)}%)` }));
};

export default async function Reports({ searchParams }: PageProps<"/admin/reports">) {
  await requireStaff("manager");
  const period = periodOf((await searchParams).d);
  const [products, split, speed, now] = await Promise.all([productSales(period.days), parts(period.days), service(period.days), standing()]);
  const sold = products.filter((p) => p.orders > 0), rest = sold.slice(12), quiet = products.filter((p) => !p.orders);
  const none = <p className="mute">لا توجد مبيعات في هذه المدة.</p>;
  const rows = (list: ProductSales[]) => (
    <Table cols={["المنتج", "بيع في المدة", { name: "المبيعات", opt: true }, "منذ البداية", { name: "يعمل الآن", opt: true }]}>
      {list.map((p) => (
        <tr key={p.id}>
          <th scope="row"><Link className="who" href={`/admin/products/${p.id}`} prefetch={false}><AppIcon id={p.id} name={p.name} size={32} /><bdi>{p.name}</bdi></Link></th>
          <td>{p.orders}</td><td className="opt">{riyals(p.sar)}</td><td>{p.total}</td><td className="opt">{p.running}</td>
        </tr>
      ))}
    </Table>
  );
  return (
    <>
      <Head title="الإحصائيات" text="المبالغ بالريال السعودي، بأسعار بيعك وقبل أي تكلفة."><Periods path="/admin/reports" now={period} /></Head>
      <Sales period={period} />
      <section className="box">
        <h2>كم بعت من كل منتج؟</h2>
        {sold.length ? rows(sold.slice(0, 12)) : none}
        {rest.length > 0 && <details><summary>بقية ما بيع في هذه المدة، وعدده {rest.length}</summary>{rows(rest)}</details>}
        {quiet.length > 0 && <details><summary>منتجات بلا مبيعات في هذه المدة، وعددها {quiet.length}</summary>{rows(quiet)}</details>}
      </section>
      <div className="three">
        <section className="box"><h2>من أين يدفعون؟</h2>{split.regions.length ? <Bars rows={share(split.regions)} /> : none}</section>
        <section className="box"><h2>جديد أم تجديد؟</h2>{split.kinds.length ? <Bars rows={share(split.kinds, kindName)} /> : none}</section>
        <section className="box"><h2>طريقة الاستلام</h2>{split.deliveries.length ? <Bars rows={share(split.deliveries, deliveryName)} /> : none}</section>
      </div>
      <section className="box">
        <h2>سرعة الخدمة</h2>
        <dl>
          <Row name="الوقت المعتاد من السند إلى التسليم">{speed.middle === null ? "لا يوجد" : `${Math.round(speed.middle)} د`}</Row>
          <Row name="تأخرت عن 30 دقيقة">{speed.n ? `${speed.late} من ${speed.n}` : 0}</Row>
          <Row name="طلبات أُلغيت أو انتهت دون دفع">{speed.lost}</Row>
          <Row name="المقاعد المستخدمة في الحسابات المشتركة"><Seats used={now.used} seats={now.seats} /></Row>
        </dl>
      </section>
    </>
  );
}
