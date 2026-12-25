import Link from "next/link";
import { saveProduct } from "@/app/admin/actions";
import { Act } from "@/components/admin/act";
import { Head, Table, Tag } from "@/components/admin/bits";
import { ProductFields } from "@/components/admin/product-fields";
import { AppIcon } from "@/components/app-icon";
import { listCategories, listProducts } from "@/lib/admin/manage";
import { requireStaff } from "@/lib/admin/staff";
import { format } from "@/lib/money";

export const metadata = { title: "المنتجات" };

export default async function Products() {
  await requireStaff("manager");
  const [products, categories] = await Promise.all([listProducts(), listCategories()]);
  const bare = products.filter((p) => p.active && !p.options.length).length;
  return (
    <>
      <Head title="المنتجات والأسعار" text="تكتب السعر بالريال السعودي، ويحوّله المتجر إلى بقية العملات." />
      {bare > 0 && <p className="note y" style={{ margin: 0 }}>منتجات بلا سعر: {bare}. تظهر في المتجر غير متوفرة حتى تضيف سعرًا.</p>}
      <section className="box">
        <Table cols={["المنتج", { name: "القسم", opt: true }, "يبدأ من", "الحالة"]}>
          {products.map((p) => (
            <tr key={p.id}>
              <th scope="row"><Link className="who" href={`/admin/products/${p.id}`} prefetch={false}><AppIcon id={p.id} name={p.name} size={36} /><bdi>{p.name}</bdi></Link></th>
              <td className="opt">{p.category}</td>
              <td className="nw">{p.options.length ? format(Math.min(...p.options.map((o) => o.price)), 2, "ر.س") : "بلا سعر"}</td>
              <td>{!p.active ? <Tag>مخفي</Tag> : !p.inStock ? <Tag tone="y">غير متوفر</Tag> : p.options.length ? <Tag tone="g">معروض</Tag> : <Tag tone="y">بلا سعر</Tag>}</td>
            </tr>
          ))}
        </Table>
      </section>
      <section className="box">
        <details>
          <summary>إضافة منتج</summary>
          <Act action={saveProduct} label="إضافة ثم كتابة الأسعار" kind="gold" className="stack-s"><ProductFields categories={[...categories]} /></Act>
        </details>
      </section>
    </>
  );
}
