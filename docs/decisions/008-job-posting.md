# ADR-008 — Đăng Job: job có lưu trữ + AI Matching thật, đính kèm quét malware, thuê/escrow theo job hoãn

- **Trạng thái:** Chấp nhận (13/10/2026)
- **Người quyết định:** Tuan (owner), đề xuất bởi Claude Code
- **Phân tích gốc:** [Phan_tich_Plan_Dang_Job.md](../research/Phan_tich_Plan_Dang_Job.md) (§5 D1–D12, §9 an toàn file và link, §10 mở rộng loại tài sản). Phần nào xung đột thì ADR này thắng.
- **Kế hoạch triển khai:** [2026-10-13-job-posting.md](../superpowers/plans/2026-10-13-job-posting.md)
- **Liên quan:** [ADR-003](003-asset-management-v2.md) (M03), [ADR-004](004-escrow-dual-rail.md) (M05, U2 bỏ luồng Job), [ADR-005](005-passwordless-auth.md), [ADR-006](006-dispute-violation.md) (M06, luồng evidence được tái dùng)

## Bối cảnh

Luồng Job hiện chỉ là mockup frontend: không có `job-service`, các view không gọi API, dữ liệu là hằng số trong file (xem phân tích §2). Phần duy nhất đã có backend thật là AI Matching trong `ai-service`.

Mockup còn mâu thuẫn với các quyết định đã chốt (phân tích §3):
- Tiền tệ `USDC / USDT / ETH`, trong khi ADR-004 dùng hai rail VND-QR và ví AVAX, và `scope-decision.md` cấm dùng crypto làm phương tiện thanh toán hàng hoá.
- "Gas fee Arbitrum" (mạng thật là Avalanche Fuji) và "Phí sàn 0%" (escrow thật thu `feeBps`).
- Escrow theo mốc 1/2/3 (escrow-service chỉ có đơn mua asset, không có milestone) và hai màn tự mâu thuẫn về lúc khoá tiền.
- Bước 4 "AI Giá" là số cố định: "AI Valuation Engine v3.2", "82/100", "96.8%".
- Luồng kết thúc ở màn Matching, không có bước thuê, nên không có chỗ sinh `job.proposal_accepted`.

ADR-004 U2 đã **bỏ luồng Job** vì repo chưa có job-service. ADR này **mở lại Job ở phạm vi tối thiểu**: job có lưu trữ, file đính kèm an toàn, AI Matching với freelancer thật, proposal ở mức tối thiểu. Thuê và escrow theo job vẫn ngoài phạm vi, nên U2 vẫn đúng cho phần escrow.

Ngoài ra phân tích §9.3 phát hiện hai lỗi **có sẵn** ở module đã đóng, ảnh hưởng trực tiếp tới việc cho phép đính kèm: ClamAV mặc định trả `OK` cho file mã hoá hoặc vượt giới hạn quét ("tự PASS"), và `cleanFilename` để lọt ký tự bidi (RTLO, U+202E).

## Quyết định

### D1–D13

| # | Quyết định |
|---|---|
| D1 | **(b)** Job tối thiểu có lưu trữ + AI Matching thật. Thuê và escrow theo job hoãn. |
| D2 | **VND chỉ để hiển thị.** Luồng job không có USDC/USDT/ETH và không hứa thanh toán crypto. Tiền là `int64` VND. |
| D3 | Escrow khoá **lúc chấp nhận proposal**, không khoá lúc đăng. Chưa có tác dụng ở bản này vì chưa có thuê; chỉ đổi câu chữ UI (U1). |
| D4 | **Không milestone** ở bản này. Thêm khi làm thuê/escrow theo job. |
| D5 | **Giữ UI "AI Giá" (bước 4) và nút "AI tối ưu mô tả"**, gắn nhãn **"Ước lượng tham khảo — demo"**. Con số tính từ chính ngân sách/dữ liệu client nhập, không phải mô hình. Bỏ "AI Valuation Engine v3.2", "82/100", "96.8%" và mọi hằng số 300–420 / 450–650 / 750–1,200. AI Pricing thật định giá asset, chưa validate cho giá thuê theo job (phân tích §4.2). **Thay bởi [ADR-009](009-job-budget-pricing.md) (15/10):** bước 3–4 dùng ngân sách gợi ý từ job Upwork thật; mức demo chỉ còn là đường lùi khi ai-service không trả lời. |
| D6 | **Không hiển thị phí sàn** trong luồng job. Khi có thuê, phí lấy từ cấu hình escrow (`feeBps`), không hard-code. |
| D7 | Taxonomy cố định, xem bảng "Taxonomy" dưới. FE, BE và AI dùng chung một tập giá trị. |
| D8 | Vai trò dùng bảng "Vai trò" dưới. Một tài khoản có thể là cả client lẫn freelancer (`BOTH`); user-service đã có `PUT /me/role`. |
| D9 | **Cho phép** file đính kèm mô tả dự án, theo allowlist tối thiểu và quét theo phân tích §9. |
| D10 | **Bỏ** `.psd .ai .sketch .fig`, `.rar`, `.doc` (và `.svg`). Job UI/UX dùng **link Figma** hoặc bản xuất PDF/PNG. |
| D11 | Sửa ClamAV "tự PASS" + RTLO ở **Bước 0 của Phase 2**, trước mọi code job-service. |
| D12 | Link/liên hệ ngoài bị gắn cờ → **hậu kiểm**: job vẫn `open`, vào hàng chờ kiểm duyệt, moderator đóng qua `close`. Không có trạng thái `pending_review` ở bản đầu. Chuyển sang tiền kiểm khi số cờ/ngày hoặc thời gian xử lý hàng chờ vượt khả năng hậu kiểm. |
| D13 | **Proposal tối thiểu:** freelancer gửi và rút proposal; client xem danh sách ứng viên và thấy số ứng viên thật. **Không** accept, thuê hay escrow. Proposal không có đính kèm (chưa có pipeline file riêng); cover letter được quét link như mô tả. |

### Quyết định kỹ thuật

| # | Quyết định |
|---|---|
| K1 | **`services/job-service`** mới (Go + Fiber, cổng 8088, schema Postgres `job`), theo layered architecture và mẫu `dispute-service`. Bảng `jobs` soft delete (`deleted_at`). Đi qua API Gateway. |
| K2 | **`packages/go-filescan`**, chỉ dùng stdlib, tách từ `scan/clamd.go` (hai bản giống hệt ở asset-service và dispute-service) cùng hàm phân loại `Heuristics.*` và `CleanFilename` (lần dùng thứ ba nên đáng tách). Asset-service và dispute-service chuyển sang dùng package này (plan Task 1–3). |
| K3 | **Không file nào tự PASS (fail-closed).** clamd lỗi ⇒ file giữ `pending` và API trả 503 `SCAN_UNAVAILABLE`; file `rejected` không bao giờ hiện cho freelancer. Cảnh báo heuristic của ClamAV (`Heuristics.*`) được tách khỏi "malware xác nhận": ở job và evidence ⇒ `rejected`; ở asset-service upload bị từ chối với lý do tiền tố `HEURISTIC: `, và khi quét lại lúc kiểm integrity (luồng dispute) heuristic **không** tính là malware. Asset-service không có đường kiểm duyệt riêng cho heuristic. Cơ chế chi tiết: plan Task 3. |
| K4 | **Event duy nhất thêm ở bản này là `profile.match_card`:** user-service ghi outbox cùng transaction với event profile hiện có, qua RabbitMQ (`fdasmart.events`) tới ai-service. **job-service chưa phát event `job.*`** (không có outbox/RabbitMQ publisher trong service; xem Hoãn). Không gọi service-to-service trực tiếp. |
| K5 | **AI Matching với freelancer thật:** card freelancer đi user-service → outbox → RabbitMQ → ai-service, upsert/remove vào index BM25 (lưu file, ghi nguyên tử). Index production bắt đầu rỗng, chỉ chứa freelancer thật; pickle Upwork chỉ còn dùng cho benchmark offline. Gateway chỉ mở `POST /api/v1/matching/match` (RequireAuth, 30 lượt/phút mỗi account), **không** mở `/matching/freelancer/register`. Index rỗng hoặc ai-service không chạy ⇒ API trả 200 với `matches: []` hoặc lỗi rõ ràng, **không fallback sang dữ liệu mẫu**. Route này và consumer `profile.match_card` **thay** `POST /jobs/:id/matches` và consumer `profile.updated`/`profile.created` ở phân tích §6 Phase 3. |
| K6 | **Web** nối API qua `apps/web/lib/jobs.ts` (TanStack Query, theo mẫu `lib/assets.ts`). Không thêm package npm. Chuỗi song ngữ đi qua object `t`/`isVN` sẵn có. |

### Taxonomy (D7)

| Trường | Giá trị |
|---|---|
| `category` | `design`, `programming`, `blockchain`, `writing`, `marketing`, `music` |
| `level` | `beginner`, `intermediate`, `expert` |
| `project_type` | `one_time`, `long_term` |
| `budget_type` | `range`, `fixed` |
| `job.status` | `draft`, `open`, `closed` |
| `attachment.scan_status` | `pending`, `clean`, `rejected` |
| `reject_reason` | `type_mismatch`, `archive`, `macro`, `active_content`, `infected`, `heuristic`, `size` |

`asset_type` (dạng sản phẩm, quyết định pipeline kiểm file) tách khỏi `category` (lĩnh vực, phục vụ matching). Bản này chỉ cần trục `category`; trục `asset_type` thiết kế khi mở rộng (phân tích §10).

### State machine Job

```
∅ → draft
draft  → open        (publish; publish lần hai trên job đã open trả 200 với job hiện tại)
draft  → closed
open   → closed      (client đóng, hoặc moderator đóng với lý do moderation)
closed → (không đi tiếp; đóng lần hai trả job như cũ)

soft delete: chủ job xoá được ở mọi trạng thái (`deleted_at`)
```

Bản sau mới thêm `in_progress`, `completed` (tab "Đang làm / Hoàn thành" luôn trống ở bản này, xem U7). Sửa job `draft` kiểm theo `ValidateDraft`, job `open` kiểm theo `ValidatePublish`, job `closed` không sửa được (409 `INVALID_STATE`). Job `open` ai cũng xem được; `draft`/`closed` chỉ chủ job hoặc moderator.

### Vai trò (D8)

Lấy từ `goauth.Identity.Roles`.

| Hành động | Vai trò |
|---|---|
| Tạo, sửa, đóng job | `CLIENT` hoặc `BOTH` |
| Ứng tuyển (gửi/rút proposal) | `FREELANCER` hoặc `BOTH` |
| Hàng chờ kiểm duyệt | `MODERATOR` hoặc `ADMIN` |

Với thao tác chỉ chủ job được làm (sửa, publish, đóng, xem proposal), người không phải chủ job nhận `NOT_FOUND` (không lộ sự tồn tại); thiếu vai trò nhận `FORBIDDEN`. Ứng tuyển job của chính mình ⇒ 403 `OWN_JOB`.

### Giới hạn `[GIẢ ĐỊNH]` (chốt trong ADR này, đặt trong config)

| Trường | Giới hạn |
|---|---|
| `title` | 10–120 ký tự |
| `description` | 50–5000 ký tự |
| `skills` | 1–15 mục, mỗi mục ≤ 50 ký tự |
| `deliverables` | 1–10 mục, mỗi mục ≤ 200 ký tự |
| `target_audience` | ≤ 300 ký tự |
| Ngân sách | 100.000–2.000.000.000 VND; min ≤ max; `fixed` thì min = max |
| `duration_days` | 1–365 |
| `deadline` | sau hôm nay theo giờ `Asia/Ho_Chi_Minh`, tối đa +365 ngày |
| Đính kèm | ≤ 10 file/job, ≤ 52428800 byte/file |
| Link upload | TTL 15 phút |
| Quét lại | khi lần quét cuối đã quá 168h |
| Khoá đăng job | ≥ 2 file bị từ chối vì `infected` trong 720h (`heuristic` không tính, xem phụ lục) |
| Tạo job mới | ≤ 10 job/client trong 24h |
| Proposal | giá 100.000–2.000.000.000 VND; 1–365 ngày; cover letter 50–1000 ký tự |

Rate limit mọi endpoint của job-service: đọc 120/phút, ghi 30/phút, upload 20/phút; khoá theo account, nếu không có thì theo IP từ `X-Forwarded-For` (do gateway đóng dấu).

### An toàn file đính kèm và link (tóm tắt quyết định, phân tích §9)

Mọi file và link người dùng đưa vào đều là dữ liệu không tin cậy. Đây chỉ là các quyết định; hằng số, danh sách chặn và luồng chi tiết nằm ở plan để không trôi lệch: allowlist và luật zip/docx/PDF ở **Task 2**, ClamAV/RTLO ở **Task 3**, kiểm link Figma và gắn cờ link ở **Task 5**, luồng upload/tải về ở **Task 7**.
- **Allowlist đuôi** `.png .jpg .jpeg .webp .pdf .docx .zip`; cặp *(đuôi, magic byte)* phải khớp, không tin `Content-Type` (D9, D10). File vi phạm luật kiểm bị `rejected` (không chỉ gắn cờ) với một `reject_reason` trong taxonomy: sai loại ⇒ `type_mismatch`, zip nguy hiểm ⇒ `archive`, `.docx` có macro/ActiveX/OLE nhúng ⇒ `macro`, PDF có nội dung chủ động (script, launch, file nhúng) ⇒ `active_content`.
- **Quét chạy nền ngay khi upload**; publish chỉ là cổng kiểm: còn file `pending` ⇒ 409 `ATTACHMENTS_PENDING` kèm `details.pending_ids`. Chủ job xoá được file `pending` bị kẹt.
- **Chỉ file `clean`** được phục vụ cho người khác, và chỉ cho tài khoản **đã đăng nhập** (khách xem được danh sách file nhưng tải về là 401), tải về (không render inline), quét lại khi lần quét cuối quá 168h.
- **Strike:** upload `infected` ghi audit + cộng strike; đạt ngưỡng ⇒ 403 `POSTING_BLOCKED`. `heuristic` (mã hoá, macro, vượt giới hạn quét) vẫn `rejected` nhưng **không** là strike.
- **Không** upload file lên VirusTotal (lộ brief của client).
- **Link Figma** là ô riêng, kiểm theo luật chặt và **chặn cứng** nếu sai; server **không fetch** link (SSRF).
- **Link khác** trong mô tả/cover letter: **không chặn, gắn cờ kiểm duyệt**; cờ tính lại **mỗi lần sửa**, kể cả job đã `open` (D12).
- **ClamAV (D11, F1):** bật cờ fail-closed trong `clamd.conf` và ConfigMap `clamd-config` (file mã hoá, vượt giới hạn quét, macro OLE2, heuristic).
- **RTLO (D11, F2):** `CleanFilename` bỏ ký tự định dạng nhóm `Cf` (bidi, U+202E) và từ chối đuôi kép kiểu `*.pdf.exe`.

### Mã lỗi

| Mã | HTTP |
|---|---|
| `VALIDATION_ERROR` (`error.details = {"fields":{"<field>":"<msg>"}}`; upload không khớp cũng trả mã này) | 400 |
| `FORBIDDEN`, `POSTING_BLOCKED`, `OWN_JOB` | 403 |
| `NOT_FOUND` | 404 |
| `INVALID_STATE`, `ATTACHMENTS_PENDING`, `ATTACHMENT_LIMIT`, `ALREADY_APPLIED` | 409 |
| `RATE_LIMITED` | 429 |
| `SCAN_UNAVAILABLE` | 503 |

Response theo envelope chuẩn `{success, data, error, meta}`.

### Thay đổi UI (U1–U8, owner duyệt 13/10/2026)

Giữ nguyên class Tailwind, hiệu ứng `motion` và bố cục hiện có; chỉ đổi các mục dưới.

| # | Màn | Thay đổi |
|---|---|---|
| U1 | Wizard B3 | Ô chọn tiền tệ USDC/USDT/ETH → hiển thị cố định **VND**. Bỏ dòng "Gas fee Arbitrum" và "Phí sàn 0%". Bỏ ô chọn mốc escrow 1/2/3 (D4). "Tổng ký quỹ cần nạp" → "Ký quỹ khi bạn chấp nhận ứng viên" (D3). |
| U2 | Wizard B2 | Ô mới "Link thiết kế (Figma)" dưới dropzone. Mỗi file có chip trạng thái *Đang quét / An toàn / Bị từ chối + lý do* và nút xoá. Định dạng hẹp lại thành `.pdf,.png,.jpg,.jpeg,.webp,.docx,.zip`. |
| U3 | Wizard B4 + màn AI Suggest | Badge "Ước lượng tham khảo — demo". Bỏ "AI Valuation Engine v3.2", "82/100", "96.8%". Ba mức giá tính từ ngân sách client nhập (D5). |
| U4 | Wizard | Form khởi tạo **rỗng**, placeholder thay dữ liệu mẫu. Lỗi kiểm tra hiện qua toast có sẵn thay cho `alert()`. |
| U5 | AI Matching | Card chỉ hiển thị dữ liệu có thật: tên, avatar, headline, rating, skills, % khớp. Ẩn earned / NFTs / wallet / github. Thêm trạng thái rỗng và lỗi. |
| U6 | Job list + wizard | Tab danh mục theo đúng taxonomy: `dev` → Programming, thêm tab Blockchain. Wizard thêm option Âm nhạc. |
| U7 | Manage jobs | Tab *Đang làm / Hoàn thành* luôn trống, có empty state. Số ứng viên là số thật; bấm vào mở panel danh sách proposal (UI mới, nhỏ) (D13). |
| U8 | Apply job | Bỏ ô đính kèm trong form ứng tuyển (proposal chưa có pipeline file). Thêm khối "Tài liệu của client" để tải các file đã sạch. |

Mọi thay đổi hiển thị trong U1–U8 phải qua skill `frontend-design:frontend-design` trước khi sửa.

## Hệ quả

- **Thêm một service mới** (`job-service`) và hai khối dùng chung: `packages/go-filescan`, event `profile.match_card`. Kéo theo `docker-compose.yml`, `.dockerignore` (whitelist `!services/job-service/`), Makefile, CI, manifest k8s, bucket MinIO `job-staging` / `job-attachments`, route gateway.
- **Sửa module đã đóng M03 (asset-service) và M06 (dispute-service)** ở Part A: chuyển sang `packages/go-filescan`, bật cờ ClamAV, sửa RTLO. Sau Part A **bắt buộc chạy lại E2E của M03 (`e2e_p3.py`) và M06 (`e2e_dispute.py`)**, cả hai ở `services/asset-service/test/e2e`, rồi cập nhật hai `HANDOVER.md`. Cấu hình ClamAV mới có thể làm một số file trước đây "sạch" (ZIP/PDF có mật khẩu, file vượt giới hạn quét) bị từ chối, nên đây là thay đổi hành vi có chủ ý, không phải hồi quy.
- **Sửa user-service** (phát `profile.match_card`) và **ai-service** (consumer + index lưu file); card chỉ làm mới khi sửa profile/skills, đổi persona hoặc suspend phải chờ lần sửa sau hoặc `make matching-backfill`.
- **Trần đã biết (ghi lại, không giấu):** index matching nằm trong bộ nhớ từng process và `add_one` rebuild toàn bộ ⇒ chạy **một replica** ai-service (k8s: `replicas: 1`, `Recreate`, index trên PVC `ai-matching-data`); ranking chỉ dùng text + skills, ngân sách và level chưa ảnh hưởng (UI không hứa "match theo ngân sách"); file đính kèm đọc cả vào RAM (trần 50MB); heuristic PDF tìm chuỗi thô nên tên mã hoá `#xx` có thể lọt (dựa vào heuristic của ClamAV).
- Số liệu "AI Giá" trong UI là ước lượng demo; phải luôn gắn nhãn, không được trình bày như kết quả mô hình.
- Khi thêm module vào bảng "Module đã hoàn tất" của `CLAUDE.md` (chỉ sau khi owner duyệt checkpoint cuối), dòng Job trỏ tới `services/job-service/HANDOVER.md` và ADR này.

## Phụ lục: sửa sau review cuối (15/10/2026)

Các quyết định của controller (ruling 38–42) trong đợt sửa cuối, có hiệu lực thay cho chỗ tương ứng ở trên:
- **Ruling 38:** gateway trả **JSON thô của ai-service** cho `POST /matching/match` (không bọc envelope); web đọc thân thô (`fetchRaw` → `.json()`), lỗi vẫn là `ApiError`.
- **Ruling 39:** chỉ `reject_reason = 'infected'` là strike. `heuristic` nghĩa là "không kiểm tra được an toàn" (file mã hoá, macro, vượt giới hạn quét), không phải malware: vẫn `rejected`, không bao giờ hiện cho freelancer, nhưng không khoá đăng job, và UI không gọi nó là mã độc.
- **Ruling 40:** tải file đính kèm cần **tài khoản đã đăng nhập** bất kỳ (gateway RequireAuth); xem job và danh sách file vẫn mở cho khách.
- **Ruling 41:** quét lại lúc tải mà ClamAV trả `Heuristics.Limits.*` (không quét xong) ⇒ 503 `SCAN_UNAVAILABLE`, file **giữ nguyên** (`clean`, bản mã còn), không bị từ chối hay xoá.
- **Ruling 42:** chặn zip có quá nhiều entry **trước** `zip.NewReader` (đọc bản ghi cuối, kể cả zip64, và đếm chữ ký central directory) để một upload không làm job-service hết RAM; tối đa 2 lượt `Complete` và 4 lượt tải đồng thời mỗi process; k8s job-service 1Gi + `GOMEMLIMIT` 900MiB.
- **Matching:** request giới hạn như job (title ≤ 120, description ≤ 5000, ≤ 15 skill × 50 ký tự, `top_k` 1–50); freelancer không chung từ nào với job (bỏ qua hư từ tiếng Anh như a/in/for) không được trả về (lọc theo từ chung, không theo điểm BM25 vì chỉ mục nhỏ cho điểm ≤ 0 cả với kết quả đúng).

## Hoãn (ngoài phạm vi ADR này)

- **Thuê và escrow theo job:** chấp nhận proposal, sinh `job.proposal_accepted`, escrow theo `job_id`/`proposal_id`, nghiệm thu, đánh giá, tranh chấp theo job. Đụng tới M05/M06 đã đóng; cần ADR riêng và xin ý kiến pháp lý về thanh toán crypto cho dịch vụ tại Việt Nam trước khi làm.
- **Milestone** (D4).
- ~~**AI giá thật cho job** (D5)~~: đã làm ở [ADR-009](009-job-budget-pricing.md) bằng job Upwork; còn mở là thay bằng job Prova thật khi đủ dữ liệu.
- **UI kiểm duyệt:** bản này chỉ có API hàng chờ (`GET /moderation/jobs`, `POST /moderation/jobs/:id/close`).
- **`pending_review` / tiền kiểm** (D12): thêm khi hậu kiểm không theo kịp.
- **Đính kèm trong proposal** (portfolio): khi làm sẽ dùng đúng pipeline này, không viết riêng.
- **Các loại tài sản số khác** (ảnh/âm thanh/video/3D/model ML, phân tích §10): bảng "file profile" `asset_type → {đuôi+magic, inspector, max size}` và taxonomy hai trục `asset_type`/`category`.
- **Kiểm trùng/đạo nhái** cho job thiết kế/nhạc/3D (similarity hiện chỉ có `module3_code`).
- **Tra Google Safe Browsing / VirusTotal hash** và xác minh quyền xem Figma qua Figma API: là dịch vụ ngoài, cần duyệt riêng.
- **Event `job.*`** (`job.published`, `job.closed`): chưa phát; thêm outbox khi có consumer đầu tiên.
- **Thông báo** cho client khi có proposal mới (cần event `job.*` ở trên và consumer ở notification-service).
