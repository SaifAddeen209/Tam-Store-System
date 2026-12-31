"use client";
import type { Choice } from "@/lib/plans";

/**
 * The unpaid orders this tab has opened, so that going on with a choice returns to its own order and never makes a second one.
 * They are noted only while they can still be paid, and stay in this tab: an order's secret is never in a link or a
 * request of the product's page.
 */
export type Pending = Choice & { token: string; product: string; key: string };

const KEY = "tam_pending";
let memory: string | null = null; // when the browser blocks storage
const closed = new Set<string>(); // paid or cancelled here: a page kept in the background does not bring them back

/** The one that was open last comes first. */
export function readPending(): Pending[] {
  let saved = memory;
  try {
    saved = sessionStorage.getItem(KEY);
  } catch {}
  try {
    const orders: unknown = JSON.parse(saved ?? "[]");
    return Array.isArray(orders) ? orders : [];
  } catch {
    return [];
  }
}

function keep(orders: Pending[]) {
  memory = orders.length ? JSON.stringify(orders) : null;
  try {
    if (memory) sessionStorage.setItem(KEY, memory);
    else sessionStorage.removeItem(KEY);
  } catch {}
}

const others = (token: string) => readPending().filter((o) => o.token !== token);

export function notePending(order: Pending) {
  if (!closed.has(order.token)) keep([order, ...others(order.token)]);
}

/** That order is no longer waiting for its payment. */
export function closePending(token: string) {
  closed.add(token);
  keep(others(token));
}

export const isClosed = (token: string) => closed.has(token);

/** True from "continue to payment" until the payment page is there, so that the page between them keeps the same look. */
let going = false;
export const onItsWay = () => going;
export const setOnItsWay = (now: boolean) => { going = now; };
