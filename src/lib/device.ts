import "server-only";
import { cookies } from "next/headers";
import { readToken } from "./links";

const NAME = "tam_orders";
const KEEP = 15;

/** Orders made on this device, newest first, so a customer finds them without signing in. */
export async function deviceTokens(): Promise<string[]> {
  const raw = (await cookies()).get(NAME)?.value ?? "";
  return raw.split(".").filter((t) => t && readToken(t)).slice(0, KEEP);
}

export async function rememberOrder(token: string) {
  const list = [token, ...(await deviceTokens()).filter((t) => t !== token)].slice(0, KEEP);
  (await cookies()).set(NAME, list.join("."), {
    httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 24 * 180,
  });
}
