// Client checks of the editable profile contacts, matching user-service validateProfileContacts
// (ADR-023), so a wrong value is reported under its own field before and after the request.

type Lang = 'VN' | 'EN';
export type SocialKind = 'github' | 'twitter' | 'telegram';
/** Form fields an error can belong to. */
export type ProfileField = 'email' | 'github' | 'twitter' | 'telegram' | 'portfolioUrl' | 'timezone' | 'country' | 'location';

const HOSTS: Record<SocialKind, RegExp> = {
  github: /^(?:https?:\/\/)?(?:www\.)?github\.com\//i,
  twitter: /^(?:https?:\/\/)?(?:www\.|mobile\.)?(?:x|twitter)\.com\//i,
  telegram: /^(?:https?:\/\/)?(?:www\.)?(?:t|telegram)\.me\//i,
};
const PATTERNS: Record<SocialKind, RegExp> = {
  github: /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/,
  twitter: /^[A-Za-z0-9_]{1,15}$/,
  telegram: /^[A-Za-z][A-Za-z0-9_]{3,30}[A-Za-z0-9]$/,
};
export const SOCIAL_PREFIX: Record<SocialKind, string> = { github: 'github.com/', twitter: 'x.com/', telegram: 't.me/' };

/** A pasted profile link or "@name" becomes the bare username the server stores. */
export function normalizeHandle(kind: SocialKind, raw: string): string {
  let value = raw.trim();
  if (HOSTS[kind].test(value)) value = value.replace(HOSTS[kind], '').split(/[/?#]/)[0];
  return value.replace(/^@+/, '');
}
export const isValidHandle = (kind: SocialKind, handle: string) => PATTERNS[kind].test(handle) && !handle.includes('--');

/** The public profile URL for a stored handle (legacy values are normalized first), or undefined. */
export function socialUrl(kind: SocialKind, stored: string | undefined): string | undefined {
  const handle = stored ? normalizeHandle(kind, stored) : '';
  return handle && isValidHandle(kind, handle) ? `https://${SOCIAL_PREFIX[kind]}${handle}` : undefined;
}

const MESSAGES: Record<ProfileField, [string, string]> = {
  email: ['Email liên hệ không hợp lệ, ví dụ: ten@congty.com.', 'Enter a valid contact email, e.g. name@company.com.'],
  github: ['Tên GitHub gồm 1–39 chữ, số hoặc dấu gạch ngang (không ở đầu/cuối, không hai dấu liền nhau).', 'A GitHub username is 1–39 letters, digits or single inner hyphens.'],
  twitter: ['Tên X (Twitter) gồm 1–15 chữ, số hoặc dấu gạch dưới.', 'An X (Twitter) handle is 1–15 letters, digits or underscores.'],
  telegram: ['Tên Telegram dài 5–32 ký tự, bắt đầu bằng chữ cái, chỉ gồm chữ, số, dấu gạch dưới và không kết thúc bằng gạch dưới.', 'A Telegram username is 5–32 letters, digits or underscores, starts with a letter and does not end with "_".'],
  portfolioUrl: ['Link portfolio phải là địa chỉ web đầy đủ, bắt đầu bằng https:// hoặc http://.', 'The portfolio link must be a full web address starting with https:// or http://.'],
  timezone: ['Múi giờ không hợp lệ. Hãy chọn trong danh sách.', 'Unknown timezone. Pick one from the list.'],
  country: ['Quốc gia không hợp lệ. Hãy chọn trong danh sách.', 'Unknown country. Pick one from the list.'],
  location: ['Tỉnh/thành phố tối đa 120 ký tự.', 'The city can be at most 120 characters.'],
};
export const fieldMessage = (field: ProfileField, lang: Lang) => MESSAGES[field][lang === 'VN' ? 0 : 1];

/** user-service FieldError codes (PATCH /profiles/me) → the form field they belong to. */
export const FIELD_FOR_CODE: Record<string, ProfileField> = {
  INVALID_CONTACT_EMAIL: 'email', INVALID_GITHUB: 'github', INVALID_TWITTER: 'twitter', INVALID_TELEGRAM: 'telegram',
  INVALID_PORTFOLIO_URL: 'portfolioUrl', INVALID_TIMEZONE: 'timezone', INVALID_COUNTRY: 'country', INVALID_LOCATION: 'location',
};

export interface ContactValues { email?: string; github?: string; twitter?: string; telegram?: string; portfolioUrl?: string; location?: string }

/** Errors of the changed fields only, so an old stored value never blocks saving something else. */
export function contactErrors(values: ContactValues, saved: ContactValues, lang: Lang): Partial<Record<ProfileField, string>> {
  const out: Partial<Record<ProfileField, string>> = {};
  const changed = (k: keyof ContactValues) => (values[k] ?? '') !== (saved[k] ?? '') && !!values[k]?.trim();
  if (changed('email') && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email!.trim())) out.email = fieldMessage('email', lang);
  for (const kind of ['github', 'twitter', 'telegram'] as const) {
    if (changed(kind) && !isValidHandle(kind, values[kind]!.trim())) out[kind] = fieldMessage(kind, lang);
  }
  if (changed('portfolioUrl')) {
    let ok = false;
    try { const u = new URL(values.portfolioUrl!.trim()); ok = (u.protocol === 'https:' || u.protocol === 'http:') && !!u.hostname && !u.username; } catch { ok = false; }
    if (!ok) out.portfolioUrl = fieldMessage('portfolioUrl', lang);
  }
  if (changed('location') && values.location!.trim().length > 120) out.location = fieldMessage('location', lang);
  return out;
}
