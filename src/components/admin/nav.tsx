"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

const icons: Record<string, string> = {
  overview: "M4 11l8-7 8 7v9h-5.5v-6h-5v6H4z",
  receipts: "M6 3h12v18l-3-2-3 2-3-2-3 2zM9.5 8.5h5M9.5 12.5h5",
  activate: "M13 3L5 13.5h6L10 21l9-11h-6.5z",
  orders: "M5 8h14l-1 12H6zM9 8V6.5a3 3 0 0 1 6 0V8",
  accounts: "M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM3 20c0-3.5 2.6-5.5 6-5.5s6 2 6 5.5M16 4.5a3.5 3.5 0 0 1 0 6M17.5 15c2.2.7 3.5 2.5 3.5 5",
  renewals: "M20 11a8 8 0 0 0-14.5-3.5L4 9M4 4v5h5M4 13a8 8 0 0 0 14.5 3.5L20 15M20 20v-5h-5",
  reports: "M4 20h16M7 16v-5M12 16V5M17 16V9",
  products: "M4 4h6.5v6.5H4zM13.5 4H20v6.5h-6.5zM4 13.5h6.5V20H4zM13.5 13.5H20V20h-6.5z",
  wallets: "M4 7h15v13H4zM4 7l11-3.5V7M15 13.5h4",
  staff: "M12 11.5a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.5 20.5c0-4 3.3-6 7.5-6s7.5 2 7.5 6",
  log: "M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17zM12 8v4.5l3 2",
};

export function Nav({ items }: { items: { id: string; group: string; href: string; name: string; count: number }[] }) {
  const path = usePathname();
  const nav = useRef<HTMLElement>(null);
  // On phones the sections scroll sideways, so bring the open one into view.
  useEffect(() => {
    // Not returned: newer browsers answer with a promise, which React would take for a clean-up function.
    nav.current?.querySelector('[aria-current="page"]')?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [path]);
  return (
    <nav ref={nav} aria-label="أقسام اللوحة">
      {[...new Set(items.map((i) => i.group))].map((group) => (
        <div key={group}>
          <h2>{group}</h2>
          <ul>
            {items.filter((i) => i.group === group).map((i) => (
              <li key={i.href}>
                <Link href={i.href} prefetch={false} aria-current={path.startsWith(i.href) ? "page" : undefined}>
                  <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><path d={icons[i.id]} /></svg>
                  <span>{i.name}</span>
                  {i.count > 0 && <span className="n">{i.count}<span className="sr"> تنتظر</span></span>}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  );
}
