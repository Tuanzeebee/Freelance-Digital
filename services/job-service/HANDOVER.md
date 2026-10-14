# Module Job Posting — job-service: Handover

> **Trạng thái:** ĐANG LÀM — Part A (go-filescan, vá ClamAV/RTLO) và Part B (job-service Task 4–9) xong, proposal tối thiểu (Task 10) xong, E2E 34/34, đang chờ **CHECKPOINT B**. Chưa làm: AI Matching (Task 11–13), nối UI (Task 14–18), khép module (Task 19). Sửa dòng này mỗi khi xong một phần.
> **Đọc file này trước** khi sửa bất cứ gì liên quan tới job, file đính kèm của job, link Figma/link bị gắn cờ, khoá đăng job (`POSTING_BLOCKED`) hay hàng chờ kiểm duyệt job, dù người sửa là người hay AI.
> Tài liệu liên quan:
> - Quyết định: [ADR-008](../../docs/decisions/008-job-posting.md). Phần nào xung đột thì ADR thắng.
> - Phân tích gốc: [Phan_tich_Plan_Dang_Job.md](../../docs/research/Phan_tich_Plan_Dang_Job.md) (§9 an toàn file và link).
> - Kế hoạch: [2026-10-13-job-posting.md](../../docs/superpowers/plans/2026-10-13-job-posting.md).
> - Package quét file dùng chung: [`packages/go-filescan`](../../packages/go-filescan).
> - E2E: [asset-service/test/e2e](../asset-service/test/e2e/README.md) (`e2e_job.py`).
> - Khuôn của file này: [dispute-service/HANDOVER.md](../dispute-service/HANDOVER.md).

---

## 1. Nguyên tắc không được phá

1. **Không file nào tự PASS (fail-closed).** Một file chỉ thành `clean` sau khi: khớp size + SHA-256 đã khai, qua `filescan.Inspect` (đuôi + magic byte + luật zip/docx/PDF), được clamd trả "sạch", và bản **đã mã hoá** nằm trong bucket `job-attachments`. clamd lỗi, hết giờ hay không với tới được ⇒ file **giữ `pending`**, API trả 503 `SCAN_UNAVAILABLE`. Không có nhánh nào ghi `clean` khi chưa quét. Đã thử tay trên stack E2E: dừng ClamAV ⇒ `complete` 503, DB `pending`, publish 409 `ATTACHMENTS_PENDING`, khách tải 404; bật lại ⇒ `complete` 200 `clean`.
2. **Inspection chạy trước clamd.** File bị `Inspect` từ chối (`type_mismatch`, `archive`, `macro`, `active_content`) không bao giờ tới clamd. File bị từ chối: **bytes bị bỏ, hàng DB giữ lại** làm bản ghi strike. File `rejected` không bao giờ hiện cho freelancer hay khách, và `Content` của nó là 404 cho **mọi người, kể cả chủ job**.
3. **Strike chỉ tính verdict lúc upload.** `CountStrikes` đếm file `infected`/`heuristic` mà `coalesce(scanned_at, created_at) < created_at + RescanAfter`. Verdict của lần quét lại (chỉ xảy ra khi lần quét cuối đã quá `RescanAfter` = 168h, tức là chữ ký mới bắt được file cũ) **không phải strike**. File đã bị chủ job xoá **vẫn tính**. Verdict không có `scanned_at` vẫn tính (fail-safe). Đủ `STRIKE_LIMIT` (2) trong `STRIKE_WINDOW` (720h) ⇒ 403 `POSTING_BLOCKED` ở tạo nháp, publish và xin link upload. `type_mismatch`/`archive`/`macro`/`active_content`/`size` **không** là strike.
4. **Cờ kiểm duyệt ẩn với người không phải chủ job hay moderator.** `publicJob` che `flags`/`flagged_at` bằng field rỗng `omitempty` nên JSON của khách **không có key** (không phải `null`). Đừng trả thẳng `entity.Job` cho người khác ở bất kỳ route mới nào; đi qua `toView`/`toPage`. Cờ tính lại ở **mỗi lần sửa**, kể cả job đã `open` (`applyInput` → `LinkFlags`); `flagged_at` giữ lần gắn cờ đầu tiên (`markFlagged`).
5. **Cổng tải file.** Tối đa `maxDownloads = 4` lượt tải đồng thời **mỗi process**, vì mỗi lượt giữ cả file (≤ 50MB) đã giải mã trong RAM và có thể đợi quét lại. Hết slot ⇒ 503 (dùng chung mã `SCAN_UNAVAILABLE`). Slot chỉ lấy **sau khi** id hợp lệ (`TestAttachmentContent_BadIDs_DoNotTakeASlot`). Tải về luôn là `Content-Disposition: attachment`, `X-Content-Type-Options: nosniff`, `Cache-Control: private, no-store`; `.docx` lấy MIME theo tên vì sniffer coi nó là zip.
6. **Cửa sổ upload 24h.** Link PUT sống 15 phút (`ATTACH_UPLOAD_TTL`), nhưng `Complete` còn được gọi tới 24h sau `Submit` (bucket staging tự xoá object sau 1 ngày). Quá 24h ⇒ `ErrUploadMismatch` (400 `VALIDATION_ERROR`, "upload window expired"). Size/hash lệch cũng trả mã này và **để file `pending`** để client PUT lại trong lúc link còn hạn.
7. **`RescanAfter` / `StrikeLimit` / `StrikeWindow` phải dương, nếu không constructor `panic`** (`mustStrikeSettings`, gọi trong cả `NewJobUsecase` và `NewAttachmentUsecase`). Giá trị 0 sẽ âm thầm tắt khoá đăng job, hoặc biến mọi verdict thành "quét lại" (không còn strike nào). `config.Load` cũng từ chối ≤ 0. Đừng bỏ guard để "cho test dễ"; test dùng giá trị dương (`settings_test.go`).
8. **Quyền do chữ ký gateway quyết định** (`goauth.InternalAuth`). Header `X-User-*` không có chữ ký trên route optional ⇒ khách; chữ ký sai ⇒ 401. Người không phải chủ job chạm vào thao tác của chủ ⇒ **404** (không lộ sự tồn tại); thiếu vai trò ⇒ 403 `FORBIDDEN`. Moderator đóng job qua cùng `Close` của chủ job, lý do được gắn tiền tố `moderation: `.
9. **Mã hoá tại chỗ:** AES-256-GCM, nonce ngẫu nhiên đứng đầu (`internal/crypto`), khoá `JOB_DATA_KEY` (base64 của 32 byte). Không đặt khoá thì dev dùng **khoá công khai** `devDataKey` (log WARNING); `APP_ENV=production` mà thiếu khoá ⇒ process không khởi động. Chưa có xoay khoá: đổi khoá là mất khả năng đọc file cũ.
10. **Không fetch link người dùng đưa vào** (SSRF). Link Figma là ô riêng, chặn cứng và chuẩn hoá (`NormalizeFigmaURL`: chỉ `https`, host `figma.com`/`www.figma.com`, kind ∈ file/design/proto/board/slides, key ≥ 10 ký tự alnum, bỏ mọi query trừ `node-id`). Link khác trong mô tả chỉ **gắn cờ**, không chặn. Không upload file lên VirusTotal (lộ brief của client).
11. **Tên chữ ký malware và `Detail` của `Inspect` chỉ vào log** (`SECURITY: ...`), không bao giờ vào response (có thể phản chiếu tên entry do kẻ tấn công chọn). Tên file luôn qua `filescan.CleanFilename` (bỏ ký tự `Cf` như U+202E, từ chối đuôi kép kiểu `*.pdf.exe`).
12. **Soft delete, không hard delete.** `jobs.deleted_at`, `attachments.deleted_at`. Hạn mức 10 job/ngày **đếm cả job đã xoá mềm** (xoá không trả lại hạn mức). Mọi thao tác nhiều bước chạy trong một transaction: `lockJob` (`FOR UPDATE`) cho Update/Publish/Close/Delete/Submit/Remove; `LockPosting` (advisory lock theo account) cho tạo nháp để strike + quota + insert không xen nhau; `lockAttachment` cho `Complete`/`Remove`/rescan.
13. **Tiền là VND `int64`.** Luồng job không có USDC/USDT/ETH và không có phí sàn (ADR-008 D2, D6).
14. **Test tích hợp chỉ chạy trên Postgres dùng một lần** (mục 5). Không bao giờ trỏ `TEST_DATABASE_URL` vào DB của stack dev (`freelance-digital`) hay làm E2E trên stack dev: strike và job test sẽ nằm lại ở đó cả tháng.

## 2. Việc từng phần

| Phần | Đã làm | Kiểm chứng |
|---|---|---|
| Task 0 | ADR-008 (D1–D13, K1–K6, giới hạn `[GIẢ ĐỊNH]`) | duyệt 13/10 |
| Task 1–3 (Part A, Bước 0) | `packages/go-filescan` (clamd client, `CleanFilename`, `Inspect`); asset-service và dispute-service chuyển sang package này; clamd bật cờ fail-closed (`HeuristicAlerts`, `AlertEncrypted`, `AlertOLE2Macros`, `AlertExceedsMax`, `AlertBrokenExecutables`); vá RTLO | CHECKPOINT A; `e2e_p3.py` 35/35, `e2e_dispute.py` 137/137 |
| Task 4 | Khung service `:8088`, migration `0001_jobs` (schema `job`), config fail-closed, compose/k8s/CI/Makefile/`.dockerignore`, bucket `job-staging`/`job-attachments` | build + health |
| Task 5 | `validate.go` (taxonomy, giới hạn, deadline theo giờ VN), `links.go` (Figma + cờ link) | unit |
| Task 6 | Repository + `JobUsecase`: nháp/sửa/publish/đóng/xoá/đọc/liệt kê, khoá đăng job, hạn mức, phân trang keyset | integration (`job_integration_test.go`) |
| Task 7 | `AttachmentUsecase`: presigned PUT, Complete (hash → Inspect → clamd → seal), Remove, Content + quét lại sau 168h | integration (`attachment_integration_test.go`) |
| Task 8 | Handler, rate limit (đọc 120 / ghi 30 / upload 20 mỗi phút), route gateway | `handler_test.go`, `proxy_test.go` |
| Task 9 | `e2e_job.py` + `compose.e2e.yml` + README + file này | **E2E 21/21**, chạy hai lần liên tiếp |

### Spec tests / Review Focus đã có test chặn

| # | Rủi ro | Test |
|---|---|---|
| 1 | Client đóng tab khi file đang upload ⇒ file kẹt `pending`, job không publish được | `TestAttachment_RemovePending_UnblocksPublish`; E2E 6a/6b (409 `ATTACHMENTS_PENDING` + `pending_ids`, rồi xoá file) |
| 2 | Sửa job đã `open` để chèn `t.me`/Zalo | `TestJob_UpdateOpenAddsContact_Flagged` |
| 3 | Bấm Publish hai lần / thử lại sau lỗi mạng | `TestJob_PublishTwice_Idempotent`; E2E 9 |
| 4 | Deadline sát nửa đêm (tính theo giờ Việt Nam) | `TestValidatePublish_DeadlineTodayVN_Rejected` |
| 5 | Index matching trống / ai-service chết | thuộc Task 12–13, **chưa làm** |

### E2E (`e2e_job.py`, qua gateway, tài khoản thật)

21 assert: 14 bước của brief (1–14, các bước 6/10/12 tách a/b/c/d) cộng một dòng setup. Phủ: nháp 201; PNG sạch qua presigned PUT → `clean` (`image/png`); EICAR trong zip → `rejected/infected` do ClamAV thật (`Eicar-Test-Signature`); zip chứa `setup.exe` → `rejected/archive`; `brief.rar` → 400 `fields.filename`; file khai nhưng chưa PUT → publish 409 `ATTACHMENTS_PENDING` kèm `pending_ids` → xoá 204; `figma.com.evil.io` → 400 `fields.figma_url`; Figma hợp lệ (chuẩn hoá, bỏ `utm_source`) + publish 200; publish lần hai 200 cùng `published_at`; khách thấy đúng 1 file, tải về đúng byte, `nosniff` + `attachment`; chủ job thấy 3 file, freelancer chỉ thấy 1; file EICAR 404 cho khách và chủ; freelancer `POST /jobs` 403; job `t.me/x` có cờ `off_platform_contact`, moderator thấy trong `/moderation/jobs` (client thường 403, khách không thấy key `flags`), moderator đóng ⇒ biến mất khỏi `/jobs`; tài khoản riêng upload hai EICAR ⇒ `POST /jobs` 403 `POSTING_BLOCKED`; MinIO `job-attachments` không chứa header PNG hay byte riêng của file.

**Không nằm trong E2E (đã có test integration/unit, không có trên stack thật):** quét lại sau 168h, cửa sổ 24h, giới hạn 10 file, hết slot tải, rate limit 429, hạn mức 10 job/ngày, giới hạn trường, `clamd` chết (đã thử tay, xem nguyên tắc 1).

## 3. Bản đồ code

| Muốn sửa | Mở file |
|---|---|
| Taxonomy, giới hạn trường, deadline giờ VN, `ValidateDraft`/`ValidatePublish` | `internal/usecase/validate.go` |
| Link Figma (`NormalizeFigmaURL`), cờ link (`LinkFlags`: phone, off_platform_contact, shortener, ip_host, punycode, download_link…) | `internal/usecase/links.go` |
| Vòng đời job: tạo nháp, sửa, publish, đóng, xoá, đọc, liệt kê (mine/open/flagged), cursor, khoá đăng job (`checkNotBlocked`), `mustStrikeSettings` | `internal/usecase/job_usecase.go` |
| Pipeline file: `Submit`, `Complete`, `verdict`, `Remove`, `Content`, `rescan`, `completeWindow`, `malware()` | `internal/usecase/attachment_usecase.go` |
| Sentinel error, `ValidationError`, `PendingError` | `internal/usecase/errors.go` |
| Proposal: `Submit` (khoá hàng job, bắt vi phạm unique index), `Withdraw`, `ListForJob`, `ListMine`, `validateProposal` | `internal/usecase/proposal_usecase.go` |
| SQL proposal + `ApplicantsCount` (một query gộp cho cả trang) | `internal/repository/proposals.go` |
| Handler proposal, `toProposal` (ẩn `flags` với người không phải moderator) | `internal/handler/proposals.go` |
| Vai trò (`isClient`, `isFreelancer`, `isModerator`; SUPER_ADMIN tính là ADMIN) | `internal/usecase/viewer.go` |
| Route, rate limit (`rateLimit`, `clientIP`), `fail()` (sentinel → mã HTTP), `jobRequest`, `publicJob`/`toView`, header tải về (`sendAttachment`), semaphore tải | `internal/handler/handler.go` |
| Envelope `{success,data,error,meta}` | `internal/handler/response.go` |
| SQL job, `CountStrikes`, `CountJobsSince`, `OpenJobs` (ILIKE), `FlaggedJobs`, advisory lock | `internal/repository/store.go` |
| SQL attachment (`CountAttachments` bỏ file rejected/đã xoá, `PendingAttachmentIDs`, lock) | `internal/repository/attachments.go` |
| Struct và JSON ẩn (`json:"-"` cho `storage_key`, `content_hash`, `uploaded_by`) | `internal/entity/job.go` |
| Mã hoá AES-256-GCM | `internal/crypto/seal.go` |
| MinIO: presign bằng endpoint **công khai**, mọi request thật qua endpoint nội bộ | `internal/storage/minio.go` |
| Rate limiter (Redis, khoá `job:rl:*`; **fail-open** khi Redis lỗi) | `internal/redisx/redis.go` |
| Env / mặc định / fail-closed ở production | `internal/config/config.go` |
| Wiring, `/health`, `/metrics` (hiện chỉ `job_service_up`), `BodyLimit` 64KiB | `main.go` |
| Schema | `migrations/0001_jobs.up.sql`, `0002_proposals.{up,down}.sql` (bảng `migrate`: `job_service_schema_migrations`) |
| Allowlist đuôi/magic, luật zip/docx/PDF, `CleanFilename`, client clamd | `packages/go-filescan/{inspect,name,clamd}.go` |
| Cờ fail-closed của clamd (đổi xong phải `--force-recreate clamav`) | `infrastructure/docker/clamav/clamd.conf` + ConfigMap `clamd-config` |
| Route gateway (`GET /jobs`, `/jobs/:id`, `/jobs/:id/attachments/:aid/content` optional; còn lại RequireAuth; đã forward sẵn `/me/proposals*`) | `services/api-gateway/internal/proxy/proxy.go` |
| Hạ tầng | `docker-compose.yml` (job-service, `minio-init`), `.dockerignore` (`!services/job-service/`), `Makefile` (`job`), `.github/workflows/ci.yml`, `infrastructure/k8s/{deployments,services,configmaps,secrets}/job-*` |
| E2E | `services/asset-service/test/e2e/e2e_job.py`, `compose.e2e.yml`, `README.md` |

## 4. API & cấu hình

**HTTP** (`/api/v1`, qua gateway; rate limit: đọc 120, ghi 30, upload 20 mỗi phút, khoá theo account hoặc IP từ `X-Forwarded-For`):
- Khách (optional auth): `GET /jobs?category=&q=&skills=a,b&cursor=` (chỉ job `open`, chỉ file `clean`), `GET /jobs/:id`, `GET /jobs/:id/attachments/:aid/content`.
- Client (`CLIENT`/`BOTH`): `POST /jobs` (201), `PUT /jobs/:id`, `POST /jobs/:id/publish`, `POST /jobs/:id/close {reason}`, `DELETE /jobs/:id` (204), `GET /me/jobs?status=&cursor=`, `POST /jobs/:id/attachments {filename,size,sha256}` (201 + `upload_url`), `POST /jobs/:id/attachments/:aid/complete`, `DELETE /jobs/:id/attachments/:aid` (204; xoá được ở mọi trạng thái, kể cả `pending`).
- Freelancer (`FREELANCER`/`BOTH`): `POST /jobs/:id/proposals {price_vnd,days,cover_letter}` (201), `GET /me/proposals` (mới nhất trước, kèm `job_title`/`job_status`, mọi trạng thái), `POST /me/proposals/:pid/withdraw` (200, gọi lại vẫn 200).
- Chủ job: `GET /jobs/:id/proposals` (chỉ proposal `submitted`, mới nhất trước, tối đa 200, chưa phân trang). Người khác (kể cả moderator) và job không tồn tại đều trả `NOT_FOUND`.
- Luật proposal: giá 100.000–2.000.000.000 VND, 1–365 ngày, cover letter 50–1000 ký tự (đếm rune sau TrimSpace, cấm control char trừ `
	`, UTF-8 hợp lệ). Job phải `open` (không thì `INVALID_STATE`); chủ job ứng tuyển ⇒ `OWN_JOB` 403 (kiểm trước trạng thái); đã có proposal `submitted` ⇒ `ALREADY_APPLIED` 409, bắt từ vi phạm unique index `uq_proposals_active` (không pre-check nên 2 request song song chỉ 1 thắng); rút rồi nộp lại được (tạo hàng mới). Đóng job không đổi proposal, vẫn rút được. `flags = LinkFlags(cover_letter)` nhưng **không trả về** trong response trừ moderator (`toProposal`). `applicants_count` = số proposal `submitted`, điền ở `Get`/`ListMine`/`ListOpen` bằng một query gộp mỗi trang.
- Moderator (`MODERATOR`/`ADMIN`/`SUPER_ADMIN`): `GET /moderation/jobs`, `POST /moderation/jobs/:id/close {reason}`.
- Lỗi: `VALIDATION_ERROR` 400 (`details.fields`), `FORBIDDEN`/`POSTING_BLOCKED`/`OWN_JOB` 403, `NOT_FOUND` 404, `INVALID_STATE`/`ATTACHMENTS_PENDING` (`details.pending_ids`)/`ATTACHMENT_LIMIT`/`ALREADY_APPLIED` 409, `RATE_LIMITED` 429, `SCAN_UNAVAILABLE` 503.

**Event:** job-service **chưa phát và chưa nhận event nào** (không có RabbitMQ, không có outbox). `job.*` hoãn tới khi có consumer đầu tiên (ADR-008 "Hoãn").

**Env** (mặc định là giá trị `[GIẢ ĐỊNH]` của ADR-008): `PORT` 8088, `DATABASE_URL`, `REDIS_URL` (db 4), `APP_ENV`, `INTERNAL_HMAC_SECRET` (phải trùng gateway; production từ chối giá trị dev), `MINIO_ENDPOINT`, `MINIO_PUBLIC_ENDPOINT` (host mà **trình duyệt** với tới; chữ ký presign gắn với host này), `MINIO_ACCESS_KEY`/`MINIO_SECRET_KEY`, `JOB_STAGING_BUCKET` ≠ `JOB_ATTACH_BUCKET`, `CLAMD_ADDR`, `ATTACH_MAX_BYTES` 52428800, `ATTACH_MAX_FILES` 10, `ATTACH_UPLOAD_TTL` 15m, `RESCAN_AFTER` 168h, `STRIKE_LIMIT` 2, `STRIKE_WINDOW` 720h, `JOBS_PER_DAY` 10, `JOB_DATA_KEY` (bắt buộc ở production).

## 5. Chạy kiểm tra

- **Unit + integration:** AppControl chặn `go test` trên host nên chạy trong container `golang:1.26-alpine`. Test tích hợp bị skip nếu thiếu `TEST_DATABASE_URL`. **Luôn dùng Postgres dùng một lần**, không bao giờ DB của stack dev:
  ```bash
  docker network create job-test 2>/dev/null || true
  docker run -d --rm --name job-test-pg --network job-test -e POSTGRES_USER=t -e POSTGRES_PASSWORD=t -e POSTGRES_DB=t postgres:16-alpine
  MSYS_NO_PATHCONV=1 docker run --rm --network job-test -v "$(pwd -W)/services/job-service/migrations:/migrations" migrate/migrate \
    -path=/migrations -database "postgres://t:t@job-test-pg:5432/t?sslmode=disable&x-migrations-table=job_service_schema_migrations" up
  MSYS_NO_PATHCONV=1 docker run --rm --network job-test -e TEST_DATABASE_URL='postgres://t:t@job-test-pg:5432/t?sslmode=disable' \
    -v "$(pwd -W):/src" -v gomodcache:/go/pkg/mod -w /src/services/job-service -e GOTOOLCHAIN=local golang:1.26-alpine go test ./... -v
  docker stop job-test-pg
  ```
  Test dùng id/tag ngẫu nhiên nên chạy lại trên cùng DB vẫn xanh. Handler test không cần DB.
- **E2E:** `services/asset-service/test/e2e/e2e_job.py` trên stack cô lập `-p p3e2e` (xem README ở đó). Chỉ cần postgres, rabbitmq, redis, mailhog, minio + minio-init, clamav, user-service, job-service, api-gateway. `compose.e2e.yml` đặt `job-service` ở cổng host 28088 và `MINIO_PUBLIC_ENDPOINT=localhost:29000`. Script tự xoá khoá `auth:rl:*` của user-service trong Redis của stack test. ClamAV lần đầu cần thời gian nạp chữ ký; `Complete` trả 503 trong lúc đó, script thử lại tối đa 120s.
- **Sau khi sửa code:** chạy `graphify update .`.

## 6. Bẫy đã gặp

- **EICAR phải nằm trong `.zip` (hoặc loại khác mà `Inspect` cho qua).** Đặt tên `.png`/`.pdf` cho file EICAR thì bị `type_mismatch` ngay ở `Inspect`, không bao giờ tới clamd, nên E2E tưởng đã thử ClamAV mà thật ra chưa. `eicar.txt` bên trong một zip hợp lệ thì tới clamd và ra `Eicar-Test-Signature` ⇒ `infected`.
- **E2E đăng ký tối đa 5 tài khoản/giờ/IP** (user-service `register` 5/giờ ⇒ 429), còn mỗi lần chạy cần 4 tài khoản. Script xoá `auth:rl:*` trong Redis db 0 của stack `p3e2e` trước khi đăng ký. Đừng chạy script trỏ vào môi trường nào khác `p3e2e`.
- **Tài khoản client và tài khoản "bị khoá" phải mới ở mỗi lần chạy.** Strike nằm 30 ngày: dùng lại email cố định thì lần sau Submit/POST /jobs bị 403 `POSTING_BLOCKED` ngay từ đầu.
- **Không có API cấp quyền staff.** Moderator trong E2E = `INSERT INTO account_roles` cho role `MODERATOR` (và tắt `CLIENT`) rồi **đăng nhập lại**: JWT cũ giữ nguyên danh sách role cho tới khi hết hạn (15'). Tương tự, đổi persona bằng `PUT /me/role` cần `POST /auth/refresh` để token có role mới.
- **Presigned URL gắn với host.** `MINIO_PUBLIC_ENDPOINT` sai (ví dụ `minio:9000` trong container) ⇒ `SignatureDoesNotMatch` khi trình duyệt PUT. Trình duyệt còn cần CORS trên MinIO (compose dev đặt `MINIO_API_CORS_ALLOW_ORIGIN`).
- **`Complete` trả 503 ngay sau khi stack khởi động** vì ClamAV chưa nạp xong chữ ký; đây là hành vi đúng (nguyên tắc 1). Client và script phải thử lại.
- **`api-gateway` có `depends_on` asset/escrow/dispute-service**, nên `up api-gateway` trên stack E2E khởi động luôn các service đó dù E2E job không dùng.
- **Đổi `clamd.conf` không có hiệu lực cho tới khi `docker compose … up -d --force-recreate clamav`.** ClamAV cần ~1.2GB RAM (WSL chỉ 6GB), build image từng cái một vì build song song làm Docker treo.
- **`.dockerignore` là whitelist:** service mới phải thêm `!services/<svc>/` (job-service đã có). Build context là gốc repo vì `go.mod` có `replace` tới `packages/go-auth` và `packages/go-filescan`.
- **Cổng host 5432 là Postgres native** (sai mật khẩu). Dùng Postgres trong network docker, hoặc Postgres dùng một lần ở mục 5.
- **Python trên Windows ghi CRLF.** Dùng `open(p, 'w', newline='')`. Nhiều file trộn CRLF và LF (README/compose của E2E là CRLF); script sửa file phải giữ kiểu xuống dòng của từng file. `gofmt -l` liệt kê file CRLF có sẵn, đó không phải lỗi mới.
- **`ErrUploadMismatch` trả 400 `VALIDATION_ERROR`** (giống dispute), không phải 409. Message giữ lý do ("nothing was uploaded yet", "upload window expired") nhưng bỏ call path (`mismatchMessage`).
- **Xoá file đang quét dở vẫn đúng.** `Remove` xoá object ở cả staging lẫn attachments **trong transaction** (lỗi storage ⇒ rollback ⇒ thử lại vẫn thấy hàng); `Complete` đang chạy song song sẽ thấy hàng biến mất ⇒ 404 và tự dọn bản mã nó vừa ghi.
- **Danh sách công khai chỉ nhận bộ lọc an toàn:** `q` ≤ 100 ký tự, `skills` ≤ 15 mục, không ký tự điều khiển/UTF-8 hỏng (NUL làm Postgres lỗi 22021 ⇒ 500 trên endpoint không đăng nhập). `q` được escape cho LIKE nên `%`/`_` là ký tự thường.

## 7. Trần đã biết (`ponytail:`)

Mỗi dòng dưới đây ứng với một comment `ponytail:` trong code (`grep -rn "ponytail:" services/job-service packages/go-filescan`):

| Chỗ | Trần | Nâng cấp khi |
|---|---|---|
| `attachment_usecase.go` (`Complete`, `Content`) | Cả file (≤ 50MB) nằm trong RAM, đã giải mã. Cổng 4 lượt tải/process là lớp bảo vệ | tăng `ATTACH_MAX_BYTES` hoặc cần nhiều replica ⇒ stream + seal theo chunk |
| `store.go` `OpenJobs` | `ILIKE '%q%'` quét bảng, chỉ khớp title | số job lớn ⇒ Meilisearch (đã có trong stack) |
| `store.go` `CountJobsSince` | Không index cho dòng đã xoá mềm | số job/client lớn ⇒ thêm index `(client_id, created_at)` |
| `links.go` `LinkFlags` | Chỉ heuristic; link không có scheme ngoài các domain liên hệ không bị quét | cờ bị lách trong thực tế ⇒ parser URL thật hoặc danh sách domain |
| `validate.go` `ValidateDraft` | Cũng từ chối số âm và min > max, vì CHECK của bảng sẽ biến chúng thành 500 | không cần đổi |
| `go-filescan/inspect.go` `pdfActiveToken` | Tìm token thô; tên mã hoá `#xx` (ví dụ `/Java#53cript`) lọt qua `Inspect`, backstop là heuristic PDF của ClamAV | bị lách thật ⇒ parser PDF |

Ngoài `ponytail:` còn các trần sau (không có comment):
- Rate limiter **fail-open** khi Redis lỗi (chỉ log). Khi đó chỉ còn hạn mức trong DB (10 job/ngày) và khoá strike.
- Cổng tải 4 slot là **mỗi process**: N replica ⇒ 4N.
- Quét lại chỉ xảy ra **lúc có người tải** file đã quá 168h. File không ai tải thì không bao giờ được quét lại bằng chữ ký mới.

## 8. Việc còn mở

- **Chưa làm (kế hoạch):** AI Matching (Task 11–13), nối UI (Task 14–18, U1–U8 cần skill `frontend-design`), khép module (Task 19: dòng "Module đã hoàn tất" của `CLAUDE.md`, k8s, CI).
- **Xoá job không xoá object.** `JobUsecase.Delete` chỉ đặt `deleted_at`; bản mã trong `job-attachments` (và staging nếu còn) ở lại, không ai tải được nhưng cũng không bị xoá. Với brief có dữ liệu cá nhân (Nghị định 13/2023) cần một việc dọn nền hoặc xoá object ngay trong `Delete`.
- **Hàng `pending` bị bỏ rơi không có người dọn.** Staging tự xoá object sau 1 ngày, nhưng hàng DB vẫn `pending` và vẫn chặn publish cho tới khi chủ job xoá (`pending_ids` có đủ để FE gợi ý "Xoá file đang treo"). Có thể thêm job dọn hàng `pending` quá 24h.
- **Không có xoay khoá `JOB_DATA_KEY`** và không có trường `key_version` trên hàng attachment.
- **`/metrics` chỉ là stub** (`job_service_up`). Cần counter cho upload theo verdict, strike, 503 từ scanner, slot tải đầy, rate limit; rồi dashboard Grafana và alert (gợi ý: `SECURITY:` trong log, tỉ lệ `SCAN_UNAVAILABLE`).
- **Không có UI kiểm duyệt** (chỉ API `GET /moderation/jobs`, `POST /moderation/jobs/:id/close`). Hậu kiểm (D12) chuyển sang tiền kiểm (`pending_review`) khi số cờ/ngày vượt khả năng xử lý.
- **Proposal chỉ tối thiểu:** chưa có chấp nhận/từ chối/thuê (ADR-008 D13), danh sách proposal chưa phân trang (trần 200), moderator chưa xem được proposal của job người khác, cover letter chưa quét lại như file.
- **Event `job.*`** (`job.published`, `job.closed`) và thông báo cho client khi có proposal: cần outbox + RabbitMQ, làm khi có consumer đầu tiên.
- **Giám sát ClamAV:** nếu freshclam hỏng, clamd vẫn chạy với chữ ký cũ và mọi file vẫn ra "sạch". Cần alert tuổi chữ ký.
- **Hoãn theo ADR-008:** thuê/escrow theo job, milestone, AI giá thật, đính kèm trong proposal, các loại asset khác, kiểm trùng/đạo nhái, Google Safe Browsing / hash VirusTotal, xác minh quyền xem Figma qua API.
