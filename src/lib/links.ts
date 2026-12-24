import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

function secret() {
  const s = process.env.ORDER_LINK_SECRET;
  if (!s || s.length < 32) throw new Error("ORDER_LINK_SECRET must hold at least 32 characters");
  return s;
}

const sign = (id: string) => createHmac("sha256", secret()).update(`order:${id}`).digest("base64url").slice(0, 24);

/** The secret part of an order's address. Whoever holds it can see that order. */
export const orderToken = (id: string) => `${id.replaceAll("-", "")}${sign(id)}`;

/** The order id behind a token, or null when the token is not one we signed. */
export function readToken(token: string): string | null {
  const m = /^([0-9a-f]{8})([0-9a-f]{4})([0-9a-f]{4})([0-9a-f]{4})([0-9a-f]{12})([\w-]{24})$/.exec(token);
  if (!m) return null;
  const id = m.slice(1, 6).join("-");
  return timingSafeEqual(Buffer.from(m[6]), Buffer.from(sign(id))) ? id : null;
}

export const hashIp = (ip: string) => createHmac("sha256", secret()).update(`ip:${ip}`).digest("base64url").slice(0, 22);
