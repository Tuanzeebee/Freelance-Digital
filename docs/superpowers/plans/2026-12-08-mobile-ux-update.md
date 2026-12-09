# Mobile UX update (onboarding, Google login, hero, back buttons, language + dark mode) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (native, no subagents). Steps use checkbox (`- [ ]`) syntax for tracking.

## Owner decisions (08/12/2026) — run mode

- Runs as one `/goal`: Phases 1 → 5 back to back, **no stop between phases**. Each phase still ends with its own self-check (`flutter analyze`, `flutter test`, renders/goldens, graphify, commit).
- No device per phase: the APK goes on the owner's phone (adb, USB) **once, at the very end** (Task 14); the owner then does the UAT. If no phone shows in `adb devices` at that point, install on the `Pixel_9` emulator and say so.
- No Android 7–8 emulator download: old-phone behaviour is covered by unit/widget tests only and reported as "not checked on a device".
- Hero image: generate several with Codex, pick the best one myself; keep the rest in the scratchpad for the owner.
- Dark palette: "Navy Prova" (values in Task 7).
- Language: Vietnamese by default; choices **Tiếng Việt / English** only (no "follow the phone").
- Display: **Light by default**; choices Sáng / Tối / Theo hệ thống.
- Hand-over (Task 14): version `1.0.1+6` (Play's highest uploaded versionCode is 5), AAB via `scripts/build-play.sh`, push `feature/mobile-ux-update` + open PR into `main` (no merge), install the APK on the phone, report.

**Goal:** Fix the onboarding that returns on every launch, bring Google login back on Android 9+ (email OTP only below), give the home hero a trust image, add Back to the job screens, and add VI/EN + light/dark to the whole app in phases.

**Architecture:** Flutter app `apps/mobile`, worktree `D:/Cap2BlockChain/fd-mobile-ux`, branch `feature/mobile-ux-update` from `origin/main` b7e9e230. Device facts (Android API level) come from one MethodChannel in `MainActivity.kt`. Language and theme are two app-wide values held in one place (`lib/core/config/app_prefs.dart`), saved with `flutter_secure_storage`; the whole `MaterialApp` rebuilds when either changes, so `tr()` and the neutral `AppColors` getters need no `BuildContext`.

**Tech Stack:** Flutter 3.41 / Dart 3.10, go_router, Riverpod 3, flutter_secure_storage, privy_flutter, Kotlin MainActivity. No new dependency.

**Spec:** the owner's request of 08/12/2026 (5 items) + answers: item 4 runs in phases, second language = English.

## Global Constraints

- No new package (`intl`, `shared_preferences`, `device_info_plus` all stay out). Storage = `flutter_secure_storage`; API level = MethodChannel `prova/device`, method `sdkInt`.
- `minSdk = 24` and the `tools:overrideLibrary` list stay: old phones must still install the app.
- Privy (Google + Privy email) only when `Build.VERSION.SDK_INT >= 28`; below that email OTP through the Gateway (`api.requestCode`/`api.verifyEmail`).
- Play build (`PROVA_STORE_BUILD=true`, ADR-055): still no embedded wallet (`_viaPrivy && !storeBuild` guard stays), no purchase/QR/crypto, no Escrow/NFT/on-chain wording — in English too.
- Session persistence does not change (ADR-044): without fingerprint login the user enters an OTP on each cold start. Only the intro is skipped.
- Images: no text, no NFT, coin, token or chain imagery in the hero art.
- Every new screen/widget behaviour gets a widget test (`apps/mobile/AGENTS.md`).
- After `flutter test`: `git checkout -- android/app/src/main/java/io/flutter/plugins/GeneratedPluginRegistrant.java` (line-ending churn, never commit).
- Before each phase commit: `graphify update .` from repo root, commit the graph as `chore(graphify): …`.
- Commits: Conventional Commits, scope `mobile`, trailer `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. No push / PR until the owner asks.
- UI tasks: invoke `frontend-design:frontend-design` and `impeccable` first (owner rule); `apps/mobile/DESIGN.md` wins over skill defaults.

## Review Focus

1. Android 7–8 phone (API 24–27): app starts, no Google button, email OTP signs in — Task 2 tests the config + button and a `main()` fallback (channel error → SDK 0 → no Privy); no old-Android device check (owner declined the emulator download).
2. User signs out then reopens: intro must not come back (flag survives `device.clear()`) — Task 1 test `sign-out keeps the intro seen`.
3. Notification opens the job list with `go` (nothing to pop): Back must land on the Jobs tab, not exit — Task 3 test `job list Back without history goes to Jobs`.
4. Dark mode on a screen with a hard-coded white card: text must stay readable — Task 8 sweep + render check of every screen group.
5. English chosen, Play build: no "Escrow"/"NFT"/"on-chain" in English store strings — Task 9 test reuses the store wording test with `AppLang` set to English.

---

# PHASE 1 — items 1, 2, 3, 5

### Task 1: Skip the intro once this phone has signed in (item 1)

Root cause: `/onboarding` redirects to login only when `auth.remembered != null`, i.e. only after fingerprint login is turned on. Everyone else gets the intro + 4 questions on every cold start. (`onboarding_completed_at` is parsed correctly in `me.dart:52`, so the post-login questionnaire is not the cause.)

**Files:**
- Modify: `apps/mobile/lib/features/auth/data/device_credentials.dart` (interface + `SecureDeviceCredentials`)
- Modify: `apps/mobile/lib/features/auth/data/auth_controller.dart` (`_initialize`, `_accept`)
- Modify: `apps/mobile/lib/core/router/app_router.dart:184-191` (onboarding redirect)
- Modify: `apps/mobile/test/support/auth_fakes.dart` (`MemoryCredentials`)
- Test: `apps/mobile/test/intro_seen_test.dart`

**Interfaces:**
- Produces: `DeviceCredentials.readIntroSeen() -> Future<bool>`, `DeviceCredentials.markIntroSeen() -> Future<void>`; `AuthController.introSeen` (bool, set in `_initialize`, set true in `_accept`).
- `SecureDeviceCredentials` stores key `intro_seen` = `'1'` in the existing `_metadata` namespace; `clear()` must NOT delete it.

- [ ] **Step 1: Write the failing tests** in `test/intro_seen_test.dart`:
  - `a successful email sign-in marks the intro as seen` → after `verifyCode` succeeds, `device.introSeen == true` and `auth.introSeen == true`.
  - `sign-out keeps the intro seen` → after `signOut()`, `device.introSeen == true`.
  - `onboarding opens login once the intro was seen` → `MemoryCredentials()..introSeen = true`, `createAppRouter(auth: controllerFor(device, handler))`, pump, `router.routerDelegate.currentConfiguration.uri.path == RouteNames.login`.
  - `first launch shows the onboarding intro` → same with `introSeen = false`, path `== RouteNames.onboarding`.
- [ ] **Step 2: Run** `flutter test test/intro_seen_test.dart` → FAIL (`introSeen` undefined).
- [ ] **Step 3: Implement** the interface methods, `MemoryCredentials.introSeen` field, `AuthController.introSeen` (read in `_initialize` inside the existing try; `_accept` sets it and calls `device.markIntroSeen()` wrapped so a storage error never fails the login), and the redirect `auth.remembered != null || auth.introSeen ? RouteNames.login : null` (both branches).
- [ ] **Step 4: Run** `flutter test test/intro_seen_test.dart test/auth_gate_test.dart test/auth_session_test.dart test/device_credentials_test.dart` → PASS.
- [ ] **Step 5: Commit** `fix(mobile): skip the onboarding intro once the phone has signed in`.

### Task 2: Google login on Android 9+, email OTP below (item 2)

**Files:**
- Modify: `apps/mobile/android/app/src/main/kotlin/com/freelancedigital/mobile/MainActivity.kt`
- Modify: `apps/mobile/lib/main.dart` (async, read SDK before anything touches `mobileAuth`/`appRouter`)
- Modify: `apps/mobile/lib/core/config/app_config.dart` (`privyConfigured`)
- Modify: `apps/mobile/lib/features/auth/presentation/login_screen.dart:259` (Google button), `social_login_screen.dart:57`
- Modify comments/docs that say "the Play build never starts Privy": `android/app/build.gradle:40-45`, `AndroidManifest.xml:3-4`, `apps/mobile/AGENTS.md` (rule on API 24), `docs/decisions/055-*.md` (one-line note)
- Test: `apps/mobile/test/core/app_config_test.dart`, `apps/mobile/test/login_screen_test.dart`

**Interfaces:**
- Produces: `AppConfig({…, int? androidSdk})`; `static int? deviceSdk` (set once by `main()`, read by `fromEnvironment`); `privyConfigured => privyAppId.isNotEmpty && privyClientId.isNotEmpty && (androidSdk == null || androidSdk! >= 28)`. `null` = not Android (tests) = capable.
- MainActivity: keep `FlutterFragmentActivity` (local_auth needs it):

```kotlin
override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
    super.configureFlutterEngine(flutterEngine)
    MethodChannel(flutterEngine.dartExecutor.binaryMessenger, "prova/device")
        .setMethodCallHandler { call, result ->
            if (call.method == "sdkInt") result.success(Build.VERSION.SDK_INT)
            else result.notImplemented()
        }
}
```

- `main()`: `if (Platform.isAndroid) AppConfig.deviceSdk = await const MethodChannel('prova/device').invokeMethod<int>('sdkInt')`; on any error set `0` (no Privy = safe). Must run before the first read of `mobileAuth`, `appRouter`, `AppConfig.fromEnvironment()`.

- [ ] **Step 1: Write the failing tests:**
  - app_config_test `Play build uses Privy on Android 9+` → `AppConfig(apiOrigin: …, privyAppId: 'a', privyClientId: 'b', reownProjectId: '', storeBuild: true, androidSdk: 28).privyConfigured == true`.
  - `Android 8 signs in with email OTP only` → same with `androidSdk: 27` → `false`.
  - Replace the old test that asserts the Play build never uses Privy.
  - login_screen_test `Google button is hidden when the phone cannot run Privy` → `controllerFor(device, handler)` (api configured, privy null) → `find.text('Google')` finds nothing; email card still present.
  - `Google button signs in when Privy is available` (existing fake Privy) still passes.
- [ ] **Step 2: Run** `flutter test test/core/app_config_test.dart test/login_screen_test.dart` → FAIL.
- [ ] **Step 3: Implement** config, MainActivity, async `main()`, and hide the Google button (and social screen entry) when `auth != null && auth.api.configured && !auth.privy.configured`. Demo mode (no API) keeps today's "sẽ sớm khả dụng".
- [ ] **Step 4: Run** the two test files + `test/auth_privy_test.dart test/privy_email_test.dart test/login_ux_test.dart` → PASS.
- [ ] **Step 5: Commit** `feat(mobile): Google login on Android 9+, email OTP on older phones`.

### Task 3: Back on "Job đang ứng tuyển" and the all-jobs list (item 5)

**Files:**
- Modify: `apps/mobile/lib/features/jobs/presentation/job_applications_screen.dart:120-132` (wordmark row)
- Modify: `apps/mobile/lib/features/jobs/presentation/job_list_screen.dart:47-51` (drop `ProvaTabAppBar`, drop `showBack: false`; `inbox` param removed if unused, router line 336 + tests follow)
- Modify: `apps/mobile/lib/features/jobs/presentation/widgets/jobs_ui.dart:142-148` (`JobsPage` gets `backFallback`, default `RouteNames.home`; job list passes `RouteNames.jobs`)
- Check (no change expected): every `Xem tất cả` target — home → `/marketplace`, explore → `/jobs/list` and assets — opens a screen with Back.
- Test: `apps/mobile/test/job_headers_test.dart`

**Interfaces:** `JobsPage({…, String backFallback = RouteNames.home})`.

- [ ] **Step 1: Write the failing tests** in `job_headers_test.dart`:
  - `job applications has Back` → pump at `/jobs/applications` pushed from `/jobs`; `find.byTooltip('Quay lại')` taps back to `/jobs`.
  - `job list has Back and no tab header` → at `/jobs/list`: `find.byType(ProvaTabAppBar)` none, `find.byTooltip('Quay lại')` one.
  - `job list Back without history goes to Jobs` → router `initialLocation: RouteNames.jobList`, tap Back → path `RouteNames.jobs`.
- [ ] **Step 2: Run** `flutter test test/job_headers_test.dart` → FAIL.
- [ ] **Step 3: Implement.** Applications: `IconButton(tooltip: 'Quay lại', icon: Icon(Icons.arrow_back_rounded, color: JobsStyle.ink))` before the wordmark, pop or `go(RouteNames.jobs)` — same as `JobWorkspaceFrame`.
- [ ] **Step 4: Run** `flutter test test/job_headers_test.dart test/job_applications_test.dart test/jobs_flow_test.dart test/my_proposals_test.dart` → PASS.
- [ ] **Step 5: Commit** `fix(mobile): Back on job applications and the all-jobs list`.

### Task 4: Trust hero image for every build (item 3)

**Files:**
- Replace: `apps/mobile/assets/images/home/hero.png` (same name, near square, ≤ 300 KB, alpha or the hero blue behind)
- Modify: `apps/mobile/lib/features/home/presentation/widgets/hero_card.dart:120-140` (drop `if (!store)` and its comment: the new art has no NFT)
- Test: `apps/mobile/test/home_screen_test.dart` (store build now shows the artwork)

- [ ] **Step 1:** Invoke `frontend-design:frontend-design` + `impeccable`; read `apps/mobile/DESIGN.md` hero section.
- [ ] **Step 2: Generate** with Codex CLI `~/.vscode/extensions/openai.chatgpt-*-win32-x64/bin/windows-x86_64/codex.exe` (glob, version changes), output in `~/.codex/generated_images`. Prompt (fixed):
  > Square 1024×1024 3D illustration in the same style as the reference (glossy translucent cobalt-blue glass, soft cyan rim light, deep blue gradient background #0A2A8C→#0052FF, circular glowing podium at the bottom). Subject: digital trust — a large glass shield with a check mark in front, a signed contract document with a seal ribbon, a small padlock and two hands meeting in a handshake outline, floating UI cards behind. The left 25% stays plain background (it fades out in the app). No text, no letters, no logos, no NFT, no coins, no tokens, no chain links.
  Pass the current `hero.png` as the style reference image.
- [ ] **Step 3:** Pick the best of the outputs, resize to 680×680 and compress (`python -I` + Pillow, quantize/optimize) to ≤ 300 KB; view it next to the old one.
- [ ] **Step 4:** Update the store-build home test to expect `HomeArtwork('hero')`; `flutter test test/home_screen_test.dart test/mobile_tour_test.dart` → PASS; render home (light) with a `tool/render_*.dart` script and look at the PNG.
- [ ] **Step 5: Commit** `feat(mobile): trust hero artwork, shown in the Play build too`.

### Task 5: Phase 1 self-check

- [ ] `flutter analyze` → no issues; `flutter test` → all pass; restore `GeneratedPluginRegistrant.java`.
- [ ] `flutter build apk --release --dart-define-from-file=dart_defines.local.json --dart-define=PROVA_STORE_BUILD=true` builds (no install yet).
- [ ] `graphify update .`, commit graph. Update memory. Go on to Phase 2.

---

# PHASE 2 — item 4 base: VI/EN + Light/Dark/System for the whole app's colours; translate the core screens

Dark mode is done for the whole app in this phase (a half-dark app has unreadable screens); language goes screen group by screen group (an untranslated string just stays Vietnamese).

### Task 6: Saved language + theme, Settings pickers, MaterialApp wiring

**Files:**
- Create: `apps/mobile/lib/core/config/app_prefs.dart`
- Modify: `apps/mobile/lib/app.dart` (listen to prefs, `locale`, `supportedLocales: [vi, en]`, `theme`/`darkTheme`/`themeMode`, `key: ValueKey(prefs.signature)` so the tree rebuilds), `lib/main.dart` (`await AppPrefs.load()` next to the SDK read)
- Modify: `apps/mobile/lib/features/account_settings/presentation/prova_settings.dart:37-45,226-246` and `widgets/prova_settings_widgets.dart:9,150` (real pickers replace the fixed "Sáng"/"Tiếng Việt")
- Test: `apps/mobile/test/app_prefs_test.dart`, `apps/mobile/test/settings_display_language_test.dart`

**Interfaces:**
- `enum AppThemeChoice { light, dark, system }` (default `light`), `enum AppLangChoice { vi, en }` (default `vi`).
- `class AppPrefs` (static, `ValueNotifier`-backed): `static AppThemeChoice theme`, `static AppLangChoice lang`, `static Future<void> load()`, `static Future<void> setTheme(AppThemeChoice)`, `static Future<void> setLang(AppLangChoice)`, `static Listenable get changes`, `static bool get dark` (resolved; `system` reads `PlatformDispatcher.instance.platformBrightness`), `static bool get english => lang == AppLangChoice.en`. Storage: `FlutterSecureStorage` namespace `prova_prefs`, keys `theme`, `lang`; unknown/missing value → default; a test seam `static PrefsStore store` with an in-memory fake.
- `String tr(String vi, String en) => AppPrefs.english ? en : vi;` (same file). No BuildContext.
- `ProvaApp` becomes a `StatefulWidget` with `WidgetsBindingObserver.didChangePlatformBrightness` → rebuild when the choice is `system`.
- Settings sheets: "Chế độ hiển thị" lists Sáng / Tối / Theo hệ thống; "Ngôn ngữ" lists Tiếng Việt / English (each label shown in its own language).

- [ ] **Step 1: Failing tests:** `prefs default to light and Vietnamese`; `setLang(en) is saved and tr returns English`; `setTheme(dark) is saved and AppPrefs.dark is true`; `system theme follows the phone brightness`; settings test `picking Tối switches the app to dark` (tap "Chế độ hiển thị" → "Tối" → `Theme.of(context).brightness == Brightness.dark`); `picking English relabels the settings row` (row title becomes "Language").
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(mobile): language and display mode settings`.

### Task 7: Neutral colours follow the theme

**Files:**
- Modify: `apps/mobile/lib/core/config/theme/app_colors.dart` — neutrals become getters on `AppPrefs.dark`: `surface`, `surfaceSecondary`, `backgroundLight`, `textPrimary`, `textSecondary`, `textHint`, `border`, `borderSoft`, `divider`, `aiSurface`, `explore*` (canvas, ambient, border, muted, selected) and the score/status tints whose light values are pastel backgrounds. Brand, semantic and on-dark colours stay `static const`.
- Modify: `apps/mobile/lib/core/config/theme/app_theme.dart` — add `static ThemeData dark()` (same structure as `light()`, `ColorScheme` from the dark neutrals).
- Modify: `apps/mobile/lib/core/config/theme/app_gradients.dart`, `explore_background_theme.dart`, `ref_tokens.dart` where they use the neutrals.
- Create (scratchpad, not committed): `strip_const.py`.
- Modify: `apps/mobile/DESIGN.md` — dark column for each neutral token.
- Test: `apps/mobile/test/app_colors_dark_test.dart`

Dark values — "Navy Prova" (owner pick; same navy as onboarding/login, cobalt accents unchanged; contrast ≥ 4.5:1 on `surface`): page `surfaceSecondary #020617` and `backgroundLight #020617`, cards `surface #0F172A`, `textPrimary #F1F5F9`, `textSecondary #94A3B8`, `textHint #64748B`, `border #1E293B`, `borderSoft #172033`, `divider #1E293B`, `aiSurface #1E1A3A`, `exploreCanvas #020617`, `exploreSelected #10204A`, other explore neutrals mapped to the same steps. Bottom nav + app bars use `surface`.

- [ ] **Step 1: Failing test** `neutral colours switch with the theme` (set dark → `AppColors.surface == Color(0xFF0F172A)`, `surfaceSecondary == Color(0xFF020617)`, `textPrimary == Color(0xFFF1F5F9)`; light → old values) and `body text keeps 4.5:1 contrast in dark` (compute WCAG ratio `textPrimary`/`textSecondary` on `surface` and on `surfaceSecondary`).
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement** the getters, then remove the `const` that now break: loop `flutter analyze --no-fatal-infos` → for each `invalid_constant` / `const_with_non_constant_argument` / `non_constant_*` error at `file:line:col`, `strip_const.py` deletes the nearest preceding `const ` token that opens the enclosing expression; repeat until analyze is clean, then `dart format lib`.
- [ ] **Step 4: Run** `flutter analyze` (clean) + `flutter test` (all pass).
- [ ] **Step 5: Commit** `feat(mobile): neutral colours follow light or dark mode`.

### Task 8: Hard-coded colours and status bars

**Files:** every `lib/**` hit of `Colors.white`, `Colors.black`, `Color(0xFF…)` used as a page/card background or as body-text ink (≈ 335 hits; brand art, hero gradients and text on coloured buttons stay), and the 40 `SystemUiOverlayStyle` uses.
- Create: `AppColors.statusBarStyle` getter (`SystemUiOverlayStyle.dark` in light, `.light` in dark) for pages on the plain surface.
- Test: `apps/mobile/test/dark_mode_screens_test.dart`

- [ ] **Step 1: Failing test** `main screens have no white page in dark mode`: dark on, pump home, jobs tab, job list, marketplace, inbox, profile, more, settings, wallet; for each assert no `Scaffold`/`Container` background `== Colors.white` and no `Text` whose resolved colour has contrast < 3 against its nearest painted background (walk ancestors for `ColoredBox`/`DecoratedBox`/`Material`).
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement** the sweep feature by feature (map to `AppColors.surface`/`surfaceSecondary`/`textPrimary`/`textSecondary`/`border`), status bars to `AppColors.statusBarStyle`.
- [ ] **Step 4: Run** test + `flutter test` → PASS; render every tab and the main detail screens in dark with `tool/render_*.dart` (add one `tool/render_dark.dart` if none fits), look at each PNG, fix what looks wrong.
- [ ] **Step 5: Commit** `feat(mobile): dark mode across all screens`.

### Task 9: English for the core screens

**Scope:** app shell + bottom nav, onboarding (intro + 4 steps + review), login (all auth screens, MFA, terms gate), home (hero slides both sets, shortcuts, sections, tour), More menu, Settings (+ legal links), network gate, offline/errors in `AsyncView`, `notification_text.dart` is NOT here (Phase 5).

**Files:** the `presentation/` files of `home`, `onboarding`, `auth`, `more`, `account_settings/presentation/prova_settings*.dart`, `shared/widgets/*`, `core/router/` route titles. `static const` string lists become getters.
- Test: `apps/mobile/test/english_core_test.dart`

- [ ] **Step 1: Failing tests:** English on → home shows `'Explore now'`, bottom nav `Home / Jobs / Inbox / Profile / More`, login shows `'Sign in with Email'`; store build + English → home/onboarding/login text contains none of `Escrow`, `NFT`, `on-chain`, `wallet`, `crypto` (case-insensitive).
- [ ] **Step 2: Run** → FAIL. **Step 3:** wrap strings `tr('…vi…', '…en…')`. **Step 4: Run** test + `flutter test` → PASS.
- [ ] **Step 5: Commit** `feat(mobile): English for shell, onboarding, sign-in, home and settings`.

### Task 10: Docs + Phase 2 self-check

- [ ] ADR `docs/decisions/066-mobile-language-and-dark-mode.md` (take the next free number at write time): app-wide prefs + `tr()` instead of ARB/intl (no new dependency), neutral colour getters + key rebuild, secure-storage prefs, phased translation, Play wording rule in English.
- [ ] `apps/mobile/AGENTS.md`: new strings go through `tr()`, new colours use `AppColors` neutrals (never `Colors.white` for a page), dark tokens in `DESIGN.md`. Root `CLAUDE.md` web line unchanged; add one mobile line "ngôn ngữ VI/EN + sáng/tối (ADR-066)" and copy to `AGENTS.md`.
- [ ] `flutter analyze`, `flutter test`, release APK builds. `graphify update .`, commit. Go on.

---

# PHASE 3 — English for jobs + contracts

### Task 11: Jobs, job detail/apply/post/manage/matching/pricing/status, contracts, board, terms

**Files:** `lib/features/jobs/**/presentation/**`, `lib/features/jobs/data/job_catalog.dart` (category/skill labels shown to the user), `lib/features/contracts/**/presentation/**`, `contracts/data/contract_rules.dart` user-facing texts.
- Test: `apps/mobile/test/english_jobs_test.dart` — English on: job list title `'Job list'`, applications `'Jobs I applied to'`, contracts tabs `'I am the client' / 'I am the freelancer'`; store build + English wording check as in Task 9.
- [ ] Failing test → wrap with `tr()` → tests + `flutter test` pass → commit `feat(mobile): English for jobs and contracts` → analyze, graphify. Go on.

# PHASE 4 — English for marketplace, orders, cases, wallet, billing, NFT, project

### Task 12: Same pattern

**Files:** `lib/features/{marketplace,orders,cases,wallet,billing,nft,project}/**/presentation/**` + user-facing texts in their `data/` (`license_rules.dart`, `problem_report.dart`).
- Test: `apps/mobile/test/english_market_test.dart` — marketplace title, order statuses, case statuses in English; Play build wording check.
- [ ] Failing test → `tr()` → pass → commit `feat(mobile): English for marketplace, orders, cases and wallet` → analyze, graphify. Go on.

# PHASE 5 — English for inbox, notifications, profile, account settings, explore + final sweep

### Task 13: Remaining groups

**Files:** `lib/features/{inbox,profile,account_settings,explore}/**`, `inbox/data/notification_text.dart` (push texts too: `phone_push.dart` uses it), date/number formats that print Vietnamese words (`core/utils/formatters.dart`).
- Test: `apps/mobile/test/english_rest_test.dart` — a notification text per kind in English; profile headings.
- Final sweep check (script, scratchpad): list Vietnamese-diacritic string literals in `lib/**` not inside a `tr(` call; the list must be empty except API-bound values (enum wire names, Vietnamese bank names, legal templates) which get a `// vi-only:` comment.
- [ ] Failing test → `tr()` → pass → commit `feat(mobile): English for inbox, profile and settings` → ADR-066 status note "all screens done" → analyze, graphify. Go on to Task 14.

# HAND-OVER

### Task 14: Version, AAB, push + PR, install on the phone, report

- [ ] `apps/mobile/pubspec.yaml` `version: 1.0.1+6`; commit `chore(mobile): 1.0.1+6 for Google Play`.
- [ ] Full check: `flutter analyze` clean, `flutter test` all pass, restore `GeneratedPluginRegistrant.java`.
- [ ] `bash scripts/build-play.sh` (needs `android/key.properties` + `dart_defines.local.json`; copy `key.properties` from the main checkout if missing, never commit it) → AAB path printed, bundle checks pass. Check the merged manifest still has `minSdkVersion 24`.
- [ ] Release APK with the same defines (`--dart-define=PROVA_STORE_BUILD=true`), `adb devices` → `adb install -r` on the owner's phone (fallback: `Pixel_9` emulator, say so). Smoke: app opens, login screen shows Google on this Android 9+ phone.
- [ ] `graphify update .`, commit; `git push -u origin feature/mobile-ux-update` (HTTPS via gh if SSH is refused); `gh pr create --base main` with a body listing the 5 items, the decisions above, test counts, "Android 7–8 not checked on a device", AAB path, and the UAT list below. Do not merge.
- [ ] Update memory. Report to the owner with the UAT list:
  1. Cold start, sign in with OTP, close the app, open again → login screen, no intro.
  2. Sign out, reopen → still no intro.
  3. Google sign-in works on the phone (Android 9+).
  4. Home hero shows the trust image (store build too).
  5. Job đang ứng tuyển + Tất cả công việc: Back works, no tab header on the list.
  6. Settings → Tối / Theo hệ thống: every tab readable; Sáng back to normal.
  7. Settings → English: every screen in English; no Escrow/NFT/on-chain wording in the Play build.
  8. Restart the app → language and display mode kept.

## Decision log (decided during the run, 08–09/12/2026)

| Task | Decision | Why | If wrong |
|------|----------|-----|----------|
| 2 | `/login/social` redirects to the login methods when Privy cannot run (Android < 9). | Nothing in the app links there; a redirect also covers deep links. | A deep link lands on the login methods. |
| 4 | Hero art made with Canva `generate-image`, not Codex. | Codex CLI 0.174 `exec` has no image tool and the Blender MCP was offline. | Swap `assets/images/home/hero.png`. |
| 4 | New `tool/render_ux.dart` instead of fixing the stale `tool/render_home.dart`. | Reused for every dark and English render. | One extra tool file. |
| 6 | Changing language or display mode marks every element dirty; the app is not re-keyed. | Re-keying would reparent GoRouter navigators; state is kept. | A widget that caches a colour in `initState` keeps it until reopened. |
| 7 | Theme-aware colours and the styles that carry them are getters, never `static final`. | `static final` freezes the first value. | Small per-build allocations. |
| 8 | Sign-in panels go dark too (header art unchanged). | A light panel with dark inputs looked broken. | Revert the `AppColors.tone` calls in `features/auth`. |
| 8 | The contrast test skips icons and image grounds. | It cannot read bitmaps; those were checked on renders. | — |
| 9 | "on Blockchain" in the sign-in tagline stays in the Play build. | Not in ADR-055's banned words. | Reword one tagline. |
| 11 | Deliverable suggestions (`job_catalog.dart`) and preview demo data stay Vietnamese (`vi-only`). | Suggestions are saved into the job as written; demo data stands in for user content. | English users see Vietnamese suggestions in the + picker. |
| 11 | The jobs/contracts Play wording check scans every English `tr()` half in the code. | Rendered screens show demo jobs titled "marketplace NFT" that 5 tests rely on. | — (real Play builds read jobs from the API) |
| 12 | License clauses stay Vietnamese (`vi-only-begin/end`). | A legal text under Vietnamese law, like the plan's "legal templates". | English users read the clauses in Vietnamese. |
| 12 | The Play asset page said "on-chain" (older text); now "blockchain" in both languages. | The goal bans on-chain in the Play build in both languages. | One sentence changed for Vietnamese users. |
| 13 | The Play profile and portfolio said "NFT sở hữu", "On-chain" and "Portfolio on-chain" (older text); now "Chứng nhận sở hữu" / "Ownership proofs", "Chứng nhận" / "Proofs", "Portfolio". | Same rule. | Play users see new wording for the same data. |
| 13 | `ApiException.network` keeps one instance per language. | Callers compare it with `same`. | — |
| 13 | The background push isolate loads the language before wording a push. | Pushes must follow the chosen language. | A push in Vietnamese while the app is in English. |
| 14 | My assets and the NFT page (reachable from More, Explore and Home in the Play build) said "chứng nhận NFT" / "NFT Ownership" (older text); the Play build now says "Chứng nhận sở hữu" / "Ownership proof", and "on-chain registration" reads "blockchain" everywhere. `store_build_wording_test` checks every parameterless screen in both languages. | Same rule. | Play users see new wording for the same data. |
| 14 | Codex CLI retried for the hero (codex-cli 0.174.0-alpha.17, models gpt-6-luna and gpt-5.6-luna with `--enable image_generation`; gpt-6.2-astra is refused for a ChatGPT account): every run answered that `image_gen` is not available, so the Canva hero stays. Logs: scratchpad `hero/codex-log4..6.txt`. | The goal asked for Codex; this machine's Codex cannot make images now (it last did on 22/11). | Owner regenerates with Codex when its image tool is back and swaps `assets/images/home/hero.png`. |
| 14 | Design review (frontend-design + impeccable critique) of home hero, job lists, settings, dark mode and English copy on renders: fixed English singulars ("1 week ago", "1 day ago"); left the white "Prova" wordmark on the light home wave as it is (same on main, out of scope). | Refinement keeps the incumbent look. | Owner decides whether the light-mode home wordmark needs a darker colour. |
| 14 | No phone was attached at first: the APK went to the Pixel_9 emulator. Once the owner plugged in the phone (Galaxy S21 FE, Android 16), the same release APK was installed there with `adb install -r` and launches. | Goal rule. | — |

Not verified: Android 7–8 on a real device (covered by tests only, as agreed).
