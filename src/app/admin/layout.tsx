import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { themeColors, themeScript } from "@/lib/theme";
import { fonts } from "../fonts";
import "./admin.css";

export const metadata: Metadata = { title: { default: "لوحة متجر تم", template: "%s | لوحة متجر تم" }, robots: { index: false, follow: false } };
export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: themeColors.light },
    { media: "(prefers-color-scheme: dark)", color: themeColors.dark },
  ],
};

export default function AdminRoot({ children }: { children: ReactNode }) {
  return (
    <html lang="ar" dir="rtl" className={fonts} suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: themeScript }} /></head>
      <body>{children}</body>
    </html>
  );
}
