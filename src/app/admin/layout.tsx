import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { fonts } from "../fonts";
import "./admin.css";

export const metadata: Metadata = { title: { default: "لوحة متجر تم", template: "%s | لوحة متجر تم" }, robots: { index: false, follow: false } };
export const viewport: Viewport = { themeColor: "#0a0b0e" };

export default function AdminRoot({ children }: { children: ReactNode }) {
  return (
    <html lang="ar" dir="rtl" className={fonts}>
      <body>{children}</body>
    </html>
  );
}
