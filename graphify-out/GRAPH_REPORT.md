# Graph Report - Freelance-Digital  (2026-09-15)

## Corpus Check
- cluster-only mode — file stats not available

## Summary
- 2421 nodes · 5872 edges · 152 communities (119 shown, 15 thin omitted)
- Extraction: 93% EXTRACTED · 7% INFERRED · 0% AMBIGUOUS · INFERRED: 419 edges (avg confidence: 0.86)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `7b5e918b`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- github.com/google/uuid.UUID
- app.py
- newAuthFixture
- testing.T
- pipeline/ingest.py
- context.Context
- test_text_features.py
- normalize.py
- NewGoogleProvider
- data/ingest.py
- test_mismatch_guard.py
- newProfileFixture
- service.py
- Service
- KYCSubmission
- fakeReviewRepo
- CompsEncoder
- train.py
- OK
- evaluate_v3.py
- build_feature_pipeline
- SimilarPriceEncoder
- Querier
- FreelancerBM25Index
- Hub
- ablation.py
- newRBACFixture
- ProfileUsecase
- test_evaluation.py
- fiber.Ctx
- wallet_auth_test.go
- EffortModel
- normalize
- QueryEngine
- mfa_test.go
- TranslationError
- pgRBACRepository
- Profile
- AccountWallet
- test_detection_consumer.py
- engine.py
- RBACUsecase
- AuthUsecase
- test_sbert_fallback.py
- MatchingReRanker
- score.py
- module3_code/src/__init__.py
- upload_usecase_test.go
- AuditLog
- HashPassword
- benchmark.py
- test_buttons.py
- aggregate
- Register
- newReviewFixture
- src/config.py
- test_accuracy_cases.py
- asset-service/internal/handler/response.go
- AuthUsecase
- sync.Mutex
- mapAuthError
- matching/router.py
- SBERTFallbackIndex
- decide
- Registry
- AuthUsecase
- time.Duration
- Fail
- newPortfolioFixture
- main
- Asset
- Publisher
- statusFixture
- fakeSkillRepo
- .withOAuth
- NewAuthHandler
- test_coldstart.py
- consumer.py
- UploadUsecase
- Tx
- RouteLimit
- main
- detect_language
- pricing/tests/test_api.py
- InspectZip
- Wallet
- ProcessAvatar
- test_no_actual_effort_leak.py
- module3_code/tests/test_api.py
- newRegistrar
- AuthDeps
- twofa_demo/main.go
- SessionMeta
- MedianSubcategoryBaseline
- RequirePermission
- newTestAEAD
- user-service/internal/handler/response.go
- test_matching_api.py
- module3_code/tests/test_no_leakage.py
- build_index.py
- Consumer
- Worker
- ProfileRepository
- wallet_demo/main.go
- AssetRepository
- Broker
- Registrar
- .logoutAll
- JWT
- OAuthIdentity
- Disk
- auth_load.js
- real_profiles
- main.py
- user-service/internal/email/sender.go
- .oauthGoogleCallback
- download.py
- test_ui
- test_get_service_initializes_exactly_once_under_concurrency
- .ConsumeStatusEvents
- Load
- .Register
- wallet_handler.go
- auth_demo.sh
- mfa_handler.go
- bootstrapProfile
- profile_load.js
- listener.go
- notification-service/internal/email/sender.go
- github.com/Tuanzeebee/Freelance-Digital/services/api-gateway
- github.com/Tuanzeebee/Freelance-Digital/services/asset-service
- github.com/Tuanzeebee/Freelance-Digital/services/blockchain-service
- github.com/Tuanzeebee/Freelance-Digital/services/notification-service
- github.com/Tuanzeebee/Freelance-Digital/services/user-service

## God Nodes (most connected - your core abstractions)
1. `newAuthFixture()` - 114 edges
2. `main()` - 44 edges
3. `OK()` - 39 edges
4. `Fail()` - 39 edges
5. `normalize()` - 38 edges
6. `AuthUsecase` - 38 edges
7. `newProfileFixture()` - 35 edges
8. `Account` - 28 edges
9. `Querier` - 28 edges
10. `ProfileHandler` - 27 edges

## Surprising Connections (you probably didn't know these)
- `PricingService` --uses--> `MismatchGuard`  [INFERRED]
  ai-service/app/pricing/service.py → ai-service/app/pricing/src/features/mismatch.py
- `run_bm25()` --uses--> `FreelancerBM25Index`  [INFERRED]
  ai-service/app/matching/evaluation/benchmark.py → ai-service/app/matching/services/bm25_index.py
- `DetectionEngine` --uses--> `QueryEngine`  [INFERRED]
  ai-service/app/similarity/detection/engine.py → ai-service/app/similarity/module3_code/src/pipeline/query.py
- `lifespan()` --uses--> `QueryEngine`  [INFERRED]
  ai-service/app/similarity/module3_code/src/api/app.py → ai-service/app/similarity/module3_code/src/pipeline/query.py
- `QueryEngine` --uses--> `FingerprintLSH`  [INFERRED]
  ai-service/app/similarity/module3_code/src/pipeline/query.py → ai-service/app/similarity/module3_code/src/core/lsh.py

## Import Cycles
- None detected.

## Communities (152 total, 15 thin omitted)

### Community 0 - "github.com/google/uuid.UUID"
Cohesion: 0.06
Nodes (17): LoginHistory, github.com/google/uuid.UUID, time.Time, pgAccountRepository, AssetListedEvent, DuplicateError, EscrowCompletedEvent, fakeAccountRepo (+9 more)

### Community 1 - "app.py"
Cohesion: 0.06
Nodes (50): check(), check_zip(), check_zip_status(), envelope(), fail(), health(), lifespan(), FastAPI (+42 more)

### Community 2 - "newAuthFixture"
Cohesion: 0.08
Nodes (50): AuthUsecase, capturedMail, fakeAudit, fakeSender, HashRefreshToken(), TestGenerateRefreshToken_HashMatchesAndUnique(), TestEmitEvent_NilAndFailingOutbox_NeverPanics(), TestEnqueueAudit_NilSinkAndDetail() (+42 more)

### Community 3 - "testing.T"
Cohesion: 0.09
Nodes (42): testing.T, kycFixture, maskID(), newFakeKYCRepo(), newFakePrivateStore(), newKYCFixture(), TestKYCAdminApproved_BadgeSetAndImagesDeleted(), TestKYCAdminImage_DecryptsOriginal() (+34 more)

### Community 4 - "pipeline/ingest.py"
Cohesion: 0.09
Nodes (39): build(), load_file(), content_key(), eligible_submissions(), main(), Path, Random, Build the `coincidental` hard-negative group from IBM CodeNet (spec §11).… (+31 more)

### Community 5 - "context.Context"
Cohesion: 0.07
Nodes (10): context.Context, pgOutboxRepository, pgRefreshTokenRepository, pgTOTPRepository, failingCodeStore, failingOutbox, fakeCodeStore, fakeOutboxRepo (+2 more)

### Community 6 - "test_text_features.py"
Cohesion: 0.09
Nodes (41): _count_phrases(), declared_completeness_proxy(), declared_scope_proxy(), declared_to_ordinal(), extract_features(), has_numbers(), map_declared_proxies(), n_bullet_points() (+33 more)

### Community 7 - "normalize.py"
Cohesion: 0.10
Nodes (37): _coverage_index(), matched_spans(), _merge(), matched_spans — human-readable evidence for a suspect pair (spec §10). Two…, Merge span pairs whose intervals touch/overlap on BOTH sides., Token matching blocks (i, j, size) -> merged line spans on both sides., Shared winnowing fingerprints -> merged coarse line spans., Merged disjoint a-intervals + their starts, for O(log n) overlap checks. (+29 more)

### Community 8 - "NewGoogleProvider"
Cohesion: 0.07
Nodes (28): net/http.Client, pinataClient, jwt.MapClaims, Deps, Fetcher, GlacierFetcher, glacierResp, OwnedNFT (+20 more)

### Community 9 - "data/ingest.py"
Cohesion: 0.08
Nodes (39): build_effort_labels(), build_labels(), _frame(), load_contracts(), load_fiverr_gigs(), load_fiverr_offers(), load_upwork_2024(), load_upwork_hashiromer() (+31 more)

### Community 10 - "test_mismatch_guard.py"
Cohesion: 0.07
Nodes (29): build_bootstrap_stats(), load_or_build_bootstrap_stats(), MismatchGuard, MismatchResult, ndarray, §6B (v3) — Chống bịa feature: TEXT = LỜI KHAI, ARTIFACT = BẰNG CHỨNG. Seller…, Stats bootstrap: text từ TITLE TRAIN THẬT của anchor mỗi asset_type…, Điểm phức tạp LỜI KHAI: scope words + từ khoá kỹ thuật của asset_type.… (+21 more)

### Community 11 - "newProfileFixture"
Cohesion: 0.15
Nodes (29): fakeStorage, profileFixture, newFakeCodeStore(), newFakeStorage(), newProfileFixture(), strp(), TestCheckUsername(), TestGetPublic_GuestCacheHitAndInvalidation() (+21 more)

### Community 12 - "service.py"
Cohesion: 0.12
Nodes (24): health(), post, Router pricing — mount tại /api/v1/pricing trong main.py của ai-service. POST…, Load artifact lúc app khởi động thay vì lười ở request đầu tiên (~4,5s import +…, suggest_price(), _warmup(), PriceRange, BaseModel (+16 more)

### Community 13 - "Service"
Cohesion: 0.10
Nodes (26): crypto/rsa.PrivateKey, crypto/rsa.PublicKey, encoding/pem.Block, AccessClaims, Config, IssueInput, jwk, decodePEM() (+18 more)

### Community 14 - "KYCSubmission"
Cohesion: 0.10
Nodes (10): encoding/json.RawMessage, pgKYCRepository, fakeKYCRepo, KYCView, OCRCompletedEvent, KYCSubmission, pgx.Row, scanKYC() (+2 more)

### Community 15 - "fakeReviewRepo"
Cohesion: 0.09
Nodes (9): pgReviewRepository, fakeReviewRepo, Review, ReviewEligibility, isUniqueViolation(), pgx.Row, RatingSummary, scanEligibility() (+1 more)

### Community 16 - "CompsEncoder"
Cohesion: 0.10
Nodes (25): combine_text(), CompsEncoder, BaseEstimator, DataFrame, ndarray, Series, TransformerMixin, title + description làm một chuỗi; nguồn không có description (Fiverr) → title.… (+17 more)

### Community 17 - "train.py"
Cohesion: 0.12
Nodes (29): Gọi từ train.py: precompute stats → models/mismatch_stats.json., save_bootstrap_stats(), make_linear_log(), MedianCategoryBaseline, Pipeline, Baseline (§0.5d): median-category + Linear trên log giá. XGBoost phải thắng…, Dự đoán = median price_vnd của (source, category) trên TRAIN; fallback median…, Linear trên log1p(price_vnd) — Ridge alpha=1.0 (L2 nhẹ vì one-hot cộng tuyến).… (+21 more)

### Community 18 - "OK"
Cohesion: 0.19
Nodes (12): github.com/Tuanzeebee/Freelance-Digital/packages/go-auth.Identity, createReviewRequest, kycReviewRequest, ProfileHandler, putSkillsRequest, updateProfileRequest, fiber.Ctx, identity() (+4 more)

### Community 19 - "evaluate_v3.py"
Cohesion: 0.11
Nodes (24): Cấu hình Module 2 — AI Pricing. Mọi hằng số phương pháp (seed, tỷ giá, ngưỡng…, U1 — Comps ngữ nghĩa (v3 §3): thay `similar_assets_avg_price` (trung bình theo…, load_effort_labels(), normalize_title(), Series, U2b — Effort model 2 tầng: text → effort, nhãn THẬT (v3 §3, sửa lỗi theo v3.1…, Đọc effort_labels.parquet (sinh bởi ingest.py). Không có file → lỗi rõ ràng., Khoá so trùng title giữa effort-labels và price-splits (chống rò rỉ §C.2). (+16 more)

### Community 20 - "build_feature_pipeline"
Cohesion: 0.10
Nodes (25): _fake_description(), main(), make_synthetic(), DataFrame, Sinh 2.000 record synthetic theo schema FDASmart (§3.2) — CHỈ demo/smoke-test.…, Mô tả giả: trộn filler + từ khoá kỹ thuật của asset_type với mật độ ngẫu nhiên., build_feature_pipeline(), keyword_complexity_score() (+17 more)

### Community 21 - "SimilarPriceEncoder"
Cohesion: 0.10
Nodes (23): BaseEstimator, DataFrame, Series, TransformerMixin, `similar_assets_avg_price` không rò rỉ (§0.2). Giá trị = trung bình y (log1p…, SimilarPriceEncoder, DataFrame, fixture (+15 more)

### Community 22 - "Querier"
Cohesion: 0.12
Nodes (20): pgAuditRepository, Querier, fakeTx, AuditRepository, NewAuditRepository(), nullIfEmpty(), KYCRepository, NewKYCRepository() (+12 more)

### Community 23 - "FreelancerBM25Index"
Cohesion: 0.11
Nodes (19): _load_bm25_index(), Restore the persisted index on startup so a restart doesn't lose data (muc 7).…, FreelancerBM25Index, Path, Persist index state so a restart doesn't lose data (muc 7). BM25Okapi pickles…, Lowercase and split on non-alphanumeric runs. Empty tokens dropped., In-process BM25Okapi index over freelancer profiles. Retrieval only — re-…, (Re)build the index from a full list of profiles. (+11 more)

### Community 24 - "Hub"
Cohesion: 0.11
Nodes (17): Broadcaster, Notification, sync.RWMutex, BuildNotification(), Run(), TestBuildNotification_DetectionEvent(), TestBuildNotification_RegistryEventCarriesTxAndError(), TestBuildNotification_RejectsMissingOwnerAndBadJSON() (+9 more)

### Community 25 - "ablation.py"
Cohesion: 0.13
Nodes (23): get_parser(), Language registry: file extension -> language -> tree-sitter parser. Grammar…, tree-sitter parser for `lang`, or None if unavailable (fallback tier)., change_literals(), inject_comments(), _leaves(), main(), Random (+15 more)

### Community 26 - "newRBACFixture"
Cohesion: 0.16
Nodes (18): fakeRBACRepo, newFakeAccountRepo(), newFakeRBACRepo(), newRBACFixture(), TestAccountPermissions_DedupesAcrossRoles(), TestAccountRoles_ReturnsAssigned(), TestAssignRole_Success_AddsRoleToAccount(), TestAssignRole_UnknownAccount_ReturnsErrAccountNotFound() (+10 more)

### Community 27 - "ProfileUsecase"
Cohesion: 0.15
Nodes (14): ProfileDeps, PublicProfile, PublicProfileRef, SkillInput, UpdateProfileInput, Storage, TestValidateProfileInput_EdgeBranches(), applyString() (+6 more)

### Community 28 - "test_evaluation.py"
Cohesion: 0.12
Nodes (22): build_qrels(), fuse_hybrid(), Grade every corpus profile against each query job by skill Jaccard. Keeps only…, Min-max normalized late fusion over the union of both top-K pools., evaluate_run(), load_matching_pairs(), ndcg_at_k(), Path (+14 more)

### Community 29 - "fiber.Ctx"
Cohesion: 0.20
Nodes (11): emailOnlyRequest, loginRequest, refreshRequest, registerRequest, resetPasswordRequest, verifyEmailRequest, fiber.Ctx, AuthHandler (+3 more)

### Community 30 - "wallet_auth_test.go"
Cohesion: 0.16
Nodes (20): authFixture, signSIWE(), TestListWallets_ReturnsAccountWallets(), TestUnlinkWallet_AccountWithPassword_OKAndPromotesPrimary(), TestUnlinkWallet_LastCredentialOfPasswordlessAccount_Rejected(), TestUnlinkWallet_OtherAccountsWallet_NotFound(), TestWalletLink_AlreadyLinkedElsewhere_Conflict(), TestWalletLink_BindingForOtherAccount_Rejected() (+12 more)

### Community 31 - "EffortModel"
Cohesion: 0.13
Nodes (18): EffortModel, DataFrame, Pipeline, df cần cột `title` (+ `description` nếu có). Tầng bị skip → cột NaN., 2 model phụ text→effort; predict trả feature `predicted_effort_*` cho model giá., effort: effort_labels.parquet; exclude_titles: title chuẩn hoá của price-…, _text_regressor(), _effort_df() (+10 more)

### Community 32 - "normalize"
Cohesion: 0.16
Nodes (20): Scan a zip bundle: per-file best match + rare-fp sets for the project-level…, Winnowing (Schleimer et al.) -> Fingerprints with line + token spans., winnow(), normalize(), -> (tokens, frontend_tier); tier is 'treesitter' or 'regex' (fallback)., Front-end normalization: rename/literal-invariance, comments, fallback tier., test_comments_dropped_and_ids_masked(), test_different_program_differs() (+12 more)

### Community 33 - "QueryEngine"
Cohesion: 0.12
Nodes (14): Path, QueryEngine, Merged query token intervals around fingerprints shared with a candidate., Fingerprints below the common-code DF cutoff (business-logic signal)., Map strings to ids; unseen strings get fresh ids in the request-local overlay…, engine(), fixture, _big_filler() (+6 more)

### Community 34 - "mfa_test.go"
Cohesion: 0.18
Nodes (17): authFixture, newFakeTOTPRepo(), TestMFAVerify_CorrectTOTP_ReturnsTokenPair(), TestMFAVerify_FiveWrongCodes_LocksAccount(), TestMFAVerify_GarbageOrExpiredToken_Rejected(), TestMFAVerify_RecoveryCode_SingleUse(), TestMFAVerify_TokenConsumedAfterSuccess(), TestMFAVerify_TOTPReplay_Rejected() (+9 more)

### Community 35 - "TranslationError"
Cohesion: 0.14
Nodes (13): vi->en machine translation — the PRIMARY path for Vietnamese queries. Per…, Raised on ANY translation failure (load, inference, timeout). router.py catches…, Lazy-loading wrapper around the opus-mt-vi-en translation pipeline. The model…, TranslationError, Translator, test_vietnamese_query_falls_back_to_sbert_when_mt_fails(), failing_translate(), Unit tests for Translator (muc 6 step 4). The real opus-mt-vi-en model is… (+5 more)

### Community 36 - "pgRBACRepository"
Cohesion: 0.13
Nodes (7): AccountRole, Function, Module, pgRBACRepository, Permission, Role, strPtr()

### Community 37 - "Profile"
Cohesion: 0.16
Nodes (4): pgProfileRepository, fakeProfileRepo, Profile, pgx.Row

### Community 38 - "AccountWallet"
Cohesion: 0.14
Nodes (6): pgWalletRepository, fakeWalletRepo, AccountWallet, pgx.Row, scanWallet(), newFakeWalletRepo()

### Community 39 - "test_detection_consumer.py"
Cohesion: 0.24
Nodes (16): handle_asset_uploaded(), Process one asset.uploaded event into a detection.completed payload. Never…, FileResult, Best corpus match for one source file inside the uploaded bundle., ScanResult, clean_scan(), FakeEngine, fetch_ok() (+8 more)

### Community 40 - "engine.py"
Cohesion: 0.13
Nodes (15): _bootstrap(), DetectionEngine, get_engine(), _rank(), Bridge between ai-service and the Module 3 engine (module3_code/). Module 3 is…, Shared engine for the router and the consumer. Raises if the index is missing…, QueryEngine + zip scanning, packaged for the consumer and the router., check() (+7 more)

### Community 41 - "RBACUsecase"
Cohesion: 0.14
Nodes (11): MeHandler, PermissionDecision, fiber.Handler, fiber.Router, NewMeHandler(), AccountRepository, NewAccountRepository(), RBACRepository (+3 more)

### Community 42 - "AuthUsecase"
Cohesion: 0.20
Nodes (8): RegisterInput, denylistKey(), AuthUsecase, hashCode(), metadataJSON(), otpAttemptsKey(), otpKey(), resetKey()

### Community 43 - "test_sbert_fallback.py"
Cohesion: 0.15
Nodes (16): create_profile_text(), BM25 retrieval index over freelancer profiles — the CORE of AI matching. Why…, Concatenate profile fields into one retrieval document. Skills and title go…, SBERT multilingual + FAISS index — FALLBACK ONLY, not the retrieval core. USE…, _fake_encode(), index(), _profiles(), fixture (+8 more)

### Community 44 - "MatchingReRanker"
Cohesion: 0.15
Nodes (15): _clamp01(), MatchingReRanker, Re-ranking layer: skill Jaccard + rating + completion on top of retrieval.…, Human-readable reason the client can display next to each match., Profiles come from heterogeneous sources; rating may be '' or a string., Score each retrieval candidate and return the top-``top_k`` by final_score.…, _to_float(), Unit tests for MatchingReRanker (muc 6 step 6) — final_score computed by hand. (+7 more)

### Community 45 - "score.py"
Cohesion: 0.18
Nodes (17): ast_similarity(), Stage 2: AST structural similarity via tree-sitter (spec §2). Compares the…, -> structural ratio in [0,1], or None when the AST tier is unavailable., structure_sequence(), fuse(), PairScore, Score fusion + tier logic (spec §2, §9). tier 3 = AST + token + winnow (grammar…, score_pair() (+9 more)

### Community 46 - "module3_code/src/__init__.py"
Cohesion: 0.14
Nodes (10): FingerprintLSH, _minhash(), Path, Stage 1 retrieval: hybrid MinHash-LSH + inverted fingerprint index (spec §5).…, add(doc_id, fingerprints) / query(fingerprints) -> ranked candidates., -> [(doc_id, retrieval_score)] sorted desc, at most top_k. retrieval_score =…, fixture, Stage-1 recall gate (spec §9): recall@TOP_K >= 0.95 on known TRAIN positives.… (+2 more)

### Community 47 - "upload_usecase_test.go"
Cohesion: 0.21
Nodes (15): newFakeAssetRepo(), newUploadFixture(), TestUpload_InvalidZip_NoSideEffects(), TestUpload_MissingOwner_Fails(), TestUpload_NewAsset_CreatesPendingAndPublishes(), TestUpload_OtherOwnerDuplicate_ReturnsEvidence(), TestUpload_PublishFails_SurfacesError(), TestUpload_SameOwnerReupload_IsIdempotentAndRepublishes() (+7 more)

### Community 48 - "AuditLog"
Cohesion: 0.17
Nodes (9): sync.WaitGroup, fakeAuditRepo, slowAuditRepo, AuditLog, AuditWriter, NewAuditWriter(), TestAuditWriter_DropsWhenBufferFull(), TestAuditWriter_EnqueueAndDrain() (+1 more)

### Community 49 - "HashPassword"
Cohesion: 0.17
Nodes (17): acquireHashSlot(), DummyVerify(), HashPassword(), TestCommonPasswordList_Loaded(), TestDummyVerify_DoesNotPanic(), TestHashPassword_RoundTrip(), TestHashPassword_SaltsDiffer(), TestValidatePassword_CommonPassword_Rejected() (+9 more)

### Community 50 - "benchmark.py"
Cohesion: 0.19
Nodes (18): aggregate(), latency_stats(), load_dataset(), main(), per_query_metrics(), ndarray, query_text(), Scientific benchmark: BM25 core vs SBERT-ANN fallback vs Hybrid — real data.… (+10 more)

### Community 51 - "test_buttons.py"
Cohesion: 0.16
Nodes (17): fixture, U2c (v3 §3): 4 nút bấm — không bấm vẫn ra giá; lời khai bị chặn biên; điều…, v3 §6: user không bấm gì vẫn phải ra giá được — mọi nút do AI prefill., Nút lời khai (§6B.3): dịch P50 bên trong [P25,P75], KHÔNG đổi biên khoảng giá., Nút điều khoản bán: đổi món hàng → nhân CẢ khoảng giá theo hệ số config., User sửa prefill = label correction miễn phí → append corrections.jsonl., Phán quyết GATE E2: serve median_subcategory — request có subcategory hợp lệ →…, _req() (+9 more)

### Community 52 - "aggregate"
Cohesion: 0.30
Nodes (16): aggregate(), ProjectMatch, rank(), Project-level aggregation (ADR-002 §2.2b / LARGE_SCALE §1.3). Per-file scores…, Group per-file results into per-project matches, strongest first. files :…, F, level_of(), project_of() (+8 more)

### Community 53 - "Register"
Cohesion: 0.14
Nodes (13): fiber.App, Register(), Auth(), fiber.Handler, fiber.App, Register(), envOr(), forward() (+5 more)

### Community 54 - "newReviewFixture"
Cohesion: 0.27
Nodes (14): reviewFixture, newFakeReviewRepo(), newReviewFixture(), TestCreateReview_AfterDeadline_Gone(), TestCreateReview_BadRating_Rejected(), TestCreateReview_NoEligibility_Forbidden(), TestCreateReview_ThirdParty_Forbidden(), TestCreateReview_Twice_Conflict() (+6 more)

### Community 55 - "src/config.py"
Cohesion: 0.19
Nodes (15): boilerplate_cutoff(), fusion_weights(), Central configuration for Module 3 (source code similarity). All tunable…, DF cutoff tuned on validation (reports/eval_tier1.json), default 10., Tuned-on-validation fusion weights from reports/eval_tier1.json, else INIT.…, similarity_level(), evaluate_test(), _flag() (+7 more)

### Community 56 - "test_accuracy_cases.py"
Cohesion: 0.16
Nodes (13): decision_threshold(), Tuned-on-validation threshold from reports/eval_tier1.json, else INIT., _clean_filler(), engine(), _indexed_text(), java_doc(), fixture, parametrize (+5 more)

### Community 57 - "asset-service/internal/handler/response.go"
Cohesion: 0.24
Nodes (14): fiber.Ctx, ownerID(), Accepted(), Fail(), FailWithDetails(), ErrorBlock, fiber.Ctx, Envelope (+6 more)

### Community 58 - "AuthUsecase"
Cohesion: 0.20
Nodes (7): github.com/pquerna/otp/totp.ValidateOpts, generateRecoveryCodes(), AuthUsecase, isSixDigits(), mfaAttemptsKey(), mfaTokenKey(), totpValidateOpts()

### Community 59 - "sync.Mutex"
Cohesion: 0.13
Nodes (5): sync.Mutex, pgPortfolioRepository, fakePortfolioRepo, fakePrivateStore, PortfolioItem

### Community 60 - "mapAuthError"
Cohesion: 0.31
Nodes (7): mapAuthError(), sessionMeta(), fiber.Ctx, AuthHandler, fiber.Ctx, AuthHandler, AccountIDFromContext()

### Community 61 - "matching/router.py"
Cohesion: 0.28
Nodes (14): match(), matching_health(), get, post, Matching API — routing flow per AI_MATCHING_MODULE.md muc 5.6. Query EN -> BM25…, register_freelancer(), FreelancerProfile, MatchedFreelancer (+6 more)

### Community 62 - "SBERTFallbackIndex"
Cohesion: 0.17
Nodes (6): ndarray, Both FlatIP and HNSW support incremental add natively (unlike rank_bm25). Note:…, Query in ANY language (multilingual model) -> top-k with ``sbert_score``., FAISS index (exact or HNSW-ANN) over multilingual SBERT embeddings.…, flat" (exact), "hnsw" (ANN), or "none" if not built yet., SBERTFallbackIndex

### Community 63 - "decide"
Cohesion: 0.21
Nodes (14): decide(), Decision router — bảng chính sách ADR-002 §2.2a (nguồn: LARGE_SCALE §1.1–1.2).…, Verdict for the strongest project match (None level = no match)., parametrize, Bảng chính sách ADR-002 §2.2a — đủ 6 nhánh + biên., test_background_noise_passes(), test_exact_other_owner_is_reject(), test_exact_same_owner_is_self_duplicate() (+6 more)

### Community 64 - "Registry"
Cohesion: 0.23
Nodes (10): AssetID(), RegisterParams, Registry, New(), github.com/ethereum/go-ethereum/accounts/abi.ABI, github.com/ethereum/go-ethereum/accounts/abi/bind.BoundContract, github.com/ethereum/go-ethereum/common.Address, github.com/ethereum/go-ethereum/core/types.Receipt (+2 more)

### Community 65 - "AuthUsecase"
Cohesion: 0.20
Nodes (4): github.com/spruceid/siwe-go.Message, net/url.URL, AuthUsecase, linkResources()

### Community 66 - "time.Duration"
Cohesion: 0.21
Nodes (9): time.Duration, CodeStore, getEnv(), getEnvDuration(), getEnvFloat(), getEnvInt(), getEnvInt64s(), Config (+1 more)

### Community 67 - "Fail"
Cohesion: 0.25
Nodes (7): RBACHandler, fiber.Ctx, fiber.Ctx, fiber.Router, mapRBACError(), NewRBACHandler(), Fail()

### Community 68 - "newPortfolioFixture"
Cohesion: 0.23
Nodes (14): portfolioFixture, newPortfolioFixture(), nftEvent(), TestHandleAssetListedThenDelisted(), TestHandleNFTTransferred_BetweenOwnWallets_KeepsRow(), TestHandleNFTTransferred_Out_RemovesRow(), TestHandleNFTTransferred_Twice_OneRow(), TestHandleNFTTransferred_UnlinkedWallets_Noop() (+6 more)

### Community 69 - "main"
Cohesion: 0.18
Nodes (10): getEnv(), getEnvInt(), getEnvInt64(), Config, Load(), New(), NewNoop(), NewPinata() (+2 more)

### Community 70 - "Asset"
Cohesion: 0.20
Nodes (4): Asset, pgx.Row, strPtr(), pgAssetRepository

### Community 71 - "Publisher"
Cohesion: 0.26
Nodes (6): rabbitPublisher, NewRabbitPublisher(), Publisher, github.com/rabbitmq/amqp091-go.Channel, github.com/rabbitmq/amqp091-go.Connection, NewPublisher()

### Community 72 - "statusFixture"
Cohesion: 0.21
Nodes (11): NewStatusUsecase(), StatusForVerdict(), statusFixture(), TestApplyDetection_HoldVerdict_UpdatesStatusAndKeepsReport(), TestApplyDetection_RejectsUnknownVerdictAndBadPayload(), TestApplyDetection_UnknownAsset_Errors(), TestApplyRegistry_SuccessAndFailure(), TestStatusForVerdict_MapsFullPolicyTable() (+3 more)

### Community 73 - "fakeSkillRepo"
Cohesion: 0.21
Nodes (4): pgSkillRepository, fakeSkillRepo, ProfileSkill, Skill

### Community 74 - ".withOAuth"
Cohesion: 0.25
Nodes (12): authFixture, newFakeOAuthProvider(), newFakeOAuthRepo(), TestOAuthCallback_BadCode_ExchangeFails(), TestOAuthCallback_BannedAccount_Rejected(), TestOAuthCallback_KnownSub_LogsIntoSameAccount(), TestOAuthCallback_MissingEmail_Refused(), TestOAuthCallback_NewVerifiedEmail_CreatesActiveAccount() (+4 more)

### Community 75 - "NewAuthHandler"
Cohesion: 0.20
Nodes (12): NewAuthHandler(), dump(), fiber.Ctx, loadSpecRoutes(), registeredRoutes(), stub(), TestOpenAPIContract_RoutesMatchSpec(), fiber.Ctx (+4 more)

### Community 76 - "test_coldstart.py"
Cohesion: 0.22
Nodes (12): client(), _post(), fixture, needs_model, parametrize, TestClient, Test cold-start (§5, §8): thiếu feature lịch sử → fallback + confidence='low' +…, Request tối thiểu (chỉ asset_type — seller mới tinh, catalog trống). (+4 more)

### Community 77 - "consumer.py"
Cohesion: 0.15
Nodes (9): fetch_bundle(), RabbitMQ consumer: asset.uploaded → detect → detection.completed.…, Download the uploaded bundle. cid is preferred; content_hash allows a local…, Owner lookup for matched projects. Dataset corpus docs have no platform owner →…, _unknown_owner(), project_of(), Project key of a corpus doc. Platform assets are indexed as…, test_fetch_bundle_requires_cid_for_ipfs_template() (+1 more)

### Community 78 - "UploadUsecase"
Cohesion: 0.24
Nodes (8): Client, Publisher, UploadUsecase, NewUploadUsecase(), assetUploadedEvent, UploadInput, UploadOutput, ZipLimits

### Community 79 - "Tx"
Cohesion: 0.19
Nodes (9): github.com/jackc/pgx/v5/pgxpool.Pool, pgTx, PortfolioDeps, New(), Tx, NewTx(), WalletRepository, NewWalletRepository() (+1 more)

### Community 80 - "RouteLimit"
Cohesion: 0.15
Nodes (9): RouteLimit, fiber.Handler, fiber.Router, fiber.Handler, fiber.Router, fiber.Handler, fiber.Router, fiber.Handler (+1 more)

### Community 81 - "main"
Cohesion: 0.26
Nodes (10): redis.Client, RateLimiter, ReviewDeps, New(), NewCodeStore(), NewRateLimiter(), ReviewRepository, NewReviewRepository() (+2 more)

### Community 82 - "detect_language"
Cohesion: 0.26
Nodes (10): detect_language(), Language routing for the AI matching pipeline. Why this exists (see…, Return ``"vi"`` if the text carries Vietnamese diacritics, else ``"en"``.…, Unit tests for language_router.detect_language (muc 6 step 2)., Real EN titles pulled from merged_clean.csv must all route to BM25 ("en")., test_empty_and_whitespace_default_to_en(), test_mixed_language_with_vietnamese_diacritic_is_vi(), test_pure_english_sentence_is_en() (+2 more)

### Community 83 - "pricing/tests/test_api.py"
Cohesion: 0.21
Nodes (11): client(), fixture, needs_model, parametrize, TestClient, Test API (§5): schema response đúng §2; p25≤p50≤p75; giá > 0; input sai → 422., §11: cấm confidence='high' khi đang ở tầng bootstrap/rule_based., test_bootstrap_khong_bao_gio_high_confidence() (+3 more)

### Community 84 - "InspectZip"
Cohesion: 0.36
Nodes (10): InspectZip(), makeZip(), TestInspectZip_DifferentContent_DifferentHash(), TestInspectZip_EmptyArchive_Fails(), TestInspectZip_MemberTooBig_Fails(), TestInspectZip_NotAZip_Fails(), TestInspectZip_PathTraversal_Fails(), TestInspectZip_SameContentDifferentMetadata_SameHash() (+2 more)

### Community 85 - "Wallet"
Cohesion: 0.21
Nodes (7): chainAdapter, Wallet, New(), main(), crypto/ecdsa.PrivateKey, github.com/ethereum/go-ethereum/accounts/abi/bind.TransactOpts, math/big.Int

### Community 86 - "ProcessAvatar"
Cohesion: 0.27
Nodes (10): image.Rectangle, centerSquare(), ProcessAvatar(), ProcessDocument(), pngBytes(), TestProcessAvatar_DimensionBomb_Rejected(), TestProcessAvatar_ExeRenamedToPNG_Rejected(), TestProcessAvatar_JPEGInput_Accepted() (+2 more)

### Community 87 - "test_no_actual_effort_leak.py"
Cohesion: 0.22
Nodes (10): _fit_effort(), v3.1 §C.3 — nhãn effort THẬT (hours/duration/total_paid) không bao giờ là…, §C.3: tên nhãn THÔ không được là feature — chỉ dạng predicted_effort_* được…, Pipeline model giá (mọi biến thể v2/v3) không chứa cột nhãn effort thật., Request serve (thiếu cột) phải ra ĐÚNG số cột như lúc train — không hơn không…, Record mới KHÔNG có nhãn — predict vẫn ra giá trị (từ model), và predict không…, test_forbidden_labels_not_in_effort_feature_names(), test_forbidden_labels_not_in_price_pipeline() (+2 more)

### Community 88 - "module3_code/tests/test_api.py"
Cohesion: 0.18
Nodes (3): client(), fixture, API contract tests (spec Phase C, §13).

### Community 89 - "newRegistrar"
Cohesion: 0.47
Nodes (10): newRegistrar(), result(), TestHandle_ExhaustedRetries_ConfirmationCarriesError(), TestHandle_MalformedContentHash_Errors(), TestHandle_NonRegistrableVerdicts_Skip(), TestHandle_OwnerWallet_OverridesCustodial(), TestHandle_Pass_RegistersAndConfirms(), TestHandle_RegisterFlagged_AlsoRegisters() (+2 more)

### Community 90 - "AuthDeps"
Cohesion: 0.18
Nodes (8): AEAD, crypto/cipher.AEAD, AuditSink, AuthDeps, CodeStore, Provider, CodeStore, NewAuthUsecase()

### Community 91 - "twofa_demo/main.go"
Cohesion: 0.45
Nodes (10): result, doRaw(), fetchEmailOTP(), genCode(), main(), must(), post(), post2() (+2 more)

### Community 92 - "SessionMeta"
Cohesion: 0.35
Nodes (4): GenerateRefreshToken(), AuthOutput, SessionMeta, AuthUsecase

### Community 93 - "MedianSubcategoryBaseline"
Cohesion: 0.27
Nodes (5): MedianSubcategoryBaseline, DataFrame, ndarray, U3 (v3): baseline mạnh hơn — median price_vnd theo (source, category,…, Khoảng giá empirical theo nhóm subcategory (phục vụ serve range + coverage E2).

### Community 94 - "RequirePermission"
Cohesion: 0.38
Nodes (9): RequirePermissionOptions, ResourceOwnerExtractor, badRequest(), emitAudit(), forbidden(), fiber.Ctx, fiber.Handler, RequirePermission() (+1 more)

### Community 95 - "newTestAEAD"
Cohesion: 0.33
Nodes (8): GenerateAEADKey(), NewAEAD(), newTestAEAD(), TestAEAD_NoncesAreUnique(), TestAEAD_RoundTrip(), TestAEAD_TamperedCiphertext_Fails(), TestAEAD_WrongKey_Fails(), TestNewAEAD_RejectsBadKeys()

### Community 96 - "user-service/internal/handler/response.go"
Cohesion: 0.29
Nodes (9): Accepted(), Created(), ErrorBlock, fiber.Ctx, Envelope, ErrorBlock, MetaBlock, MetaBlock (+1 more)

### Community 97 - "test_matching_api.py"
Cohesion: 0.28
Nodes (6): client(), fixture, Integration tests for the matching API (muc 6 step 8) — all 3 routing branches.…, _target_profile(), test_english_query_uses_bm25_branch(), test_vietnamese_query_translated_then_bm25()

### Community 98 - "module3_code/tests/test_no_leakage.py"
Cohesion: 0.25
Nodes (5): file_ids(), fixture, Split hygiene (spec §6.2): no file shared between splits, all groups present., split_pairs(), test_no_file_overlap_between_splits()

### Community 99 - "build_index.py"
Cohesion: 0.31
Nodes (8): load_profiles(), main(), _parse_skills(), Path, Build the BM25 index offline and persist it for the matching service. Usage…, Accept a JSON list ('["python", "react"]') or a comma-separated string., Normalize one CSV row into the profile dict the index expects., _row_to_profile()

### Community 100 - "Consumer"
Cohesion: 0.36
Nodes (4): Consumer, Handler, github.com/rabbitmq/amqp091-go.Delivery, NewConsumer()

### Community 101 - "Worker"
Cohesion: 0.36
Nodes (5): Worker, Publisher, NewWorker(), OutboxRepository, NewOutboxRepository()

### Community 102 - "ProfileRepository"
Cohesion: 0.28
Nodes (7): AdminReviewedEvent, KYCDeps, SubmitInput, ProfileRepository, isFKViolation(), NewProfileRepository(), NewKYCUsecase()

### Community 103 - "wallet_demo/main.go"
Cohesion: 0.56
Nodes (8): do(), main(), must(), post(), post2(), postExpectError(), sign(), result

### Community 104 - "AssetRepository"
Cohesion: 0.36
Nodes (5): fiber.App, NewAssetHandler(), AssetRepository, NewAssetRepository(), AssetHandler

### Community 106 - "Registrar"
Cohesion: 0.54
Nodes (5): Registrar, New(), Chain, Confirmation, DetectionResult

### Community 107 - ".logoutAll"
Cohesion: 0.43
Nodes (6): fiber.Ctx, JTIFromContext(), PermissionsFromContext(), RolesFromContext(), TokenExpiryFromContext(), UsernameFromContext()

### Community 108 - "JWT"
Cohesion: 0.43
Nodes (7): DenylistChecker, TokenParser, extractBearer(), fiber.Ctx, fiber.Handler, JWT(), unauthorized()

### Community 109 - "OAuthIdentity"
Cohesion: 0.36
Nodes (3): pgOAuthRepository, fakeOAuthRepo, OAuthIdentity

### Community 110 - "Disk"
Cohesion: 0.29
Nodes (3): Disk, Private, NewDisk()

### Community 111 - "auth_load.js"
Cohesion: 0.32
Nodes (7): doLogin(), jsonHeaders, login(), options, RATE, refresh(), USERS

### Community 112 - "real_profiles"
Cohesion: 0.33
Nodes (6): _parse_skills(), fixture, Shared test fixtures for the matching module. Tests are grounded in REAL data…, merged_clean.csv stores skills as a JSON-encoded list string; be defensive., First ``_SAMPLE_SIZE`` rows of merged_clean.csv as freelancer-like profiles.…, real_profiles()

### Community 113 - "main.py"
Cohesion: 0.38
Nodes (6): Consume asset.uploaded and publish detection.completed. Engine load (index…, run_consumer(), health(), lifespan(), FastAPI, get

### Community 114 - "user-service/internal/email/sender.go"
Cohesion: 0.33
Nodes (4): NoopSender, SMTPSender, Sender, NewSMTPSender()

### Community 116 - "download.py"
Cohesion: 0.47
Nodes (5): check_local(), fetch(), main(), Tải dataset Kaggle (§3.1) hoặc kiểm tra data local đã đủ chưa. Data đã được…, In trạng thái từng nguồn; True nếu đủ cả 5.

### Community 117 - "test_ui"
Cohesion: 0.50
Nodes (4): get, Trang test thủ công (cùng origin → không cần CORS): upload code → detection…, test_ui(), FileResponse

### Community 120 - "Load"
Cohesion: 0.83
Nodes (3): getEnv(), Config, Load()

### Community 122 - "wallet_handler.go"
Cohesion: 0.50
Nodes (3): walletLinkRequest, walletNonceRequest, walletVerifyRequest

### Community 123 - "auth_demo.sh"
Cohesion: 0.83
Nodes (3): fail(), say(), auth_demo.sh script

## Knowledge Gaps
- **38 isolated node(s):** `jsonHeaders`, `options`, `RATE`, `USERS`, `rabbitPublisher` (+33 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 516 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **15 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `test_page()` connect `app.py` to `test_ui`?**
  _High betweenness centrality (0.044) - this node is a cross-community bridge._
- **Why does `test_ui()` connect `test_ui` to `service.py`?**
  _High betweenness centrality (0.042) - this node is a cross-community bridge._
- **Why does `DetectionEngine` connect `engine.py` to `normalize`, `QueryEngine`, `consumer.py`, `test_detection_consumer.py`?**
  _High betweenness centrality (0.035) - this node is a cross-community bridge._
- **Are the 83 inferred relationships involving `newAuthFixture()` (e.g. with `TestEmitEvent_NilAndFailingOutbox_NeverPanics()` and `TestEnqueueAudit_NilSinkAndDetail()`) actually correct?**
  _`newAuthFixture()` has 83 INFERRED edges - model-reasoned connections that need verification._
- **What connects `jsonHeaders`, `options`, `RATE` to the rest of the system?**
  _38 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `github.com/google/uuid.UUID` be split into smaller, more focused modules?**
  _Cohesion score 0.0636523266022827 - nodes in this community are weakly interconnected._
- **Should `app.py` be split into smaller, more focused modules?**
  _Cohesion score 0.060655737704918035 - nodes in this community are weakly interconnected._