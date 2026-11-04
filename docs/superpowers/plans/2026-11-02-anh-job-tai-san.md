# Ảnh cho Job và Tài sản — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (owner mặc định chạy Native, dừng sau mỗi Phần để duyệt) to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Client gắn được logo cho tiêu đề job và xem ảnh yêu cầu ngay trên trang job (cả hai không bắt buộc); seller chọn ảnh preview ngay ở form đăng tài sản, ảnh hiện trên thẻ marketplace và trang chi tiết. Ảnh nhạy cảm (NSFW) bị AI chặn trước khi người khác nhìn thấy.

**Architecture:** Ảnh đi đúng đường file đang có của từng service: trình duyệt PUT thẳng lên MinIO bằng presigned URL, server đọc lại, **giải mã điểm ảnh rồi mã hoá lại** (bỏ EXIF/GPS, phá polyglot) bằng package dùng chung `packages/go-imaging`, rồi mới phục vụ. Body limit 64KB của asset-service và job-service giữ nguyên. Ảnh tài sản là dữ liệu công khai, phục vụ theo id khó đoán (capability URL) từ bucket mới `asset-media`. Logo job đi qua pipeline đính kèm sẵn có (`purpose = 'logo'`, vẫn Inspect + ClamAV), chỉ hiện với job `public`. Ảnh yêu cầu của job là file đính kèm `brief` đã có: thêm hiển thị thumbnail ở web, vẫn qua `readAccess` và log NDA như cũ. **Mọi ảnh (ảnh tài sản, logo, ảnh brief) có trạng thái kiểm duyệt `pending → approved | rejected`**: service chủ ảnh phát `image.moderate` (outbox, kèm presigned GET tới bản thu nhỏ), ai-service chấm bằng model NSFW chạy local rồi phát `image.moderated.<asset|job>`, service chủ ảnh cập nhật trạng thái. Chỉ ảnh `approved` mới tới tay người khác (fail-closed).

**Tech Stack:** Go 1.26 + Fiber v2, golang-migrate, sqlc (asset-service), minio-go v7, `golang.org/x/image` v0.45.0 (đã có trong user-service), Python 3.11 + `transformers`/`torch` sẵn có (ai-service), Next.js 14 + react-query, Vitest, E2E Python (`services/asset-service/test/e2e`).

**Spec:** yêu cầu owner 02/11/2026: "upload job upload hình yêu cầu hoặc logo cho tiêu đề dự án, upload ảnh hoặc ảnh preview cho dự án phần đăng tải tài sản, và cho hiện bên phần xem tài sản". Bổ sung 03/11/2026: upload ảnh ở đăng job là không bắt buộc; đăng tài sản có phần upload ảnh preview ngay trong form; chặn người dùng đăng ảnh bậy. Owner đã chốt 03/11: D1 và D8 duyệt; kiểm duyệt = AI tự chấm + báo cáo Module 06 (D10); ảnh brief cũng kiểm (D11); chọn ảnh tài sản ở bước 1 (D13). Ghi tất cả thành ADR-035 ở Task 0.

## Hiện trạng (đọc code 02/11)

| Chỗ | Đang có | Thiếu |
|---|---|---|
| Job, đính kèm | `png/jpg/jpeg/webp` đã nằm trong allowlist `filescan` (`packages/go-filescan/inspect.go`); upload presigned → `complete` (Inspect + ClamAV + mã hoá AES-GCM) | Ảnh chỉ tải về (`Content-Disposition: attachment`), không thấy thumbnail ở `FreelancerApplyJobView` hay wizard |
| Job, logo | Ô trống `styles.projectCover` ở `FreelancerApplyJobView.tsx:289`, `suggestionCover` ở `FreelancerRecommendations.tsx:78` | Không có cột, route hay UI cho logo |
| Tài sản | `Cover()` ở `marketplace/ui.tsx:710` chỉ vẽ icon loại + đuôi file; `listedPayload` gửi `"thumbnail_url": nil` cho user-service | Không có ảnh nào: không cột, không bucket, không route, không UI |
| Xử lý ảnh | `services/user-service/internal/imaging/avatar.go`: sniff magic byte, chặn bomb theo kích thước, decode rồi encode lại | Nằm trong `internal/` của user-service, service khác không import được |

## Quyết định (D1–D9 owner duyệt 03/11; D10–D13 thêm 03/11 theo câu trả lời của owner)

| # | Quyết định | Lý do |
|---|---|---|
| D1 | Package mới `packages/go-imaging` (cùng khuôn `go-filescan`: `replace` trong go.mod, `COPY` trong Dockerfile). asset-service và job-service **thêm dependency `golang.org/x/image v0.45.0`** (cần để decode webp và scale ảnh). user-service **không đổi** ở plan này | CLAUDE.md: thêm dependency phải hỏi. Bản này đã được duyệt ở user-service, không thêm thư viện mới vào repo |
| D2 | Mọi ảnh được giải mã rồi mã hoá lại trước khi phục vụ. Ảnh tài sản ra JPEG q85: `thumb` (rộng 480) và `lg` (cạnh dài 1600). Logo ra PNG nằm gọn trong ô 256×256, giữ nền trong suốt, không cắt | Bỏ EXIF/GPS, file trả ra là file server tự tạo. Logo hay có nền trong suốt và tỉ lệ dài nên không crop vuông như avatar |
| D3 | Giới hạn: file vào ≤ 5MB, mỗi cạnh ≤ 4096px (ảnh 4K vẫn qua), tối đa **2 lần xử lý ảnh cùng lúc mỗi process** (semaphore; hết chỗ ⇒ 503, web tự thử lại: asset-service trả `IMAGE_BUSY`, job-service trả `SCAN_UNAVAILABLE` sẵn có để vòng thử lại của `uploadAttachment` dùng được luôn) | Decode 4096² RGBA ≈ 67MB; 2 slot vừa trong `mem_limit: 1g` của asset-service và job-service (ADR-030) |
| D4 | Ảnh tài sản lưu thành cột JSONB `assets.images` (mảng có thứ tự `[{id,w,h}]`, phần tử đầu là ảnh bìa, tối đa **8**). Không cần bảng riêng | `Public()` tự mang ảnh ra browse, Redis cache và Meilisearch, không join thêm. Không có FK nên không cần index |
| D5 | Bytes ảnh tài sản nằm ở bucket mới **`asset-media`** (private, không anonymous), key `media/<asset>/<img>/{thumb,lg}.jpg`, plaintext (dữ liệu công khai). `asset-originals` vẫn 100% ciphertext | Không trộn ảnh công khai với bản gốc đã mã hoá |
| D6 | `GET /api/v1/assets/:id/images/:img/:size` không cần đăng nhập: trả ảnh khi asset chưa xoá mềm và `img` có trong `assets.images`, bất kể trạng thái bán. `Cache-Control: public, max-age=3600` (không `immutable`), `nosniff` | id ngẫu nhiên chỉ lộ qua JSON của asset vốn đã có kiểm quyền, nên `<img src>` chạy được cả trang của seller mà không cần token. Khi asset bị gỡ (`violation.enforced` = xoá mềm) ảnh thành 404 và hết hạn cache Cloudflare sau tối đa 1 giờ |
| D7 | Logo job = đính kèm `purpose = 'logo'` (Inspect + ClamAV như mọi file; nhiễm malware vẫn tính strike). Cột `jobs.logo_id` trỏ tới file hiện hành; logo mới chỉ thay logo cũ khi đã qua kiểm duyệt (D10), lúc đó logo cũ bị xoá mềm trong cùng transaction. Logo không vào danh sách file brief và không tính vào hạn mức file | Dùng lại pipeline đã kiểm chứng (nguyên tắc 1–3 HANDOVER job-service), không mở đường upload thứ hai |
| D8 | Logo **chỉ hiện với job `public`**. Job `anonymous`/`nda` thì `logo_id` bị bỏ khỏi mọi response (kể cả của chủ job) và `GET /jobs/:id/logo` trả 404. Wizard ẩn ô logo khi chọn chế độ khác `public` và ghi chú lý do. Đổi lại về `public` thì logo cũ hiện lại | Logo công ty làm lộ danh tính của job ẩn danh hoặc bảo mật. Đây là ngoại lệ có chủ đích của nguyên tắc 15 (`readAccess`), giống `NDAFile`: logo của job public vốn công khai |
| D9 | Ảnh yêu cầu = đính kèm `brief` có `mime_type` là ảnh. Web tải bằng `fetchRaw` (có token) → `blob:` URL, cache cả phiên (react-query `staleTime: Infinity`), thử lại khi 503 `SCAN_UNAVAILABLE`. Với job NDA mỗi lần tải vẫn ghi `access_log`. Server chỉ đổi phần kiểm duyệt (D11) | Giữ nguyên `readAccess`, ký NDA và log fail-closed. Cache theo phiên nên mỗi ảnh chỉ ghi khoảng một dòng log mỗi phiên |
| D10 | **Kiểm duyệt NSFW tự động ở ai-service.** Model phân loại ảnh mã nguồn mở chạy local (ứng viên `Falconsai/nsfw_image_detection`, ViT-base, Apache-2.0, ~350MB; ghim `revision` commit hash). Không thêm package pip (`transformers`, `torch` đã có; Pillow đi kèm `sentence-transformers`, Task 1b kiểm lại). Luồng async qua exchange `fdasmart.events`: chủ ảnh phát `image.moderate` `{event_id, kind: "asset"\|"job", ref_id, image_url, occurred_at}` qua outbox, `image_url` là presigned GET 1 giờ tới bản thu nhỏ; ai-service là hàm thuần (không chạm DB, như detection consumer) và phát `image.moderated.asset` hoặc `image.moderated.job` `{ref_id, parent_id, verdict: "safe"\|"nsfw"\|"error", score, model}`. `score ≥ NSFW_THRESHOLD` (env, mặc định 0.8) ⇒ `nsfw`. **Fail-closed:** chỉ ảnh `approved` mới tới người khác; `error` hoặc mất message ⇒ ảnh giữ `pending`, sweeper gửi lại yêu cầu cho ảnh `pending` quá `MODERATION_RETRY_AFTER` (mặc định 5 phút) | Không gửi ảnh ra dịch vụ nước ngoài (NĐ 333, phí). Không kiểm ở trình duyệt người đăng vì bỏ qua được. Theo đúng khuôn `asset.uploaded → detection.completed` đã chạy |
| D11 | Phạm vi kiểm duyệt: ảnh tài sản, logo job, ảnh brief (`mime_type` ảnh). File không phải ảnh giữ nguyên luồng cũ. Ảnh bị `rejected`: xoá bytes ngay, giữ bản ghi để chủ ảnh thấy "Ảnh không phù hợp, đã bị từ chối" và tự xoá; **không tính strike** (model có thể sai). Chủ ảnh luôn thấy ảnh của mình kèm trạng thái; người khác chỉ thấy `approved` | Ảnh brief chỉ freelancer có quyền mới xem, nhưng ảnh bậy trong job vẫn gây hại. Không strike để tránh phạt oan khi model báo nhầm |
| D12 | Model chỉ bắt ảnh khoả thân/tình dục. Ảnh bạo lực, biểu tượng thù ghét, ảnh không liên quan tới sản phẩm vẫn dựa vào báo cáo vi phạm của Module 06 (lớp thứ hai). Ngưỡng chọn theo tỉ lệ báo nhầm đo trên bộ ảnh hợp lệ của chính nền tảng (Task 1b) | Ghi rõ trần của lớp tự động để không ai tưởng nó chặn được mọi thứ |
| D13 | Ảnh tài sản chọn được **ngay ở bước 1** form đăng: giữ `File[]` trong state, tải lên tuần tự sau khi tạo asset xong. Màn bước 3–4 và màn sửa vẫn thêm, xoá, đổi bìa được | Asset chưa có id ở bước 1 nên không tải trước được; giữ ở trình duyệt là cách ít code nhất |

**Ngoài phạm vi:** app Flutter; kiểm duyệt bạo lực/thù ghét/ảnh lạc đề (D12, dựa vào Module 06); màn admin duyệt tay ảnh nghi ngờ; đổi thứ tự tuỳ ý (chỉ có "đặt làm ảnh bìa"); chuyển avatar của user-service sang `go-imaging` và cho avatar qua kiểm duyệt.

## Global Constraints

- Nhánh mới `feature/media-images` cắt từ `main` trong worktree riêng; **không đụng `feature/payment`** đang làm SePay Phần 2B.
- Không thêm dependency nào ngoài `golang.org/x/image v0.45.0` (D1) và trọng số model NSFW (D10, không phải package). Web không thêm package: lightbox dùng `<dialog>` gốc.
- Số migration job-service: plan bàn giao/nghiệm thu cũng định dùng 0014. Lúc làm Task 5 lấy số kế tiếp trên `main`.
- Go: lỗi luôn wrap `fmt.Errorf("Usecase.Method: %w", err)`; test đặt tên `TestUsecaseName_Scenario_ExpectedResult`; coverage usecase ≥ 80%; unit test chạy trong container `golang:1.26-alpine` (AppControl chặn `go test` trên Windows, HANDOVER asset §5).
- Response JSON theo envelope chuẩn; route trả ảnh là ngoại lệ trả bytes, như `attachmentContent`.
- Schema chỉ đổi qua migration golang-migrate; mọi thao tác nhiều bước nằm trong transaction.
- Kiểu MIME luôn lấy từ nội dung (sniff), không tin `Content-Type` của client.
- Chữ trên web: song ngữ VN/EN qua `t(lang, vn, en)` như các view hiện có.
- Dừng sau mỗi Phần, báo kết quả test và E2E, chờ owner duyệt rồi mới làm Phần tiếp (memory `feedback-native-execution-phase-approval`).

## Review Focus

1. **Ảnh hỏng hoặc ảnh "bom"** (PNG khai 50000×50000, file đổi đuôi `.exe`→`.png`, webp cụt): phải ra 400 `VALIDATION_ERROR` hoặc `type_mismatch`, process không được OOM. Test ở Task 1 và Task 3.
2. **Nhiều ảnh tải cùng lúc trên job NDA**: `attachmentContent` chỉ có 4 slot, nên lưới 6 thumbnail sẽ có 503. Web phải thử lại và cuối cùng hiện đủ ảnh, không báo lỗi đỏ. Test ở Task 7.
3. **Job `anonymous`/`nda` có logo**: logo không được lộ ở `GET /jobs`, `GET /jobs/:id`, `/me/proposals`, thẻ gợi ý hay `GET /jobs/:id/logo`. Test ở Task 5.
4. **Asset bị gỡ vì vi phạm** (`violation.enforced`): ảnh phải 404 ngay ở origin. Test ở Task 2.
5. **Seller xoá ảnh bìa của asset đang LISTED**: thẻ marketplace (Redis cache + Meilisearch) phải đổi theo, không giữ ảnh cũ. Test ở Task 2 (outbox `asset.updated` + invalidate) và E2E Task 4.
6. **Ảnh `pending`/`rejected` không lọt ra ngoài**: không có trong `Public()`, browse, Meilisearch, `thumbnail_url` gửi user-service, route bytes của asset, `GET /jobs/:id/logo`, danh sách đính kèm và route content cho người không phải chủ job. Test ở Task 2, 5; E2E Task 4, 8.
7. **ai-service chết hoặc model lỗi**: ảnh ở `pending`, không hiện; ai-service lên lại thì sweeper gửi lại và ảnh được duyệt mà không cần ai làm gì. Kết quả tới hai lần (redelivery) không đổi trạng thái lần hai; kết quả của ảnh đã bị xoá thì ack và bỏ qua. Test ở Task 1b, 2, 5.

---

## Phần 0 — Nền tảng

### Task 0: ADR-035 và nhánh

**Files:**
- Create: `docs/decisions/035-images-job-logo-asset-gallery.md`

- [ ] **Step 1:** Tạo worktree `feature/media-images` từ `main` (skill `superpowers:using-git-worktrees`).
- [ ] **Step 2:** Viết ADR-035 trạng thái Proposed, chép D1–D13 và mục "Ngoài phạm vi" ở trên, theo khuôn `docs/decisions/037-sepay-bank-transfer-provider.md`.
- [ ] **Step 3:** Commit `docs(decisions): ADR-035 images for job logo and asset gallery`.

### Task 1: `packages/go-imaging`

**Files:**
- Create: `packages/go-imaging/go.mod` (module `github.com/Tuanzeebee/Freelance-Digital/packages/go-imaging`, `go 1.22`, require `golang.org/x/image v0.45.0`)
- Create: `packages/go-imaging/imaging.go`, `packages/go-imaging/imaging_test.go`

**Interfaces:**
- Produces:
  - `var ErrUnsupported, ErrTooLarge error`
  - `const MaxBytes = 5 << 20`, `const MaxEdge = 4096`
  - `type Variant struct { Data []byte; W, H int }`
  - `func Gallery(data []byte) (thumb, large Variant, err error)`: JPEG q85; `thumb` rộng 480 (không phóng to ảnh nhỏ hơn), `large` cạnh dài ≤ 1600.
  - `func Logo(data []byte) (Variant, error)`: PNG, nằm gọn trong 256×256, giữ alpha, không phóng to.
  - Validation chung (một hàm nội bộ `decode`): rỗng ⇒ `ErrUnsupported`; > `MaxBytes` ⇒ `ErrTooLarge`; `http.DetectContentType` phải là `image/jpeg|png|webp`; `image.DecodeConfig` trước khi decode, cạnh 0 hoặc > `MaxEdge` ⇒ `ErrTooLarge`. Scale bằng `draw.CatmullRom` như `avatar.go`.

- [ ] **Step 1: Viết test fail** (ảnh tạo bằng stdlib `image/png`, `image/jpeg` trong test)
  - `TestGallery_LargePNG_ResizedJPEGs`: PNG 3000×2000 ⇒ `thumb` 480×320, `large` 1600×1067, cả hai sniff `image/jpeg`.
  - `TestGallery_SmallImage_NotUpscaled`: 300×200 ⇒ `thumb` và `large` đều 300×200.
  - `TestGallery_JPEGWithEXIF_MetadataDropped`: JPEG chèn segment APP1 `Exif\x00\x00…` ⇒ output không chứa `Exif`.
  - `TestLogo_WideTransparentPNG_FitsAndKeepsAlpha`: PNG NRGBA 1000×250, góc alpha 0 ⇒ 256×64, sniff `image/png`, pixel (0,0) alpha 0.
  - `TestDecode_ExeRenamed_Unsupported`: bytes `MZ…` ⇒ `ErrUnsupported`.
  - `TestDecode_HeaderClaims50000px_TooLargeWithoutDecoding`: header PNG IHDR khai 50000×50000 (file vài trăm byte) ⇒ `ErrTooLarge`.
  - `TestDecode_Over5MB_TooLarge`, `TestDecode_Empty_Unsupported`.
- [ ] **Step 2:** Chạy `MSYS_NO_PATHCONV=1 docker run --rm -v "$(pwd -W):/src" -v gomodcache:/go/pkg/mod -w /src/packages/go-imaging -e GOTOOLCHAIN=local golang:1.26-alpine go test ./...`. Kỳ vọng: FAIL (chưa có hàm).
- [ ] **Step 3:** Viết `imaging.go` theo Interfaces.
- [ ] **Step 4:** Chạy lại lệnh Step 2. Kỳ vọng: PASS. Thêm `-cover`: ≥ 85%.
- [ ] **Step 5:** Commit `feat(go-imaging): shared image re-encoding for gallery and logo`.

### Task 1b: ai-service, kiểm duyệt ảnh (D10–D12)

**Files:**
- Create: `services/ai-service/app/moderation/__init__.py`, `classifier.py`, `consumer.py`, `tests/test_moderation_consumer.py`
- Modify: `services/ai-service/main.py` (khởi động `run_consumer` của moderation cạnh detection consumer, cùng `RABBITMQ_URL`)
- Modify: `services/ai-service/artifacts.lock` + `scripts/ai-artifacts.sh` (đưa model vào release `ai-artifacts` dưới `moderation/nsfw/`, có sha256, đúng cách `translator/opus-mt-vi-en` đang làm; model **không** tải lúc runtime), `services/ai-service/Dockerfile` (`ENV NSFW_MODEL_DIR=/opt/ai-artifacts/moderation/nsfw`), `docker-compose.yml` (env `NSFW_THRESHOLD`)
- Create: `services/ai-service/scripts/eval_nsfw_fpr.py` (đo tỉ lệ báo nhầm)

**Interfaces:**
- Produces:
  - `EXCHANGE = "fdasmart.events"`, `TOPIC_REQUEST = "image.moderate"`, `QUEUE = "ai-service.moderation"`, kết quả về routing key `f"image.moderated.{kind}"`.
  - `class NsfwClassifier`: `score(data: bytes) -> float` (xác suất nhãn `nsfw`), nạp lười một lần từ `NSFW_MODEL_DIR`, `torch.inference_mode()`, ảnh mở bằng Pillow có `Image.MAX_IMAGE_PIXELS` mặc định (ảnh đã được Go thu nhỏ ≤ 1600px).
  - `handle_image_moderate(event: dict, classifier, fetch=fetch_image, threshold: float) -> dict`: hàm thuần, **không bao giờ raise**. Thiếu `ref_id` hoặc `kind ∉ {asset, job}` ⇒ trả `None` (ack, bỏ). Tải ảnh (httpx, timeout 30s, trần 5MB) hoặc chấm lỗi ⇒ `verdict: "error"`. Trả `{ref_id, parent_id, kind, verdict, score, model: "<repo>@<revision>"}` (`parent_id` chép nguyên từ event).
  - `run_consumer(rabbit_url)`: khuôn y hệt `similarity/detection/consumer.py` (aio-pika, `prefetch_count=1`, chấm trong executor). Model nạp lỗi ⇒ log và tắt consumer, message nằm lại trong queue durable (fail-closed: ảnh vẫn `pending`).
- [ ] **Step 1: Viết test fail** (classifier giả, không cần model):
  - `test_moderate_score_above_threshold_is_nsfw`, `test_moderate_score_below_threshold_is_safe`
  - `test_moderate_fetch_error_is_error_verdict`, `test_moderate_classifier_error_is_error_verdict`
  - `test_moderate_missing_ref_or_bad_kind_returns_none`
  - `test_moderate_payload_has_no_image_bytes` (kết quả không mang bytes hay URL ảnh)
- [ ] **Step 2:** `cd services/ai-service && pytest app/moderation`. Kỳ vọng: FAIL.
- [ ] **Step 3:** Viết `classifier.py`, `consumer.py`, wiring trong `main.py`. Kiểm `pip show pillow` trong image ai-service; nếu không có thì **dừng hỏi owner** trước khi thêm vào `requirements.txt`. Kiểm license và kích thước model ứng viên trên Hugging Face trước khi ghim.
- [ ] **Step 4:** `pytest app/moderation` PASS; `ruff check app/moderation`.
- [ ] **Step 5: Đo ngưỡng.** `scripts/eval_nsfw_fpr.py <thư mục ảnh>` in phân bố score và tỉ lệ báo nhầm ở các ngưỡng 0.5/0.7/0.8/0.9. Chạy trên ~50 ảnh hợp lệ đúng kiểu của nền tảng (ảnh chụp màn hình code/UI, logo, mockup, ảnh sản phẩm), tự tạo hoặc owner cung cấp, **không commit ảnh**. Muốn đo recall thì owner tự chạy script với bộ ảnh NSFW trên máy mình, cũng không commit. Ghi số liệu vào ADR-035; mục tiêu báo nhầm ≤ 2% ở ngưỡng chọn.
- [ ] **Step 6:** Đo RAM ai-service khi đã nạp model (`docker stats`), so với `mem_limit` của ai-service trong ADR-030; vượt thì báo owner ở Checkpoint 0.
- [ ] **Step 7:** Commit `feat(ai-service): NSFW image moderation consumer`.

**⏸ CHECKPOINT 0:** owner xem ADR-035 (D1–D13), ngưỡng NSFW và tỉ lệ báo nhầm đo được, RAM ai-service sau khi nạp model.

---

## Phần 1 — Ảnh tài sản

### Task 2: asset-service, backend ảnh

**Files:**
- Create: `services/asset-service/migrations/0008_asset_images.{up,down}.sql`
- Modify: `services/asset-service/internal/repository/queries/assets.sql` (+ regen `sqlcdb` theo README "Code generation"), `internal/repository/asset_repository.go`
- Modify: `internal/entity/asset.go` (thêm `Images` vào `Asset` và `PublicAsset`, `Public()` chép sang)
- Create: `internal/usecase/image_usecase.go`, `internal/usecase/image_usecase_test.go`
- Modify: `internal/storage/minio.go` (thêm `PresignPut`, chép từ `services/job-service/internal/storage/minio.go:58`, và `Get` đọc nhỏ có trần)
- Modify: `internal/handler/asset_handler.go` (4 route), `internal/config/config.go` (`MINIO_BUCKET_MEDIA`, mặc định `asset-media`), `main.go` (wiring)
- Modify: `internal/usecase/market_usecase.go:176` (`listedPayload`: `thumbnail_url` = URL `thumb` của ảnh `approved` đầu tiên, hoặc `nil`)
- Modify: `internal/queue/` + `main.go` (thêm binding `fdasmart.events / image.moderated.asset` vào `StatusQueue`; vòng sweeper `MODERATION_RETRY_AFTER`)
- Modify: `go.mod` (require go-imaging + `golang.org/x/image`, `replace => ../../packages/go-imaging`), `Dockerfile` (`COPY packages/go-imaging/`)
- Modify: `docker-compose.yml` (minio-init: `mb local/asset-media` + `anonymous set none`), `infrastructure/k8s/configmaps/asset-config.yaml`, `api/openapi.yaml`

**Interfaces:**
- Consumes: `imaging.Gallery`, `imaging.ErrUnsupported`, `imaging.ErrTooLarge` (Task 1).
- Produces:
  - Migration 0008: `ALTER TABLE assets ADD COLUMN images JSONB NOT NULL DEFAULT '[]'` + `CREATE OR REPLACE VIEW asset_rows` thêm cột `images` (view tạo ở 0003, sửa lần cuối ở 0005: chép định nghĩa 0005 và thêm cột vào cuối). Down: tạo lại view như 0005 rồi bỏ cột.
  - `entity.AssetImage struct { ID uuid.UUID \`json:"id"\`; W int \`json:"w"\`; H int \`json:"h"\`; Status string \`json:"status"\`; RequestedAt time.Time \`json:"requested_at"\` }`, `Status ∈ {pending, approved, rejected}` (D10). `Asset.Images []AssetImage \`json:"images"\`` (chủ asset thấy mọi trạng thái). `PublicAsset.Images` **chỉ chứa ảnh `approved`**, giữ thứ tự, bỏ `status`/`requested_at` (luôn là mảng, không `null`). Ảnh bìa công khai = ảnh `approved` đầu tiên.
  - `const MaxAssetImages = 8` (đếm ảnh chưa bị `rejected`).
  - `func (u *ImageUsecase) Start(ctx, ownerID, assetID uuid.UUID) (*ImageUpload, error)`, `ImageUpload{ImageID uuid.UUID; UploadURL string; ExpiresAt time.Time}`; presign PUT vào `asset-staging` key `images/<asset>/<img>`, TTL 15 phút. Không ghi DB.
  - `func (u *ImageUsecase) Complete(ctx, ownerID, assetID, imageID uuid.UUID) (*entity.Asset, error)`: lấy slot semaphore (D3), `Size` ≤ `imaging.MaxBytes` (không thì `ErrTooLarge`), đọc, `imaging.Gallery`, `Put` 2 biến thể vào `asset-media`, rồi trong transaction `SELECT … FOR UPDATE`: kiểm số ảnh < 8, append với `status = pending`, outbox `image.moderate` `{event_id, kind:"asset", ref_id: imageID, parent_id: assetID, image_url: presigned GET 1 giờ tới thumb, occurred_at}` trên `fdasmart.events`; cuối cùng xoá object staging. **Không** phát `asset.updated` (ảnh chưa công khai). Gọi lại với `imageID` đã có ⇒ trả asset, không thêm lần hai.
  - `func (u *ImageUsecase) ApplyModeration(ctx, assetID, imageID uuid.UUID, verdict string) error` (handler của `image.moderated.asset`): trong transaction `FOR UPDATE`; asset xoá mềm hoặc không thấy ảnh ⇒ `nil` (ack, bỏ); ảnh không còn `pending` ⇒ `nil` (idempotent). `safe` ⇒ `approved`, nếu `LISTED` thì outbox `asset.updated` `{"event_id","asset_id","changed_fields":["images"],"occurred_at"}` và invalidate cache sau commit. `nsfw` ⇒ `rejected`, xoá 2 object sau commit. `error` hoặc verdict lạ ⇒ không đổi gì (sweeper gửi lại). Payload hỏng ⇒ `queue.ErrPermanent`.
  - `func (u *ImageUsecase) SweepPending(ctx, now time.Time) (int, error)`: ảnh `pending` có `requested_at` < `now − MODERATION_RETRY_AFTER` ⇒ phát lại `image.moderate` (URL mới) và cập nhật `requested_at`. Chạy theo ticker trong `main.go`. `ponytail:` quét `images @> '[{"status":"pending"}]'` cả bảng; thêm GIN index khi bảng assets lớn.
  - `func (u *ImageUsecase) Remove(ctx, ownerID, assetID, imageID uuid.UUID) (*entity.Asset, error)`: bỏ khỏi mảng (+ outbox/invalidate nếu ảnh bị bỏ là `approved` và asset `LISTED`), xoá 2 object sau commit (lỗi xoá chỉ log).
  - `func (u *ImageUsecase) SetCover(ctx, ownerID, assetID, imageID uuid.UUID) (*entity.Asset, error)`: đưa ảnh lên đầu mảng (+ outbox/invalidate như trên).
  - `func (u *ImageUsecase) Bytes(ctx, assetID, imageID uuid.UUID, size string) ([]byte, error)`: `size ∈ {thumb, lg}`; asset xoá mềm, id không có trong mảng, hoặc ảnh khác `approved` ⇒ `ErrNotFound`.
  - Quyền: không phải chủ ⇒ `ErrNotFound` (404, như `ownedAsset`). Asset đã xoá mềm ⇒ 404. Mọi trạng thái khác đều thêm/xoá ảnh được.
  - Routes (gateway đã có `GET /assets/*` optional và `/assets/*` require auth, không cần sửa gateway):
    - `POST /assets/:id/images` → 201 `{image_id, upload_url, expires_at}`
    - `POST /assets/:id/images/:img/complete` → 200 asset; 400 `VALIDATION_ERROR` khi ảnh hỏng/quá lớn; 409 `IMAGE_LIMIT` khi đã đủ 8; 503 `IMAGE_BUSY` khi hết slot
    - `POST /assets/:id/images/:img/cover` → 200 asset
    - `DELETE /assets/:id/images/:img` → 200 asset
    - `GET /assets/:id/images/:img/:size` → bytes `image/jpeg`, `Cache-Control: public, max-age=3600`, `X-Content-Type-Options: nosniff`, `Content-Security-Policy: default-src 'none'`
  - Rate limit: 4 route ghi dùng limiter ghi hiện có của asset-service; route GET dùng limiter đọc.

- [ ] **Step 1: Viết test fail** ở `image_usecase_test.go` (dùng fake repo/storage sẵn có trong `fakes_test.go`):
  - `TestImageComplete_ValidPNG_PendingStoresTwoVariantsAndEnqueuesModerate`
  - `TestImageComplete_ListedAsset_NoAssetUpdatedWhilePending`
  - `TestApplyModeration_SafeOnListedAsset_ApprovedEnqueuesAssetUpdatedAndInvalidates`
  - `TestApplyModeration_SafeOnDraftAsset_ApprovedNoAssetUpdated`
  - `TestApplyModeration_NSFW_RejectedAndObjectsDeleted`
  - `TestApplyModeration_Error_StaysPending` (Review Focus 7)
  - `TestApplyModeration_SecondResult_NoChange`, `TestApplyModeration_UnknownImageOrDeletedAsset_Ignored`
  - `TestSweepPending_StaleImage_RepublishedWithNewURL`, `TestSweepPending_FreshImage_Untouched`
  - `TestPublic_OnlyApprovedImages_FirstApprovedIsCover` (Review Focus 6)
  - `TestImageBytes_PendingOrRejected_NotFound` (Review Focus 6)
  - `TestImageComplete_NinthImage_ImageLimit`
  - `TestImageComplete_SameImageTwice_AddedOnce`
  - `TestImageComplete_StagedOver5MB_TooLargeAndNotRead`
  - `TestImageComplete_ExeAsImage_ValidationError`
  - `TestImageComplete_AllSlotsBusy_ImageBusy`
  - `TestImageStart_NotOwner_NotFound`
  - `TestImageRemove_Cover_NextImageBecomesCoverAndObjectsDeleted`
  - `TestImageSetCover_MovesToFront`
  - `TestImageBytes_SoftDeletedAsset_NotFound` (Review Focus 4)
  - `TestImageBytes_UnknownImageID_NotFound`, `TestImageBytes_BadSize_NotFound`
  - `TestListedPayload_WithImages_ThumbnailURLIsFirstApprovedThumb`, `TestListedPayload_OnlyPendingImages_NilThumbnail`
  - Handler: `TestImageContent_Headers_NosniffAndPublicCache`
- [ ] **Step 2:** Chạy `go test ./...` trong container (lệnh HANDOVER asset §5). Kỳ vọng: FAIL biên dịch.
- [ ] **Step 3:** Viết migration 0008, sửa query + regen sqlc, entity, repository (đọc/ghi `images`), storage (thêm `PresignGet` cho bucket `asset-media`), usecase, handler, consumer binding + sweeper, config (`MODERATION_RETRY_AFTER`, mặc định `5m`), wiring, compose, k8s configmap, Dockerfile, openapi.
- [ ] **Step 4:** Chạy lại `go test ./...` kèm `-cover`. Kỳ vọng: PASS, usecase ≥ 80%. Thêm `make migrate-up` trên stack dev rồi `migrate down 1` + `up` để kiểm down/up.
- [ ] **Step 5:** Commit `feat(asset-service): asset preview images in asset-media`.

### Task 3: web, quản lý và hiển thị ảnh tài sản

**Files:**
- Modify: `apps/web/lib/assets.ts` (type, URL, upload, mutation)
- Create: `apps/web/app/components/marketplace/AssetImages.tsx` (`AssetImagesManager`, `AssetGallery`), `AssetImages.test.tsx`
- Modify: `apps/web/app/components/marketplace/ui.tsx:710` (`Cover`), `AssetDetailsView.tsx:184` (gallery trên `PreviewPanel`), `AssetUpdateView.tsx` (thêm manager dưới form), `UploadAssetView.tsx` (bước 1: mục "Ảnh xem trước (không bắt buộc)" trong form, D13; `UploadProgress` bước 3–4: manager kèm câu "Trong lúc chờ kiểm định, thêm ảnh xem trước")

**Interfaces:**
- Consumes: routes Task 2.
- Produces:
  - `export interface AssetImage { id: string; w: number; h: number; status?: 'pending' | 'approved' | 'rejected' }` (public asset không có `status`, coi như `approved`); thêm `images: AssetImage[]` vào type asset và public asset trong `lib/assets.ts`. `export const shownImages = (a) => a.images.filter(i => !i.status || i.status === 'approved')`, dùng cho `Cover` và `AssetGallery` (trang "tài sản của tôi" nhận asset đủ trạng thái).
  - `export function assetImageUrl(assetId: string, imageId: string, size: 'thumb' | 'lg'): string` ⇒ `/api/v1/assets/${assetId}/images/${imageId}/${size}`.
  - `export async function uploadAssetImage(assetId: string, file: File): Promise<Asset>`: `POST …/images` → `fetch(upload_url, {method:'PUT', body:file, credentials:'omit'})` (như `uploadAttachment`) → `POST …/complete`, thử lại tối đa 3 lần khi `IMAGE_BUSY` (1s, 2s, 4s).
  - `useAssetMutations()` thêm `removeImage`, `setCover`; mọi mutation ảnh invalidate query của asset đó và `me/assets`.
  - `AssetImagesManager({ lang, asset })`: nhận `.png,.jpg,.jpeg,.webp`, chặn ở client > 5MB và khi đã đủ 8; lưới thumbnail, nút "Đặt làm ảnh bìa" và "Xoá" (`aria-label` song ngữ); ảnh đầu có nhãn "Ảnh bìa". Ảnh `pending`: hiện bản xem trước cục bộ (`URL.createObjectURL`) nếu vừa tải trong phiên, không thì ô giữ chỗ, kèm nhãn "Đang kiểm duyệt"; query asset `refetchInterval` 3 giây khi còn ảnh `pending`, dừng sau 2 phút. Ảnh `rejected`: ô giữ chỗ, nhãn đỏ "Ảnh không phù hợp, đã bị từ chối", chỉ còn nút "Xoá".
  - Bước 1 (D13): `ImagePicker` dùng chung phần chọn/kiểm 5MB/đếm 8 với manager, giữ `File[]` trong state của `UploadAssetView`, hiện bản xem trước cục bộ. Ngay sau khi tạo asset xong (chỗ form nhận id asset), tải lần lượt bằng `uploadAssetImage`; ảnh lỗi chỉ báo ở manager bước 3–4, không chặn upload bundle. Quay lại bước 1 (sửa form) không tải lại ảnh đã tải.
  - `AssetGallery({ lang, asset })`: chỉ ảnh `shownImages`; ảnh lớn (`lg`) + dải thumbnail; bấm ảnh lớn mở `<dialog>` toàn màn hình, phím mũi tên chuyển ảnh, Esc đóng (hành vi sẵn của `<dialog>`). Không có ảnh ⇒ không render gì.
  - `Cover`: có `shownImages(asset)[0]` thì `<img src={assetImageUrl(…,'thumb')} alt="" loading="lazy" className="object-cover">` phủ khung `h-36`, giữ chip loại/phiên bản đè lên; không có ảnh ⇒ giữ nguyên thiết kế icon hiện tại.

- [ ] **Step 1: Viết test fail** (`AssetImages.test.tsx`, Vitest + Testing Library, mock `api`/`fetch` như các test marketplace hiện có):
  - "Cover shows the first image when the asset has images" / "Cover keeps the type icon without images"
  - "AssetGallery opens the dialog on click and ArrowRight shows the next image"
  - "AssetGallery renders nothing without images"
  - "Manager refuses a 6MB file before uploading" / "Manager disables picking at 8 images"
  - "uploadAssetImage retries IMAGE_BUSY then succeeds"
  - "Cover skips pending and rejected images"
  - "Manager shows 'Đang kiểm duyệt' for pending and only Xoá for rejected"
  - `UploadAssetView` (file test hiện có): "images picked at step 1 upload after the asset is created", "a failed image does not block the bundle upload"
- [ ] **Step 2:** `cd apps/web && npx vitest run app/components/marketplace/AssetImages.test.tsx`. Kỳ vọng: FAIL.
- [ ] **Step 3:** Viết theo Interfaces.
- [ ] **Step 4:** `npm test && npm run typecheck && npm run lint && npx next build`. Kỳ vọng: xanh (6 lỗi `DashboardView` sẵn khi có `NEXT_PUBLIC_PRIVY_APP_ID` là baseline, không tính).
- [ ] **Step 5:** Commit `feat(web): asset preview images on cards, details and upload`.

### Task 4: E2E ảnh tài sản

**Files:**
- Modify: `services/asset-service/test/e2e/e2e_p3.py` (hoặc file P5 nếu luồng LISTED nằm ở đó; đọc `test/e2e/README.md` trước)

- [ ] **Step 1:** Stack E2E chạy cả ai-service có model, `MODERATION_RETRY_AFTER=10s`. Thêm đoạn: upload 2 ảnh vào asset nháp (PNG + webp) ⇒ `images` có 2 phần tử `pending`, trong 30 giây thành `approved`; **ai-service dừng** (`docker compose stop ai-service`) ⇒ ảnh mới ở `pending`, `GET …/thumb` 404, `GET /assets/:id` công khai không có ảnh đó; bật lại ai-service ⇒ trong 60 giây ảnh `approved` (Review Focus 7); publish tay `image.moderated.asset` verdict `nsfw` qua RabbitMQ management HTTP API cho một ảnh `pending` ⇒ `rejected`, bytes 404, không có trong `GET /assets/search` (Review Focus 6); ảnh EXIF ⇒ `GET …/lg` không chứa `Exif`; `.exe` đổi tên ⇒ 400; asset LISTED đặt ảnh 2 làm bìa ⇒ trong 5 giây `GET /assets` và `GET /assets/search` trả ảnh 2 đứng đầu (Review Focus 5); xoá ảnh ⇒ `GET` ảnh đó 404; người khác `POST …/images` ⇒ 404; soft delete asset ⇒ ảnh 404.
- [ ] **Step 2:** Chạy stack E2E cô lập (`p3e2e`, port 28xxx/29xxx, README) và chạy file. Kỳ vọng: đoạn mới xanh và các đoạn cũ không đỏ.
- [ ] **Step 3:** Cập nhật `services/asset-service/HANDOVER.md` (bảng "sửa gì mở file nào", luồng ảnh, bẫy) + `graphify update .`.
- [ ] **Step 4:** Commit `test(asset-service): e2e asset images`.

**⏸ CHECKPOINT 1:** báo số liệu Go/Vitest/E2E; owner thử tay: đăng tài sản, chọn 2 ảnh ngay ở bước 1, thêm 1 ảnh ở bước 3, thấy "Đang kiểm duyệt" rồi ảnh hiện, đổi bìa, xem thẻ marketplace và trang chi tiết.

---

## Phần 2 — Logo job và kiểm duyệt ảnh job

### Task 5: job-service, logo + kiểm duyệt ảnh brief/logo

**Files:**
- Create: `services/job-service/migrations/0014_job_logo.{up,down}.sql` (số migration: xem Global Constraints)
- Modify: `internal/queue/consumer.go` (handler `image.moderated.job` thêm vào map bind cùng queue `job-service.anchors`; `Drop` sau redelivery vẫn đúng vì sweeper gửi lại), `main.go` (ticker sweeper), `internal/config/config.go` (`MODERATION_RETRY_AFTER`, mặc định `5m`)
- Modify: `internal/entity/job.go` (`LogoID *uuid.UUID \`json:"logo_id"\``)
- Modify: `internal/repository/store.go` + `attachments.go` (đọc/ghi `logo_id`, `moderation`; danh sách file brief vẫn lọc `purpose = 'brief'`; bộ lọc `cleanOnly` ở `store.go:328` thêm `AND (moderation IS NULL OR moderation = 'approved')`; `SetJobLogo` trong `Tx`)
- Modify: `internal/usecase/attachment_usecase.go` (`Submit`, `Complete`, `Remove`; hàm mới `Logo`)
- Modify: `internal/usecase/job_usecase.go` / `handler/handler.go` (`toView`, `summaryView`, `publicJob`: bỏ `logo_id` khi `visibility != "public"`)
- Modify: `internal/handler/handler.go` (route `GET /jobs/:id/logo`)
- Modify: `services/api-gateway/internal/proxy/proxy.go:170` (thêm `api.Get("/jobs/:id/logo", cfg.OptionalAuth, job)` trước khối RequireAuth) + test gateway
- Modify: `go.mod`, `Dockerfile` (như Task 2)
- Test: `internal/usecase/attachment_integration_test.go`, `internal/handler/handler_test.go`

**Interfaces:**
- Consumes: `imaging.Logo`, `imaging.Gallery` (Task 1); kết quả `image.moderated.job` (Task 1b).
- Produces:
  - Migration 0014 up: `ALTER TABLE job.attachments DROP CONSTRAINT <tên CHECK của purpose ở 0005>` rồi `ADD CONSTRAINT … CHECK (purpose IN ('brief','nda','logo'))`; `ALTER TABLE job.attachments ADD COLUMN moderation TEXT NULL CHECK (moderation IN ('pending','approved','rejected')), ADD COLUMN moderation_requested_at TIMESTAMPTZ NULL`; `CREATE INDEX idx_attachments_moderation_pending ON job.attachments(moderation_requested_at) WHERE moderation = 'pending'`; nếu `reject_reason` có CHECK thì thêm giá trị `inappropriate`; `ALTER TABLE job.jobs ADD COLUMN logo_id UUID NULL REFERENCES job.attachments(id)`; `CREATE INDEX idx_jobs_logo_id ON job.jobs(logo_id)`. Down: từ chối bằng `DO $$ … RAISE EXCEPTION 'refusing to roll back 0014_job_logo: logos exist'` khi còn file `purpose='logo'` (khuôn `0003_confidential.down.sql`), nếu không thì bỏ cột, index và trả CHECK về `('brief','nda')`.
  - `const purposeLogo = "logo"`, `const maxLogoBytes = 2 << 20`
  - `Submit`: `purpose=logo` chỉ nhận `.png/.jpg/.jpeg/.webp` (400 `filename`), size ≤ 2MB (400 `size`), không đếm vào `CountAttachments`.
  - `Complete`: sau verdict `clean`, nếu file là ảnh (logo, hoặc brief có `mime_type` `image/png|jpeg|webp`) thì lấy slot ảnh (D3):
    - logo: `imaging.Logo(data)`, seal **bytes PNG đã xử lý**, `mime_type = image/png`.
    - brief ảnh: seal bytes gốc như cũ (giữ chất lượng cho freelancer), chỉ dùng `imaging.Gallery` để tạo bản thu nhỏ cho kiểm duyệt.
    - Decode lỗi ⇒ `rejected` với `reject_reason = type_mismatch` (không phải strike).
    - Decode được ⇒ `Put` bản thu nhỏ JPEG (plaintext) vào bucket staging key `moderation/<attachment_id>.jpg`, `moderation = pending`, `moderation_requested_at = now`, outbox `image.moderate` `{event_id, kind:"job", ref_id: attachment_id, parent_id: job_id, image_url: presigned GET 1 giờ, occurred_at}`. **Chưa** gán `jobs.logo_id`.
  - `func (u *AttachmentUsecase) ApplyModeration(ctx, attachmentID uuid.UUID, verdict string) error` (handler `image.moderated.job`): trong `Tx` khoá hàng attachment; không thấy, đã xoá mềm hoặc không còn `pending` ⇒ `nil` (idempotent, Review Focus 7). `safe` ⇒ `approved`; nếu là logo thì trong cùng transaction: logo cũ (nếu có) `deleted_at = now`, `jobs.logo_id = id`. `nsfw` ⇒ `moderation = rejected`, `scan_status = rejected`, `reject_reason = inappropriate`, **không strike**, xoá object đã seal sau commit. `safe` hoặc `nsfw` ⇒ xoá `moderation/<id>.jpg` sau commit. `error` ⇒ không đổi gì.
  - `func (u *AttachmentUsecase) SweepPending(ctx, now time.Time) (int, error)`: hàng `moderation = 'pending'` có `moderation_requested_at` < `now − MODERATION_RETRY_AFTER` ⇒ outbox `image.moderate` mới (URL mới tới bản thu nhỏ còn trong staging), cập nhật `moderation_requested_at`.
  - Người không phải chủ job: danh sách đính kèm và route content chỉ thấy file `clean` **và** (`moderation` NULL hoặc `approved`). Chủ job thấy mọi file kèm `moderation`.
  - `Remove` một file logo đang là `jobs.logo_id` ⇒ `logo_id = NULL` trong cùng transaction.
  - `func (u *AttachmentUsecase) Logo(ctx, jobID uuid.UUID) (*entity.Attachment, []byte, error)`: job chưa xoá, `visibility = public`, `logo_id` khác NULL, file `clean` và `approved` ⇒ trả bytes; còn lại ⇒ `ErrNotFound`. Không qua `readAccess` (D8), không lấy slot download, không rescan (bytes là PNG server tự tạo).
  - Route `GET /jobs/:id/logo` (optionalIdentity, limiter `read`) ⇒ `image/png`, `Cache-Control: public, max-age=3600`, `nosniff`, `Content-Security-Policy: default-src 'none'`. Web gắn `?v=<logo_id>` để đổi logo không bị cache cũ.
  - Logo đổi không phải revision (`trackedFields` không đổi), không phát `job.updated`.

- [ ] **Step 1: Viết test fail:**
  - `TestAttachmentSubmit_LogoPDF_ValidationError`, `TestAttachmentSubmit_Logo3MB_ValidationError`
  - `TestAttachmentSubmit_Logo_NotCountedTowardFileLimit`
  - `TestAttachmentComplete_Logo_StoredAsPNGPendingAndEnqueuesModerate` (chưa gán `logo_id`)
  - `TestAttachmentComplete_BriefImage_PendingAndHiddenFromFreelancer`, `TestAttachmentComplete_BriefPDF_NoModeration`
  - `TestApplyModeration_SafeLogo_SetOnJob`, `TestApplyModeration_SecondLogoApproved_ReplacesAndSoftDeletesOld`
  - `TestApplyModeration_NSFWBriefImage_RejectedInappropriateNoStrike`
  - `TestApplyModeration_Error_StaysPending`, `TestApplyModeration_SecondResult_NoChange`
  - `TestSweepPending_StaleAttachment_Republished`
  - `TestAttachmentContent_PendingImage_NotFoundForFreelancerButOwnerCanRead` (Review Focus 6)
  - `TestAttachmentComplete_LogoUndecodable_RejectedNoStrike`
  - `TestAttachmentRemove_CurrentLogo_ClearsLogoID`
  - `TestJobLogo_PublicJob_ServedToGuest`
  - `TestJobLogo_AnonymousOrNDAJob_NotFound` (Review Focus 3)
  - `TestJobView_NDAJob_LogoIDOmittedEvenForOwner`, `TestListOpen_AnonymousJob_NoLogoID`
  - `TestJobAttachments_LogoNotListedWithBriefFiles`
  - `TestLogoMigration_DownWithLogos_Refused`
  - Gateway: `TestProxy_JobLogo_NoAuthRequired`
- [ ] **Step 2:** Chạy test job-service trên Postgres dùng một lần (HANDOVER job-service mục 5; **không** trỏ `TEST_DATABASE_URL` vào DB dev). Kỳ vọng: FAIL.
- [ ] **Step 3:** Viết theo Interfaces.
- [ ] **Step 4:** Chạy lại `-p 1 -cover` (+ `-race` nếu máy chạy được). Kỳ vọng: PASS, usecase ≥ 80%; api-gateway `go test ./...` xanh.
- [ ] **Step 5:** Commit `feat(job-service): job logo for public jobs and image moderation`.

### Task 6: web, logo trong wizard và trên tiêu đề job

**Files:**
- Modify: `apps/web/lib/jobs.ts` (`Job.logo_id?: string | null`, `Attachment.moderation?: 'pending' | 'approved' | 'rejected' | null`, `jobLogoUrl`, `uploadAttachment` nhận `purpose: 'brief' | 'nda' | 'logo'`)
- Create: `apps/web/app/components/shared/JobLogo.tsx` + `JobLogo.test.tsx`
- Modify: `ClientPostJobView.tsx` (ô logo cạnh ô tiêu đề ở bước 1; ẩn kèm ghi chú khi visibility ≠ `public`), `FreelancerApplyJobView.tsx:289` (thay `projectCover`), `FreelancerRecommendations.tsx:78`, `FreelancerJobListView.tsx` (thẻ job), `ClientManageJobs.tsx` (dòng job)

**Interfaces:**
- Consumes: Task 5.
- Produces:
  - `export function jobLogoUrl(job: Pick<Job, 'id' | 'logo_id'>): string | null` ⇒ `/api/v1/jobs/${id}/logo?v=${logo_id}` hoặc `null`.
  - `JobLogo({ job, size = 40 })`: có URL ⇒ `<img alt="" width height className="rounded-xl object-contain bg-white">`; không có ⇒ ô chữ cái đầu của tiêu đề (giữ chỗ cũ). Lỗi tải ảnh (`onError`) ⇒ về ô chữ cái.
  - Wizard: chọn logo ⇒ `createDraft()` nếu chưa có id (như `handleFiles`) ⇒ `uploadAttachment(id, file, onState, wait, 'logo')`; xem trước bằng `URL.createObjectURL(file)` khi đang tải; nút "Gỡ logo" gọi `removeAttachment`. Nhận `.png,.jpg,.jpeg,.webp`, ≤ 2MB ở client. Ô logo ghi "(không bắt buộc)". Khi file đã `clean` mà `moderation = pending`: giữ bản xem trước cục bộ kèm nhãn "Đang kiểm duyệt", hỏi lại danh sách đính kèm mỗi 3 giây tối đa 2 phút (hết giờ thì để nhãn, không báo lỗi). `rejected` với `reject_reason = inappropriate` ⇒ "Logo không phù hợp, đã bị từ chối. Hãy chọn ảnh khác."

- [ ] **Step 1: Viết test fail:**
  - `JobLogo.test.tsx`: "renders the logo image when logo_id is set", "falls back to the initial on error", "renders the initial without logo_id"
  - `ClientPostJobView` (file test hiện có): "logo field is hidden with a note when visibility is nda", "picking a logo uploads with purpose logo", "a pending logo shows 'Đang kiểm duyệt'", "a rejected logo asks for another image"
- [ ] **Step 2:** `npx vitest run` cho hai file. Kỳ vọng: FAIL.
- [ ] **Step 3:** Viết theo Interfaces.
- [ ] **Step 4:** `npm test && npm run typecheck && npm run lint && npx next build`. Kỳ vọng: xanh (trừ baseline).
- [ ] **Step 5:** Commit `feat(web): job logo in the wizard and on job titles`.

---

## Phần 3 — Ảnh yêu cầu hiện ngay trên trang job

### Task 7: web, thumbnail cho ảnh đính kèm

**Files:**
- Modify: `apps/web/lib/jobs.ts` (hook `useAttachmentImage`)
- Create: `apps/web/app/components/shared/AttachmentImages.tsx` + `AttachmentImages.test.tsx`
- Modify: `FreelancerApplyJobView.tsx:83` (tách `documents` thành ảnh và file khác; ảnh hiện lưới thumbnail, file khác giữ danh sách tải về), `ClientPostJobView.tsx:2552` (vùng đính kèm đổi nhãn thành "Ảnh minh hoạ hoặc tài liệu (không bắt buộc)"; thumbnail cho file ảnh đã `clean` và `approved`; file vừa chọn dùng `URL.createObjectURL`; ảnh `pending` có nhãn "Đang kiểm duyệt", ảnh `rejected`/`inappropriate` có nhãn đỏ "Ảnh không phù hợp, đã bị từ chối")

**Interfaces:**
- Consumes: `fetchRaw` (`lib/api.ts:168`), route `GET /jobs/:id/attachments/:aid/content` (không đổi).
- Produces:
  - `export const isImageAttachment = (a: Attachment) => /^image\/(png|jpeg|webp)$/.test(a.mime_type)`
  - `export function useAttachmentImage(jobId: string, a: Attachment, enabled: boolean): UseQueryResult<string>`: `fetchRaw` → `blob` → `URL.createObjectURL`; `staleTime: Infinity`, `gcTime: Infinity` trong phiên; `retry: (n, err) => err.code === 'SCAN_UNAVAILABLE' && n < 5` với `retryDelay: n => 500 * 2 ** n`. Cache bị xoá khi đổi tài khoản nhờ `queryClient.clear()` sẵn có (nguyên tắc 21).
  - `AttachmentImages({ lang, jobId, items })`: lưới thumbnail `object-cover` 120px; tải lười khi vào viewport (`IntersectionObserver`); bấm mở `<dialog>` xem ảnh lớn, có nút "Tải về" dùng `downloadAttachment` sẵn có. Đang tải ⇒ `Shimmer`; lỗi hẳn ⇒ ô tên file + nút tải về.

- [ ] **Step 1: Viết test fail:**
  - "shows a thumbnail for a png attachment and keeps pdf in the file list"
  - "retries SCAN_UNAVAILABLE and finally shows the image" (Review Focus 2: mock 503 hai lần rồi 200)
  - "does not fetch until the thumbnail is visible"
  - "summary access (NDA not signed) shows no thumbnails"
  - `ClientPostJobView`: "owner sees 'Đang kiểm duyệt' on a pending image and the rejected label on an inappropriate one"
- [ ] **Step 2:** `npx vitest run app/components/shared/AttachmentImages.test.tsx`. Kỳ vọng: FAIL.
- [ ] **Step 3:** Viết theo Interfaces.
- [ ] **Step 4:** `npm test && npm run typecheck && npm run lint && npx next build`. Kỳ vọng: xanh (trừ baseline).
- [ ] **Step 5:** Commit `feat(web): inline thumbnails for job image attachments`.

### Task 8: E2E job và handover

**Files:**
- Modify: `services/asset-service/test/e2e/e2e_job.py`
- Modify: `services/job-service/HANDOVER.md` (nguyên tắc mới cho logo: D7, D8; ngoại lệ `readAccess`; kiểm duyệt ảnh D10–D11: chỉ `approved` tới người khác, không strike; migration 0014 down từ chối), `services/ai-service` README/HANDOVER nếu có (consumer moderation), `docs/decisions/035-…md` (số liệu), `CLAUDE.md` thêm một dòng ở mục AI service: "Moderation: model NSFW local qua RabbitMQ (ADR-035)" (chép sang `AGENTS.md`)

- [ ] **Step 1:** Thêm đoạn E2E (stack có ai-service, `MODERATION_RETRY_AFTER=10s`): logo và ảnh brief mới ở `pending`, freelancer không thấy ảnh brief và `GET /jobs/:id/logo` 404 cho tới khi `approved`; publish tay `image.moderated.job` verdict `nsfw` cho một ảnh brief ⇒ `rejected`/`inappropriate`, freelancer không thấy, chủ job thấy nhãn, số strike không đổi; job public có logo đã duyệt ⇒ khách `GET /jobs/:id/logo` 200 `image/png`, `GET /jobs` có `logo_id`; job nda có logo ⇒ `logo_id` vắng ở `GET /jobs/:id` (cả chủ job) và logo 404; logo `.exe` đổi tên ⇒ `rejected` không strike; upload logo lần hai ⇒ logo cũ 404, danh sách file brief không có logo; job NDA đã ký tải ảnh brief ⇒ `access_log` có dòng `download`.
- [ ] **Step 2:** Chạy `e2e_job.py` trên stack E2E cô lập. Kỳ vọng: đoạn mới xanh, tổng số cũ không giảm.
- [ ] **Step 3:** Cập nhật HANDOVER + `graphify update .`.
- [ ] **Step 4:** Commit `test(job-service): e2e job logo and image attachments`.

**⏸ CHECKPOINT 2 (cuối):** báo số liệu; owner thử tay: đăng job public có logo + 3 ảnh yêu cầu, thấy "Đang kiểm duyệt" rồi ảnh hiện, xem bằng tài khoản freelancer; đổi job sang NDA thì logo biến mất; owner chọn merge/PR và đổi ADR-035 sang Accepted.
