# Prova — Product insights cho video ra mắt (60–90 giây)

> Ngày đọc: 23/10/2026 · Nhánh: `feature/contracts-dot2` (HEAD `332d32c`) · Chỉ đọc code và tài liệu, không chạy app.
> **Lưu ý nguồn:** thư mục `../prova` không tồn tại. Repo hiện tại (`Freelance-Digital`) chính là Prova (`docs/PROVA_TONG_QUAN_DE_BAO_VE.md`, logo `apps/web/public/prova-logo*.svg`), nên mọi đường dẫn dưới đây tính từ gốc repo này.
> **Lưu ý feature-list:** không tìm thấy `feature-list__2_.jsx` trong repo. File này chỉ được nhắc trong `docs/research/scope-decision.md` (Phần 2-D) và được đánh dấu là lỗi thời (escrow/stake bằng MATIC). Brief này không lấy thông tin nào từ nó.

**Quy ước trạng thái**

| Ký hiệu | Nghĩa | Được dùng trong video? |
|---|---|---|
| ✅ | Có code, có test/E2E chạy được, có màn hình web nối API thật | Được khoe |
| 🚧 | Có một phần code (backend xong nhưng UI mock, hoặc chỉ chạy sandbox/Anvil local) | Chỉ khi gắn nhãn "sắp ra mắt" / "bản demo" |
| 📄 | Chỉ có trong tài liệu/nghiên cứu | Không đưa vào video |

---

## 1. Định vị

**Một câu (14 từ):**
> **Sản phẩm số được kiểm định trước khi bán, giao dịch có bằng chứng.**

Câu này dựa trên hai điều đã chạy được: pipeline kiểm định trước khi niêm yết (`services/asset-service/HANDOVER.md` §2) và hash chain neo lên chain cho hợp đồng/đơn hàng (`docs/decisions/017-contracts-nda-lock-chain.md` D13–D16, `services/escrow-service/HANDOVER.md` §2).

**3 phương án tagline**

1. **"Bằng chứng, không phải lời hứa."** (EN: *Proof, not promises.* "Prova" gần với "proof/prova".)
2. **"Kiểm định trước. Giao dịch minh bạch."**
3. **"Mỗi file được kiểm, mỗi thoả thuận có dấu vết."**

Tránh dùng tagline kiểu "tiền của bạn luôn an toàn" hay "bảo hiểm giao dịch": mô hình giữ tiền đang chờ tư vấn pháp lý (xem §7, Q6–Q7).

---

## 2. Vấn đề → Giải pháp

| Nỗi đau | Prova làm gì (đã có trong code) | Nguồn |
|---|---|---|
| **Người mua** trả tiền cho mã nguồn/template mà không biết file có virus, có đúng là bản gốc hay không | Mọi gói `.zip` bị quét virus, kiểm cấu trúc (chặn zip-bomb, đường dẫn độc), AI so trùng lặp với kho, rồi mới được niêm yết. Người mua xem trước cây thư mục + README, không xem được file gốc | `services/asset-service/HANDOVER.md` §1–2; `apps/web/app/components/marketplace/UploadAssetView.tsx` (mảng `after`, dòng ~361); `AssetMarketplaceView.tsx` dòng 47 |
| **Người bán** sợ bị người khác đăng lại sản phẩm của mình | Cùng một nội dung chỉ đăng ký sở hữu được một lần (gắn với mã băm). Bản sao gần giống của người khác bị giữ lại chờ người duyệt hoặc từ chối kèm bằng chứng | `services/ai-service/app/similarity/detection/policy.py` (PASS / REGISTER_FLAGGED / PENDING_REVIEW / NEW_VERSION / REJECT / SELF_DUPLICATE); `apps/web/app/components/marketplace/ui.tsx` dòng ~470 |
| **Client** khó tìm đúng freelancer, khó viết yêu cầu, không biết trả bao nhiêu | Form đăng job nhiều bước, gợi ý ngân sách theo đơn giá thị trường VN, AI xếp hạng freelancer phù hợp | `apps/web/app/components/client/ClientPostJobView.tsx`, `ClientAISuggest.tsx`, `ClientAIMatchingView.tsx`; `services/ai-service/app/matching/router.py` `POST /match`; `app/pricing/router.py` `POST /job-budget` |
| **Hai bên** cãi nhau về "đã thoả thuận gì" | Hợp đồng có phiên bản, mỗi phiên bản có SHA-256; ký là ký vào đúng phiên bản đó; lịch sử neo lên blockchain và ai cũng tự kiểm được | `docs/decisions/017-contracts-nda-lock-chain.md` D3, D13–D16; `apps/web/app/components/contracts/ContractDetail.tsx` dòng ~242, ~1050 |
| **Người mua** nhận file lỗi sau khi trả tiền | Có thời gian khiếu nại; nếu máy kiểm lại thấy file bị sửa, hỏng hoặc có malware thì tự động xử có lợi cho người mua, không dựa vào điểm AI | `services/dispute-service/internal/rules/rules.go`; `apps/web/app/components/marketplace/CheckoutPanel.tsx` (nút "Khiếu nại") |

Chuỗi kể chuyện gợi ý (lấy từ `docs/PROVA_TONG_QUAN_DE_BAO_VE.md` §3.6): *Buyer: "Tôi trả tiền nhưng không biết mình nhận được gì." → Seller: "Tôi giao rồi nhưng không chắc được trả." → Prova: kiểm trước, ghi lại mọi bước.*

---

## 3. Top 5 điểm sáng (xếp theo độ "ăn hình")

### #1 — Upload là thấy kiểm định chạy trực tiếp ✅
- **Lợi ích:** Người bán kéo thả gói mã nguồn, vài giây sau thấy từng bước "quét virus → kiểm trùng lặp → đạt". Người mua chỉ thấy hàng đã qua kiểm.
- **Cơ chế:** Upload multipart lên MinIO → asset-worker kiểm size/SHA-256, luật zip, ClamAV → ai-service so trùng lặp (tree-sitter + winnowing) → verdict → mã hoá AES-256-GCM. Gói nhỏ PENDING→PASSED khoảng 3 giây.
- **Trạng thái:** ✅ Module 03 đóng (CP7 28/09), E2E 124/124. Màn hình nối API thật.
- **Nguồn:** `services/asset-service/HANDOVER.md` §2 và §6 (dòng "Pipeline thật: gói nhỏ ≈ 3 s"); `apps/web/app/components/marketplace/UploadAssetView.tsx` (`Steps`: Thông tin → Tải lên → Kiểm định → Đăng ký on-chain); `ui.tsx` dòng ~267 (nhãn "AI đang kiểm định"), dòng ~645.
- **Giới hạn phải nói đúng:** đây là quét virus + kiểm cấu trúc + kiểm trùng lặp. **Chưa có** bước chạy thử/build sản phẩm (Functional Verification M13 là 📄, `rules.go` ghi "R4/R5 wait for the functional verifier"). Không nói "AI kiểm tra code chạy được".

### #2 — Đăng job, AI gợi ý ngân sách và đúng người ✅
- **Lợi ích:** Client mô tả việc cần làm, được gợi ý khoảng ngân sách theo giá thị trường Việt Nam và danh sách freelancer xếp theo độ phù hợp.
- **Cơ chế:** Wizard đăng job → `POST /job-budget` (đơn giá ngày TopCV × số ngày công, ADR-013) → AI Matching `POST /matching/match` (BM25 + dịch vi→en, SBERT chỉ dự phòng) → % phù hợp.
- **Trạng thái:** ✅ code + E2E (`e2e_job.py`); màn hình nối API thật (import `lib/jobs`, `lib/api`). ADR-013 (đơn giá) còn **Proposed**.
- **Nguồn:** `apps/web/app/components/client/ClientPostJobView.tsx`, `ClientAISuggest.tsx`, `ClientAIMatchingView.tsx` (dòng ~335 `final_score`); `services/job-service/HANDOVER.md` §4a; `docs/decisions/013-job-budget-vn-rates-effort.md`.
- **Giới hạn:** UI hiện chỉ hiển thị % phù hợp; trường `matched_skills` có trong `lib/jobs.ts` nhưng chưa thấy hiển thị "lý do" trên `ClientAIMatchingView`. Không dùng số "97% match", "128 freelancer" của mockup cũ (`PROVA_TONG_QUAN_DE_BAO_VE.md` §7.2).

### #3 — Hợp đồng ký theo phiên bản, có "biên lai" trên blockchain ✅ (neo lên Fuji: 🚧)
- **Lợi ích:** Hai bên ký đúng một phiên bản hợp đồng; sửa một chữ là phải ký lại. Lịch sử hợp đồng có dấu thời gian khó sửa, ai cũng kiểm được.
- **Cơ chế:** Mỗi version render lại + SHA-256; chữ ký gắn `(version, contract_hash)`. Sự kiện hợp đồng vào hash chain → Merkle root → `anchor.requested` → blockchain-service gửi tx. Panel "Bằng chứng trên blockchain" hiện tiến độ neo và link explorer. Proof công khai `GET /contracts/:id/proof` + script kiểm độc lập.
- **Trạng thái:** ✅ code + E2E (e2e_job 110/110 → 122/122), ADR-017 **Accepted**. Nhưng E2E neo lên **Anvil local**; trong compose `ANCHOR_PRIVATE_KEY` để trống (anchoring tắt) và repo chưa ghi địa chỉ deploy Fuji → 🚧 cho cảnh "xem trên Snowtrace". UAT U36–U42 chưa chạy. Nhánh `feature/contracts-dot2` chưa merge.
- **Nguồn:** `docs/decisions/017-contracts-nda-lock-chain.md`; `apps/web/app/components/contracts/ContractDetail.tsx` dòng ~242 (SHA-256), ~340 (ký), ~1050–1064 (anchoring); `services/job-service/scripts/verify_contract_proof.py`; `services/escrow-service/HANDOVER.md` §3 (docker-compose: anchoring tắt).
- **Đi kèm (đều ✅, ăn hình):** bảng task kiểu Trello sau khi ký (`contracts/BoardView.tsx`, ADR-018 **Proposed**), tiến độ + nhắc hạn (`contracts/ProgressPanel.tsx`, ADR-020 Accepted), NDA có phiên bản và so sánh khác biệt (`nda/NdaDiffView.tsx`, ADR-014 Proposed), thông báo real-time (`notifications/NotificationBell.tsx`, ADR-015 Accepted).
- **Phải lộ nhãn:** mọi màn hợp đồng có câu bắt buộc "BẢN DEMO" và "không thu, giữ hay chi tiền" (ADR-017 D11, D18). Hợp đồng job **không có tiền** (D1).

### #4 — Thanh toán bằng mã VietQR theo từng đơn 🚧 (gắn nhãn "sắp ra mắt")
- **Lợi ích:** Người mua quét mã bằng app ngân hàng bất kỳ, không cần ví crypto, không nạp tiền trước, không có số dư treo trên nền tảng.
- **Cơ chế:** `POST /orders` tạo một mã VietQR có sẵn số tiền + mã đơn (checksum). Webhook có chữ ký khớp tiền → đơn vào thời gian khiếu nại → người mua tải file → xác nhận hoặc hết hạn → hoàn tất. Mỗi đơn đúng một QR, không ví nội bộ.
- **Trạng thái:** 🚧. State machine, ledger, UI checkout đã chạy (Module 05, E2E 80/80). Nhưng **chỉ có provider `sandbox`**: chưa nối ngân hàng/cổng thật (SePay/Casso/PayOS chờ quyết định), UI có nút "Giả lập đã thanh toán (dev)". Tiền QR hiện về tài khoản Prova (mô hình C), **cần tư vấn pháp lý trước khi chạy tiền thật** (NĐ 52/2024).
- **Nguồn:** `docs/decisions/011-payment-vietqr-primary-crypto-demo.md` §2–3; `services/escrow-service/HANDOVER.md` §1–2, §7; `apps/web/app/components/marketplace/CheckoutPanel.tsx`; `apps/web/lib/orders.ts`.
- **Không nói:** "tiền được bảo vệ/giữ an toàn", "ký quỹ hợp pháp". Rail ví AVAX chỉ là demo Fuji, không quay hoặc phải ghi "Demo · AVAX Fuji, không có giá trị" (ADR-011 D3).

### #5 — Khiếu nại xử bằng bằng chứng máy, không bằng điểm AI 🚧 (backend ✅, màn hình staff mock)
- **Lợi ích:** Khi file người mua tải về bị sửa, hỏng hoặc chứa malware, hệ thống tự kiểm lại và xử có lợi cho người mua. Các trường hợp khác có người duyệt, có kháng cáo một lần.
- **Cơ chế:** Rule tất định R1 (hash lệch), R2 (zip hỏng), R3 (malware), R7 (asset bị gỡ vì vi phạm) — chỉ dựa trên dữ kiện máy tính lại, không bao giờ dựa trên xác suất. Four-eyes cho quyết định cưỡng chế. Timeline case neo Merkle lên chain, proof công khai.
- **Trạng thái:** Backend ✅ (Module 06 đóng CP9 02/10, E2E 137/137). Phía người mua: nút "Khiếu nại" trong `CheckoutPanel.tsx` ✅ nối API. Phía staff/admin: `admin/DisputeView.tsx`, `workspace/EscrowView.tsx` **không import API nào** (mock) → 🚧. Policy đang hiệu lực là `v1-draft`, chưa rà soát pháp lý.
- **Nguồn:** `services/dispute-service/HANDOVER.md` §1–2; `services/dispute-service/internal/rules/rules.go`; `docs/decisions/006-dispute-violation.md`; `docs/policies/content-policy-v1-draft.md`.
- **Gợi ý dựng:** nên **dựng animation** (file → máy quét lại → "hash khớp/không khớp" → quyết định), không quay màn admin mock.

### Không đưa vào video (📄)
| Ý tưởng trong gợi ý | Trạng thái | Nguồn |
|---|---|---|
| Verification thay thế/giảm escrow (iso-risk frontier) | 📄 bản nháp nghiên cứu v0.1, chưa đo số nào (`[TBM]`) | `docs/research/verification-escrow-substitution-draft.md` dòng 3 |
| Giấy phép SBT (EIP-5192) | 📄 chỉ nhắc trong tài liệu; `contracts/contracts/` chỉ có `AssetRegistry.sol`, không có contract SBT/NFT | `docs/research/scope-decision.md` ("làm nếu dư sức"); `docs/decisions/011-…md` §3 |
| NFT ERC-721 | 📄 `AssetRegistry` là registry (AccessControl + EIP-712), **không phải ERC-721**. Gọi là "đăng ký sở hữu on-chain", không gọi "mint NFT" | `contracts/contracts/AssetRegistry.sol` dòng 16 |
| Build/chạy thử sản phẩm trong sandbox (M13) | 📄 | `rules.go` comment R4/R5; `scope-decision.md` Tier 2 |
| Stake/Slash | 📄 "hiện chưa có code" | `docs/decisions/011-…md` §3 |

---

## 4. User flows chính

Ký hiệu cột cuối: 🎥 = quay màn hình · 🎨 = dựng animation · 🎥+🎨 = quay rồi phủ đồ hoạ.

Web là SPA một trang; mỗi màn hình mở bằng query `?v=dashboard&role=<client|freelancer>&tab=<id>` (`apps/web/lib/nav.ts`, `workspace/DashboardView.tsx` dòng 476–576). Cần đăng nhập.

### Luồng 1 — Người bán đăng sản phẩm → được kiểm định → lên chợ (✅)

| # | Bước | Màn hình / component | Quay hay dựng |
|---|---|---|---|
| 1 | Chọn "Đăng bán tài sản" (tab `asset-upload`) | `marketplace/UploadAssetView.tsx` | 🎥 |
| 2 | Điền thông tin, giá, giấy phép; AI gợi ý mô tả/giá | `UploadAssetView.tsx` (Section 1–2), `marketplace/AssetAssist.tsx` | 🎥 (cắt khung để **không lộ ô giá AVAX**, xem Q8) |
| 3 | Kéo thả file `.zip` | `UploadAssetView.tsx` (Section 3) | 🎥 |
| 4 | Pipeline: quét virus → kiểm trùng lặp → đạt | `UploadAssetView.tsx` (`Steps`, trạng thái PENDING/DETECTING/PASSED) | 🎥+🎨 (phủ icon khiên/vân tay lên từng bước) |
| 5 | Ký đăng ký sở hữu on-chain bằng ví | `ui.tsx` `RegisterOnChain`, `WalletGate` | 🎨 (luồng MetaMask/Fuji chưa chạy tay — HANDOVER asset §7) |
| 6 | Niêm yết → xuất hiện trên chợ | `marketplace/AssetMarketplaceView.tsx` (tab `asset-marketplace`) | 🎥 |
| 7 | Nhánh phụ: tải lại bản sao → bị từ chối kèm giải thích | `ui.tsx` dòng ~470 (`ReasonCard`) | 🎥 (cảnh "bắt bản sao" rất ăn hình) |

### Luồng 2 — Client đăng job → AI ghép người → ký hợp đồng → theo dõi tiến độ (✅, nhãn DEMO trên hợp đồng)

| # | Bước | Màn hình / component | Quay hay dựng |
|---|---|---|---|
| 1 | Đăng job nhiều bước (tab `post-job`) | `client/ClientPostJobView.tsx` | 🎥 (tua nhanh) |
| 2 | Gợi ý ngân sách theo giá thị trường VN | `client/ClientAISuggest.tsx` | 🎥 |
| 3 | AI Matching: danh sách freelancer + % phù hợp (tab `ai-matching`) | `client/ClientAIMatchingView.tsx` | 🎥+🎨 (hiệu ứng xếp hạng) |
| 4 | Freelancer xem job (ký NDA nếu job bảo mật) và gửi đề xuất | `freelancer/FreelancerJobListView.tsx`, `freelancer/NdaGate.tsx`, `freelancer/FreelancerApplyJobView.tsx` | 🎥 |
| 5 | Client bấm "Thuê", soạn hợp đồng, hai bên ký | `client/JobApplicantsView.tsx`, `contracts/ContractDetail.tsx`, `contracts/ContractDraftPreview.tsx` | 🎥 |
| 6 | Panel "Bằng chứng trên blockchain" | `ContractDetail.tsx` dòng ~1050 | 🎥+🎨 (nếu không có link Fuji thật thì dựng, xem Q5) |
| 7 | Bảng task + tiến độ + thông báo real-time | `contracts/BoardView.tsx`, `contracts/ProgressPanel.tsx`, `notifications/NotificationBell.tsx` | 🎥 |

### Luồng 3 — Người mua thanh toán QR → tải file → khiếu nại (🚧, gắn nhãn "sắp ra mắt")

| # | Bước | Màn hình / component | Quay hay dựng |
|---|---|---|---|
| 1 | Xem chi tiết asset, tiến trình + báo cáo kiểm định | `marketplace/AssetDetailsView.tsx` dòng ~101–107 | 🎥 |
| 2 | Chọn "Chuyển khoản QR — không cần ví" → hiện mã VietQR | `marketplace/CheckoutPanel.tsx` | 🎥 (che nút "Giả lập đã thanh toán (dev)") |
| 3 | Đã nhận tiền → tải file | `CheckoutPanel.tsx` (`DownloadButton`) | 🎨 (bước xác nhận thanh toán hiện chỉ có sandbox) |
| 4 | "Xác nhận đã nhận" hoặc "Khiếu nại" | `CheckoutPanel.tsx` dòng ~314–368, `marketplace/MyOrdersView.tsx` | 🎥 |
| 5 | Hệ thống kiểm lại file, rule tất định, quyết định | backend `dispute-service` (không có UI staff thật) | 🎨 |

---

## 5. Brand kit

**Tên:** Prova. Không dùng "Freelance Digital" hay "FDASmart" (tên kỹ thuật cũ trong README và exchange `fdasmart.events`).

**Màu (nguồn sự thật: `apps/web/app/globals.css`, đối chiếu `docs/ui/PROVA_UI_REFERENCE.md` §3)**

| Vai trò | Light | Dark |
|---|---|---|
| Brand cobalt (CTA, active, accent) | `#0052FF` | `#3B82F6` |
| Brand navy (chữ chính, dải Trust/Footer) | `#0A2540` | `#F1F5F9` (foreground) |
| Nền trang | `#FCFDFE` | `#090E1A` |
| Nền phụ | `#F5F8FA` | `#0F172A` |
| Card | `#FFFFFF` | `#1E293B` |
| Chữ mờ | `#4E5D6C` | `#94A3B8` |
| Hover CTA | `#0042D0` | — |
| Gradient logo | `#0052FF → #0035A0` | không đổi |
| Trạng thái | Emerald = đạt/verified · Amber = chờ · Rose = lỗi (Tailwind, chưa có token riêng) | |
| Workspace canvas | `#F4F6F9` | `#0D111A` |

**Font:** Plus Jakarta Sans (300–800) cho mọi chữ, heading 800 tracking chặt; JetBrains Mono (400–700) cho hash, địa chỉ ví, số kỹ thuật. Nguồn: `apps/web/app/layout.tsx`, `docs/decisions/2026-09-16-unify-font-pj-sans-hydration-fix.md`.

**Logo / icon**
- `apps/web/public/prova-logo.svg`, `prova-logo-cobalt.svg`, `prova-logo-on-light.svg`, `prova-logo-white.svg` (bản cho nền tối)
- `apps/web/app/icon.svg` (favicon), component `apps/web/app/components/shared/LogoSVG.tsx` (có cả logo đối tác: Avalanche `#E84142`…)
- Icon UI: `lucide-react` nét mảnh.

**Phong cách UI hiện tại:** fintech/Web3 tối giản. Nền trắng hoặc slate tối, card bo góc + viền rất nhẹ, CTA cobalt đặc, badge pill tint nhẹ, hash hiển thị mono rút gọn (`0x1234…abcd`). Có light/dark (`.dark` trên `<html>`). Motion bằng `motion/react`. Màn hợp đồng/bảng task mới được làm lại "theo mẫu Prova" bằng CSS module (`contracts/*.module.css`, commit `9685c82`, `3d3f49b`).

**Không dùng cho video:** `DESIGN.md` (gốc repo) mô tả một hệ màu khác (`#3B5BFF` + violet `#8A4DFF`, logo "chữ F", giá USDC) cho mockup mobile; không khớp web hiện tại (xem Q4).

---

## 6. Danh sách shot quay màn hình

Quay ở 1920×1080, light theme, ngôn ngữ VN, dữ liệu demo sạch (tên freelancer/asset giả nhưng hợp lý). Tổng thô khoảng 70–80 giây trước khi cắt.

| # | Màn hình (tab) | Thao tác | Dài |
|---|---|---|---|
| S1 | Chợ tài sản `asset-marketplace` | Cuộn chậm qua lưới asset đã kiểm định, dừng ở khung "Cam kết kiểm định" | 4s |
| S2 | Đăng bán `asset-upload` | Gõ tiêu đề, chọn danh mục, kéo thả `.zip` | 6s |
| S3 | Đăng bán (sau submit) | Thanh 4 bước chạy từ "Tải lên" → "Kiểm định" → "Đạt" | 6s |
| S4 | Đăng bán (bản sao) | Upload gói trùng của tài khoản khác → thẻ từ chối có giải thích | 5s |
| S5 | Chi tiết asset | Mở "Tiến trình kiểm định" + "Báo cáo kiểm định", preview cây thư mục/README | 5s |
| S6 | Đăng job `post-job` | Tua nhanh qua các bước, dừng ở gợi ý ngân sách | 6s |
| S7 | AI Matching `ai-matching` | Danh sách freelancer hiện lần lượt với % phù hợp, click một hồ sơ | 6s |
| S8 | Ứng viên `job-applicants` | Bấm "Thuê" | 3s |
| S9 | Hợp đồng `contracts` | Xem bản nháp, gửi; phía freelancer ký; trạng thái thành "Đã ký", thấy SHA-256 | 7s |
| S10 | Hợp đồng — panel "Bằng chứng trên blockchain" | Hover link explorer | 4s |
| S11 | Bảng task (`contract`, `ctab=board`) | Kéo một thẻ sang cột khác; chuông thông báo bên client nhảy số | 5s |
| S12 | Checkout (từ chi tiết asset) | Chọn "Chuyển khoản QR — không cần ví", mã VietQR hiện ra | 4s |
| S13 | Đơn hàng `asset-orders` | Đơn ở trạng thái chờ xác nhận, nút "Xác nhận đã nhận" / "Khiếu nại" | 4s |

Cảnh dựng animation (không quay): đăng ký on-chain bằng ví, xác nhận thanh toán QR, máy kiểm lại file khi khiếu nại, logo + tagline mở/đóng.

**Không quay:** landing page (Hero, StatTicker, HowItWorks, Metrics), `presentation/*`, `wallet/*`, `workspace/EscrowView.tsx`, `admin/*`, `workspace/SpendingDashboardView.tsx`, `FinancialReportExportView.tsx`. Đây là mockup không nối API hoặc chứa số liệu/tuyên bố chưa kiểm chứng (Q3).

---

## 7. Câu hỏi mở

1. **Đường dẫn repo:** `../prova` không có; tôi dùng repo hiện tại vì nó chính là Prova. Đúng ý bạn chứ? Nếu có một repo Prova khác (ví dụ bản Vite/React riêng), cần đọc lại.
2. **`feature-list__2_.jsx`** không có trong repo. Nếu bạn có file này ở chỗ khác và muốn tôi đối chiếu phần còn dùng được, gửi đường dẫn.
3. **Landing page có tuyên bố không có căn cứ trong code/tài liệu:** "Được kiểm toán độc lập • ISO 27001 Certified", "10,000+ Completed Projects verified on-chain" (`landing/HeroSection.tsx`); "$12.4M Tổng giá trị khoá", "8,500+ freelancer", "98.6% hài lòng" (`landing/StatTicker.tsx`); "FAISS + Sentence-BERT", "ERC-721", "IPFS" (`landing/HowItWorksSection.tsx`) mâu thuẫn với code (BM25 là chính, registry không phải ERC-721, lưu file bằng MinIO). Video không dùng. Có nên sửa landing trước khi ra mắt?
4. **Hai hệ màu mâu thuẫn:** `DESIGN.md` (`#3B5BFF`/`#8A4DFF`, logo chữ F) và web thật (`#0052FF`/`#0A2540`, logo `prova-logo.svg`). Tôi đề xuất theo web thật. Đồng ý?
5. **Fuji:** `AssetRegistry` đã deploy lên Fuji chưa, địa chỉ là gì? Anchor key có được cấp không? Nếu chưa, cảnh "xem trên Snowtrace" phải dựng hoặc quay trên Anvil (link explorer sẽ không mở được).
6. **VietQR:** chỉ có provider `sandbox`. Video trình bày QR như "sắp ra mắt", hay chờ nối cổng thật trước khi quay?
7. **Câu "Tiền được giữ trung gian đến khi bạn xác nhận"** đang nằm trong `CheckoutPanel.tsx` dòng 161. Mô hình giữ tiền (mô hình C) chưa qua luật sư (`services/escrow-service/HANDOVER.md` §7). Video có được phép nói "giữ tiền trung gian" không? Tôi đề xuất không.
8. **Form upload bắt buộc giá AVAX** (`UploadAssetView.tsx` dòng ~63) và cần ví (`WalletGate`), lệch ADR-011 D3 (không quy đổi AVAX, ghi nhãn demo). Quay cảnh này sẽ lộ ô AVAX. Cắt khung hay sửa form trước?
9. **Tài liệu tổng quan lỗi thời:** `docs/PROVA_TONG_QUAN_DE_BAO_VE.md` (18/09) nói luồng job còn mock; code hiện đã nối thật (job-service, ADR-016/017). Ngược lại tài liệu đó mô tả kiểm định build/chạy thử như trọng tâm, nhưng code chưa có. Video nên lấy luồng nào làm chính: chợ tài sản (Luồng B) hay thuê freelancer (Luồng A)?
10. **Nhánh chưa merge:** hợp đồng, bảng task, tiến độ nằm trên `feature/contracts-dot2`; UAT U36–U58 chưa chạy hết; ADR-012/013/014/018 còn Proposed. Quay từ nhánh này có ổn không, hay chờ merge?
11. **AI Matching chưa hiện "lý do"** (chỉ % phù hợp). Nếu video muốn nói "AI giải thích vì sao chọn người này" thì cần thêm UI.
12. **Mobile (Flutter, `apps/mobile/`)** tôi chưa đánh giá. Có đưa app mobile vào video không?
13. **Nhãn DEMO bắt buộc** trên màn hợp đồng ("BẢN DEMO", "không thu, giữ hay chi tiền") và NDA `nda-v1` demo sẽ xuất hiện trong khung hình. Giữ nguyên (trung thực) hay tránh các khung đó?
