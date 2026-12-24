import { Suspense, type ReactNode } from "react";
import { signOutStaff } from "@/app/admin/actions";
import { Toaster } from "@/components/admin/act";
import { Logo } from "@/components/admin/bits";
import { Nav } from "@/components/admin/nav";
import { Refresh } from "@/components/refresh";
import { counts } from "@/lib/admin/manage";
import { requireStaff, roleNames, type Role } from "@/lib/admin/staff";

const sections: [string, string, Role[], ("receipts" | "activate" | "accounts" | "renewals")?][] = [
  ["receipts", "السندات", ["manager", "reviewer"], "receipts"],
  ["activate", "التفعيل", ["manager", "activator"], "activate"],
  ["orders", "الطلبات", ["manager", "reviewer", "activator"]],
  ["accounts", "الحسابات", ["manager", "activator"], "accounts"],
  ["renewals", "التجديد", ["manager", "activator"], "renewals"],
  ["products", "المنتجات", ["manager"]],
  ["wallets", "المحافظ والصرف", ["manager"]],
  ["reports", "التقارير", ["manager"]],
  ["staff", "الموظفون", ["manager", "reviewer", "activator"]],
  ["log", "السجل", ["manager"]],
];

export default function PanelLayout({ children }: { children: ReactNode }) {
  return <Suspense fallback={<p className="wait" role="status">نحمّل اللوحة</p>}><Shell>{children}</Shell></Suspense>;
}

async function Shell({ children }: { children: ReactNode }) {
  const staff = await requireStaff();
  const n = await counts();
  const items = sections.filter(([, , roles]) => roles.includes(staff.role)).map(([path, name, , key]) => ({
    href: `/admin/${path}`, name: path === "staff" && staff.role !== "manager" ? "حسابي" : name, count: key ? n[key] : 0,
  }));
  return (
    <div className="sh">
      <aside className="side">
        <Logo />
        <Nav items={items} />
        <div className="me">
          <p>{staff.name}، {roleNames[staff.role]}</p>
          <form action={signOutStaff}><button className="out">خروج</button></form>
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
