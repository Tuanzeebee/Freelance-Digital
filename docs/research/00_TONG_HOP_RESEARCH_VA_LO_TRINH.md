# PROVA — TỔNG HỢP RESEARCH & LỘ TRÌNH TIẾP THEO

> **Mục đích:** Một file duy nhất để nắm nhanh dự án: tài liệu nào đang có hiệu lực, quyết định nào đã chốt, chỗ nào mâu thuẫn, code/frontend thực sự đang ở đâu, và bước tiếp theo là gì.
> **Nguồn:** 11 file trong `docs/research/` + đối chiếu code `services/`, `contracts/`, `apps/web/` ngày **27/09/2026**.
> **Cách dùng:** Đọc mục 1–4 để nắm bối cảnh; mục 6–7 để biết làm gì tiếp. Chi tiết luôn nằm ở file gốc (có link) — file này không chép lại.

---

## 1. Prova trong 5 dòng

1. **Vấn đề:** Hàng số (source code, template…) **không có "sự kiện giao hàng"** — trả tiền là file đã chuyển đi, không thu hồi được. Người mua không kiểm tra được trước khi trả; escrow truyền thống chỉ chuyển tranh chấp về chất lượng (chủ quan) ra sau giao dịch.
2. **USP:** Chống scam bằng **kiểm định trước khi đăng bán** (trùng lặp có loại boilerplate + build/render tất định + safety scan) và **neo bằng chứng lên blockchain** — không phải phí thấp (phí thấp chỉ là điều kiện gia nhập, mục tiêu take rate < 10%).
3. **Phân khúc đầu:** Source code / component / template web, người dùng là developer/freelancer Việt Nam.
4. **Đóng góp luận văn:** *Verification–Escrow Substitution* — kiểm định ex-ante đủ mạnh (recall `r > r*`) cho phép rút ngắn escrow về ~0, thoát khỏi vùng pháp lý "giữ tiền khách hàng". Trục kỹ thuật sâu: **M11 Similarity boilerplate-aware + M13 Functional Verify**.
5. **Nguyên tắc AI:** Chỉ ~6/35 module thật sự cần AI. Verdict **tất định** (build fail, hash trùng) mới được tự động xử lý; verdict **xác suất** (similarity 0.87) luôn qua moderator/dispute.

---

## 2. Bản đồ tài liệu

Thứ tự ưu tiên khi mâu thuẫn: **Ke_hoach_M19_M20_M21 > scope-decision > CORE_5_MAT_HANG > AI_Module_Analysis > Kien_truc > các file còn lại**.

| File | Nội dung 1 dòng | Ngày | Trạng thái |
|---|---|---|---|
| [Ke_hoach_thuc_thi_M19_M20_M21_Dual_Rail_Checkout.md](Ke_hoach_thuc_thi_M19_M20_M21_Dual_Rail_Checkout.md) | Đặc tả thực thi Order + QR (VietQR) + ví Fuji self-custody; schema, API, event, test matrix, phase A→E | 16/09 | ✅ **Hiệu lực — nguồn thực thi cho thanh toán** |
| [scope-decision.md](scope-decision.md) | NÊN LÀM / KHÔNG LÀM cho luận văn, 4 lý do loại (pháp lý, dữ liệu, lệch trọng tâm, mâu thuẫn) | 17/09 | ✅ Hiệu lực — scope |
| [CORE_5_MAT_HANG.md](CORE_5_MAT_HANG.md) | Spec 5 mặt hàng (code, template, mobile, workflow n8n, 3D) chạy trên 4 tầng năng lực; interface `Verifier`, Sandbox Runner, phase 0→5 | 27/09 | ⚠️ Mới nhất, **mâu thuẫn scope** (xem §4) |
| [Prova_AI_Module_Analysis.md](Prova_AI_Module_Analysis.md) | Phân tích 8 module AI: AI vs non-AI, evidence, FP/FN, tier, reality check repo | 20/09 | ✅ Hiệu lực — kỹ thuật AI |
| [verification-escrow-substitution-draft.md](verification-escrow-substitution-draft.md) | Bản nháp paper: mô hình `R(r,d)`, iso-risk frontier, Study A (failure taxonomy build) + Study B (corpus homogeneity) | 07/09 | ✅ Khung luận văn, **chưa có số đo** (`[TBM]`) |
| [Prova_Anh_xa_Mat_hang_Bai_toan_AI.md](Prova_Anh_xa_Mat_hang_Bai_toan_AI.md) | Ánh xạ mặt hàng → bài toán; 6 kỹ thuật chống boilerplate; kiến trúc tầng 0–3 | 17/09 | 📚 Nền tảng lý luận |
| [Prova_Bao_cao_tong_hop.md](Prova_Bao_cao_tong_hop.md) | Thị trường, 10 nhóm scam, RQ/H, 11 module AI đề xuất, roadmap 3 giai đoạn | 17/09 | 📚 Nền tảng — một số số liệu cũ |
| [FDASmart_Bao_cao_tong_hop.md](FDASmart_Bao_cao_tong_hop.md) | — | 20/09 | 🗑️ **Trùng byte-for-byte** với file trên → có thể xóa |
| [Kien_truc_He_thong_Feature_Module.md](Kien_truc_He_thong_Feature_Module.md) | 64 feature, 35 module, AI/data/chi phí theo module, 4 vòng phạm vi | 07/09 | 📚 Kiến trúc **đích**, không phải scope; có chỗ sai (§4) |
| [Luu_tru_ky_thuat_va_danh_gia_chi_phi_QR_Topup.md](Luu_tru_ky_thuat_va_danh_gia_chi_phi_QR_Topup.md) | So sánh 5 cổng VN, mô phỏng phí, thiết kế topup + balance | 07/09 | ⛔ Thiết kế đã bị thay thế; **chỉ còn giá trị ở bảng phí/API cổng** |
| [Giải pháp tích hợp nạp tiền qua mã QR (VietQR, MoMo, ZaloPay, VNPay).md](<Giải pháp tích hợp nạp tiền qua mã QR (VietQR, MoMo, ZaloPay, VNPay).md>) | Ý tưởng nạp tiền vào ví lưu ký qua QR | 07/09 | ⛔ Lỗi thời (ví lưu ký đã bị loại) |

Tài liệu liên quan ngoài thư mục: [PROVA_TONG_QUAN_DE_BAO_VE.md](../PROVA_TONG_QUAN_DE_BAO_VE.md) (bản trình bày dễ hiểu), [docs/decisions/](../decisions/) (ADR 001, 002…).

---

## 3. Các quyết định đã chốt

| # | Quyết định | Nguồn |
|---|---|---|
| D1 | **Thanh toán gắn đơn (order-bound)**: 1 QR / 1 order, có hạn. **Không** số dư VND tồn lâu, không nạp/rút, không `PLATFORM_COIN`, không quy đổi VND/USD/USDT | scope-decision, Ke_hoach §2 |
| D2 | **Dual-rail**: `FIAT_QR` (VietQR, không cần ví) **hoặc** `ONCHAIN_WALLET` (MetaMask/EVM injected, AVAX native trên **Fuji**). Một order đúng 1 rail, không mixed, không tự fallback. **Cập nhật 16/10/2026 ([ADR-011](../decisions/011-payment-vietqr-primary-crypto-demo.md)):** chỉ `FIAT_QR` nhận tiền thật; `ONCHAIN_WALLET` chỉ là demo trên Fuji | Ke_hoach §2.1 |
| D3 | **Không custody**: backend không giữ private key/seed, không tạo ví lưu ký, không ký hộ user. Mainnet/crypto giá trị thật = cổng pháp lý riêng | Ke_hoach §2.1, §14 |
| D4 | Giá do server snapshot (`price_vnd`, `price_avax_wei`), client không gửi amount. Tx hash từ client chỉ là gợi ý — backend verify receipt | Ke_hoach §5, §9 |
| D5 | Chỉ thêm **1 service mới** `payment-service` (port **8086**); chain verify nằm trong `blockchain-service`. Event qua exchange `fdasmart.events` + transactional outbox | Ke_hoach §5, §10 |
| D6 | **Verdict tất định** (Tầng 0) mới được auto-reject/auto-slash; verdict xác suất → `MANUAL_REVIEW` (M17). Sandbox timeout ≠ reject | CORE_5 §5, Kien_truc F48 |
| D7 | AI 100% off-chain; on-chain chỉ `hash(verdict)` + CID. **Optimistic oracle**, không zkML | Bao_cao §7.4 |
| D8 | Engine similarity chỉ trả `is_suspect`, **không bao giờ** `is_violation`. Metric chính: **FPR trên hard-negative** | AI_Module_Analysis §5 |
| D9 | Pricing serving = **median theo subcategory**; XGBoost chỉ quay lại khi ≥300 giao dịch/asset type và thắng gate định trước | AI_Module_Analysis §0, §18 |
| D10 | Không làm (thesis): M15 Market Fraud, M16 Review Authenticity, M09 Preview Sandbox, F38 Gasless, F49 Kleros, M02 đầy đủ, M03 ML, M28–M35 | scope-decision Phần 2 |

---

## 4. Mâu thuẫn & điểm lỗi thời cần xử lý

| # | Mâu thuẫn | Đề xuất |
|---|---|---|
| C1 | **Scope mặt hàng**: `CORE_5_MAT_HANG` (mới nhất) muốn làm sâu 5 mặt hàng gồm workflow n8n và 3D; `scope-decision` giới hạn source code/template, `AI_Module_Analysis` xếp workflow/3D là Tier 3 | **Cần bạn chốt (B0).** Đề xuất theo chính CORE_5 §7: làm **① code → ② template → ④ workflow** (rẻ, đủ đa dạng, ④ là điểm học thuật mới), **③ mobile, ⑤ 3D để sau** (Docker image nặng). Cập nhật `scope-decision.md` sau khi chốt |
| C2 | `Kien_truc` bảng Phần 7 ghi F39/F40 escrow & stake "✅ Đã có" | **Sai** — `AssetRegistry.sol` chỉ có registry/ownership/dispute status, không escrow/stake/slash |
| C3 | `Luu_tru_QR_Topup` thiết kế `topup_requests` + `user_balances`, port 8085, reference `TOPUP uuid[:8]`, auto-fallback VietQR→MoMo | Đã bị Ke_hoach §4 bác bỏ; không dùng làm spec |
| C4 | `Bao_cao_tong_hop` ghi matching BM25 0.210 vs SBERT 0.127 NDCG@10 | Benchmark mới: BM25 **0.201** vs SBERT-ANN **0.249** (20K profile/150 query). Dùng số mới, ghi rõ setup |
| C5 | `Kien_truc` Phần 0 nói "Gợi ý giá XGBoost đã có" | Serving thật là median baseline (D9) |
| C6 | `scope-decision` phần (D): `feature-list__2_.jsx` còn escrow/stake bằng MATIC | File này không có trong git hiện tại; frontend [StakeOverviewView.tsx](../../apps/web/app/components/wallet/StakeOverviewView.tsx), [EscrowView.tsx](../../apps/web/app/components/workspace/EscrowView.tsx) cần rà lại đơn vị tiền khi nối API |
| C7 | Tên cũ **FDASmart** còn trong exchange `fdasmart.events`, image `fdasmart/*`, tiêu đề CORE_5 | Giữ tên kỹ thuật (đổi exchange là breaking change); chỉ đổi text hiển thị |
| C8 | **Định vị**: `PROVA_TONG_QUAN_DE_BAO_VE.md` + frontend có cả luồng job/freelance (post job, apply, milestone, AI matching), research tập trung **asset marketplace** | Chốt 1 câu định vị. Đề xuất: *asset marketplace là lõi nghiên cứu; job/matching là tính năng phụ đã có (Module 1 matching)* |
| C9 | CORE_5 §7 và scope-decision đều nói "Corpus-Frequency service tách riêng" là giả định chưa có trong spec 35 module | Hỏi giảng viên; đề xuất nhúng vào M11 trước (ít service hơn), tách khi có primitive thứ 2 dùng |

---

## 5. Kiến trúc mục tiêu (bản gọn)

### 5.1. Bốn tầng kiểm định (CORE_5 §0)

```
TẦNG 3  Verdict & Evidence   M10 Orchestrator → M18 Evidence (SHA-256 + IPFS CID → neo on-chain)
TẦNG 2  Safety (chỉ nơi cần) Secret/malware/dependency scan; taint analysis cho workflow
TẦNG 1  Fingerprint          ① Text/AST (tree-sitter + Winnowing)  ② Raster (pHash + CLIP)  ③ Graph (WL-hash)
                             + Corpus-frequency (IDF) weighting dùng chung
TẦNG 0  Tất định (không ML)  Build / render / import / geometry runner → verdict cứng
```

Thêm mặt hàng mới = **1 file cấu hình YAML** (docker image + command + primitive), chỉ viết code mới khi có modality mới hoặc vector gian lận mới → luận điểm scalability.

### 5.2. Lifecycle

```
Upload → Validate (MIME/archive/hash) → Fingerprint → Safety → Functional verify
  → Verdict (PASS / REJECT tất định / MANUAL_REVIEW) → Evidence hash
  → REGISTERED on-chain → LISTED (price_vnd + price_avax_wei, outbox asset.listed)
  → Order (1 rail) → PAID (webhook/receipt đã verify, outbox payment.completed)
  → [F12 version mới → chạy lại pipeline]   [Dispute nhánh tất định → M26]
```

Asset state machine (AI_Module_Analysis §13.3): `UPLOADED → VALIDATING → VERIFYING → {HOLD_REVIEW | QUARANTINED | VERIFIED} → REGISTERING → REGISTERED`.
Order state machine (Ke_hoach §6): `CREATED → PENDING_PAYMENT → {PAID | EXPIRED | PAYMENT_FAILED | MANUAL_REVIEW}`; không đi ngược từ `PAID`.

### 5.3. Module NÊN LÀM / KHÔNG LÀM

| Nhóm | Module |
|---|---|
| **Tier 1 — xương sống** | M01 Auth, M04 Catalog, M05 Storage, M07 Search, M08 Taxonomy, M17 Moderation, M19 Order, M20 Pay-Fiat (+ M21 ví Fuji theo D2) |
| **Tier 2 — lõi nghiên cứu** | **M10** Orchestrator, **M11** Similarity, **M13** Functional Verify, **M18** Evidence, **M22** Escrow (state machine rút gọn), **M26** Dispute (nhánh tất định F48) |
| Nếu dư sức | F08 SBT reputation, M27 Oracle tối giản (công bố hash + 48h), F26 đối chiếu mô tả |
| KHÔNG — pháp lý | PLATFORM_COIN/balance, sàn crypto, thanh toán crypto thật |
| KHÔNG — thiếu dữ liệu | M15, M16 (chỉ mô phỏng minh họa) |
| KHÔNG — lệch trọng tâm | M09, M02 đầy đủ, M03 ML, F38, F49, M28–M35 |

⚠️ M13 build runner: scope-decision cảnh báo **6–8 tuần thực**, không phải 2 tuần — rủi ro lịch lớn nhất.

---

## 6. Hiện trạng: Tài liệu ↔ Backend ↔ Frontend

**Kết luận nhanh về frontend:** `apps/web` là SPA 1 trang, chuyển view bằng state trong [ClientLayout.tsx](../../apps/web/app/components/shared/ClientLayout.tsx). **Không có lời gọi API nào** (không `fetch`/`axios`) — mọi màn hình là mock (32 file dùng `setTimeout`). `wagmi` v2 + `viem` đã cài nhưng **chưa có `createConfig`/provider**. Frontend đi trước backend rất xa về UI, nhưng chưa nối gì.

**Kết luận nhanh về backend:** API Gateway ([proxy.go](../../services/api-gateway/internal/proxy/proxy.go)) **chỉ route sang user-service**; asset-service chưa được expose qua gateway.

| Module | Backend đã có | Frontend view | FE nối API? | Khoảng trống |
|---|---|---|:---:|---|
| M01 Auth | user-service: register, verify-email, login, refresh, logout, forgot/reset, 2FA TOTP, OAuth Google, RBAC | `auth/AuthView`, `TwoFactorAuthView`, `ForgotPasswordView`, `OnboardingPageView` | ❌ | Nối FE; `KycVerificationView` ↔ `/profiles/me/kyc` |
| Profile/Review | user-service: profile, avatar, skills, portfolio, reviews, review-eligibility | `workspace/ProfileView`, `PortfolioView`, `SkillTagsView` | ❌ | Nối FE |
| M02 Wallet/SIWE | user-service: `/auth/wallet/nonce|verify`, `/wallets` link/unlink | `wallet/MultiWalletView`, `MyWalletView` | ❌ (localStorage giả) | wagmi `createConfig` + injected connector + SIWE thật |
| M04/M05 Catalog/Upload | asset-service: `POST /upload`, `GET /:id`, IPFS adapter, detection state | `marketplace/UploadAssetView`, `AssetDetailsView`, `AssetMarketplaceView`, `AssetUpdateView`, `AssetUnlistView` | ❌ | Gateway route `/api/v1/assets/*`; thiếu list/search, `price_vnd`, `sale_status`, outbox `asset.listed` |
| M11 Similarity | ai-service `/api/v1/similarity/check` (tree-sitter + Winnowing + MinHash-LSH; F1 0.8176) + pipeline `asset.uploaded → detection.completed` (ADR-002) | `AssetDuplicateForkView` | ❌ | Corpus-frequency/boilerplate suppression, ablation, hard-negative marketplace |
| M24 Pricing | ai-service `/api/v1/pricing/suggest-price` (median baseline) | `marketplace/UploadAssetView` (ô gợi ý giá mock) | ❌ | Chờ Checkpoint A (xem memory Module 2) |
| Matching | ai-service `/api/v1/matching/match`, `/freelancer/register` | `client/ClientAIMatchingView`, `ClientAISuggest`, `freelancer/FreelancerRecommendations` | ❌ | Nối FE; benchmark asset retrieval riêng |
| Job/Freelance | **Không có service** | `client/ClientPostJobView`, `ClientManageJobs`, `freelancer/FreelancerJobListView`, `FreelancerApplyJobView` | ❌ | Phụ thuộc quyết định C8 |
| M10/M13 Verify | **Chưa có** | — | — | Toàn bộ (lõi nghiên cứu) |
| M18 Evidence | **Chưa có** (blockchain-service chỉ đăng ký AssetRegistry) | `VerifyNFTOwnershipView` | ❌ | Evidence bundle + hash + CID |
| M19/M20/M21 Order/Pay | **Chưa có** | `landing/ProductPage` (mock `setTimeout`, giá USD/AVAX cứng, tx hash giả), `TransactionSuccessView` | ❌ | Toàn bộ Ke_hoach Phase A→E |
| M22/M26 Escrow/Dispute | Contract **không có** escrow; user-service có consumer `escrow.completed` (chưa ai publish) | `workspace/EscrowView`, `admin/DisputeView`, `wallet/StakeOverviewView` | ❌ | State machine rút gọn + nhánh dispute tất định |
| M17/M32 Moderation/Admin | RBAC + KYC review nội bộ | `admin/AdminWorkspaceView`, `UserManagementView` | ❌ | Hàng đợi `MANUAL_REVIEW` |
| M30 Notification | notification-service WebSocket `/ws/:user_id`, consumer state machine | Header / Dashboard | ❌ | Nối WS vào FE |

Trạng thái module AI/Auth chi tiết: xem ADR trong [docs/decisions/](../decisions/).

---

## 7. Lộ trình đề xuất

Thứ tự theo phụ thuộc; mỗi bước dừng ở checkpoint trước khi sang bước sau.

| Bước | Việc | Checkpoint | Nguồn spec |
|---|---|---|---|
| **B0** | Chốt C1 (scope mặt hàng), C8 (định vị), C9; cập nhật `scope-decision.md`; ghi ADR vào `docs/decisions/`; xóa file trùng `FDASmart_Bao_cao_tong_hop.md` | ADR được duyệt | §4 file này |
| **B1** | **Nối frontend với API đã có**: API client dùng chung + envelope chuẩn; auth/refresh; profile; SIWE thật bằng wagmi/viem (injected, Fuji); upload asset. Gateway thêm route `/api/v1/assets/*` → asset-service | Đăng ký → đăng nhập → link ví → upload chạy thật end-to-end | Ke_hoach §3.1, §11 Phase A |
| **B2** | Ke_hoach **Phase A** (asset listing `price_vnd`/`price_avax_wei` + outbox) → **Phase B** (payment-service + fake provider + fake chain confirmation) | Checkpoint A, Checkpoint B (`go test ./...` xanh, exactly-once) | Ke_hoach §11–12 |
| **B3** | **Lõi nghiên cứu**: CORE_5 Phase 0 (`Verifier` interface, Sandbox Runner, Evidence Store) → corpus-frequency cho M11 → M13 build runner cho source code | `RunSandbox(echo hello)` < 2s; hard-negative adjusted similarity < ngưỡng; good/bad fixture khớp 100% | CORE_5 §3–4 |
| **B4** | Ke_hoach **Phase C1** (VietQR sandbox), **C2** (ví Fuji verifier), **D** (compose/routing), **E** (UI checkout thay `executePaymentSimulation`) | Checkpoint C1/C2, DoD §13 | Ke_hoach §11, §13 |
| **B5** | M17 hàng đợi `MANUAL_REVIEW`, M26 dispute nhánh tất định, M22 escrow rút gọn; mở rộng ② template (Playwright render) và ④ workflow (taint analysis) nếu B0 chốt | Verdict tất định trigger được hành động; verdict xác suất luôn vào hàng đợi | CORE_5 §2, scope-decision |
| **B6** | Benchmark & ablation cho luận văn: FPR hard-negative + ablation 6 kỹ thuật; **Study A** (300 project, failure taxonomy F0–F8, ngưỡng 0.30 đăng ký trước); **Study B** (`H_min` theo entropy scaffold); latency end-to-end | Bảng số liệu thay các `[TBM]` trong draft paper | verification-escrow draft §4–5, CORE_5 Phase 5 |

Gợi ý song song: B1 (frontend) và B3 (verify) độc lập nhau, có thể chia người. B2/B4 là một chuỗi.

Ước lượng tham chiếu: thanh toán sandbox MVP (QR + ví Fuji) **4–7 tuần** (Ke_hoach §2.3); M13 build runner **6–8 tuần** (scope-decision).

---

## 8. Câu hỏi mở cần bạn / giảng viên chốt

1. **Scope mặt hàng** (C1): 2 (code + template) hay 3 (+ workflow) hay đủ 5?
2. **Định vị** (C8): job/freelance có nằm trong phạm vi bảo vệ không, hay chỉ asset marketplace?
3. **Corpus-Frequency** tách service riêng hay nhúng M11 (C9)?
4. **Stake/escrow biểu diễn bằng gì**: token thử nghiệm trên Fuji, hay ghi sổ off-chain + neo hash? (scope-decision phần D)
5. **Tham số mô hình**: đo `q` (base defect rate) và `c(d)` (claim rate theo thời hạn) bằng cách nào — draft paper tự nhận đây là điểm yếu nhất.
6. **Merchant VietQR sandbox**: đã có credentials chưa? (không chặn Phase A/B vì có fake provider)

---

## 9. Phụ lục

### 9.1. Glossary 35 module (Kien_truc Phần 1)

| Nhóm | Module |
|---|---|
| A. Danh tính | M01 Auth · M02 Wallet & Web3 ID · M03 Trust Score |
| B. Danh mục | M04 Catalog · M05 Storage · M06 Ingestion · M07 Search (BM25) · M08 Taxonomy · M09 Preview Sandbox |
| C. Tin cậy & an toàn ★ | M10 Verify Orchestrator · M11 Similarity · M12 Safety Scan · M13 Functional Verify · M14 License Scan · M15 Market Fraud · M16 Review Authenticity · M17 Moderation · M18 Evidence Store |
| D. Giao dịch | M19 Order · M20 Pay-Fiat · M21 Pay-Chain · M22 Escrow · M23 License/Entitlement · M24 Pricing · M25 Ledger & Payout |
| E. Tranh chấp | M26 Dispute · M27 Oracle Bridge |
| F. Tương tác | M28 Review · M29 Messaging · M30 Notification · M31 Seller Hub |
| G. Vận hành | M32 Admin · M33 Audit Log · M34 Observability · M35 Compliance |

Module cần ML thật sự: M12 (classifier AST), M15 (GNN), M16 (PhoBERT), M24 (XGBoost). M07/M11 là IR/thống kê, không cần train.

### 9.2. Mô hình luận văn (tóm tắt)

- `R(r, d) = q · (1 − r) · (1 − c(d))` — rủi ro người mua theo recall kiểm định `r` và thời hạn escrow `d`.
- **Property 1:** `r ≥ r* = 1 − R*/q` → escrow `d = 0` vẫn đạt mức rủi ro mục tiêu.
- **Property 2:** `c(d) ≤ c_max < 1` → dưới `r_min` **không** thời hạn escrow nào bù được (kiểm định kém không mua được an toàn bằng escrow dài).
- Chi phí: `K_v(r)` lồi, `K_s(d)` tuyến tính, `K_r(d)` **hàm bậc thang** (giấy phép trung gian thanh toán) → nghiệm thường ở góc.

### 9.3. Con số hay dùng (kèm nguồn)

| Chỉ số | Giá trị | Nguồn |
|---|---|---|
| Thiệt hại lừa đảo VN 2024 | ~18.900 tỷ đồng (~744 tr USD) | NCA (survey) — A05 case-based thấp hơn nhiều |
| Gian lận digital goods toàn cầu | 10,4 tỷ USD (2025) → 27,1 tỷ (2030) | Juniper Research |
| Package độc hại mới 2025 | 454.648, >99% trên npm | Sonatype (cần xác minh lại) |
| Phí Envato từ 01/7/2026 | 50% phẳng | Envato |
| Scam chỉ AI giải quyết được | 7/10 nhóm | Bao_cao §2.2 |
| Code similarity (repo) | F1 0.8176; precision@score≥0.8 = 0.9726; ~5,4 s / 5 MB | ai-service module3 |
| Matching (repo, mới) | BM25 0.201 vs SBERT-ANN 0.249 NDCG@10 | ai-service matching benchmark |
| VietQR phí | 0,8% + VAT hoặc 1.600 VND/GD + VAT | api.vietqr.vn (giá thương mại, không hard-code) |
| Hạ tầng giả định | k3s ~$15–20/tháng | Bao_cao, Kien_truc |
