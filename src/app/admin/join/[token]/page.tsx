import { Suspense } from "react";
import { JoinForm } from "@/components/admin/entry";
import { Logo } from "@/components/admin/bits";
import { invitedStaff } from "@/lib/admin/staff";

export const metadata = { title: "كلمة مرور جديدة" };
type Props = { params: Promise<{ token: string }> };

export default function Join({ params }: Props) {
  return (
    <main className="entry">
      <div className="mark"><Logo width={110} /></div>
      <Suspense fallback={<p role="status">نحمّل الصفحة</p>}><Body params={params} /></Suspense>
    </main>
  );
}

async function Body({ params }: Props) {
  const { token } = await params;
  const staff = await invitedStaff(token);
  if (!staff) return <><h1>انتهى هذا الرابط</h1><p>يعمل الرابط مرة واحدة خلال 48 ساعة. اطلب من المدير رابطًا جديدًا.</p></>;
  return <><h1>أهلًا {staff.name}</h1><p className="mute">اختر كلمة مرور لا تستخدمها في مكان آخر.</p><JoinForm token={token} email={staff.email} /></>;
}
