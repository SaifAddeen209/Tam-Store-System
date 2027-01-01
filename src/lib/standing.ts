import type { Subscription } from "./admin/subs";

/**
 * Where a delivered subscription stands. The list of orders and the order's page both ask here, so they always say the same.
 * A shared plan without a working account waits for another one, also when its account was banned and nobody has moved the customer yet.
 */
export type Standing = "ended" | "waiting" | "problem" | "ready";

export const standingOf = (s: Pick<Subscription, "endsAt" | "released" | "delivery" | "hasAccount" | "problem">, now = new Date()): Standing =>
  s.released || s.endsAt <= now ? "ended"
  : s.delivery === "email" ? "ready"
  : !s.hasAccount ? "waiting"
  : s.problem ? "problem" : "ready";
