import { NextResponse, type NextRequest } from "next/server";
import { authClient, loginEnabled } from "@/lib/auth";

export async function GET(request: NextRequest) {
  const lang = request.nextUrl.searchParams.get("lang") === "en" ? "en" : "ar";
  const code = request.nextUrl.searchParams.get("code");
  let ok = false;
  if (loginEnabled && code) ok = !(await (await authClient()).auth.exchangeCodeForSession(code)).error;
  const site = process.env.NEXT_PUBLIC_SITE_URL || request.nextUrl.origin;
  return NextResponse.redirect(`${site}/${lang}/orders${ok ? "" : "?login=failed"}`);
}
