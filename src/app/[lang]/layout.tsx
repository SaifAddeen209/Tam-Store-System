import type { Metadata, Viewport } from "next";
import { notFound } from "next/navigation";
import { dict, isLang, langs } from "@/lib/i18n";
import { storeThemeColors, storeThemeScript } from "@/lib/theme";
import { fonts } from "../fonts";
import "../globals.css";

export const viewport: Viewport = {
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: storeThemeColors.light },
    { media: "(prefers-color-scheme: dark)", color: storeThemeColors.dark },
  ],
};
export const generateStaticParams = () => langs.map((lang) => ({ lang }));

export async function generateMetadata({ params }: LayoutProps<"/[lang]">): Promise<Metadata> {
  const { lang } = await params;
  const t = dict[isLang(lang) ? lang : "ar"];
  return {
    metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000"),
    title: { default: t.brand, template: `%s | ${t.brand}` },
    description: t.description,
  };
}

export default async function Layout({ children, params }: LayoutProps<"/[lang]">) {
  const { lang } = await params;
  if (!isLang(lang)) notFound();
  return (
    <html lang={lang} dir={lang === "ar" ? "rtl" : "ltr"} className={fonts} data-scroll-behavior="smooth" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: storeThemeScript }} /></head>
      <body id="top">{children}</body>
    </html>
  );
}
