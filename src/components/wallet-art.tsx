import { useId } from "react";

/** A black leather wallet with the store's logo, its receipt and a tick. Drawn here, so it needs no picture of its own. */
export function WalletArt() {
  const id = useId();
  const at = (name: string) => `url(#${id}${name})`;
  return (
    <svg className="wallet-art" viewBox="0 0 200 184" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={`${id}hide`} x1="0" y1="0" x2="0.75" y2="1">
          <stop offset="0" stopColor="#3b3c42" /><stop offset="0.32" stopColor="#1e1f24" /><stop offset="1" stopColor="#07080a" />
        </linearGradient>
        <linearGradient id={`${id}back`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#2f3036" /><stop offset="1" stopColor="#0a0b0d" /></linearGradient>
        <linearGradient id={`${id}gold`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ffe9a3" /><stop offset="0.45" stopColor="#e5ae12" /><stop offset="0.75" stopColor="#8a6410" /><stop offset="1" stopColor="#ffd75a" />
        </linearGradient>
        <linearGradient id={`${id}paper`} x1="0" y1="0" x2="0.4" y2="1"><stop offset="0" stopColor="#fff" /><stop offset="1" stopColor="#d9dade" /></linearGradient>
        <radialGradient id={`${id}disc`} cx="0.36" cy="0.28" r="0.85"><stop offset="0" stopColor="#ffe680" /><stop offset="0.5" stopColor="#ffcb22" /><stop offset="1" stopColor="#d99a00" /></radialGradient>
        <radialGradient id={`${id}shade`}><stop offset="0" stopColor="#000" stopOpacity="0.75" /><stop offset="1" stopColor="#000" stopOpacity="0" /></radialGradient>
        <pattern id={`${id}grain`} width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(24)">
          <circle cx="1.2" cy="1.4" r="0.7" fill="#fff" fillOpacity="0.055" /><circle cx="3.7" cy="3.8" r="0.8" fill="#000" fillOpacity="0.3" />
        </pattern>
      </defs>
      <ellipse cx="100" cy="169" rx="84" ry="12" fill={at("shade")} />
      {/* The far half of the orbit passes behind the wallet, and the near half in front of it. */}
      <path className="orbit" d="M7 124A97 37 -14 0 1 193 78" opacity="0.55" />
      <g transform="rotate(-7 100 108)">
        <rect x="27" y="53" width="142" height="98" rx="17" fill={at("back")} stroke={at("gold")} strokeWidth="1.2" />
        <g transform="rotate(5 98 60)">
          <path d="M56 118V20l7-6 7 6 7-6 7 6 7-6 7 6 7-6 7 6 7-6 7 6 7-6 7 6v98z" fill={at("paper")} />
          <path d="M68 34h34M68 44h52M68 54h42" fill="none" stroke="#a9abb3" strokeWidth="3.4" strokeLinecap="round" />
          <circle cx="121" cy="34" r="6" fill="#ffcb22" />
        </g>
        <rect x="20" y="66" width="154" height="96" rx="18" fill={at("hide")} />
        <rect x="20" y="66" width="154" height="96" rx="18" fill={at("grain")} stroke={at("gold")} strokeWidth="1.9" />
        <path d="M37 68.6h120" stroke="#fff" strokeOpacity="0.32" strokeWidth="1.2" strokeLinecap="round" />
        <rect x="27.5" y="73.5" width="139" height="81" rx="12" fill="none" stroke="#e8b52c" strokeWidth="1.15" strokeDasharray="4.6 3.6" strokeLinecap="round" />
        <image href="/mark.webp" x="42" y="88" width="76" height="44.5" />
        <path d="M181 97h-31a17 17 0 0 0 0 34h31a5 5 0 0 0 5-5v-24a5 5 0 0 0-5-5z" fill={at("hide")} stroke={at("gold")} strokeWidth="1.7" />
        <path d="M177 102.500h-26a11.5 11.5 0 0 0 0 23h26" fill="none" stroke="#e8b52c" strokeWidth="0.9" strokeDasharray="3.4 2.8" strokeLinecap="round" />
        <circle cx="152" cy="114" r="7" fill={at("disc")} stroke="#6e4d05" strokeWidth="0.8" />
        <path d="M148.5 111.500a4.5 4.5 0 0 1 5-2" fill="none" stroke="#fff" strokeOpacity="0.8" strokeWidth="1.3" strokeLinecap="round" />
      </g>
      <path className="orbit" d="M7 124A97 44 -14 0 0 193 78" />
      <circle cx="7" cy="124" r="2.6" fill="#ffcb22" /><circle cx="193" cy="78" r="2.6" fill="#ffcb22" />
      <circle cx="161" cy="153" r="21" fill="#0d0e11" />
      <circle cx="161" cy="153" r="18" fill={at("disc")} />
      <path d="m152.5 153.5 6 6 11.5-12.5" fill="none" stroke="#0b0c10" strokeWidth="4.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
