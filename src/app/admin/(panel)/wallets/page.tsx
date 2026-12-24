import { saveRates, saveWallet } from "@/app/admin/actions";
import { Act } from "@/components/admin/act";
import { Head, Tag } from "@/components/admin/bits";
import { listRegions, listWallets, type AdminRegion, type AdminWallet } from "@/lib/admin/manage";
import { requireStaff } from "@/lib/admin/staff";

export const metadata = { title: "المحافظ وأسعار الصرف" };

export default async function Wallets() {
  await requireStaff("manager");
  const [regions, wallets] = await Promise.all([listRegions(), listWallets()]);
  return (
    <>
      <Head title="المحافظ وأسعار الصرف" text="يعدّلها المدير فقط" />
      <section className="box">
        <h2>كم يساوي الريال السعودي الواحد؟</h2>
        <p className="mute" style={{ marginBottom: 16 }}>إذا تركت سعرًا فارغًا، تختفي عملته من المتجر.</p>
        <Act action={saveRates} label="حفظ الأسعار" kind="gold">
          <div className="fields">
            {regions.filter((r) => r.id !== "sar").map((r) => (
              <div key={r.id}>
                <label className="lab" htmlFor={`rate-${r.id}`}>{r.nameAr} ({r.symbolAr})</label>
                <input className="f" id={`rate-${r.id}`} name={`rate-${r.id}`} inputMode="decimal" dir="ltr" defaultValue={r.rate ?? undefined} autoComplete="off" style={{ fontWeight: 700, fontSize: 18 }} />
              </div>
            ))}
          </div>
        </Act>
      </section>
      <section className="box">
        <h2>المحافظ</h2>
        {!wallets.length && <p className="mute">أضف أول محفظة ليتمكن العملاء من الدفع.</p>}
        {wallets.map((w) => (
          <details key={w.id} style={{ borderBottom: "1px solid var(--rule)", paddingBlock: 6 }}>
            <summary style={{ justifyContent: "space-between", gap: 12 }}><span>{w.name}، <bdi dir="ltr">{w.number}</bdi></span><Tag tone={w.active ? "g" : ""}>{w.active ? "تعمل" : "متوقفة"}</Tag></summary>
            <WalletForm w={w} regions={[...regions]} />
          </details>
        ))}
        <details open={!wallets.length}>
          <summary>إضافة محفظة</summary>
          <WalletForm regions={[...regions]} />
        </details>
      </section>
    </>
  );
}

function WalletForm({ w, regions }: { w?: AdminWallet; regions: AdminRegion[] }) {
  const k = w?.id ?? "new";
  return (
    <Act action={saveWallet} label={w ? "حفظ المحفظة" : "إضافة المحفظة"} kind={w ? "ink" : "gold"} clear={!w} className="stack-s">
      {w && <input type="hidden" name="id" value={w.id} />}
      <div className="fields">
        <div><label className="lab" htmlFor={`n-${k}`}>اسم المحفظة</label><input className="f" id={`n-${k}`} name="name" defaultValue={w?.name} maxLength={80} required autoComplete="off" /></div>
        <div><label className="lab" htmlFor={`a-${k}`}>رقمها</label><input className="f" id={`a-${k}`} name="number" dir="ltr" defaultValue={w?.number} maxLength={60} required autoComplete="off" /></div>
        <div><label className="lab" htmlFor={`h-${k}`}>اسم صاحبها (اختياري)</label><input className="f" id={`h-${k}`} name="holder" defaultValue={w?.holder ?? undefined} maxLength={80} autoComplete="off" /></div>
      </div>
      <fieldset>
        <legend className="lab">تستقبل من</legend>
        <div className="checks">
          {regions.map((r) => <label key={r.id} className="check"><input type="checkbox" name="region" value={r.id} defaultChecked={w?.regions.includes(r.id)} /><span>{r.nameAr}</span></label>)}
        </div>
      </fieldset>
      <label className="check"><input type="checkbox" name="active" value="1" defaultChecked={w?.active ?? true} /><span>تعمل وتظهر للعملاء</span></label>
    </Act>
  );
}
