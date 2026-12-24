import type { AdminProduct } from "@/lib/admin/manage";

export const ProductFields = ({ p, categories }: { p?: AdminProduct; categories: { id: string; name: string }[] }) => (
  <>
    {p && <input type="hidden" name="id" value={p.id} />}
    <div className="fields">
      <div><label className="lab" htmlFor="name">الاسم بالإنجليزية</label><input className="f" id="name" name="name" dir="ltr" defaultValue={p?.name} maxLength={80} required /></div>
      <div>
        <label className="lab" htmlFor="category">القسم</label>
        <select className="f" id="category" name="category" defaultValue={p?.categoryId}>{categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
      </div>
      <div><label className="lab" htmlFor="featured">الترتيب في المختارة (اختياري)</label><input className="f" id="featured" name="featured" inputMode="numeric" defaultValue={p?.featured ?? undefined} /></div>
    </div>
    <div className="fields">
      <div><label className="lab" htmlFor="taglineAr">وصف قصير بالعربية</label><input className="f" id="taglineAr" name="taglineAr" defaultValue={p?.taglineAr ?? undefined} maxLength={200} /></div>
      <div><label className="lab" htmlFor="taglineEn">وصف قصير بالإنجليزية</label><input className="f" id="taglineEn" name="taglineEn" dir="ltr" defaultValue={p?.taglineEn ?? undefined} maxLength={200} /></div>
    </div>
    <div className="checks">
      <label className="check"><input type="checkbox" name="active" value="1" defaultChecked={p?.active ?? true} /><span>معروض في المتجر</span></label>
      <label className="check"><input type="checkbox" name="inStock" value="1" defaultChecked={p?.inStock ?? true} /><span>متوفر للطلب</span></label>
    </div>
  </>
);
