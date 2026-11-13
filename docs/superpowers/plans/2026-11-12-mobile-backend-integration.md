# Mobile ↔ Backend Integration Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (owner rule: native, no subagents) to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Stop after every phase for owner approval.

**Goal:** Replace the preview data in `apps/mobile` with the real API Gateway, phase by phase, until the mobile app covers every non-admin web flow (Privy email + Google, external wallets, embedded wallet, jobs, contracts, marketplace, orders, cases, chat, notifications).

**Architecture:** Riverpod 3 (code generation) owns all state. Each feature gets `data/` (Dio repository + freezed models) → `providers/` (generated Notifier/AsyncNotifier) → `presentation/`. One `ApiClient` (Dio) talks to `<origin>/api/v1`, unwraps the `{success,data,error,meta}` envelope, sends the Bearer access token and does one single-flight refresh + retry on 401, exactly like `apps/web/lib/api.ts`. Preview classes are deleted feature by feature as each one is wired.

**Tech Stack:** Flutter 3.41 / Dart ≥ 3.10, flutter_riverpod 3 + riverpod_annotation/riverpod_generator, freezed + json_serializable, build_runner, dio 5, privy_flutter, reown_appkit, web_socket_channel, file_picker, image_picker, flutter_webrtc, cached_network_image, url_launcher.

**Spec:** gap analysis in this conversation (12/11/2026) + owner answers: Riverpod "smart and extensible", best packages, preselected scope (admin etc. dropped), full Privy SDK + wallets + email.

## Global Constraints

- Android only (`apps/mobile` has no `ios/`); `minSdk = 31` stays (Privy needs ≥ 27).
- API base: `PROVA_API_BASE_URL` = HTTPS origin, no path/query/userinfo. Exception: debug builds may use `http://` for `localhost`, `127.0.0.1`, `10.0.2.2` only.
- Every request sends `X-Client-Type: mobile`, `Accept-Language: vi`; refresh token travels in the JSON body (never a cookie).
- Access token in memory only; refresh token only in `flutter_secure_storage` (biometric-gated per ADR-044). Never log tokens, OTPs, signatures.
- Money is VND integers from the API; crypto rail is demo Fuji 43113, labelled demo (ADR-011).
- Navigation via `go_router` + `RouteNames`; 5 shell tabs unchanged (`apps/mobile/AGENTS.md`).
- UI copy Vietnamese; follow `apps/mobile/DESIGN.md`; keep current layouts when swapping data.
- Every screen/provider ships with tests (`flutter test`), `flutter analyze` clean, generated files committed.
- Out of scope on mobile (owner-approved preselection): Prova Admin (all staff views), asset analytics, financial report export, NDA template editor/diff, asset duplicate/fork, watermark preview, stake overview, GitHub login (Privy Flutter OAuth has no GitHub provider: Google only).
- Conventional Commits, scope `mobile`; branch `feature/mobile-api` from `mobile-updateUi`.

## Review Focus

1. **Refresh-token rotation with quick login on:** a background refresh rotates the token; the biometric-stored copy must be replaced too, or the next quick login fails with `TOKEN_REUSED`. → Task 0.5 test `refresh_rotates_device_token_when_quick_login_enabled`.
2. **Concurrent 401s:** five parallel requests with an expired token must cause exactly one `/auth/refresh` call. → Task 0.4 test `concurrent_401_refreshes_once`.
3. **Refresh fails (revoked elsewhere):** requests surface `ApiException(status: 401)` and the session is cleared, no retry loop. → Task 0.4 `refresh_failure_throws_401_without_retry_loop`, Task 0.5 `refresh_failure_clears_session`.
4. **Non-envelope / HTML error bodies** (Caddy 502, proxy pages): mapped to a generic Vietnamese network error, never a crash. → Task 0.3 `non_json_body_maps_to_server_error`.
5. **Auth endpoints must not refresh-loop:** `/auth/*` calls carry `noRefresh`. → Task 0.4 `no_refresh_option_skips_refresh`.

---

## Roadmap (each phase = one approval stop)

| Phase | Deliverable | Main endpoints |
|---|---|---|
| **P0 Foundation** (detailed below) | Riverpod + codegen, `AppConfig`, `ApiClient`, `ApiException`, `AuthController` as token source, ADR-045 | `/auth/refresh` |
| **PU UI cleanup** | Owner-approved removals/relabels on preview data: X1 follow, X2 favourite, X3 saved jobs/freelancers, X4 product rating → seller rating, X5 AVAX in job/proposal, X6 work mode, X10 proposal link/files, X14 licence + on-chain filters, X17 KYC doc types (CCCD/CMND/Hộ chiếu), X18 2FA role chips, X19 AI profile assist, X22 hide featured freelancers, X23 GitHub button | — |
| **P1 Auth** | Privy email OTP + Google, embedded wallet auto-create, external wallets MetaMask/OKX/Core via Reown AppKit + SIWE, MFA, quick login kept, auth-gated router, onboarding submit (+ T16 four missing domains), linked wallets (T14) | `/auth/privy/exchange`, `/auth/privy/sync`, `/auth/wallet/nonce`, `/auth/wallet/verify`, `/auth/mfa/verify`, `/auth/wallets*`, `/me`, `/me/onboarding`, `/me/role`, `/auth/logout` |
| **P2 Profile & settings** | Own/public profile (route `/profiles/:id`), edit + avatar + all profile fields (T15), stats from overview (X21), skills, portfolio, reviews from review-eligibility (X20), 2FA setup/confirm/recovery codes/disable (T13), KYC declared data + consent + challenge selfie (T12) | `/profiles/me*`, `/profiles/:id*`, `/reviews`, `/auth/2fa*`, `/profiles/me/kyc*`, `/skills` |
| **P3 Jobs** | Job list/search/detail, NDA gate (T4), apply, my proposals with real states (X9), invitations + reconfirm (T5), post/edit job with backend fields/categories/days (T1–T3, X7, X8) + attachments + AI budget, manage jobs: draft/open/closed tabs, shortlist/reject/create contract (X11–X13), close/reopen/revisions, invite from AI matching (T6), recommendations | `/jobs*`, `/me/jobs*`, `/me/proposals*`, `/me/invitations*`, `/pricing/job-budget`, `/matching/*` |
| **P4 Contracts** (T7) | New screens: contracts list/detail, sign/send/decline/cancel, progress, deliveries (submit/accept/revision), termination; task board last | `/me/contracts`, `/contracts/:id/*` |
| **P5 Marketplace, orders, cases** | Assets list/search/detail/images + preview tree/README (T8), seller upload + my assets + update/unlist (T9), payout bank account (T10), VietQR checkout, orders list/detail/confirm/cancel/timeline/download, NFT ownership/proof, cases list/detail/evidence/seller response/appeal (T11) | `/assets*`, `/me/assets`, `/me/payout-accounts`, `/orders*`, `/me/orders`, `/me/cases`, `/cases/:id/*`, `/appeals` |
| **P6 Chat & notifications** | WS client (subprotocol `bearer.<token>`, answers `prova.v1`) + REST catch-up, all 31 notification kinds with deep links (T17), chat threads/messages/read/typing/archive/contexts/attachments, user search (T18), voice/video calls | `/me/notifications*`, `/chat/*`, `/chat/calls/ice-servers`, WS `/api/v1/ws` |
| **P7 Wallet** | Wallet from real data: drop deposit/withdraw/transfer/staked (X15), escrow-summary VND figures, linked + embedded wallets, Fuji AVAX balance labelled demo, income/spending charts computed from orders (X16) | `/me/escrow-summary`, `/auth/wallets`, `/me/orders`, Fuji RPC |

UI decisions X1–X23 / T1–T18: `docs/planning/2026-11-12-mobile-ui-gap-review.md` (all approved 12/11/2026).

At the start of P1…P7 the detailed tasks for that phase are appended to this file (same task format as P0), after reading the matching web code (`apps/web/lib/<domain>.ts`) and service HANDOVER.

**Owner inputs needed before P1:** Privy dashboard → App ID, *mobile* App Client ID with Android package `com.freelancedigital.mobile` allowed, URL scheme for OAuth, "Return user data in an identity token" ON (already ON for web). Reown Cloud project ID. These go in `--dart-define`, never in git.

---

## Phase 0 — Foundation

### File structure

- Create `apps/mobile/lib/core/config/app_config.dart` — env values + origin validation (moved out of `AuthApi`).
- Create `apps/mobile/lib/core/network/api_exception.dart` — typed API error + Vietnamese messages.
- Create `apps/mobile/lib/core/network/api_client.dart` — Dio wrapper, envelope, auth header, single-flight refresh.
- Create `apps/mobile/lib/core/network/session_tokens.dart` — the token-source interface.
- Create `apps/mobile/lib/core/providers/core_providers.dart` (+ generated `.g.dart`) — `appConfigProvider`, `authControllerProvider`, `apiClientProvider`.
- Modify `apps/mobile/lib/features/auth/data/auth_controller.dart` — implements `SessionTokens`.
- Modify `apps/mobile/lib/features/auth/data/auth_api.dart` — uses `AppConfig.validateOrigin`.
- Modify `apps/mobile/lib/main.dart` — `ProviderScope`.
- Modify `apps/mobile/pubspec.yaml`, add `apps/mobile/build.yaml` only if generator options are needed (default: not needed).
- Create `docs/decisions/045-mobile-data-layer-and-auth.md`; modify `apps/mobile/AGENTS.md`.
- Tests: `apps/mobile/test/core/app_config_test.dart`, `test/core/api_exception_test.dart`, `test/core/api_client_test.dart`, extend `test/quick_login_test.dart` (or new `test/auth_refresh_test.dart`).

### Task 0.1: Branch, dependencies, codegen, ProviderScope

**Files:** Modify `apps/mobile/pubspec.yaml`, `apps/mobile/lib/main.dart`.

**Interfaces:** Produces: `ProviderScope` at the root; `dart run build_runner build -d` works.

- [ ] **Step 1:** `git switch -c feature/mobile-api` (from `mobile-updateUi`, clean tree).
- [ ] **Step 2:** In `apps/mobile`: `flutter pub add flutter_riverpod riverpod_annotation dio freezed_annotation json_annotation` and `flutter pub add -d build_runner riverpod_generator freezed json_serializable` (latest versions resolvable with Dart 3.10; record resolved versions in ADR-045).
- [ ] **Step 3:** Wrap `runApp(const ProvaApp())` in `ProviderScope` in `lib/main.dart`.
- [ ] **Step 4:** Run `flutter analyze` → no issues; `flutter test` → all existing tests pass (count before/after identical).
- [ ] **Step 5:** Commit `chore(mobile): add riverpod, dio and codegen toolchain`.

### Task 0.2: AppConfig and origin validation

**Files:** Create `lib/core/config/app_config.dart`; modify `lib/features/auth/data/auth_api.dart:10-26`; test `test/core/app_config_test.dart`.

**Interfaces:**
- Produces: `class AppConfig { const AppConfig({required String apiOrigin, required String privyAppId, required String privyClientId, required String reownProjectId}); factory AppConfig.fromEnvironment(); bool get apiConfigured; static String validateOrigin(String raw, {bool allowInsecureLocal = kDebugMode}); }` — `fromEnvironment` reads `PROVA_API_BASE_URL`, `PRIVY_APP_ID`, `PRIVY_CLIENT_ID`, `REOWN_PROJECT_ID` via `String.fromEnvironment`; empty origin stays empty (= not configured). `validateOrigin` trims, drops one trailing `/`, throws `ArgumentError` otherwise.

- [ ] **Step 1: Failing tests** (`test/core/app_config_test.dart`):
  - `accepts_https_origin`: `validateOrigin('https://provaspace.app/') == 'https://provaspace.app'`.
  - `rejects_path_query_fragment_userinfo`: each of `https://a.app/api`, `https://a.app?x=1`, `https://a.app#f`, `https://u:p@a.app` throws `ArgumentError`.
  - `rejects_http_when_insecure_not_allowed`: `validateOrigin('http://10.0.2.2:8080', allowInsecureLocal: false)` throws.
  - `allows_http_loopback_in_debug`: with `allowInsecureLocal: true`, `http://10.0.2.2:8080`, `http://localhost:8080`, `http://127.0.0.1:8080` pass; `http://192.168.1.5:8080` throws.
  - `empty_origin_means_not_configured`: `AppConfig(apiOrigin: '', …).apiConfigured == false`.
- [ ] **Step 2:** `flutter test test/core/app_config_test.dart` → FAIL (file missing).
- [ ] **Step 3:** Implement; make `AuthApi` constructor call `AppConfig.validateOrigin` when non-empty (keep its existing error message text in `ArgumentError`).
- [ ] **Step 4:** `flutter test` → all pass (existing `auth_session_test`/`quick_login_test` unchanged).
- [ ] **Step 5:** Commit `feat(mobile): add AppConfig with origin validation`.

### Task 0.3: ApiException

**Files:** Create `lib/core/network/api_exception.dart`; test `test/core/api_exception_test.dart`.

**Interfaces:**
- Produces: `class ApiException implements Exception { const ApiException({required int status, required String code, required String message, String? requestId}); factory ApiException.fromResponse(int status, Object? body); static const network = ApiException(status: 0, code: 'NETWORK', message: 'Không kết nối được Prova. Vui lòng kiểm tra mạng.'); bool get isUnauthorized => status == 401; }`.
- Message rule: known codes get fixed Vietnamese copy (`OTP_INVALID`, `MFA_INVALID_CODE`, `ACCOUNT_BANNED`, `ACCOUNT_SUSPENDED`, `ACCOUNT_LOCKED`, `TOKEN_INVALID`, `TOKEN_REUSED` — same strings as today's `AuthApi`); else by status: 400 → server `error.message` if non-empty else `Dữ liệu chưa hợp lệ.`; 401 → `Phiên đã hết hạn. Vui lòng đăng nhập lại.`; 403 → `Bạn không có quyền thực hiện thao tác này.`; 404 → `Không tìm thấy dữ liệu.`; 409 → server message or `Dữ liệu đã tồn tại hoặc vừa thay đổi.`; 429 → `Bạn đã thử quá nhiều lần. Vui lòng thử lại sau.`; ≥500 or unknown → `Prova đang bận. Vui lòng thử lại sau.` `requestId` from `meta.request_id`.

- [ ] **Step 1: Failing tests:** `maps_known_code` (`{success:false,error:{code:'OTP_INVALID'}}`, 400 → OTP copy, code `OTP_INVALID`); `uses_server_message_for_validation` (400 + `error.message:'title too long'` → that message); `maps_status_fallbacks` (403/404/429/503 → copies above); `reads_request_id` (`meta.request_id:'r-1'` → `requestId == 'r-1'`); `non_json_body_maps_to_server_error` (`fromResponse(502, '<html>bad gateway</html>')` → code `HTTP_502`, message `Prova đang bận…`, no throw).
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat(mobile): add ApiException with Vietnamese messages`.

### Task 0.4: ApiClient (Dio) with envelope and single-flight refresh

**Files:** Create `lib/core/network/session_tokens.dart`, `lib/core/network/api_client.dart`; test `test/core/api_client_test.dart`.

**Interfaces:**
- Consumes: `ApiException` (0.3), `AppConfig.apiOrigin` (0.2).
- Produces:
  - `abstract interface class SessionTokens { String? get accessToken; Future<String?> refresh(); }` — `refresh` returns the new access token, or `null` when the session is over.
  - `class ApiClient { ApiClient({required String origin, required SessionTokens tokens, Dio? dio}); Future<T> get<T>(String path, {Map<String, Object?>? query, required T Function(Object? data) decode, CancelToken? cancel}); Future<T> post<T>(String path, {Object? body, required T Function(Object? data) decode, bool noRefresh = false}); put / patch / delete with the same shape as post; Future<T> upload<T>(String path, FormData form, {required T Function(Object? data) decode, void Function(int sent, int total)? onProgress}); }`
  - Base URL `'$origin/api/v1'`; headers `X-Client-Type: mobile`, `Accept-Language: vi`, `Accept: application/json`, `Authorization: Bearer <token>` when `tokens.accessToken != null`. Timeouts: connect 15 s, receive 30 s. `followRedirects: false`. `validateStatus: (_) => true` so all statuses go through `ApiException.fromResponse`.
  - 401 and `!noRefresh` and not yet retried → `await (_refreshing ??= tokens.refresh().whenComplete(() => _refreshing = null))`; non-null → retry once with the new token; null → throw the 401 `ApiException`. Dio `DioException` of type connection/timeout → `ApiException.network`.
- [ ] **Step 1: Failing tests** using a fake `HttpClientAdapter` that records requests and replies from a queue, and a `FakeTokens` counting `refresh()` calls:
  - `unwraps_envelope_data`: reply 200 `{"success":true,"data":{"id":"a"},"error":null,"meta":{}}` → `decode` receives `{'id':'a'}`.
  - `sends_mobile_headers_and_bearer`: recorded request has `X-Client-Type: mobile`, `Accept-Language: vi`, `Authorization: Bearer t1`, URL `https://x.app/api/v1/me`.
  - `error_envelope_throws_api_exception`: 409 `{"success":false,"error":{"code":"DUPLICATE_HASH","message":"dup"}}` → `ApiException` code `DUPLICATE_HASH`, status 409.
  - `401_refreshes_then_retries_once`: replies 401 then 200; `refresh()` returns `t2`; result OK, second request has `Bearer t2`, refresh count 1.
  - `concurrent_401_refreshes_once`: five parallel `get`s all first get 401, refresh completes after a `Completer`; refresh count 1; all five succeed.
  - `refresh_failure_throws_401_without_retry_loop`: 401, refresh returns null → `ApiException` status 401; adapter saw exactly 1 request.
  - `no_refresh_option_skips_refresh`: `post('/auth/refresh', noRefresh: true)` getting 401 → throws, refresh count 0.
  - `network_error_maps_to_network_exception`: adapter throws `DioException.connectionError` → `ApiException.network`.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement (one `QueuedInterceptor` is not needed: the `_refreshing` future gives single-flight).
- [ ] **Step 4:** Run → PASS; `flutter analyze` clean.
- [ ] **Step 5:** Commit `feat(mobile): add Dio ApiClient with single-flight refresh`.

### Task 0.5: AuthController as SessionTokens + core providers

**Files:** Modify `lib/features/auth/data/auth_controller.dart`; create `lib/core/providers/core_providers.dart` (+ `.g.dart`); test `test/auth_refresh_test.dart`.

**Interfaces:**
- Consumes: `SessionTokens`, `ApiClient`, `AppConfig`.
- Produces:
  - `AuthController implements SessionTokens`: `String? get accessToken => session?.accessToken;` `Future<String?> refresh()` — no session → null; calls `api.refresh(session.refreshToken)`, parses with `_parseSession`, requires same account id; if `quickLoginEnabled` writes the new refresh token + account to `device` (same order as `quickSignIn`); sets `session`, `notifyListeners()`, returns new access token. Any failure → clear `session` (and quick-login device data only when the server said `TOKEN_INVALID`/`TOKEN_REUSED`), notify, return null. Waits for `_idle` like `signOut` so it never races an in-flight login.
  - `core_providers.dart` (riverpod_annotation, `keepAlive: true`): `AppConfig appConfig(Ref ref) => AppConfig.fromEnvironment();` `AuthController authController(Ref ref)` (returns the existing `mobileAuth` singleton for now; P1 replaces it); `ApiClient apiClient(Ref ref) => ApiClient(origin: ref.watch(appConfigProvider).apiOrigin, tokens: ref.watch(authControllerProvider));`.
- [ ] **Step 1: Failing tests** (reuse fakes from `quick_login_test.dart`):
  - `refresh_returns_new_access_token`.
  - `refresh_rotates_device_token_when_quick_login_enabled`: after refresh, fake device holds the new refresh token.
  - `refresh_does_not_touch_device_when_quick_login_disabled`.
  - `refresh_failure_clears_session`: api throws `AuthFailure(code:'TOKEN_REUSED')` → returns null, `session == null`, device cleared.
  - `refresh_account_mismatch_is_rejected`.
  - `api_client_provider_uses_config_origin`: `ProviderContainer(overrides: [appConfigProvider.overrideWithValue(AppConfig(apiOrigin:'https://x.app', …))])` → `apiClientProvider` builds without throwing.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement; run `dart run build_runner build -d`.
- [ ] **Step 4:** `flutter test` (all) → PASS; `flutter analyze` clean.
- [ ] **Step 5:** Commit `feat(mobile): let AuthController refresh sessions for ApiClient`.

### Task 0.6: ADR-045, AGENTS.md, graph

**Files:** Create `docs/decisions/045-mobile-data-layer-and-auth.md` (Status: Proposed); modify `apps/mobile/AGENTS.md` (Stack + Cấu trúc sections: Riverpod codegen, `core/network`, `dart run build_runner build -d`); propose (do not apply without owner OK) the root `CLAUDE.md`/`AGENTS.md` mobile line.

ADR content: context (preview-only app, web parity goal), decision (Riverpod 3 codegen + freezed; Dio `ApiClient` mirroring `apps/web/lib/api.ts`; Privy Flutter for email + Google + embedded wallet, exchanged via `/auth/privy/exchange`; Reown AppKit + SIWE `/auth/wallet/*` for MetaMask/OKX/Core; package list with resolved versions; debug-only loopback HTTP; out-of-scope list), consequences (GitHub login web-only; Privy mobile client ID + Reown project ID required; backend email OTP path kept only until P1 lands).

- [ ] **Step 1:** Write ADR + AGENTS.md edits.
- [ ] **Step 2:** `graphify update .` from repo root.
- [ ] **Step 3:** `flutter analyze` + `flutter test` final run; record pass count.
- [ ] **Step 4:** Commit `docs(mobile): ADR-045 mobile data layer and auth` and `chore(graphify): refresh graph after mobile foundation`.
- [ ] **Step 5:** **STOP** — report P0 to owner with test evidence; wait for approval and the Privy/Reown IDs before P1.

---

## Phase PU — UI cleanup (owner-approved X items, preview data)

Scope: X1–X6, X10, X14, X17–X19, X22–X26 from `docs/planning/2026-11-12-mobile-ui-gap-review.md`. N1 (strike-through price + "−26%") is **kept**. Nothing is added; P3/P5 rebuild these screens on real models later, so changes stay minimal. Each task: first add the absence assertions (they fail while the UI still shows the item), then remove, then fix existing tests that tapped removed UI.

### Task U.1: Social features out (X1 follow, X2 favourite, X3 saved)

**Files:** `lib/features/profile/presentation/public_profile_screen.dart`, `lib/features/profile/data/profile_preview.dart` (drop `followingLinh`/`toggleFollowingLinh`), `lib/features/project/presentation/project_detail_screen.dart` (`_following`, follow button in `_SellerCard`, `_favourite` heart button), `lib/features/home/presentation/widgets/project_card.dart` + `home_screen.dart` (`favourite`, `onFavouriteTap`, `_favourites`), `lib/features/jobs/presentation/job_list_screen.dart` (`_saved`, `_savedOnly`, bookmark button, "Chỉ xem job đã lưu" switch), `lib/features/jobs/presentation/ai_matching_screen.dart` (`_saved`, "Đã lưu (n)" tab, save button). Tests: `test/pu_cleanup_test.dart` (new), fix `product_detail_test.dart`, `profile_flow_test.dart`, others that reference removed text.

- [ ] **Step 1:** In `test/pu_cleanup_test.dart`, tests `public_profile_has_no_follow`, `product_detail_has_no_follow_or_favourite`, `home_asset_cards_have_no_favourite`, `job_list_has_no_saved_jobs`, `ai_matching_has_no_saved_freelancers`: pump the route via `createAppRouter(initialLocation: …)` and expect `find.text('Theo dõi')`, `find.text('Đang theo dõi')`, `find.byTooltip('Yêu thích')`, `find.byTooltip('Lưu job')`, `find.text('Chỉ xem job đã lưu')`, `find.byTooltip('Lưu freelancer')`, `find.textContaining('Đã lưu (')` → `findsNothing`.
- [ ] **Step 2:** `flutter test test/pu_cleanup_test.dart` → FAIL (items found).
- [ ] **Step 3:** Remove the widgets and their state; keep layout (seller card row without the button, header row without the heart; Share stays).
- [ ] **Step 4:** `flutter test` → all pass after updating tests that tapped follow/favourite/save.
- [ ] **Step 5:** Commit `refactor(mobile): drop follow, favourite and saved lists without backend`.

### Task U.2: Marketplace and product data (X4, X14, X24, X25)

**Files:** `project_detail_screen.dart` (`_SellerCard`: keep the star rating line as the seller rating, delete "Phản hồi <1h" stat and "Đã bán …" stat, subtitle "Freelancer · 312 sản phẩm" → "Freelancer"), `home_screen.dart` + `project_card.dart` (drop `ratingLabel` and the rating row), `marketplace_preview.dart` (`MarketFilter.licenses`, `onchainOnly` and their filtering), `marketplace_screen.dart` (licence chips and on-chain switch in the filter sheet, their active-filter chips). `MarketAsset.sales` stays (preview sort only). Explore hub's informational "Giấy phép sử dụng" sheet stays.

- [ ] **Step 1:** Tests in `pu_cleanup_test.dart`: `product_seller_card_shows_only_backend_stats` (finds `'4.8 (124 đánh giá)'`; `findsNothing` for `'Phản hồi <1h'`, `textContaining('Đã bán')`, `textContaining('312 sản phẩm')`), `home_asset_cards_have_no_rating` (`find.text('4.8 (156)')` → nothing), `marketplace_filter_has_no_licence_or_onchain` (open filter sheet; `'Giấy phép sử dụng'` and `'Chỉ tài sản đã đăng ký on-chain'` → nothing).
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Remove; `MarketFilter.activeCount` counts only band.
- [ ] **Step 4:** `flutter test` → pass (update `marketplace_screen_test.dart`, `product_detail_test.dart`, `home_screen_test.dart` where they used removed items).
- [ ] **Step 5:** Commit `refactor(mobile): show only marketplace data the API returns`.

### Task U.3: Jobs money and fields (X5, X6, X10, X26)

**Files:** `create_job_screen.dart` (`_currency` select → fixed "VND" label; budget text `'<min>–<max> ₫'`, `minimumVnd` always set; delete `_location` and the "Hình thức làm việc" select, duration select takes the full row), `job_application_screen.dart` (currency fixed VND; delete `_portfolioInput`, `_links`, `_addLink`, `_linkError`, the "Portfolio / Link sản phẩm" field and "Thêm link hoặc file khác"), `widgets/jobs_ui.dart:474` ('Remote' metadata), `data/job_preview.dart` sample budgets → VND (`'50–120 triệu ₫'`, `'35–70 triệu ₫'`, `'70–140 triệu ₫'`, `'20–35 triệu ₫'` with matching `minimumVnd`).

- [ ] **Step 1:** Tests: `create_job_is_vnd_only` (`find.text('AVAX')`, `find.textContaining('USDT')`, `find.text('Hình thức làm việc')`, `find.text('Remote')` → nothing; `find.text('VND')` → one), `application_is_vnd_only_without_links` (`'AVAX'`, `textContaining('USDT')`, `'Portfolio / Link sản phẩm (tùy chọn)'`, `'Thêm link hoặc file khác'` → nothing), `job_cards_show_vnd_budgets` (job list: `textContaining('US\$')` → nothing).
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** `flutter test` → pass (update `jobs_flow_test.dart`, `job_workspace_flow_test.dart`).
- [ ] **Step 5:** Commit `refactor(mobile): jobs use VND only and drop fields the API lacks`.

### Task U.4: Account, auth and home (X17, X18, X19, X22, X23)

**Files:** `kyc_settings_screen.dart` (`_DocumentType`: `cccd('CCCD')`, `cmnd('CMND')`, `passport('Hộ chiếu')`; back side required for CCCD/CMND), `totp_settings_screen.dart` (delete the role chip `Wrap`), `edit_profile_screen.dart` (header "AI cập nhật thông tin" + assistant image → title `'Chỉnh sửa hồ sơ'`; delete "Gợi ý từ AI" box, `_bioSuggestion`, "Đề xuất kỹ năng từ AI" box, `_skillSuggestions`), `home_screen.dart` (remove the "Freelancer nổi bật" section; keep `widgets/featured_freelancers.dart` for when an API exists), `login_screen.dart` (Google button alone in the social row) and `social_login_screen.dart` (`_providers` = Google only).

- [ ] **Step 1:** Tests: `kyc_offers_backend_document_types` (finds `'CCCD'`, `'CMND'`, `'Hộ chiếu'`; `'Giấy phép lái xe'` → nothing), `totp_has_no_role_chips` (`'Super Admin'`, `'Moderator'` → nothing), `edit_profile_has_no_ai_assist` (`'AI cập nhật thông tin'`, `'Gợi ý từ AI'`, `'Đề xuất kỹ năng từ AI'` → nothing; `'Chỉnh sửa hồ sơ'` → one), `home_has_no_featured_freelancers`, `login_offers_google_not_github` (login + social screens: `'GitHub'` → nothing, `'Google'` → found).
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** `flutter test` → pass (update `account_settings_flow_test.dart`, `profile_flow_test.dart`, `home_screen_test.dart`, `login_screen_test.dart`, `auth_options_test.dart`).
- [ ] **Step 5:** Commit `refactor(mobile): align account, login and home with the backend`.

### Task U.5: Docs and graph

- [ ] **Step 1:** `flutter analyze` clean; `flutter test` all pass; record count.
- [ ] **Step 2:** `graphify update .`; commit `chore(graphify): refresh graph after mobile UI cleanup`.
- [ ] **Step 3:** **STOP** — report PU to owner.

---

## Phase P1 — Sign-in (Privy email + Google, external wallets, embedded wallet, MFA, onboarding, linked wallets)

Owner decisions (12/11/2026): full Privy + wallets + email; "Xem trước Prova" is **hidden when `PROVA_API_BASE_URL` is set** and stays for the backend-less demo. Without `PRIVY_APP_ID` the email path falls back to the existing backend OTP (`/auth/email/*`, ADR-044), so the app still signs in before the owner supplies Privy IDs.

**Owner decision 12/11/2026 — external wallets deferred:** `reown_appkit` requires `flutter_secure_storage` ^10 (via `reown_core`), but ADR-044 quick login needs 11.x for `requireBiometricsPerOperation` (10.3.4 lacks it). Owner chose to keep the security: P1 ships Privy (email, Google, embedded wallet), MFA and quick login; the `WalletConnector` port, SIWE logic and tests are built, but no Reown adapter is added and MetaMask/OKX/Core buttons keep the "sắp có" message (`walletsConfigured` false). Wire Reown once it supports flutter_secure_storage 11. Task 1.1 adds only `privy_flutter`; Task 1.7 lists and unlinks wallets, linking an external wallet waits for the adapter.

Design rulings: `AuthController` (ChangeNotifier, ADR-044, well tested) stays the session owner and is exposed through `authControllerProvider`; no rewrite to a Notifier. `/auth/*` calls stay on `AuthApi` (http, no refresh); everything else uses `ApiClient`. SDKs sit behind two ports so all logic is unit-tested with fakes; the thin SDK adapters are compile-checked and verified on a device by the owner (UAT).

Web reference: `apps/web/lib/session.ts` (`privyExchange`, `siweLogin`, `linkWallet`, `unlinkWallet`, `completeOnboarding`, `loadMe`), `apps/web/lib/useEmbeddedWallet.ts` + `privyLinkSync.ts` (create the embedded wallet after a Prova session, then `/auth/privy/sync` with a fresh identity token, then refresh). Backend: `privy_handler.go`, `wallet_handler.go`; `deliverAuth` returns the refresh token in the body for non-web clients.

### Task 1.1: Packages and Android wiring

**Files:** `apps/mobile/pubspec.yaml`, `android/app/src/main/AndroidManifest.xml`, `lib/core/config/app_config.dart` (+ test).

- [ ] **Step 1:** Tests in `app_config_test.dart`: `oauth_scheme_is_fixed` (`AppConfig.oauthScheme == 'provaspace'`), `privy_configured_needs_both_ids`, `wallets_configured_needs_reown_id`.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** `flutter pub add privy_flutter reown_appkit` (latest resolvable; record versions). Add `static const oauthScheme = 'provaspace'`, `privyConfigured`, `walletsConfigured` to `AppConfig`. Manifest: `io.privy.sdk.oAuth.PrivyRedirectActivity` (exported, singleTask) with `<data android:scheme="provaspace" />`; a `provaspace` intent filter on `MainActivity` for the Reown redirect; `<queries>` for the MetaMask / OKX / Core app packages so wallet launch works on API 30+.
- [ ] **Step 4:** `flutter test` pass; `flutter build apk --debug` succeeds (native compile of both SDKs).
- [ ] **Step 5:** Commit `chore(mobile): add Privy and Reown AppKit with Android wiring`.

### Task 1.2: AuthApi endpoints for Privy and SIWE

**Files:** `lib/features/auth/data/auth_api.dart`; test `test/auth_api_test.dart`.

**Interfaces (produces):** `Future<Map<String, dynamic>> privyExchange(String accessToken, String identityToken)` → POST `/auth/privy/exchange` `{access_token, identity_token}`; `Future<String> walletNonce(String address, int chainId)` → POST `/auth/wallet/nonce` `{address, chainId}`, returns `data.message`; `Future<Map<String, dynamic>> walletVerify(String message, String signature, String walletType)` → POST `/auth/wallet/verify` `{message, signature, wallet_type}`; `Future<void> privySync(String identityToken, String accessToken)` → POST `/auth/privy/sync` `{identity_token}` with Bearer. `_post` body widens to `Map<String, Object>`. New copy: `PRIVY_IDENTITY_MISMATCH` → 'Tài khoản Privy này thuộc người dùng khác.'; `SIWE_INVALID_SIGNATURE` / `SIWE_NONCE_INVALID` → 'Chữ ký ví không hợp lệ hoặc đã hết hạn. Vui lòng thử lại.'; `SIWE_CHAIN_UNSUPPORTED` → 'Ví đang ở mạng không được hỗ trợ.' (exact codes checked against `wallet_handler.go` / `wallet_auth.go`).

- [ ] **Step 1:** Tests with `MockClient`: `privy_exchange_posts_both_tokens`, `wallet_nonce_returns_message`, `wallet_verify_sends_wallet_type`, `privy_sync_sends_bearer`, `siwe_errors_have_vietnamese_copy`.
- [ ] **Step 2–4:** RED → implement → `flutter test` pass.
- [ ] **Step 5:** Commit `feat(mobile): add Privy exchange and SIWE calls to AuthApi`.

### Task 1.3: Sign-in ports, SDK adapters and fakes

**Files:** create `lib/features/auth/data/privy_gateway.dart` (port + `PrivySdkGateway`), `lib/features/auth/data/wallet_connector.dart` (port + `WalletBrand` + `ReownWalletConnector`); extend `test/support/auth_fakes.dart` (`FakePrivy`, `FakeWallet`).

**Interfaces (produces):**
- `typedef PrivyTokens = ({String accessToken, String identityToken});`
- `abstract interface class PrivyGateway { bool get configured; Future<void> sendEmailCode(String email); Future<void> loginWithEmailCode(String email, String code); Future<void> loginWithGoogle(); Future<PrivyTokens> tokens(); Future<({String address, bool created})> ensureEmbeddedWallet(); Future<void> logout(); }` — failures throw `AuthFailure` with Vietnamese copy; a cancelled OAuth throws `AuthFailure.cancelled` (`code: 'CANCELLED'`).
- `enum WalletBrand { metamask('MetaMask'), okx('OKX Wallet'), core('Core'); String get api => name; }`
- `abstract interface class WalletConnector { bool get configured; Future<String> connect(WalletBrand brand); Future<String> personalSign(String message, String address); Future<void> disconnect(); }` — `connect` returns the address; cancel → `AuthFailure.cancelled`.
- `PrivySdkGateway` wraps `privy_flutter`; `ReownWalletConnector({required String projectId, required BuildContext Function() context})` opens the AppKit modal limited (`includedWalletIds`) to the chosen brand on Fuji `eip155:43113`. `ponytail:` note — adapters are not unit-tested; owner UAT on a device covers them.

- [ ] **Step 1:** Test `test/auth_ports_test.dart`: `wallet_brand_api_values` (`metamask`, `okx`, `core`, matching web `SUPPORTED_WALLETS`), `cancelled_failure_is_recognisable`.
- [ ] **Step 2–4:** RED → implement ports, adapters, fakes → `flutter analyze` + `flutter test` pass.
- [ ] **Step 5:** Commit `feat(mobile): add Privy and wallet sign-in ports with SDK adapters`.

### Task 1.4: AuthController sign-in methods

**Files:** `lib/features/auth/data/auth_controller.dart`; tests `test/auth_privy_test.dart`, `test/auth_wallet_test.dart`.

**Interfaces:** constructor gains `PrivyGateway? privy, WalletConnector? wallets` (default: not configured). `sendCode` / `verifyCode` use Privy when configured (verify = `loginWithEmailCode` → `tokens()` → `api.privyExchange`), else the backend OTP path unchanged; with `_mfaToken` set `verifyCode` still calls `api.verifyMfa`. New `Future<bool> signInWithGoogle()` and `Future<bool> signInWithWallet(WalletBrand brand)` (connect → `walletNonce(address, 43113)` → `personalSign` → `walletVerify(message, signature, brand.api)`), both through `_run` and the same "session or MFA" handling. After a Privy-based session: `ensureEmbeddedWallet()`; when it is new or not linked → `privySync(fresh identity token, access token)` then `refresh()`; failures there are swallowed (login stands, like web). `signOut` also calls `privy.logout()` and `wallets.disconnect()` (errors ignored). `AuthFailure.cancelled` sets no error text.

- [ ] **Step 1:** Tests: `privy_email_exchanges_tokens_for_session`, `privy_email_mfa_then_totp_code_completes`, `google_login_exchanges_tokens`, `google_cancel_leaves_no_error`, `wallet_login_signs_backend_nonce`, `wallet_cancel_leaves_no_error`, `embedded_wallet_is_synced_once_after_privy_login`, `embedded_sync_failure_keeps_session`, `backend_otp_used_when_privy_not_configured`, `sign_out_ends_privy_and_wallet_sessions`.
- [ ] **Step 2–4:** RED → implement → `flutter test` pass (quick-login tests unchanged).
- [ ] **Step 5:** Commit `feat(mobile): sign in with Privy email, Google and external wallets`.

### Task 1.5: Account (/me), onboarding submit, four new domains (T16)

**Files:** create `lib/features/auth/data/me.dart` (freezed `Me`, `LinkedWallet`), `lib/features/auth/data/me_repository.dart`, `lib/features/auth/providers/me_provider.dart`; modify the onboarding interest enum + grid (T16), `onboarding_review_screen.dart`, `widgets/complete_sign_in.dart`; tests `test/me_repository_test.dart`, `test/onboarding_submit_test.dart`.

**Interfaces:** `Me {accountId, email, displayName, username?, avatarUrl?, roles, wallets, createdAt?, onboardingCompletedAt?}` parsed from GET `/me` like web `loadMe` (display name = display_name ‖ username ‖ email local part). `LinkedWallet {id, address (lowercase), type?, primary, linkedAt?}`. `MeRepository(ApiClient)`: `fetch()`, `completeOnboarding(Map<String, Object> body)` (PUT `/me/onboarding`; 409 counts as done), `walletLinkNonce(address, chainId)`, `linkWallet(message, signature, walletType)`, `unlinkWallet(id)`. `meProvider`: keep-alive async notifier with `reload()`, null when signed out. `OnboardingInterest` gains `digital_marketing` "Marketing số", `writing_translation` "Viết & dịch thuật", `education_coaching` "Giáo dục & coaching", `other` "Khác". `completeSignIn`: after biometrics fetch `Me`; `onboardingCompletedAt == null` → with a pending draft (stored by review confirm) submit, `auth.refresh()`, Home; without a draft → `RouteNames.onboardingRole`. Review confirm while signed in submits directly.

- [ ] **Step 1:** Tests: `me_parses_web_shape`, `onboarding_409_counts_as_done`, `sign_in_submits_pending_draft_then_refreshes`, `sign_in_without_draft_opens_onboarding`, `completed_account_goes_home`, `interest_grid_offers_twelve_domains`.
- [ ] **Step 2–4:** RED → implement + `build_runner` → `flutter test` pass.
- [ ] **Step 5:** Commit `feat(mobile): load the account and save onboarding after sign-in`.

### Task 1.6: Auth-gated router and wired login screens

**Files:** `lib/core/router/app_router.dart` (`refreshListenable: auth`, `redirect`), `login_screen.dart` (hide "Xem trước Prova" when configured; wallet buttons and Google call the controller), `wallet_login_screen.dart`, `social_login_screen.dart`; test `test/auth_gate_test.dart`.

Rule: API configured, no session, route outside `/`, `/onboarding/*`, `/login*` → `RouteNames.login`; session + `/login*` → `RouteNames.home`. Not configured → nothing gated (demo). Wallet/Google buttons: configured → controller sign-in then `completeSignIn`; not configured → the existing "sẽ sớm khả dụng" message.

- [ ] **Step 1:** Tests: `configured_signed_out_redirects_to_login`, `signed_in_login_redirects_home`, `demo_mode_is_not_gated_and_shows_preview_button`, `configured_hides_preview_button`, `wallet_button_signs_in_and_goes_home`, `google_button_signs_in_and_goes_home`, `wallet_buttons_explain_when_not_configured`.
- [ ] **Step 2–4:** RED → implement → `flutter test` pass.
- [ ] **Step 5:** Commit `feat(mobile): gate the app on a real session and wire login buttons`.

### Task 1.7: Linked wallets screen (T14)

**Files:** `route_names.dart` (`settingsWallets = '/settings/wallets'`), create `lib/features/account_settings/presentation/linked_wallets_screen.dart`, entry row "Ví đã liên kết" in `prova_settings.dart`; test `test/linked_wallets_test.dart`.

Behaviour (web `linkWallet` / `unlinkWallet`): list `Me.wallets` (short address, brand icon or generic, "Chính" badge, linked date); empty state "Chưa liên kết ví nào."; "Liên kết ví" → brand → `connect` → `walletLinkNonce(address, 43113)` → `personalSign` → `linkWallet` → `reload()`; "Gỡ" → confirm → `unlinkWallet(id)`; when it was the token's wallet → `auth.refresh()`; `reload()`. Errors in a SnackBar.

- [ ] **Step 1:** Tests: `lists_wallets_with_primary_badge`, `empty_state_when_no_wallets`, `link_signs_nonce_and_reloads`, `unlink_confirms_then_reloads`, `unlink_cancel_keeps_wallet`, `settings_opens_linked_wallets`.
- [ ] **Step 2–4:** RED → implement → `flutter test` pass.
- [ ] **Step 5:** Commit `feat(mobile): manage linked wallets`.

### Task 1.8: Docs and graph

- [ ] ADR-045 addendum (P1 rulings, versions, `provaspace` scheme, Reown wallet IDs); `apps/mobile/README.md` run section with every `--dart-define`; `apps/mobile/AGENTS.md` state line; `graphify update .`; full `flutter analyze` + `flutter test`; commits; **STOP** for owner approval and device UAT with real IDs.

---

## Phase P2 — Profile & settings

Owner decisions 13/11/2026: hide the hourly-rate box and its edit field (backend `hourly_rate` is USD only, D2; ADR-011 prices are VND); hide the "Hồ sơ công khai mẫu (Linh Đào)" row when the backend is configured (demo keeps it). Approved earlier: X20, X21, T12, T13, T15.

Sources read: `apps/web/lib/{profile,twofa,kyc}.ts`, user-service `handler/profile_handler.go`, `handler/mfa_handler.go`, `entity/{profile,review,profile_overview,kyc}.go`, `usecase/profile_usecase.go` (PublicProfile, validation).

**Data rule (keeps the demo):** each feature gets one repository interface with an API implementation and a preview implementation built from today's sample data, chosen by `appConfigProvider.apiConfigured`. Screens read only the real models through providers, so there is one UI path; `ProfilePreview` / `AccountSettingsPreview` state moves into the preview repositories.

**Packages (listed in ADR-045):** `image_picker` (avatar, KYC photos and selfie; downscale with `maxWidth`/`imageQuality` so a request stays under the Gateway's 4 MB), `cached_network_image` (avatars, portfolio thumbnails). Versions pinned to what Flutter 3.41.6 resolves.

### Task 2.1: Profile data layer

**Files:** `lib/features/profile/data/{profile_models.dart, profile_repository.dart, preview_profile_repository.dart}`, `lib/features/profile/providers/profile_providers.dart`, `ApiException` copy for profile codes; tests `test/profile_repository_test.dart`.

**Interfaces:** freezed models parsed by hand like `Me.fromApi`: `MyProfile` (`GET /profiles/me`: id, username, displayName, headline, bio, country, location, timezone, contactEmail, github, twitter, telegram, portfolioUrl, avatarUrl, kycStatus, ratingAvg, ratingCount, skills, createdAt), `PublicProfile` (`GET /profiles/:username`: + avatarUrls, kycVerified, memberSince), `ProfileSkill {skillId, name, category, level?, years?}`, `CatalogSkill {id, slug, name, category}`, `ProfileOverview` (`GET /profiles/me/overview[?cursor]`: ratingAverage, reviewCount, completedProjects, nftsOwned, linkedWallets, totpEnabled, reputationScore?, earnings `[ {currency, amount} ]`, activities `[ {id, kind, title, at, txHash?, chainId?} ]`, nextCursor?), `PortfolioItem {id, kind: nft_owned|asset_sold|asset_listed, title, thumbnailUrl?, assetId?, tokenId?, txHash?, chainId?, occurredAt?}` + `counts`, `ProfileReview {id, rating, comment, roleOfReviewer, reviewerUsername?, reviewerDisplayName?, createdAt}`, `ReviewEligibility {escrowId, buyerId, sellerId, amount?, currency?, completedAt, buyerReviewed, sellerReviewed, reviewDeadline}`.
`ProfileRepository`: `me()`, `update(ProfileUpdate)` (PATCH, only changed keys), `uploadAvatar(bytes, filename)` (multipart `file`), `usernameAvailable(u)`, `catalog()`, `setSkills(List<({skillId, level?, years?})>)`, `overview({cursor})`, `public(username)`, `portfolio(username, {kind, offset})`, `reviews(username, {offset})`, `eligibility()`, `createReview(escrowId, rating, comment)`.
Providers: `profileRepositoryProvider` (API or preview), `myProfileProvider` (keep-alive async notifier, `reload()`), `profileOverviewProvider`, family providers `publicProfileProvider(username)`, `portfolioProvider((username, kind))`, `profileReviewsProvider(username)`, `reviewEligibilityProvider`, `skillCatalogProvider`.
Error copy: USERNAME_TAKEN "Username đã có người dùng.", USERNAME_INVALID "Username gồm 3–30 chữ thường, số hoặc dấu gạch ngang ở giữa.", USERNAME_RESERVED "Username này không được dùng.", USERNAME_LOCKED "Username chỉ được đổi một lần.", SKILL_LIMIT_EXCEEDED "Tối đa 20 kỹ năng.", SKILL_UNKNOWN "Kỹ năng không có trong danh mục.", PROFILE_NOT_FOUND "Không tìm thấy hồ sơ.", REVIEW_* copy, IMAGE_TOO_LARGE "Ảnh tối đa 5 MB.".

- [ ] Tests: `my_profile_parses_server_shape`, `public_profile_parses_avatar_urls_and_member_since`, `overview_parses_money_and_activity_cursor`, `portfolio_and_reviews_pages`, `update_sends_only_changed_fields`, `avatar_upload_is_multipart_file`, `skills_put_replaces_whole_set`, `review_create_posts_escrow_rating_comment`, `profile_error_codes_have_vietnamese_copy`, `preview_repository_serves_sample_profile`.
- [ ] RED → implement + build_runner → green → commit `feat(mobile): add the profile data layer`.

### Task 2.2: My profile on real data (X21, T15 tabs, owner decisions)

**Files:** `profile_screen.dart`, `widgets/profile_ui.dart`, `onchain_portfolio_screen.dart`; test `test/profile_real_data_test.dart`.

Header: avatar URL (initials fallback), display name ‖ username, headline, location/country, KYC verified tick. Bio, skills (expand rule kept). Rate box removed (owner) together with "Sẵn sàng hợp tác" (X21). Tabs: Tổng quan = overview stats (rating + review count, completed projects, NFTs owned, linked wallets, earnings per currency in VND / demo AVAX label; reputation score when present); Tài sản = portfolio `asset_listed` + `asset_sold`; Đánh giá = reviews received (T15) with empty state; On-chain = `nft_owned` count + linked wallets, "Xem portfolio đầy đủ" → portfolio screen on `nft_owned` items; new **Hoạt động** tab (T15) = overview activities with "Xem thêm" via cursor. "Giao dịch", "Tham gia" removed (X21). Demo public-profile row hidden when configured. Loading/error/pull-to-refresh.

- [ ] Tests: `header_shows_real_identity`, `stats_come_from_overview`, `no_rate_or_availability_box`, `assets_tab_lists_listed_and_sold`, `reviews_tab_lists_received_reviews`, `activity_tab_pages_with_cursor`, `demo_public_profile_row_hidden_when_configured`, `profile_load_error_offers_retry`.
- [ ] Commit `feat(mobile): show the signed-in profile from the backend`.

### Task 2.3: Public profile by username

**Files:** `route_names.dart` (`publicProfile = '/profiles/:username'`, `publicPortfolio = '/profiles/:username/portfolio'`, helpers `publicProfileOf(u)`), `public_profile_screen.dart`, router; demo keeps `linhdao`. Test `test/public_profile_test.dart`.

- [ ] Tests: `public_profile_loads_by_username`, `unknown_username_shows_not_found`, `public_portfolio_lists_nfts`, `demo_linhdao_still_opens`.
- [ ] Commit `feat(mobile): open public profiles by username`.

### Task 2.4: Edit profile (T15) and avatar

**Files:** `edit_profile_screen.dart`, pubspec (`image_picker`, `cached_network_image`), Android manifest only if `image_picker` needs it. Test `test/edit_profile_test.dart`.

Fields: display name, headline, bio, username (one change; live check via `/username-available`, locked after the first change: field disabled with note), country, location, timezone, contact email, GitHub, Twitter, Telegram, portfolio link. No hourly rate (owner), no AI (X19). Avatar: pick → upload → reload. Save sends only changed fields; field errors from the server shown inline/SnackBar.

- [ ] Tests: `edit_prefills_from_profile`, `save_patches_changed_fields_then_reloads`, `username_taken_is_reported`, `avatar_upload_reloads_profile`, `no_rate_field`.
- [ ] Commit `feat(mobile): edit the profile and avatar`.

### Task 2.5: Skills

**Files:** `skill_tags_screen.dart`; test `test/skills_real_test.dart`. Catalog search by name/category, select up to 20, save = `PUT /profiles/me/skills` with the whole set, reload profile.

- [ ] Tests: `skills_screen_marks_current_skills`, `save_puts_whole_set`, `limit_error_is_shown`.
- [ ] Commit `feat(mobile): pick skills from the catalog`.

### Task 2.6: Reviews after completed orders (X20)

**Files:** `rating_review_screen.dart`; test `test/review_eligibility_test.dart`. List of `eligible` orders not yet reviewed by me (my side = buyer if `buyer_id == me`), with amount and deadline; pick → stars 1–5 + comment (≤ 2000) → `POST /reviews`; then the order leaves the list. Empty state "Chưa có đơn nào chờ đánh giá.".

- [ ] Tests: `lists_orders_waiting_for_my_review`, `submit_posts_review_and_removes_order`, `already_reviewed_or_closed_errors_are_shown`, `empty_state`.
- [ ] Commit `feat(mobile): review completed orders`.

### Task 2.7: Two-factor authentication (T13)

**Files:** `lib/features/account_settings/data/totp_repository.dart` (+ preview), `totp_settings_screen.dart`; test `test/totp_real_test.dart`. `GET /auth/2fa` status; setup `POST /auth/2fa/setup` once per screen (the backend replaces the pending secret on every call): show the QR image (base64) and the secret from `otpauth_url` with copy; confirm `POST /auth/2fa/confirm {code}` → recovery codes shown once (copy); when enabled: recovery codes remaining, "Tạo lại mã khôi phục" (`POST /auth/2fa/recovery-codes {code}`), "Tắt 2FA" (`DELETE /auth/2fa {code}`), both asking for a current code. `totpEnabled` refreshes `currentMeProvider`.

- [ ] Tests: `disabled_status_starts_setup_once`, `confirm_shows_recovery_codes_once`, `enabled_status_shows_remaining_codes`, `regenerate_needs_code_and_shows_new_codes`, `disable_needs_code`.
- [ ] Commit `feat(mobile): set up and manage two-factor authentication`.

### Task 2.8: KYC (T12)

**Files:** `lib/features/account_settings/data/kyc_repository.dart` (+ preview), `kyc_settings_screen.dart`; test `test/kyc_real_test.dart`. Status from `GET /profiles/me/kyc` (404 `KYC_NOT_FOUND` = never submitted): pending / approved (verified name) / rejected (reason, cooldown). Form: doc type (CCCD/CMND/Hộ chiếu, X17), declared full name, date of birth, document number (web `validDocNumber`), expiry or "Không thời hạn", consent checkbox (version `2026-10-30`, as web `KYC_CONSENT_VERSION`); photos front (+ back unless passport) from camera/gallery; challenge `POST /profiles/me/kyc/challenge {consent_version}` → show code → selfie holding the code from the front camera → `POST …/challenge/:id/selfie` (multipart `selfie`); submit `POST /profiles/me/kyc` multipart (`doc_type`, `declared_*`, `challenge_id`, `front`, `back`). Images downscaled to ≤ 2000 px, JPEG 85.

- [ ] Tests: `never_submitted_shows_form`, `pending_and_rejected_states`, `doc_number_validated_per_type`, `passport_needs_no_back`, `submit_sends_challenge_then_multipart`, `consent_required`.
- [ ] Commit `feat(mobile): verify identity with KYC`.

### Task 2.9: Docs and graph

- [ ] ADR-045 P2 addendum (preview repositories, packages, owner decisions), `apps/mobile/AGENTS.md` state line, `graphify update .`, full analyze + test, **STOP** for owner approval and device UAT.

---

## Phase P3 — Jobs

Owner decisions 13/11/2026: attachments with `file_picker` (upload) + `open_filex` and `path_provider` (download into app storage, open with the default app); apply form follows the backend (days field instead of the week dropdown, skill chips removed, the "verified" box only when KYC is approved, cover letter 50–1000); the job status "Thanh toán" tab becomes "Lời mời" (`GET /jobs/:id/invitations`); recommendations show "x/y kỹ năng khớp" computed locally from open jobs filtered by my skills (as web `FreelancerRecommendations`). Approved earlier: X7–X13, X26, T1–T6.

Sources read: job-service `HANDOVER.md` §1, §4, §4a; `apps/web/lib/jobs.ts` (types, `validateStep`, `toJobInput`, `proposalDefaults`, `proposalTermsError`, `uploadFile`, `matchFreelancers`, `useJobBudgetSuggestion`); `apps/web/lib/profile.ts` (`/profile-cards`); ai-service `pricing/schemas.py` (`JobBudgetRequest/Response`); gateway `proxy.go` (`/matching/match`, `/matching/score`, `/pricing/job-budget` are raw JSON, auth, 30/min).

**Packages:** `file_picker`, `open_filex`, `path_provider`, `crypto` (sha256 of an upload; already resolved transitively). Pinned to what Flutter 3.41.6 resolves; listed in ADR-045.

### Task 3.1: ApiClient for jobs

**Files:** `lib/core/network/api_client.dart`; test `test/core/api_client_test.dart` (new cases).

`204`/empty success body decodes `null` (`DELETE /jobs/:id`); `raw: true` returns the JSON body as is for 2xx (ai-service routes, no envelope); `bytes(path)` GET with `ResponseType.bytes` (attachment content) with the same Bearer/401 refresh; `putExternal(url, bytes)` (presigned storage PUT: no auth header, no base URL).

- [ ] Tests: `no_content_decodes_null`, `raw_returns_body_without_envelope`, `bytes_downloads_with_bearer`, `external_put_has_no_authorization`.
- [ ] Commit `feat(mobile): let ApiClient read raw, empty and binary bodies`.

### Task 3.2: Jobs data layer

**Files:** `lib/features/jobs/data/{job_models.dart, jobs_repository.dart, preview_jobs_repository.dart}`, `lib/features/jobs/providers/jobs_providers.dart`, `ApiException` copy for job codes; test `test/jobs_repository_test.dart`.

Models (freezed, hand `fromApi`): `Job` (the web `Job` fields mobile uses), `JobView {job, attachments, applicantsCount, access, logo?}`, `Attachment`, `Proposal`, `MyProposal {proposal, jobTitle, jobStatus, rejected, endedByTermination}` + `ProposalState` (Đã gửi · Cần xác nhận lại · Đã từ chối · Đã rút · Có hợp đồng, X9), `Invitation`, `MyInvitation`, `JobStats`, `JobRevision`, `NdaTerms`, `NdaTemplate`, `ProfileCard`, `MatchedFreelancer`, `BudgetSuggestion`, `JobPage {items, nextCursor}`. Enums `JobCategory` (6, X7), `JobLevel`, `ProjectType`, `JobVisibility`.
`JobsRepository`: `openJobs({category,q,skills,cursor})`, `job(id)`, `myJobs({status,cursor})`, `stats()`, `create(input)`, `update(id,input)`, `publish(id,{ndaHash})`, `close(id,reason)`, `reopen(id,deadline)`, `delete(id)`, `revisions(id)`, `nda(id)`, `ndaTemplates()`, `acceptNda(id,hash)`, `apply(id,price,days,letter)`, `myProposals()`, `withdraw(pid)`, `reconfirm(pid,revision,price,days)`, `proposals(jobId)`, `setClientStatus(jobId,pid,status)`, `invite(jobId,ids,message)`, `invitations(jobId)`, `myInvitations()`, `declineInvitation(iid)`, `createContract(jobId,proposalId)`, `profileCards(ids)`, `match(job,topK)`, `budget(...)`, `uploadAttachment(jobId, name, bytes, {purpose})` (sha256 → declare → PUT → complete, SCAN_UNAVAILABLE retried after 2/4/8 s), `deleteAttachment`, `attachmentBytes(jobId, aid)`.
Error copy: OWN_JOB, ALREADY_APPLIED, NDA_REQUIRED, NDA_CHANGED, INVALID_STATE, JOB_CHANGED, POSTING_BLOCKED, ATTACHMENTS_PENDING, ATTACHMENT_LIMIT, INVITATION_LIMIT, CONTRACT_EXISTS, TERMINATED_ON_JOB, SCAN_UNAVAILABLE.

- [ ] Tests: `job_view_parses_summary_access`, `open_jobs_query_and_cursor`, `my_proposal_state_maps_x9`, `apply_posts_terms`, `create_contract_posts_proposal`, `upload_declares_puts_completes_with_retry`, `match_and_budget_read_raw_json`, `profile_cards_batch_50`, `job_error_codes_have_vietnamese_copy`, `preview_repository_serves_sample_jobs`.
- [ ] Commit `feat(mobile): add the jobs data layer`.

### Task 3.3: Job list, explore and recommendations

**Files:** `job_list_screen.dart`, `explore_screen.dart` (job cards), `job_recommendations_screen.dart`, `widgets/jobs_ui.dart`; route `jobDetail = '/jobs/view/:jobId'` + `jobDetailPath(id)` replacing `jobApply` + `extra`. Test `test/jobs_real_test.dart`.

Search box → `q` (debounced), category chips = Tất cả + 6 backend categories (X7), "Xem thêm" via cursor; card: title, category, budget, duration days, skills, applicants, NDA badge. Recommendations: open jobs `?skills=<my skills>`, badge "x/y kỹ năng khớp"; no skills → prompt to add skills.

- [ ] Tests: `list_shows_open_jobs`, `search_and_category_query_server`, `load_more_uses_cursor`, `recommendations_count_matching_skills`, `recommendations_without_skills_prompt`.
- [ ] Commit `feat(mobile): browse open jobs from the backend`.

### Task 3.4: Job detail, NDA gate and apply (T4)

**Files:** `job_application_screen.dart`, `widgets/job_attachments.dart`; test `test/job_apply_real_test.dart`.

Loads `JobView` by id. Details sheet: description, deliverables, audience, Figma, attachments (clean ones download → open with `open_filex`), applicants count. NDA job with `access: summary`: summary + penalty + "Đọc và ký NDA" → NDA text sheet → `acceptNda(nda_hash)` → reload full. Form per owner decision: cover letter 50–1000, price VND (prefilled like `proposalDefaults`), days; `OWN_JOB`/`ALREADY_APPLIED`/`NDA_REQUIRED` copy; success → "Job đang ứng tuyển".

- [ ] Tests: `detail_loads_by_id`, `nda_summary_hides_form_until_signed`, `sign_nda_reloads_full_view`, `apply_validates_terms`, `apply_posts_and_opens_my_proposals`, `already_applied_is_reported`, `attachment_opens_downloaded_file`.
- [ ] Commit `feat(mobile): read job details, sign NDAs and apply`.

### Task 3.5: My proposals and invitations (X9, T5)

**Files:** `job_applications_screen.dart`, `widgets/job_application_card.dart`; test `test/my_proposals_test.dart`.

Filters: Tất cả · Đã gửi · Cần xác nhận lại · Đã từ chối · Đã rút · Có hợp đồng (X9) + "Lời mời (n)". Withdraw (submitted only). Reconfirm: the job's changes since my proposal (`revisions`), price + days → `reconfirm`. Invitations: open the job / "Từ chối lời mời".

- [ ] Tests: `filters_follow_proposal_states`, `withdraw_calls_api_and_updates`, `reconfirm_sends_revision_price_days`, `invitations_open_and_decline`.
- [ ] Commit `feat(mobile): track proposals and invitations`.

### Task 3.6: Post and edit a job (T1–T3, X7, X8) with AI budget

**Files:** `create_job_screen.dart`, `job_pricing_screen.dart`; test `test/create_job_real_test.dart`.

One page, current sections kept: title (10–120), category (6), project type, level, skills (1–15), description (50–5000), deliverables (1–10 lines), audience, Figma, budget fixed/range (VND 100.000–2.000.000.000), duration days (1–365), deadline (dd/mm/yyyy, after today, ≤ 365 days, VN time), visibility Công khai / Ẩn danh / NDA (+ summary ≤ 300, template from `/jobs/nda-templates`, penalty), attachments (file_picker, ≤ 10, uploaded once the draft exists). "Lưu nháp" (create/PUT) and "Đăng job" (save → publish with `nda_confirmed_hash` from `GET /jobs/:id/nda`). Edit = same screen loaded from a draft/open job. AI budget screen: category, level, title, skills, work days → `/pricing/job-budget` p25/p50/p75, day rate, confidence; "Áp dụng ngân sách" fills the form; ai-service down → message, no invented numbers.

- [ ] Tests: `validates_like_web_before_publish`, `save_draft_creates_then_updates`, `publish_nda_sends_confirmed_hash`, `attachments_upload_after_draft`, `edit_prefills_existing_job`, `budget_suggestion_fills_form`, `budget_unavailable_shows_message`.
- [ ] Commit `feat(mobile): post and edit jobs on the backend`.

### Task 3.7: Manage jobs and proposals (X11–X13, T6)

**Files:** `manage_jobs_screen.dart`, `job_status_screen.dart`; route `jobStatus` loads by id; test `test/manage_jobs_real_test.dart`.

Tabs Nháp · Đang mở · Đã đóng (X12) from `/me/jobs?status=`, counts from `/me/jobs/stats`. Proposals with profile cards (name, avatar, rating, skills): "Đưa vào danh sách chọn" · "Từ chối" (client-status) · "Tạo hợp đồng" (X11/X13; `CONTRACT_EXISTS` copy). Status screen tabs Tổng quan · Proposal · Lời mời · Lịch sử (revisions); actions: edit, publish (draft), close with reason, reopen with deadline, delete.

- [ ] Tests: `tabs_follow_job_status`, `shortlist_and_reject_set_client_status`, `create_contract_posts_proposal`, `close_reopen_delete`, `invitations_tab_lists_sent`, `history_lists_revisions`.
- [ ] Commit `feat(mobile): manage posted jobs and proposals`.

### Task 3.8: AI matching and invitations (T6)

**Files:** `ai_matching_screen.dart`; test `test/ai_matching_real_test.dart`. `match(job)` raw JSON → cards (name, avatar, headline, rating, skills, % khớp); "Mời ứng tuyển" (optional message ≤ 500) → `invite`; "Đã mời" tab from `invitations(jobId)`; skipped reasons and `INVITATION_LIMIT` shown; empty index → empty state.

- [ ] Tests: `matches_render_real_cards`, `invite_sends_ids_and_message`, `skipped_reason_is_shown`, `empty_matches_state`.
- [ ] Commit `feat(mobile): invite freelancers from AI matching`.

### Task 3.9: Docs and graph

- [ ] ADR-045 P3 addendum, `apps/mobile/AGENTS.md` state line, delete `JobPreview`/`JobWorkspacePreview`/`JobApplicationsPreview` once unused, `graphify update .`, full analyze + test, **STOP** for owner approval and device UAT.

## Phase P4 — Contracts (T7)

Owner 13/11/2026: P3 approved; run P4–P7 in one go and review at the end (no stop between phases this time).

- [x] 4.1 Data layer: models, rules, `ContractsRepository` + preview, providers (`f3ad510a`).
- [x] 4.2 Screens: list, detail with every action, terms editor; create-contract opens the draft; More entry (`f62b4768`).
- [x] 4.3 Task board (read for the client; create, add, move, archive for the freelancer).
- [x] 4.4 ADR-045 P4 addendum, AGENTS.md, graph.

## Phase P5 — Marketplace, orders, cases (T8–T11)

- [x] 5.1 Marketplace search/detail/images, orders on the API (`da27f70c`), package preview T8 (`4eb012cb`).
- [x] 5.2 Disputes T11 (`608f9f07`).
- [x] 5.3 Payout bank account T10 (`5f750918`).
- [x] 5.4 Seller assets + NFT proof T9 (`aa4da60c`); upload deferred to web.
- [x] 5.5 ADR-045 P5 addendum, AGENTS.md, graph.

## Phase P6 — Chat & notifications (T17, T18)

- [x] 6.1 `ApiInbox` + notification wording/targets + socket and poll (`bf705128`, fix `9a1db864`).
- [x] 6.2a Voice/video calls (`flutter_webrtc`, owner-approved 13/11).
- [ ] 6.2b Sending chat files: deferred (owner: later).

## Phase P7 — Wallet (X15, X16)

- [x] 7.1 Escrow summary, Fuji balance (demo), history and charts from orders (`9d2265aa`).
- [x] 7.2 ADR-045 P6/P7 addenda, AGENTS.md, graph; **STOP** for owner review and device UAT of P4–P7.
