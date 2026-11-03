# ADR-035: Ảnh cho Job (logo, ảnh yêu cầu), ảnh preview Tài sản và kiểm duyệt ảnh NSFW

- **Trạng thái:** Proposed (2026-11-03)
- **Người quyết định:** Tuan (owner). D1 và D8 được duyệt ngày 03/11/2026; D10–D13 chốt theo câu trả lời của owner cùng ngày.
- **Tham chiếu:**
  - Kế hoạch: [2026-11-02-anh-job-tai-san.md](../superpowers/plans/2026-11-02-anh-job-tai-san.md)
  - [HANDOVER asset-service](../../services/asset-service/HANDOVER.md), [HANDOVER job-service](../../services/job-service/HANDOVER.md)
  - [ADR-030](030-docker-memory-dev-prod.md) (giới hạn RAM), [ADR-006](006-dispute-violation.md) (báo cáo vi phạm)

---

## 1. Bối cảnh

Owner yêu cầu (02/11 và 03/11/2026):

- Client gắn được logo cho tiêu đề job và đính kèm ảnh yêu cầu. Cả hai **không bắt buộc**.
- Seller tải ảnh preview cho tài sản ngay trong form đăng. Ảnh hiện trên thẻ marketplace và trang chi tiết.
- Người dùng không được đăng ảnh bậy.

Hiện trạng: đính kèm job đã nhận `png/jpg/webp` nhưng chỉ tải về được. Tài sản chưa có ảnh nào (`Cover()` chỉ vẽ icon, `thumbnail_url` gửi user-service luôn là `nil`). Mã giải mã và mã hoá lại ảnh chỉ có trong `services/user-service/internal/imaging` nên service khác không dùng được.

## 2. Quyết định

| # | Nội dung |
|---|---|
| D1 | Package mới `packages/go-imaging` (cùng khuôn `go-filescan`: `replace` trong go.mod, `COPY` trong Dockerfile). asset-service và job-service thêm dependency `golang.org/x/image v0.45.0` (bản đã duyệt ở user-service). user-service không đổi |
| D2 | Mọi ảnh được giải mã rồi mã hoá lại trước khi phục vụ, để bỏ EXIF/GPS và phá file polyglot. Ảnh tài sản ra JPEG q85: `thumb` rộng 480 và `lg` cạnh dài 1600. Logo ra PNG nằm gọn trong ô 256×256, giữ nền trong suốt, không cắt. Không phóng to ảnh nhỏ |
| D3 | File vào ≤ 5MB, mỗi cạnh ≤ 4096px. Đọc header (`DecodeConfig`) trước khi giải mã để chặn "bom ảnh". Tối đa 2 lần xử lý ảnh cùng lúc mỗi process; hết chỗ ⇒ 503 (`IMAGE_BUSY` ở asset-service, `SCAN_UNAVAILABLE` ở job-service), web tự thử lại |
| D4 | Ảnh tài sản lưu ở cột JSONB `assets.images`, mảng có thứ tự `[{id,w,h,status,requested_at}]`, tối đa 8 ảnh chưa bị từ chối. Ảnh bìa công khai là ảnh `approved` đầu tiên |
| D5 | Bytes ảnh tài sản nằm ở bucket mới `asset-media` (private), key `media/<asset>/<img>/{thumb,lg}.jpg`, không mã hoá (dữ liệu công khai). `asset-originals` vẫn chỉ chứa ciphertext |
| D6 | `GET /api/v1/assets/:id/images/:img/:size` không cần đăng nhập. Chỉ trả ảnh `approved` của asset chưa xoá mềm. Header `Cache-Control: public, max-age=3600`, `nosniff`, `Content-Security-Policy: default-src 'none'` |
| D7 | Logo job là đính kèm `purpose = 'logo'`, đi qua Inspect + ClamAV như mọi file. `jobs.logo_id` trỏ tới logo hiện hành. Logo mới chỉ thay logo cũ sau khi qua kiểm duyệt (D10); lúc đó logo cũ bị xoá mềm trong cùng transaction. Logo không tính vào hạn mức file |
| D8 | Logo **chỉ hiện với job `public`**. Với job `anonymous`/`nda`, `logo_id` bị bỏ khỏi mọi response (kể cả của chủ job) và `GET /jobs/:id/logo` trả 404. Đây là ngoại lệ có chủ đích của `readAccess` |
| D9 | Ảnh yêu cầu là đính kèm `brief` có `mime_type` là ảnh. Web tải bằng `fetchRaw` → `blob:` URL, cache trong phiên. Job NDA vẫn ghi `access_log` mỗi lần tải |
| D10 | **Kiểm duyệt NSFW tự động ở ai-service** bằng một model phân loại ảnh mã nguồn mở đã được train sẵn, chạy local trên CPU. Không train mới, không gọi LLM, không gửi ảnh ra dịch vụ ngoài. Model được đưa vào image qua `ai-artifacts` (khoá sha256 trong `artifacts.lock`). Luồng async trên exchange `fdasmart.events`: service chủ ảnh phát `image.moderate` `{event_id, kind, ref_id, parent_id, image_url, occurred_at}` qua outbox (`image_url` là presigned GET 1 giờ tới bản thu nhỏ). ai-service là hàm thuần (không chạm DB) và phát `image.moderated.<kind>` `{ref_id, parent_id, kind, verdict: safe\|nsfw\|error, score, model}`. `score ≥ NSFW_THRESHOLD` ⇒ `nsfw`. **Fail-closed:** chỉ ảnh `approved` mới tới người khác. Khi kết quả là `error` hoặc message bị mất, ảnh giữ `pending`; sweeper gửi lại sau `MODERATION_RETRY_AFTER` |
| D11 | Kiểm duyệt áp cho ảnh tài sản, logo job và ảnh brief. File không phải ảnh giữ luồng cũ. Ảnh bị từ chối thì xoá bytes ngay, giữ bản ghi để chủ ảnh thấy lý do. **Không tính strike** |
| D12 | Model chỉ bắt ảnh khoả thân hoặc tình dục. Ảnh bạo lực, thù ghét, ảnh không liên quan dựa vào báo cáo vi phạm của Module 06 (ADR-006) |
| D13 | Ảnh tài sản chọn được ngay ở bước 1 form đăng. Trình duyệt giữ file và tải lên sau khi asset được tạo. Bước 3–4 và màn sửa vẫn thêm, xoá, đổi bìa được |

**Ngoài phạm vi:** app Flutter; màn admin duyệt tay ảnh nghi ngờ; đổi thứ tự ảnh tuỳ ý (chỉ có "đặt làm ảnh bìa"); chuyển avatar của user-service sang `go-imaging` và cho avatar qua kiểm duyệt.

## 3. Số liệu (đo ngày 03/11/2026)

- **Model:** `Falconsai/nsfw_image_detection` (ViT-base, Apache-2.0), revision `96cb0d0342c7afb80cab76ecc58b265fa44da256`. Nhãn `normal`/`nsfw`. Ba file `config.json`, `preprocessor_config.json` và `model.safetensors` (343MB) được ghim sha256 trong `scripts/ai-artifacts.sh` và đóng gói vào `ai-artifacts-v2`.
- **Thư viện:** thêm `pillow==12.3.0` vào ai-service (owner duyệt 03/11/2026). Image cũ không có Pillow.
- **Ngưỡng `NSFW_THRESHOLD`:** 0.8.
- **Tỉ lệ báo nhầm:** 0/241 ảnh hợp lệ ở mọi ngưỡng 0.5, 0.7, 0.8 và 0.9 (`scripts/eval_nsfw_fpr.py`). Bộ ảnh gồm ảnh UI và frame video ra mắt Prova (194), ảnh public của web (26), docs (12), asset mobile (7) và ảnh tham khảo (2); không commit. Điểm cao nhất 0.0169 (logo), p95 0.0041.
- **Recall chưa đo:** repo không giữ ảnh NSFW. Owner có thể tự chạy `eval_nsfw_fpr.py <ảnh hợp lệ> --nsfw <thư mục ảnh NSFW>` trên máy mình.
- **RAM:** ai-service lúc rảnh (đã nạp index similarity, chưa warm translator) là 654MiB với image cũ và 1.017GiB với image mới, tức thêm khoảng 370MiB. Production theo ADR-030 là 1.74GB + 0.37GB ≈ 2.1GB, dưới giới hạn 3g.
- **Thử đầu-cuối** (RabbitMQ tạm + image mới): `image.moderate` → `image.moderated.asset`/`.job` với verdict `safe`; URL hỏng trả `error`; `kind` lạ bị bỏ, không có kết quả.
- **Kiểm thử khi code xong (04/11/2026, nhánh `feature/media-images`):**
  - `packages/go-imaging`: 11 test, coverage 88%. ai-service: 249 passed, 44 skipped.
  - asset-service: usecase coverage 85.3%; E2E `e2e_images.py` 29/29 (chạy hai lần), `e2e_p5.py` 31/31.
  - job-service: toàn bộ `go test -p 1` xanh, usecase coverage 87.7%, `-race` sạch trên 29 test mới; api-gateway `go test` xanh.
  - E2E `e2e_job.py` 142/142 (đoạn 25 thêm 8 assert, ai-service thật với model NSFW).
  - Web: 100 file, 1193 test xanh; typecheck và build sạch.

## 4. Hệ quả

- Thêm `golang.org/x/image` vào hai service và trọng số model (~350MB) vào bộ `ai-artifacts`.
- ai-service tốn thêm RAM để giữ model. Khi ai-service ngừng chạy, ảnh mới không hiện cho tới khi ai-service chạy lại. Đây là đánh đổi có chủ đích của fail-closed.
- Bản thu nhỏ của ảnh brief thuộc job NDA nằm ở dạng plaintext trong bucket staging cho tới khi có kết quả kiểm duyệt. Mức lộ này tương đương file người dùng vừa tải lên trước khi được seal, và bản thu nhỏ bị xoá sau khi có kết quả.
- Model có thể báo nhầm. Người dùng bị từ chối nhầm chỉ cần chọn ảnh khác; không bị phạt.
