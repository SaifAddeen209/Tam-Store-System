import Link from "next/link";

export default function NotFound() {
  return <section className="box stack-s"><h1>لم نجد هذه الصفحة</h1><p><Link href="/admin/orders">ابحث في الطلبات</Link></p></section>;
}
