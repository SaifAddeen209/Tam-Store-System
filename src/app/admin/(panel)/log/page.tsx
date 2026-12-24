import Link from "next/link";
import { Head, Table } from "@/components/admin/bits";
import { auditLog } from "@/lib/admin/manage";
import { requireStaff } from "@/lib/admin/staff";
import { showTime } from "@/lib/dates";

export const metadata = { title: "سجل العمليات" };
const names: Record<string, string> = {
  "receipt.accept": "قبل سندًا", "receipt.reject": "رفض سندًا", "receipt.short": "سجّل مبلغًا ناقصًا", "receipt.undo": "تراجع عن قرار سند", "order.activate": "فعّل طلبًا",
  "account.add": "أضاف حسابًا", "account.update": "عدّل حسابًا", "account.reveal": "اطّلع على بيانات حساب", "account.banned": "أوقف حسابًا", "account.active": "أعاد حسابًا للعمل",
  "account.retired": "أزال حسابًا", "account.move_all": "نقل كل مشتركي حساب", "seat.move": "نقل مشتركًا", "seat.move_undo": "تراجع عن نقل", "seat.place_waiting": "وزّع المنتظرين",
  "seat.restart_offer": "أنشأ طلب بداية جديدة", "seat.release": "حرّر مقعدًا", "product.add": "أضاف منتجًا", "product.update": "عدّل منتجًا", "price.save": "حفظ سعرًا", "price.remove": "أزال سعرًا",
  "rates.save": "غيّر أسعار الصرف", "rates.undo": "أعاد أسعار الصرف السابقة", "wallet.add": "أضاف محفظة", "wallet.update": "عدّل محفظة",
  "staff.add": "أضاف موظفًا", "staff.update": "عدّل موظفًا", "staff.reset": "أصدر رابط كلمة مرور", "staff.join": "اختار كلمة مروره",
};

export default async function Log({ searchParams }: PageProps<"/admin/log">) {
  await requireStaff("manager");
  const before = Number((await searchParams).before);
  const list = await auditLog(Number.isSafeInteger(before) && before > 0 ? before : null);
  return (
    <>
      <Head title="سجل العمليات" text="من فعل ماذا ومتى. لا يمكن تعديله من اللوحة." />
      <section className="box">
        {!list.length ? <p>لا توجد عمليات.</p> : (
          <Table cols={["من", "العملية", "على", "الوقت"]}>
            {list.map((l) => <tr key={l.id}><th scope="row">{l.who}</th><td>{names[l.action] ?? l.action}</td><td><bdi dir="ltr">{l.target}</bdi></td><td>{showTime(l.at)}</td></tr>)}
          </Table>
        )}
        {list.length === 60 && <Link className="btn line" style={{ marginTop: 14 }} prefetch={false} href={`/admin/log?before=${list[59].id}`}>الأقدم</Link>}
      </section>
    </>
  );
}
