"use client";
import Image from "next/image";
import { Icon } from "./icons";
import { setRegion, useRegion } from "./region";

const flags: Record<string, string> = { san: "ye", ade: "ye", sar: "sa", aed: "ae", kwd: "kw", qar: "qa", bhd: "bh", omr: "om" };

/** The flag of the country a region belongs to, or a globe. */
export function Flag({ region }: { region: string }) {
  const flag = flags[region];
  return flag ? <Image className="flag" src={`/flags/${flag}.svg`} alt="" width={22} height={17} unoptimized /> : <Icon name="globe" />;
}

/** Where the customer pays from. The real list, with full names, sits unseen over a short face: a flag and one word or two. */
export function RegionSelect({ regions, label }: { regions: { id: string; name: string }[]; label: string }) {
  const region = useRegion(regions);
  if (!region) return null;
  // "اليمن، بسعر صنعاء" and "Yemen, Sanaa rate" show the city alone, beside the flag of its country.
  const [country, rate] = region.name.split(/[،,]\s*/);
  const short = rate?.replace(/^بسعر\s+|\s+rate$/g, "") || country;
  return (
    <span className="region">
      <Flag region={region.id} />
      <span className="region-name" aria-hidden="true">{short}</span>
      <Icon name="chevron" size={16} />
      <select aria-label={label} value={region.id} onChange={(e) => setRegion(e.target.value)}>
        {regions.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
      </select>
    </span>
  );
}
