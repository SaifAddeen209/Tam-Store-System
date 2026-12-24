import { redirect } from "next/navigation";
import { requireStaff } from "@/lib/admin/staff";

export default async function AdminHome() {
  const staff = await requireStaff();
  redirect(staff.role === "activator" ? "/admin/activate" : "/admin/receipts");
}
