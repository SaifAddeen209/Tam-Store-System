import { createStaff, editStaff, linkBot, resetStaff } from "@/app/admin/actions";
import { Act } from "@/components/admin/act";
import { Head, Tag } from "@/components/admin/bits";
import { listStaff, requireStaff, roleNames, type Role } from "@/lib/admin/staff";
import { chatToken } from "@/lib/links";
import { botName } from "@/lib/notify";

export const metadata = { title: "الموظفون" };
const about: Record<Role, string> = {
  manager: "كل شيء، ومنه الأسعار والمحافظ والموظفون", reviewer: "قبول السندات ورفضها فقط، ولا يرى بيانات الحسابات", activator: "التفعيل والحسابات المشتركة والتجديد",
};
const RolePick = ({ id, value }: { id: string; value?: Role }) => (
  <div>
    <label className="lab" htmlFor={id}>الدور</label>
    <select className="f" id={id} name="role" defaultValue={value ?? "reviewer"}>{(Object.keys(roleNames) as Role[]).map((r) => <option key={r} value={r}>{roleNames[r]}</option>)}</select>
  </div>
);

export default async function People() {
  const me = await requireStaff();
  const list = await listStaff();
  const bot = botName();
  const mine = list.find((s) => s.id === me.id);
  return (
    <>
      <Head title={me.role === "manager" ? "الموظفون" : "حسابي"} />
      <section className="box stack-s">
        <h2>تنبيهاتك على تيليجرام</h2>
        {!bot ? <p className="mute">لم يُربط بوت تيليجرام بالمتجر بعد.</p> : (
          <>
            <p>{mine?.telegram ? "التنبيهات تعمل. لإيقافها أرسل /stop إلى البوت." : "افتح البوت واضغط «ابدأ» مرة واحدة، وتصلك تنبيهات دورك."}</p>
            <div><a className={`btn ${mine?.telegram ? "line" : "gold"}`} target="_blank" rel="noreferrer" href={`https://t.me/${bot}?start=${chatToken("s", me.id)}`}>{mine?.telegram ? "ربط جهاز آخر" : "تفعيل التنبيهات"}</a></div>
            {me.role === "manager" && <Act action={linkBot} label="ربط البوت بالمتجر"><p className="mute">مرة واحدة عند إضافة البوت، أو بعد تغيير عنوان المتجر.</p></Act>}
          </>
        )}
      </section>
      {me.role === "manager" && (
        <>
          <section className="box">
            <h2>الفريق</h2>
            {list.map((s) => (
              <details key={s.id} style={{ borderBottom: "1px solid var(--rule)", paddingBlock: 6 }}>
                <summary style={{ justifyContent: "space-between", gap: 12 }}>
                  <span>{s.name}، {roleNames[s.role]}</span>
                  <Tag tone={!s.active ? "" : s.ready ? "g" : "y"}>{!s.active ? "موقوف" : s.ready ? "يعمل" : "لم يدخل بعد"}</Tag>
                </summary>
                <p className="mute"><bdi dir="ltr">{s.email}</bdi></p>
                <div className="fields" style={{ marginBlock: 12, alignItems: "end" }}>
                  <Act action={editStaff} label="حفظ">
                    <input type="hidden" name="id" value={s.id} />
                    <RolePick id={`role-${s.id}`} value={s.role} />
                    <label className="check"><input type="checkbox" name="active" value="1" defaultChecked={s.active} /><span>يستطيع الدخول</span></label>
                  </Act>
                  {s.active && s.id !== me.id && <Act action={resetStaff} label="رابط كلمة مرور جديدة"><input type="hidden" name="id" value={s.id} /></Act>}
                </div>
              </details>
            ))}
          </section>
          <section className="box">
            <h2>إضافة موظف</h2>
            <ul style={{ marginBlock: "6px 14px" }}>{(Object.keys(roleNames) as Role[]).map((r) => <li key={r}><strong>{roleNames[r]}:</strong> {about[r]}.</li>)}</ul>
            <Act action={createStaff} label="إضافة وإنشاء رابط الدخول" kind="gold" clear>
              <div className="fields">
                <div><label className="lab" htmlFor="staff-name">الاسم</label><input className="f" id="staff-name" name="name" maxLength={60} required autoComplete="off" /></div>
                <div><label className="lab" htmlFor="staff-email">البريد</label><input className="f" id="staff-email" name="email" type="email" dir="ltr" required autoComplete="off" /></div>
                <RolePick id="staff-role" />
              </div>
            </Act>
          </section>
        </>
      )}
    </>
  );
}
