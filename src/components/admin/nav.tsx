"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

export function Nav({ items }: { items: { href: string; name: string; count: number }[] }) {
  const path = usePathname();
  const nav = useRef<HTMLElement>(null);
  // On phones the sections scroll sideways, so bring the open one into view.
  useEffect(() => {
    // Not returned: newer browsers answer with a promise, which React would take for a clean-up function.
    nav.current?.querySelector('[aria-current="page"]')?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [path]);
  return (
    <nav ref={nav} aria-label="أقسام اللوحة">
      {items.map((i) => (
        <Link key={i.href} href={i.href} prefetch={false} aria-current={path.startsWith(i.href) ? "page" : undefined}>
          <span>{i.name}</span>
          {i.count > 0 && <span className="n">{i.count}<span className="sr"> تنتظر</span></span>}
        </Link>
      ))}
    </nav>
  );
}
