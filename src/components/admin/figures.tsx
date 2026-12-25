import Link from "next/link";
import type { ReactNode } from "react";
import { AppIcon } from "@/components/app-icon";
import { periods, series, type Period } from "@/lib/admin/stats";
import { DAY } from "@/lib/dates";
import { SalesChart } from "./chart";

/** Large amounts read easier without the fractions. */
export const riyals = (n: number) => `${Math.round(n).toLocaleString("en-US")} ر.س`;

export const Periods = ({ path, now }: { path: string; now: Period }) => (
  <nav className="pills" aria-label="المدة">
    {periods.map((p) => <Link key={p.days} href={`${path}?d=${p.days}`} prefetch={false} scroll={false} aria-current={p === now ? "page" : undefined}>{p.name}</Link>)}
  </nav>
);

export const Figure = ({ name, children, note }: { name: string; children: ReactNode; note?: ReactNode }) => (
  <div><dt>{name}</dt><dd>{children}</dd>{note && <dd>{note}</dd>}</div>
);

export function Change({ now, before }: { now: number; before: number }) {
  if (!before) return <>لا توجد مبيعات في المدة السابقة</>;
  const p = Math.round((now / before - 1) * 100);
  if (!p) return <>مثل المدة السابقة</>;
  return <><span className={p > 0 ? "up" : "down"}>{p > 0 ? "أعلى" : "أقل"} بنسبة {Math.abs(p)}%</span> من المدة السابقة</>;
}

export type Bar = { id: string; name: string; value: number; text: string; app?: boolean };
/** Amounts side by side, each beside its own number. */
export function Bars({ rows }: { rows: Bar[] }) {
  const top = Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className="bars">
      {rows.map((r) => (
        <li key={r.id}>
          {r.app && <AppIcon id={r.id} name={r.name} size={36} />}
          <div className="grow">
            <div className="line-up"><bdi>{r.name}</bdi><span>{r.text}</span></div>
            <span className="meter" aria-hidden="true"><i style={{ width: `${(r.value / top) * 100}%` }} /></span>
          </div>
        </li>
      ))}
    </ul>
  );
}

const say = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("ar-u-nu-latn-ca-gregory", { timeZone: "Asia/Riyadh", ...o });
const day = say({ day: "numeric", month: "long" }), dayTick = say({ day: "numeric", month: "numeric" }), named = say({ weekday: "long", day: "numeric", month: "long" }), hour = say({ hour: "numeric" });

export async function Sales({ period }: { period: Period }) {
  const points = await series(period);
  const title = period.step === 0 ? "مبيعات اليوم بالساعة" : period.step === 1 ? "المبيعات يومًا بيوم" : "المبيعات أسبوعًا بأسبوع";
  return (
    <SalesChart
      key={period.days} title={title}
      points={points.map(({ at, orders, sar }) => ({
        orders, sar,
        label: period.step === 0 ? `الساعة ${hour.format(at)}` : period.step === 1 ? named.format(at) : `من ${day.format(at)} إلى ${day.format(new Date(at.getTime() + 6 * DAY))}`,
        tick: period.step === 0 ? hour.format(at) : dayTick.format(at),
      }))}
    />
  );
}
