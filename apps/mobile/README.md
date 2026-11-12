# Mobile App

Flutter mobile app for Freelance Digital.

The five tabs are **Trang chủ**, **Khám phá**, **Tin nhắn**, **Tài khoản**, and
**Thêm**. More (`/more`) groups existing screens, supports Vietnamese function
search and session-only shortcut customization. Wallet and transaction history
are available from More; the existing `/wallet` deep links still work and keep
the bottom navigation. Language currently supports Vietnamese.

Job UI preview: from Home, scroll to **Danh sách Job**, **Đăng job mới**, or
**AI Matching**. Tap a job to open its application form. These screens use local
sample data; posting, invitations, verification and uploads are not connected
to backend services. See [reference analysis and rendered screens](../../docs/ui/FLUTTER_JOBS_REFERENCE.md).

## Setup

Requires Flutter ≥ 3.38 / Dart ≥ 3.10. Android targets Java/Kotlin 17, with JDK 17+, AGP 8.11.1 and Gradle 8.13 (SDK 36 from Flutter).

```bash
flutter pub get
flutter run
```

Use `flutter create .` once if platform folders (android/ios) are missing.

## Sign-in and backend

Every value comes from `--dart-define`; none is committed. Without `PROVA_API_BASE_URL` the app is the offline demo (sample data, no gate, "Xem trước Prova").

| Define | Needed for |
|---|---|
| `PROVA_API_BASE_URL` | Gateway HTTPS origin without `/api/v1` (debug builds also accept `http://localhost`, `127.0.0.1`, `10.0.2.2`). Turns on the session gate. |
| `PRIVY_APP_ID`, `PRIVY_CLIENT_ID` | Privy email OTP, Google and the embedded wallet. The client ID must allow package `com.freelancedigital.mobile`, the OAuth URL scheme `provaspace` must be registered, and "Return user data in an identity token" must stay on. Without both, email uses the backend OTP. |
| `REOWN_PROJECT_ID` | Reserved for external wallets (MetaMask, OKX, Core), deferred until Reown AppKit supports `flutter_secure_storage` 11 (ADR-045). Wallet buttons say "sẽ sớm khả dụng". |

```bash
flutter run   --dart-define=PROVA_API_BASE_URL=https://your-gateway.example   --dart-define=PRIVY_APP_ID=...   --dart-define=PRIVY_CLIENT_ID=...
```

Or copy `dart_defines.example.json` to `dart_defines.local.json` (git-ignored), fill it in, and run `flutter run --dart-define-from-file=dart_defines.local.json` (same flag for `flutter build apk`).

After sign-in the app loads `/me`: onboarding answers picked before sign-in are saved then, and an account without onboarding opens the onboarding steps. Linked wallets: **Cài đặt → Ví đã liên kết**. Decisions: [ADR-045](../../docs/decisions/045-mobile-data-layer-and-auth.md).

## Quick login

Email OTP and MFA use the existing Gateway endpoints. Enable the real connection with an **HTTPS origin**, without `/api/v1`:

```bash
flutter run --dart-define=PROVA_API_BASE_URL=https://your-gateway.example
```

Without that define, login retains its UI preview behavior. Other feature screens still use sample data even after a real login.

1. Sign in once through **Email**, using the real code delivered by the server (and the authenticator code if MFA is enabled).
2. Accept **Bật đăng nhập nhanh?**, then complete the system biometric prompt. Enrollment is optional; declining leaves no refresh token on disk.
3. Close and reopen the app. A saved, unexpired account opens **Đăng nhập nhanh**. Tap the fingerprint button: the OS unlocks the refresh token, then the Gateway issues a rotated session. OTP, Wallet and **Đổi phương thức** remain available. Wallet login is still a preview.
4. **Cài đặt → Đăng nhập sinh trắc học** disables/enables the saved credential for the current verified session. Explicit logout clears it and revokes the server session when reachable. To test returning login, reopen the app without explicitly logging out.

Android requires an enrolled Class 3 fingerprint or strong face biometric. PIN fallback is intentionally not allowed for the protected refresh token. The token is in a separate Keystore-backed secure-storage namespace, with authentication required per read/write; the system may prompt again when saving the rotated token. No biometric image, password, access token or OTP is persisted. A failed/ambiguous refresh or interrupted token write clears the saved quick-login credential so a consumed refresh token is never retried.

Android native configuration is included (`FlutterFragmentActivity`, AppCompat theme, `USE_BIOMETRIC`, backup disabled). The repo has no `ios/` runner yet. The Dart adapter includes Keychain `biometryCurrentSet` options; iOS still requires an actual runner, Face ID usage description and Keychain entitlements before testing/shipping.

Checks: `flutter test`, `flutter analyze --no-pub`, `flutter test --no-pub tool/render_quick_login.dart`. Captures are in `output/mobile-quick-login/` at the repo root. Widget tests use a fake Gateway and storage; they do not prove physical fingerprint recognition. Before release, verify OTP delivery, enrollment, cancel, lockout, rotation, expiry and logout on a real Android device with the configured Gateway.

Implementation decision: [ADR-044](../../docs/decisions/044-mobile-biometric-quick-login.md). Package configuration follows the official [local_auth](https://pub.dev/packages/local_auth) and [flutter_secure_storage](https://pub.dev/packages/flutter_secure_storage) documentation.

## Android

- Minimum supported version: Android 12 (API 31), as configured in `android/app/build.gradle`.
- No `maxSdkVersion` is set.

### Install a test build on an ARM64 phone

Run from `apps/mobile`:

```bash
flutter build apk --debug --target-platform android-arm64
adb devices -l
adb -s <device-id> install -r build/app/outputs/flutter-apk/app-debug.apk
adb -s <device-id> shell am start -W -n com.freelancedigital.mobile/.MainActivity
```

The APK must contain `lib/arm64-v8a/libflutter.so`. An APK built while running an
x86_64 emulator can contain only the x86_64 Flutter engine; copying that APK to an
ARM64 phone causes `MissingLibraryException: Could not find 'libflutter.so'` at
startup, even when installation succeeds because another plugin includes ARM64
libraries.

For one debug APK covering ARM32, ARM64 and x86_64, build explicitly with:

```bash
flutter build apk --debug --target-platform android-arm,android-arm64,android-x64
```

Keep every image declared under `flutter.assets` in `pubspec.yaml` in the project.
Missing declared assets stop APK packaging.
