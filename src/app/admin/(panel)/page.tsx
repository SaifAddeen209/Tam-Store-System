import { redirect } from "next/navigation";
import { requireStaff } from "@/lib/admin/staff";

export default async function AdminHome() {
  const staff = await requireStaff();
  redirect({ manager: "/admin/overview", reviewer: "/admin/receipts", activator: "/admin/activate" }[staff.role]);
}
