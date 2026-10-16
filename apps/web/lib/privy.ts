// Privy app id is public (NEXT_PUBLIC_*, baked at build). Without it the app
// runs with the legacy login only; Privy hooks may be used only when ENABLED.
export const PRIVY_APP_ID = process.env.NEXT_PUBLIC_PRIVY_APP_ID ?? '';
export const PRIVY_ENABLED = !!PRIVY_APP_ID;
