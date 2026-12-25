import Image from "next/image";
import type { ReactNode } from "react";
import { daysUntil, inDays } from "@/lib/dates";
import logo from "../../../public/logo.webp";

export const Logo = () => <Image className="logo" src={logo} alt="تم، لوحة الإدارة" width={110} loading="eager" />;

export const Head = ({ title, text, children }: { title: string; text?: string; children?: ReactNode }) => (
  <div className="head">
    <div><h1>{title}</h1>{text && <p className="mute">{text}</p>}</div>
    {children}
  </div>
);
export const Tag = ({ tone = "", children }: { tone?: "" | "g" | "r" | "y"; children: ReactNode }) => <span className={`tag ${tone}`}>{children}</span>;
export const Row = ({ name, children }: { name: string; children: ReactNode }) => <div className="kv"><dt className="mute">{name}</dt><dd>{children}</dd></div>;
export const No = ({ n }: { n: number }) => <bdi dir="ltr" style={{ whiteSpace: "nowrap" }}>T-{n}</bdi>;
export const Ends = ({ at }: { at: Date }) => {
  const d = daysUntil(at);
  return <Tag tone={at <= new Date() || d === 0 ? "r" : d === 1 ? "y" : ""}>{inDays(d)}</Tag>;
};
export const Seats = ({ used, seats }: { used: number; seats: number }) => (
  <span className="seats">
    {seats <= 10 && <span aria-hidden="true">{Array.from({ length: seats }, (_, i) => <i key={i} className={i < used ? "on" : ""} />)}</span>}
    {used} من {seats}
  </span>
);
/** `opt` columns hide on phones. */
export const Table = ({ cols, children }: { cols: (string | { name: string; opt: true })[]; children: ReactNode }) => (
  <div className="scroll">
    <table className="t">
      <thead><tr>{cols.map((c, i) => (typeof c === "string"
        ? <th key={i} scope="col">{c || <span className="sr">إجراء</span>}</th>
        : <th key={i} scope="col" className="opt">{c.name}</th>))}</tr></thead>
      <tbody>{children}</tbody>
    </table>
  </div>
);
export const statusName: Record<string, [string, "" | "g" | "r" | "y"]> = {
  awaiting_payment: ["ينتظر الدفع", ""], reviewing: ["قيد المراجعة", "y"], rejected: ["سند مرفوض", "r"], underpaid: ["مبلغ ناقص", "r"],
  activating: ["ينتظر التفعيل", "y"], delivered: ["تم التسليم", "g"], cancelled: ["ملغى", ""], expired: ["انتهت مدته", ""],
};
export const kindName: Record<string, string> = { new: "طلب جديد", renewal: "تجديد", replacement: "بداية جديدة" };
export const deliveryName = { shared: "حساب مشترك", email: "على بريد العميل" };
