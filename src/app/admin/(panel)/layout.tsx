import { Suspense, type ReactNode } from "react";
import { signOutStaff } from "@/app/admin/actions";
import { Toaster } from "@/components/admin/act";
import { Logo } from "@/components/admin/bits";
import { Nav } from "@/components/admin/nav";
import { ThemeButton } from "@/components/theme";
import { Refresh } from "@/components/refresh";
import { counts } from "@/lib/admin/manage";
import { requireStaff, roleNames, type Role } from "@/lib/admin/staff";

const everyday = "العمل اليومي", control = "إدارة المتجر";
const sections: [string, string, string, Role[], ("receipts" | "activate" | "accounts" | "renewals")?][] = [
  ["overview", "الرئيسية", everyday, ["manager"]],
  ["receipts", "السندات", everyday, ["manager", "reviewer"], "receipts"],
  ["activate", "التفعيل", everyday, ["manager", "activator"], "activate"],
  ["orders", "الطلبات", everyday, ["manager", "reviewer", "activator"]],
  ["accounts", "الحسابات", everyday, ["manager", "activator"], "accounts"],
  ["renewals", "التجديد", everyday, ["manager", "activator"], "renewals"],
  ["reports", "الإحصائيات", control, ["manager"]],
  ["products", "المنتجات", control, ["manager"]],
  ["wallets", "المحافظ والصرف", control, ["manager"]],
  ["staff", "الموظفون", control, ["manager", "reviewer", "activator"]],
  ["log", "السجل", control, ["manager"]],
];

export default function PanelLayout({ children }: { children: ReactNode }) {
  return <Suspense fallback={<p className="wait" role="status">نحمّل اللوحة</p>}><Shell>{children}</Shell></Suspense>;
}

async function Shell({ children }: { children: ReactNode }) {
  const staff = await requireStaff();
  const n = await counts();
  const items = sections.filter(([, , , roles]) => roles.includes(staff.role)).map(([path, name, group, , key]) => ({
    id: path, group, href: `/admin/${path}`, name: path === "staff" && staff.role !== "manager" ? "حسابي" : name, count: key ? n[key] : 0,
  }));
  return (
    <div className="sh">
      <aside className="side">
        <Logo />
        <Nav items={items} />
        <div className="me">
          <p>{staff.name}، {roleNames[staff.role]}</p>
          <ThemeButton label="تبديل وضع النهار والليل" />
          <form action={signOutStaff}><button>خروج</button></form>
        </div>
      </aside>
      <main className="main">
        <Refresh seconds={30} />
        <Toaster>
          <Suspense fallback={<p role="status">نحمّل الصفحة</p>}>{children}</Suspense>
        </Toaster>
      </main>
    </div>
  );
}
