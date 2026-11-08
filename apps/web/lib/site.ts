// Public origin search engines should index: the landing domain when the two-domain
// deploy is on (ADR-039), otherwise the single origin.
export const SITE_URL =
  process.env.NEXT_PUBLIC_LANDING_URL || process.env.NEXT_PUBLIC_APP_URL || 'https://provaspace.app';
