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

/** Links a Telegram chat. It cannot open the order, so Telegram never holds the order's own secret in a command. */
const chatSign = (what: string) => createHmac("sha256", secret()).update(`chat:${what}`).digest("base64url").slice(0, 24);
export const chatToken = (kind: "o" | "s", id: string | number) => {
  const plain = `${kind}${String(id).replaceAll("-", "")}`;
  return `${plain}_${chatSign(plain)}`;
};
export function readChatToken(token: string): { kind: "o"; id: string } | { kind: "s"; id: number } | null {
  const m = /^(o[0-9a-f]{32}|s\d{1,9})_([\w-]{24})$/.exec(token);
  if (!m || !timingSafeEqual(Buffer.from(m[2]), Buffer.from(chatSign(m[1])))) return null;
  const id = m[1].slice(1);
  return m[1][0] === "s"
    ? { kind: "s", id: Number(id) }
    : { kind: "o", id: id.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5") };
}

export const hashIp = (ip: string) => createHmac("sha256", secret()).update(`ip:${ip}`).digest("base64url").slice(0, 22);
