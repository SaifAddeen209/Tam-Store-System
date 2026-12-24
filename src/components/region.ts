"use client";
import { useSyncExternalStore } from "react";

/** Where the customer pays from, remembered on this device. */
const KEY = "tam_region";
const listeners = new Set<() => void>();
let memory: string | null = null; // when the browser blocks storage

function read() {
  try {
    return localStorage.getItem(KEY) ?? memory;
  } catch {
    return memory;
  }
}

export function setRegion(id: string) {
  memory = id;
  try {
    localStorage.setItem(KEY, id);
  } catch {}
  listeners.forEach((f) => f());
}

export function useRegion<T extends { id: string }>(regions: T[]): T | undefined {
  const id = useSyncExternalStore((f) => (listeners.add(f), () => listeners.delete(f)), read, () => null);
  return regions.find((r) => r.id === id) ?? regions[0];
}
