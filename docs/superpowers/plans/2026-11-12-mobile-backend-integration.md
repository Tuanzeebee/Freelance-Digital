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
