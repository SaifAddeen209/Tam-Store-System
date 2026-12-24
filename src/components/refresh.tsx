"use client";
import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Rereads the order while someone is looking at it. */
export function Refresh({ seconds }: { seconds: number }) {
  const router = useRouter();
  useEffect(() => {
    const again = () => document.visibilityState === "visible" && router.refresh();
    const timer = setInterval(again, seconds * 1000);
    document.addEventListener("visibilitychange", again);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", again);
    };
  }, [router, seconds]);
  return null;
}
