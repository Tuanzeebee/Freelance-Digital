# ADR-044 — Mobile biometric quick login

Date: 2026-11-11 · Status: accepted for implementation

The user requested a returning-user login screen and explicitly approved adding packages for real device biometrics. The Flutter app previously exposed only authentication previews. The existing Gateway already provides passwordless email start/verify, MFA verification and rotating refresh tokens for mobile clients (ADR-005 and the user-service handlers/OpenAPI).

## Decision

- Use `local_auth` 3.0.2 for enrolled-device capability checks and `flutter_secure_storage` 11.2.0 for the OS-protected credential itself. Do not implement a custom native biometric bridge.
- Configure one HTTPS Gateway origin through `PROVA_API_BASE_URL`. Auth requests use `/api/v1/auth/*`, the fixed API envelope and `X-Client-Type: mobile`. Do not follow HTTP redirects or automatically retry one-use refresh tokens. No default public server is assumed.
- First sign-in verifies a real email OTP and, when required, the existing MFA challenge. No session exists until the server returns a complete, unexpired token pair. A new sign-in challenge discards an older in-memory session.
- After successful verification, offer biometric enrollment explicitly. Declining keeps the session in memory only. Display metadata (account ID, name, email, origin and refresh expiry) is stored separately from the token.
- Persist only the refresh token, in a separate biometric-protected storage namespace. Android uses strict strong biometrics, AES-GCM/Keystore, `enforceBiometrics: true`, `requireBiometricsPerOperation: false` (amended 19/11/2026, see below) and no automatic reset on cryptographic errors. iOS options use device-only passcode accessibility plus `biometryCurrentSet`; its native runner is not present yet. No plaintext or ordinary-preference credential fallback is allowed.
- Cold start reads metadata without presenting a biometric prompt. A saved account matching the configured Gateway and expiry opens the quick-login screen; a deliberate tap initiates the protected read. Biometric cancellation cannot issue a refresh request or grant a session.
- After unlock, rotate once through the server, validate account identity/expiry, and persist the replacement token before considering quick login successful. Per-operation protection may show a second native prompt during this write. A failed/ambiguous exchange, mismatched account, revoked token or interrupted write invalidates the quick credential. OTP is the recovery path.
- Serialize credential operations. Duplicate taps cannot consume the same refresh token twice. Logout waits for an in-flight operation, removes local credentials and revokes the resulting server session when possible. Explicit logout removes quick login; reopening an enrolled app without logout exercises returning login.
- Configure Android's existing runner with `FlutterFragmentActivity`, AppCompat themes, biometric permission and backup disabled. The resolved `local_auth_android` requires AndroidX Core 1.18; AGP moves from 8.7.3 to 8.11.1 and Gradle from 8.10.2 to 8.13, matching the existing SDK 36 and JDK 17. Flutter/Dart minimums reflect `local_auth` (3.38/3.10).

## Scope and validation

The new auth boundary can establish a real server session. Existing marketplace/job/wallet/profile feature data and their navigation remain previews; this change does not claim a full app-wide authorization rollout. There is no iOS runner or release-signing change.

Tests cover first login, optional enrollment, OTP/MFA, returning login, native storage flags, cancellation, expiry/revocation, origin/account mismatch, concurrent taps/logout, replacement-token persistence, method switching and narrow/large-text/keyboard layouts. The capture harness uses an illustrative account and fake services. Android build verification and physical-device verification are distinct: package compilation does not prove fingerprint recognition or live mail delivery.

Sources: existing `services/user-service/internal/handler/auth_handler.go`, `mfa_handler.go`, `internal/usecase/auth_usecase.go`, `email_auth.go`, and `api/openapi.yaml`; official [local_auth](https://pub.dev/packages/local_auth), [secure storage](https://pub.dev/packages/flutter_secure_storage), and [AGP 8.11 compatibility](https://developer.android.com/build/releases/agp-8-11-0-release-notes).

## Amendment 19/11/2026: one fingerprint per sign-in

Owner decision. With `requireBiometricsPerOperation: true` a quick sign-in asked for the fingerprint twice: once to read the refresh token, and once to write the rotated one.

- Android storage now uses `requireBiometricsPerOperation: false`. The first read or write in a run still needs the fingerprint through the Keystore. The unlocked key then stays in memory until the app process ends, so writing the rotated token asks nothing.
- A later quick sign-in in the same run calls `LocalAuthentication.authenticate(biometricOnly: true)` before reading (`SecureDeviceCredentials` in `apps/mobile/lib/features/auth/data/device_credentials.dart`). Every sign-in therefore asks once.
- Cost: inside one run, the in-memory key could be read by code running in the app process. A refused or cancelled prompt never reads the token.
- A quick sign-in or refresh that gets no answer (`AuthFailure.networkCode`) no longer deletes the saved login or the session. Only a token the server refuses does.

