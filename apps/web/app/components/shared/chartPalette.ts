// Chart palette and month labels shared by AdminChart and the role dashboards.

// Categorical slots 1-5 of the dataviz reference palette, light and dark steps,
// validated on the workspace card surfaces #ffffff / #121824 (adjacent CVD ΔE ≥ 8.4).
// Light aqua/yellow/magenta sit under 3:1, so every chart has a legend or value
// labels and a table view. Static class strings so Tailwind keeps them.
export const SERIES = [
  { stroke: 'stroke-[#2a78d6] dark:stroke-[#3987e5]', fill: 'fill-[#2a78d6] dark:fill-[#3987e5]', bg: 'bg-[#2a78d6] dark:bg-[#3987e5]' },
  { stroke: 'stroke-[#eb6834] dark:stroke-[#d95926]', fill: 'fill-[#eb6834] dark:fill-[#d95926]', bg: 'bg-[#eb6834] dark:bg-[#d95926]' },
  { stroke: 'stroke-[#1baf7a] dark:stroke-[#199e70]', fill: 'fill-[#1baf7a] dark:fill-[#199e70]', bg: 'bg-[#1baf7a] dark:bg-[#199e70]' },
  { stroke: 'stroke-[#eda100] dark:stroke-[#c98500]', fill: 'fill-[#eda100] dark:fill-[#c98500]', bg: 'bg-[#eda100] dark:bg-[#c98500]' },
  { stroke: 'stroke-[#e87ba4] dark:stroke-[#d55181]', fill: 'fill-[#e87ba4] dark:fill-[#d55181]', bg: 'bg-[#e87ba4] dark:bg-[#d55181]' },
];

type Lang = 'VN' | 'EN';

/** "2026-11" → "11/26" (VN) or "Nov 26"; a year stays as it is. */
export function bucketLabel(key: string, lang: Lang, long = false): string {
  if (key.length === 4) return key;
  const [y, m] = key.split('-');
  if (lang === 'VN') return long ? `Tháng ${Number(m)}/${y}` : `${m}/${y.slice(2)}`;
  const name = new Date(Date.UTC(Number(y), Number(m) - 1, 1)).toLocaleString('en-US', { month: 'short', timeZone: 'UTC' });
  return long ? `${name} ${y}` : `${name} ${y.slice(2)}`;
}
