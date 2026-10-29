// Country, Vietnamese province and timezone choices for the profile (ADR-023). Names come from the
// browser's Intl data, so no list of translations ships with the app.

type Lang = 'VN' | 'EN';
export interface Choice { value: string; label: string; hint?: string }

/** ISO 3166-1 alpha-2, as user-service stores `profiles.country`. */
export const COUNTRY_CODES = [
  'AD', 'AE', 'AF', 'AG', 'AI', 'AL', 'AM', 'AO', 'AQ', 'AR', 'AS', 'AT', 'AU', 'AW', 'AX', 'AZ', 'BA', 'BB', 'BD', 'BE', 'BF', 'BG', 'BH', 'BI', 'BJ', 'BL', 'BM', 'BN', 'BO', 'BQ',
  'BR', 'BS', 'BT', 'BV', 'BW', 'BY', 'BZ', 'CA', 'CC', 'CD', 'CF', 'CG', 'CH', 'CI', 'CK', 'CL', 'CM', 'CN', 'CO', 'CR', 'CU', 'CV', 'CW', 'CX', 'CY', 'CZ', 'DE', 'DJ', 'DK', 'DM',
  'DO', 'DZ', 'EC', 'EE', 'EG', 'EH', 'ER', 'ES', 'ET', 'FI', 'FJ', 'FK', 'FM', 'FO', 'FR', 'GA', 'GB', 'GD', 'GE', 'GF', 'GG', 'GH', 'GI', 'GL', 'GM', 'GN', 'GP', 'GQ', 'GR', 'GS',
  'GT', 'GU', 'GW', 'GY', 'HK', 'HM', 'HN', 'HR', 'HT', 'HU', 'ID', 'IE', 'IL', 'IM', 'IN', 'IO', 'IQ', 'IR', 'IS', 'IT', 'JE', 'JM', 'JO', 'JP', 'KE', 'KG', 'KH', 'KI', 'KM', 'KN',
  'KP', 'KR', 'KW', 'KY', 'KZ', 'LA', 'LB', 'LC', 'LI', 'LK', 'LR', 'LS', 'LT', 'LU', 'LV', 'LY', 'MA', 'MC', 'MD', 'ME', 'MF', 'MG', 'MH', 'MK', 'ML', 'MM', 'MN', 'MO', 'MP', 'MQ',
  'MR', 'MS', 'MT', 'MU', 'MV', 'MW', 'MX', 'MY', 'MZ', 'NA', 'NC', 'NE', 'NF', 'NG', 'NI', 'NL', 'NO', 'NP', 'NR', 'NU', 'NZ', 'OM', 'PA', 'PE', 'PF', 'PG', 'PH', 'PK', 'PL', 'PM',
  'PN', 'PR', 'PS', 'PT', 'PW', 'PY', 'QA', 'RE', 'RO', 'RS', 'RU', 'RW', 'SA', 'SB', 'SC', 'SD', 'SE', 'SG', 'SH', 'SI', 'SJ', 'SK', 'SL', 'SM', 'SN', 'SO', 'SR', 'SS', 'ST', 'SV',
  'SX', 'SY', 'SZ', 'TC', 'TD', 'TF', 'TG', 'TH', 'TJ', 'TK', 'TL', 'TM', 'TN', 'TO', 'TR', 'TT', 'TV', 'TW', 'TZ', 'UA', 'UG', 'UM', 'US', 'UY', 'UZ', 'VA', 'VC', 'VE', 'VG', 'VI',
  'VN', 'VU', 'WF', 'WS', 'YE', 'YT', 'ZA', 'ZM', 'ZW',
] as const;

const regionNames = new Map<Lang, Intl.DisplayNames | null>();
/** "Việt Nam" / "Vietnam" for "VN"; the code itself when the browser has no name for it. */
export function countryName(code: string | undefined, lang: Lang): string {
  if (!code) return '';
  if (!regionNames.has(lang)) {
    try { regionNames.set(lang, new Intl.DisplayNames([lang === 'VN' ? 'vi' : 'en'], { type: 'region' })); } catch { regionNames.set(lang, null); }
  }
  try { return regionNames.get(lang)?.of(code.toUpperCase()) ?? code; } catch { return code; }
}

/** Vietnam first (most users), then by name in the UI language. */
export function countryChoices(lang: Lang): Choice[] {
  const collator = new Intl.Collator(lang === 'VN' ? 'vi' : 'en');
  const all = COUNTRY_CODES.map(code => ({ value: code, label: countryName(code, lang), hint: code }));
  return [all.find(c => c.value === 'VN')!, ...all.filter(c => c.value !== 'VN').sort((a, b) => collator.compare(a.label, b.label))];
}

/** Vietnam's 34 provincial units since 1 July 2025: 6 centrally-run cities, then 28 provinces. */
export const VN_PROVINCES = [
  'Hà Nội', 'TP. Hồ Chí Minh', 'Hải Phòng', 'Đà Nẵng', 'Huế', 'Cần Thơ',
  'An Giang', 'Bắc Ninh', 'Cà Mau', 'Cao Bằng', 'Đắk Lắk', 'Điện Biên', 'Đồng Nai', 'Đồng Tháp', 'Gia Lai', 'Hà Tĩnh',
  'Hưng Yên', 'Khánh Hòa', 'Lai Châu', 'Lâm Đồng', 'Lạng Sơn', 'Lào Cai', 'Nghệ An', 'Ninh Bình', 'Phú Thọ', 'Quảng Ngãi',
  'Quảng Ninh', 'Quảng Trị', 'Sơn La', 'Tây Ninh', 'Thái Nguyên', 'Thanh Hóa', 'Tuyên Quang', 'Vĩnh Long',
] as const;

/** Old IANA links some browsers still report, mapped to the names in use today. */
const TZ_ALIASES: Record<string, string> = {
  'Asia/Saigon': 'Asia/Ho_Chi_Minh', 'Asia/Calcutta': 'Asia/Kolkata', 'Asia/Katmandu': 'Asia/Kathmandu', 'Asia/Rangoon': 'Asia/Yangon',
  'Europe/Kiev': 'Europe/Kyiv', 'America/Godthab': 'America/Nuuk', 'Pacific/Truk': 'Pacific/Chuuk', 'Pacific/Ponape': 'Pacific/Pohnpei',
  'Atlantic/Faeroe': 'Atlantic/Faroe', 'Pacific/Enderbury': 'Pacific/Kanton',
};
export const canonicalTimezone = (tz: string) => TZ_ALIASES[tz] ?? tz;

/** Minutes east of UTC now in `tz`, or undefined for a zone the browser does not know. */
export function utcOffsetMinutes(tz: string, at = new Date()): number | undefined {
  try {
    const name = new Intl.DateTimeFormat('en-US', { timeZone: tz, timeZoneName: 'longOffset' }).formatToParts(at).find(p => p.type === 'timeZoneName')?.value ?? '';
    const m = /GMT([+-])(\d{2}):(\d{2})/.exec(name);
    return m ? (m[1] === '-' ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3])) : name === 'GMT' ? 0 : undefined;
  } catch { return undefined; }
}
export function formatUtcOffset(minutes: number): string {
  const abs = Math.abs(minutes);
  return `UTC${minutes < 0 ? '−' : '+'}${String(Math.floor(abs / 60)).padStart(2, '0')}:${String(abs % 60).padStart(2, '0')}`;
}
/** "Ho Chi Minh" for "Asia/Ho_Chi_Minh". */
export const timezoneCity = (tz: string) => (tz.split('/').pop() ?? tz).replace(/_/g, ' ');

/** Every IANA zone the browser knows (plus `keep`, e.g. a stored value), by UTC offset then name. */
export function timezoneChoices(keep?: string, at = new Date()): Choice[] {
  let zones: string[] = [];
  try { zones = (Intl as unknown as { supportedValuesOf?: (key: string) => string[] }).supportedValuesOf?.('timeZone') ?? []; } catch { zones = []; }
  const ids = [...new Set([...zones.map(canonicalTimezone), ...(keep ? [keep] : []), 'UTC'])];
  return ids
    .map(id => ({ id, offset: utcOffsetMinutes(id, at) }))
    .filter((z): z is { id: string; offset: number } => z.offset !== undefined)
    .sort((a, b) => a.offset - b.offset || a.id.localeCompare(b.id))
    .map(({ id, offset }) => ({ value: id, label: `(${formatUtcOffset(offset)}) ${timezoneCity(id)}`, hint: id.includes('/') ? id.split('/')[0] : undefined }));
}

/** The browser's zone in its current IANA name, if it reports one. */
export function browserTimezone(): string | undefined {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return tz ? canonicalTimezone(tz) : undefined;
  } catch { return undefined; }
}

/** "14:05" now in `tz`, or undefined for an unknown zone. */
export function localTime(tz: string, lang: Lang, at = new Date()): string | undefined {
  try { return new Intl.DateTimeFormat(lang === 'VN' ? 'vi-VN' : 'en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit' }).format(at); } catch { return undefined; }
}
