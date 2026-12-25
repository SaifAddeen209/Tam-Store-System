import Link from "next/link";
import { Head, No, statusName, Tag } from "@/components/admin/bits";
import { Bars, Change, Figure, Periods, riyals, Sales } from "@/components/admin/figures";
import { AppIcon } from "@/components/app-icon";
import { counts, findOrders } from "@/lib/admin/manage";
import { periodOf, productSales, standing, summary } from "@/lib/admin/stats";
import { requireStaff } from "@/lib/admin/staff";
import { showTime } from "@/lib/dates";

export const metadata = { title: "الرئيسية" };

export default async function Overview({ searchParams }: PageProps<"/admin/overview">) {
  await requireStaff("manager");
  const period = periodOf((await searchParams).d);
  const [waiting, sum, products, now, latest] = await Promise.all([counts(), summary(period.days), productSales(period.days), standing(), findOrders("", 6)]);
  const queue = [
    ["receipts", "سندات للمراجعة", waiting.receipts], ["activate", "طلبات للتفعيل", waiting.activate],
    ["accounts", "عملاء يحتاجونك", waiting.accounts], ["renewals", "مقاعد للتحرير", waiting.renewals],
  ] as const;
  const best = products.filter((p) => p.orders > 0).slice(0, 6);
  return (
    <>
      <Head title="الرئيسية"><Periods path="/admin/overview" now={period} /></Head>
      <nav className="queue" aria-label="ما ينتظرك الآن">
        {queue.map(([path, name, n]) => <Link key={path} href={`/admin/${path}`} prefetch={false} className={n ? "some" : undefined}><strong>{n}</strong>{name}</Link>)}
      </nav>
      <section className="box">
        <dl className="figures">
          <Figure name="المبيعات" note={<Change now={sum.now.sar} before={sum.before.sar} />}>{riyals(sum.now.sar)}</Figure>
          <Figure name="اشتراكات بعتها" note={<Change now={sum.now.orders} before={sum.before.orders} />}>{sum.now.orders.toLocaleString("en-US")}</Figure>
          <Figure name="عملاء اشتروا" note={<Change now={sum.now.customers} before={sum.before.customers} />}>{sum.now.customers.toLocaleString("en-US")}</Figure>
          <Figure name="اشتراكات تعمل الآن" note={now.ending ? `${now.ending} منها تنتهي خلال 3 أيام` : "لا ينتهي أي منها خلال 3 أيام"}>{now.running.toLocaleString("en-US")}</Figure>
        </dl>
      </section>
      <Sales period={period} />
      <div className="two a">
        <section className="box">
          <div className="head"><h2>الأكثر مبيعًا</h2><Link href={`/admin/reports?d=${period.days}`} prefetch={false}>كل المنتجات</Link></div>
          {best.length ? <Bars rows={best.map((p) => ({ id: p.id, name: p.name, value: p.orders, text: String(p.orders), app: true }))} /> : <p className="mute">لا توجد مبيعات في هذه المدة.</p>}
        </section>
        <section className="box">
          <div className="head"><h2>آخر الطلبات</h2><Link href="/admin/orders" prefetch={false}>كل الطلبات</Link></div>
          {!latest.length && <p className="mute">يظهر أول طلب هنا.</p>}
          <ul className="latest">
            {latest.map((o) => (
              <li key={o.id}>
                <Link href={`/admin/orders/${o.number}`} prefetch={false}>
                  <AppIcon id={o.productId} name={o.product} size={36} />
                  <span className="grow"><bdi>{o.product}</bdi><span className="mute small"><No n={o.number} />، {showTime(o.at)}</span></span>
                  <Tag tone={statusName[o.status][1]}>{statusName[o.status][0]}</Tag>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </>
  );
}
