/** Twelve thin lines that start apart at the page's far side, rise together and meet. They turn round with the reading direction. */
const lines = Array.from({ length: 12 }, (_, i) => {
  const t = i / 11, start = 30 + 50 * t, top = 2.5 + 64.5 * t;
  return `M0 ${start.toFixed(1)}C70 ${(start + 9).toFixed(1)} 150 ${top.toFixed(1)} 250 ${top.toFixed(1)}S430 83 540 83`;
}).join("");

export function GoldLines() {
  return <svg className="gold-lines" viewBox="0 0 540 100" preserveAspectRatio="none" aria-hidden="true" focusable="false"><path d={lines} /></svg>;
}
