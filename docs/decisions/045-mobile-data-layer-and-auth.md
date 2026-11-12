# ADR-045 — Mobile data layer and full sign-in

Date: 2026-11-12 · Status: Proposed

The Flutter app shows almost every screen with local preview data; only email OTP/MFA and biometric quick login (ADR-044) reach the Gateway. The owner asked (12/11/2026) to wire mobile to the real backend until it covers every non-admin web flow, with state management that scales ("Riverpod, pick the best and keep it extensible"), the best packages, and full sign-in: Privy (email + social), wallets and email. The UI decisions made before wiring are in `docs/planning/2026-11-12-mobile-ui-gap-review.md` (X1–X23, T1–T18, all approved). The phased plan is `docs/superpowers/plans/2026-11-12-mobile-backend-integration.md`.

## Decision

- **State: Riverpod 3 with code generation.** `flutter_riverpod` + `riverpod_annotation` / `riverpod_generator`; models with `freezed` + `json_serializable`; `dart run build_runner build -d`, generated files committed. Each feature: `data/` (repository + models) → `providers/` (generated providers/notifiers) → `presentation/`. Widgets never call the network. Preview classes are deleted feature by feature as each is wired.
- **HTTP: one `ApiClient` on Dio** (`lib/core/network/`), mirroring `apps/web/lib/api.ts`: base `<origin>/api/v1`; headers `X-Client-Type: mobile`, `Accept-Language: vi`, `Authorization: Bearer`; unwraps `{success, data, error, meta}`; any failure is an `ApiException` with Vietnamese copy (HTML/non-envelope bodies included). On 401 it refreshes once for all requests in flight and retries once; a 401 for a token that another request already rotated retries with the current token instead of refreshing again. Auth calls opt out (`noRefresh`). Uploads take a `FormData` factory because a form stream is single-use.
- **Tokens:** access token in memory only; refresh token in the JSON body (never a cookie). `AuthController` is the `SessionTokens` source. When quick login is on, every rotation also replaces the biometric copy, otherwise the next quick login would present a spent token (`TOKEN_REUSED`). Only `TOKEN_INVALID`/`TOKEN_REUSED` clear the saved quick-login data; a network failure ends the in-memory session but keeps quick login. A refresh that finishes after sign-out never restores the session.
- **Origin:** `PROVA_API_BASE_URL` stays an HTTPS origin (`AppConfig.validateOrigin`). Debug builds alone also accept `http://` for `localhost`, `127.0.0.1`, `10.0.2.2` so a local Gateway can be used from an emulator.
- **Sign-in (P1):** `privy_flutter` for email OTP, Google and the embedded wallet; the Privy access + identity tokens are exchanged at the existing `/auth/privy/exchange` (refresh token in the body for non-web clients). External wallets MetaMask / OKX / Core through `reown_appkit` (WalletConnect) signing the SIWE message of `/auth/wallet/nonce` → `/auth/wallet/verify`. MFA and ADR-044 quick login stay.
- **Later phases** add `web_socket_channel` (Gateway WS: subprotocol `bearer.<token>`, server answers `prova.v1`), `file_picker`, `image_picker`, `cached_network_image`, `url_launcher`, `flutter_webrtc`.
- **Resolved versions (P0):** flutter_riverpod / riverpod / riverpod_annotation / riverpod_generator 3.0.0, freezed 3.2.3, freezed_annotation 3.1.0, json_annotation 4.9.0, json_serializable 6.11.2, build_runner 2.15.1, dio 5.11.1. Newer Riverpod (3.5) and json_serializable need an analyzer/Dart newer than the Flutter 3.41.6 / Dart 3.11.4 toolchain pins; raise them after a Flutter upgrade.

## Out of scope on mobile

Prova Admin (all staff views), asset analytics, financial report export, NDA template editor/diff, asset duplicate/fork, watermark preview, stake overview. GitHub login: the Privy Flutter SDK offers Google, Apple, Twitter and Discord OAuth only, so GitHub stays web-only.

## Consequences

- Before P1 the owner provides, via `--dart-define` and never in git: Privy App ID, a mobile App Client ID allowing package `com.freelancedigital.mobile`, an OAuth URL scheme, and a Reown Cloud project ID. "Return user data in an identity token" must stay on in the Privy dashboard.
- The backend email OTP path (`/auth/email/*`) used by ADR-044 stays until P1 switches email sign-in to Privy, matching web.
- Android only (`minSdk 31`); there is no iOS runner.

Sources: `apps/web/lib/api.ts`, `apps/web/lib/usePrivyLogin.ts`, `apps/web/lib/session.ts`, `services/user-service/internal/handler/privy_handler.go`, `services/api-gateway/internal/proxy/ws.go`; [privy_flutter](https://pub.dev/packages/privy_flutter), [Privy Flutter docs](https://docs.privy.io/basics/flutter/installation), [Reown AppKit Flutter](https://docs.reown.com/appkit/flutter/core/installation), [Riverpod changelog](https://pub.dev/packages/flutter_riverpod/changelog).

## Addendum — P1 sign-in as built (12/11/2026)

- **External wallets deferred (owner, 12/11/2026: "Làm sau, giữ bảo mật").** `reown_appkit` needs `flutter_secure_storage` 10, while ADR-044 quick login needs 11 (`requireBiometricsPerOperation`). Sign-in and linking go through a `WalletConnector` port; the default `UnconfiguredWallets` answers "sẽ sớm khả dụng". Wire Reown (`REOWN_PROJECT_ID`) when it accepts `flutter_secure_storage` 11. SIWE itself is done and tested: `/auth/wallet/nonce {address, chainId: 43113}` → `personal_sign` → `/auth/wallet/verify {message, signature, wallet_type}`; linking uses `/auth/wallets/nonce` → `/auth/wallets`, unlinking `DELETE /auth/wallets/{id}`.
- **Privy** (`privy_flutter` 0.11.0) is used only when both `PRIVY_APP_ID` and `PRIVY_CLIENT_ID` are set; otherwise email falls back to the backend OTP (ADR-044). A stale Privy session is logged out before a new login. Google OAuth returns through the `provaspace://` scheme (`io.privy.sdk.oAuth.PrivyRedirectActivity` in the Android manifest). A closed OAuth sheet is recognised from the SDK's message and shows no error.
- **Embedded wallet:** created after a Privy login when missing; only a just-created wallet is sent to `/auth/privy/sync` (with a fresh identity token), then the session is refreshed. The exchange already links a wallet present in its identity token. A failed sync keeps the session.
- **Account and onboarding:** `currentMeProvider` (GET `/me`, parsed like web `loadMe`) reloads when the account behind the session changes. Onboarding answers chosen before sign-in are held in `pendingOnboardingProvider` and sent with `PUT /me/onboarding` right after sign-in (409 = already saved), then the token is refreshed for the new roles; an account with no onboarding and no answers opens the onboarding steps. `reload()` fetches directly, because awaiting a provider's `future` waits out Riverpod 3's automatic retries.
- **Router gate:** with `PROVA_API_BASE_URL` set, only `/`, `/onboarding/*` and `/login*` are open without a session; the router re-checks when the session ends (not when it starts, so login screens finish the biometric offer and onboarding check). The demo build without a backend is not gated and keeps "Xem trước Prova".
- **TOTP after Google or a wallet** continues on the email screen's code step (`/login/email?step=mfa`), with the email form hidden.
- **Linked wallets** (Cài đặt → Ví đã liên kết): unlinking the primary wallet refreshes the session, because the access token's wallet claim is the primary wallet.
