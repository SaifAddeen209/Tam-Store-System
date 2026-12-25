import Link from "next/link";
import { Head, No, statusName, Table, Tag } from "@/components/admin/bits";
import { AppIcon } from "@/components/app-icon";
import { findOrders } from "@/lib/admin/manage";
import { requireStaff } from "@/lib/admin/staff";
import { showTime } from "@/lib/dates";
import { latin } from "@/lib/validate";

export const metadata = { title: "الطلبات" };

export default async function Orders({ searchParams }: PageProps<"/admin/orders">) {
  await requireStaff();
  const { q } = await searchParams;
  const query = typeof q === "string" ? latin(q).slice(0, 100) : "";
  const list = await findOrders(query);
  return (
    <>
      <Head title="الطلبات" />
      <form className="box" role="search">
        <label className="lab" htmlFor="q">ابحث برقم الطلب أو الجوال أو البريد أو رقم العملية</label>
        <div className="acts"><input className="f" style={{ flex: "1 1 220px", width: "auto" }} id="q" name="q" type="search" defaultValue={query} /><button className="btn ink">بحث</button></div>
      </form>
      <section className="box">
        {!list.length ? <p>لم نجد طلبًا بهذا البحث.</p> : (
          <Table cols={["الطلب", "الاشتراك", { name: "العميل", opt: true }, { name: "الوقت", opt: true }, "الحالة"]}>
            {list.map((o) => (
              <tr key={o.id}>
                <th scope="row"><Link href={`/admin/orders/${o.number}`} prefetch={false}><No n={o.number} /></Link></th>
                <td><span className="who"><AppIcon id={o.productId} name={o.product} size={32} /><bdi>{o.product}</bdi></span></td>
                <td className="opt"><bdi dir="ltr">{o.phone}</bdi></td>
                <td className="opt">{showTime(o.at)}</td>
                <td><Tag tone={statusName[o.status][1]}>{statusName[o.status][0]}</Tag></td>
              </tr>
            ))}
          </Table>
        )}
      </section>
    </>
  );
}
