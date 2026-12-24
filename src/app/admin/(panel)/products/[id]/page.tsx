import Link from "next/link";
import { notFound } from "next/navigation";
import { removePrice, savePrice, saveProduct } from "@/app/admin/actions";
import { Act } from "@/components/admin/act";
import { deliveryName, Head } from "@/components/admin/bits";
import { ProductFields } from "@/components/admin/product-fields";
import { listCategories, listProducts, listRegions } from "@/lib/admin/manage";
import { requireStaff } from "@/lib/admin/staff";
import { dict } from "@/lib/i18n";
import { convert, format } from "@/lib/money";

export const metadata = { title: "تعديل المنتج" };

export default async function Product({ params }: PageProps<"/admin/products/[id]">) {
  await requireStaff("manager");
  const [[p], categories, regions] = await Promise.all([listProducts((await params).id), listCategories(), listRegions()]);
  if (!p) notFound();
  const yemen = regions.filter((r) => (r.id === "san" || r.id === "ade") && r.rate);
  return (
    <>
      <Head title={p.name}><Link className="btn line" href="/admin/products">كل المنتجات</Link></Head>
      <div className="two a">
        <section className="box">
          <h2>الأسعار</h2>
          {!p.options.length && <p className="mute">لا يوجد سعر بعد. أضف أول سعر.</p>}
          {p.options.map((o) => (
            <div key={o.id} style={{ borderBottom: "1px solid var(--rule)", paddingBlock: 14 }}>
              <h3>{deliveryName[o.delivery]}، {dict.ar.months(o.months)}</h3>
              <p className="mute small">{yemen.map((r) => `${r.nameAr}: ${format(convert(o.price, r.rate!, r.decimals), r.decimals, r.symbolAr)}`).join("، ")}</p>
              <div className="fields" style={{ marginTop: 8, alignItems: "end" }}>
                <Act action={savePrice} label="حفظ السعر">
                  <Hidden id={p.id} delivery={o.delivery} months={o.months} />
                  <label className="lab" htmlFor={`price-${o.id}`}>السعر (ر.س)</label>
                  <input className="f" id={`price-${o.id}`} name="price" inputMode="decimal" defaultValue={o.price} required autoComplete="off" />
                </Act>
                <Act action={removePrice} label="إزالة من المتجر" kind="bad"><Hidden id={p.id} delivery={o.delivery} months={o.months} /></Act>
              </div>
            </div>
          ))}
          <h3 style={{ marginTop: 18 }}>إضافة سعر</h3>
          <Act action={savePrice} label="إضافة السعر" kind="gold" clear>
            <input type="hidden" name="id" value={p.id} />
            <div className="fields" style={{ marginTop: 10 }}>
              <div>
                <label className="lab" htmlFor="delivery">الاستلام</label>
                <select className="f" id="delivery" name="delivery"><option value="shared">{deliveryName.shared}</option><option value="email">{deliveryName.email}</option></select>
              </div>
              <div><label className="lab" htmlFor="months">المدة بالأشهر</label><input className="f" id="months" name="months" inputMode="numeric" required autoComplete="off" /></div>
              <div><label className="lab" htmlFor="price">السعر (ر.س)</label><input className="f" id="price" name="price" inputMode="decimal" required autoComplete="off" /></div>
            </div>
          </Act>
        </section>
        <section className="box">
          <h2 style={{ marginBottom: 12 }}>المنتج</h2>
          <Act action={saveProduct} label="حفظ المنتج" kind="ink" className="stack-s"><ProductFields p={p} categories={[...categories]} /></Act>
        </section>
      </div>
    </>
  );
}

const Hidden = ({ id, delivery, months }: { id: string; delivery: string; months: number }) => (
  <><input type="hidden" name="id" value={id} /><input type="hidden" name="delivery" value={delivery} /><input type="hidden" name="months" value={months} /></>
);
