// Money and address formatting. Prices never go through JS floats: VND is an
// integer, AVAX amounts are wei as decimal strings / bigint (viem).
import { formatEther, parseEther } from 'viem';

export function formatVND(amount: number | null | undefined): string {
  if (amount == null) return '—';
  return new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND', maximumFractionDigits: 0 }).format(amount);
}

/** wei (decimal string) → "1.25 AVAX", trimmed to `digits` decimals. */
export function formatAVAX(wei: string | null | undefined, digits = 4): string {
  if (!wei) return '—';
  const [int, frac = ''] = formatEther(BigInt(wei)).split('.');
  const f = frac.slice(0, digits).replace(/0+$/, '');
  return `${int}${f ? '.' + f : ''} AVAX`;
}

/** User input "1.25" → wei decimal string; null when not a positive amount. */
export function parseAVAX(input: string): string | null {
  const s = input.trim().replace(',', '.');
  if (!/^\d+(\.\d{1,18})?$/.test(s)) return null;
  const wei = parseEther(s as `${number}`);
  return wei > BigInt(0) ? wei.toString() : null;
}

/** "250000" / "250.000" → 250000; null when not a positive integer. */
export function parseVND(input: string): number | null {
  const digits = input.replace(/[.\s,_₫đ]/gi, '');
  if (!/^\d{1,13}$/.test(digits)) return null;
  const n = Number(digits);
  return n > 0 ? n : null;
}

const WEI = BigInt('1000000000000000000');

/**
 * Price suggestions from an integer rate (VND per 1 AVAX), all in bigint.
 * VND → AVAX keeps 4 decimals; AVAX → VND rounds to the nearest 1.000 ₫.
 * Both return input-field strings, or '' when the amount can't be converted.
 */
export function vndToAvaxInput(vndInput: string, vndPerAvax: number): string {
  const vnd = parseVND(vndInput);
  if (!vnd || !(vndPerAvax > 0)) return '';
  const wei = (BigInt(vnd) * WEI) / BigInt(Math.round(vndPerAvax));
  const tenThousandths = (wei * BigInt(10000) + WEI / BigInt(2)) / WEI; // round half up
  if (tenThousandths === BigInt(0)) return '0.0001';
  const s = tenThousandths.toString().padStart(5, '0');
  const frac = s.slice(-4).replace(/0+$/, '');
  return `${s.slice(0, -4)}${frac ? '.' + frac : ''}`;
}

export function avaxToVndInput(avaxInput: string, vndPerAvax: number): string {
  const wei = parseAVAX(avaxInput);
  if (!wei || !(vndPerAvax > 0)) return '';
  const vnd = (BigInt(wei) * BigInt(Math.round(vndPerAvax))) / WEI;
  const rounded = ((vnd + BigInt(500)) / BigInt(1000)) * BigInt(1000);
  return (rounded > BigInt(0) ? rounded : BigInt(1000)).toLocaleString('vi-VN');
}

export function shortAddress(addr: string | null | undefined): string {
  if (!addr) return '—';
  return addr.length > 12 ? `${addr.slice(0, 6)}…${addr.slice(-4)}` : addr;
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  const units = ['KB', 'MB', 'GB'];
  let v = n / 1024;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v.toFixed(v < 10 ? 1 : 0)} ${units[i]}`;
}

/** dd/MM/yyyy in any browser language. The date part is used as written, so no time zone can move it. */
export function formatDay(iso: string): string {
  const [year, month, day] = iso.slice(0, 10).split('-');
  return `${day}/${month}/${year}`;
}

/** dd/MM/yyyy HH:mm in local time, in any browser language. */
export function formatDayTime(iso: string): string {
  const d = new Date(iso);
  const two = (n: number) => String(n).padStart(2, '0');
  return `${two(d.getDate())}/${two(d.getMonth() + 1)}/${d.getFullYear()} ${two(d.getHours())}:${two(d.getMinutes())}`;
}

export function formatDate(iso: string | null | undefined, lang: 'VN' | 'EN' = 'VN'): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleString(lang === 'VN' ? 'vi-VN' : 'en-US', { dateStyle: 'medium', timeStyle: 'short' });
}
