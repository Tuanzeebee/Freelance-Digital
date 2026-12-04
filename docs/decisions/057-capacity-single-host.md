# ADR-057: Chịu tải, bảo mật cơ bản và chi phí trên một máy A1

- **Status:** Proposed (20/11/2026, chờ owner duyệt)
- **Context:** ADR-030 (RAM và giới hạn container), ADR-039 (một máy Oracle A1, Caddy), ADR-042 (SBERT cho tiếng Việt), plan `docs/superpowers/plans/2026-11-20-capacity-and-cost.md`, nhánh `feature/capacity`

## Context

Owner muốn staging/prod chạy được nhiều người dùng mà không sập, và không phải trả thêm tiền VPS. Máy hiện tại: Oracle A1 Flex, ARM64, 2 OCPU, 12 GB RAM, 100 GB disk. Kiểm code ngày 20/11 thấy:

- 10 process Go (7 service + 3 worker) mỗi process mở tối đa 20 connection = 200 = đúng `max_connections` của Postgres. Khi tải dồn, process mở sau cùng bị từ chối (`too many clients`), và không còn chỗ cho migrate hay psql khẩn cấp. Comment trong ADR-030 vẫn ghi "9 pools" vì viết trước khi có billing-service. `pool_max_conns` trong URL bị code ghi đè.
- Không container nào bị giới hạn CPU. Một lượt match tiếng Việt tốn khoảng 1 giây CPU; vài lượt cùng lúc chiếm hết 2 OCPU của gateway và Postgres.
- ai-service tính lại `/match` cho cùng một job mỗi lần tải lại trang, và `/score` dịch lại vi→en mỗi lần với mọi job tiếng Việt.
- Caddy không gửi security header nào. CI chỉ quét lỗ hổng dependency của Go.

## Decision

### D1. Connection Postgres: 10 mỗi process, tổng 120

`db.New` của 7 service dùng `poolConfig`: mặc định `MaxConns = 10`, nhưng `pool_max_conns` trong `DATABASE_URL` được ưu tiên. Prod `max_connections=120`: 10 × 10 = 100 cho các pool, 20 cho migrate, `admin_reader` và psql. Compose dev giữ 200 cho các stack e2e.

### D2. Giới hạn CPU cho container nặng

`cpus: "1.0"` cho ai-service và ClamAV, `cpus: "0.5"` cho Meilisearch. Go service, Postgres, Redis, Caddy không giới hạn, vì đây là luồng request cần phản hồi nhanh.

### D3. Cache AI trong process ai-service

`app/matching/services/result_cache.py`: `TTLCache` dùng thư viện chuẩn (OrderedDict, LRU + TTL, có lock vì FastAPI chạy endpoint sync trong thread pool).

- Kết quả `/match` lưu 10 phút, khoá là (nội dung job, skill, `top_k`). Cache bị xoá mỗi lần ghi index (`apply_match_card`, `register_freelancer`).
- Bản dịch vi→en lưu 1 ngày, dùng chung cho `/match` và `/score`. Lỗi dịch không được cache.
- Không dùng Redis: ai-service không có Redis client, và Redis prod chạy `noeviction` để giữ trạng thái đăng nhập, không nên để cache làm đầy. Khoá cache chứa nội dung job nên không bao giờ log (job bảo mật, ADR-012).
- Giữ `TRANSLATOR_WARMUP=1` vì `/score` dùng model dịch thường xuyên. Tắt đi sẽ làm lượt chấm điểm đầu tiên sau mỗi deploy mất khoảng 10 giây.

### D4. Security header ở Caddy

HSTS (1 năm, `includeSubDomains`, không preload), `nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy` (camera/mic chỉ cho chính trang: KYC selfie, gọi video), bỏ `Server` và `X-Powered-By` (Next cũng đặt `poweredByHeader: false`). CSP chỉ ở chế độ **Report-Only** cho tới khi liệt kê xong các vi phạm từ Privy, wagmi, Turnstile và WebRTC.

Bổ sung 04/12/2026 (rà UI trên staging): policy Report-Only cũ chỉ có `default-src 'self'`, nên mọi tải ngoài đều bị báo và nếu bật chặn sẽ hỏng đăng nhập Privy. Policy mới liệt kê các nguồn app thật sự dùng, lấy từ console staging và code: `auth.privy.io` (iframe + API), `challenges.cloudflare.com` (Turnstile), WalletConnect (`*.walletconnect.com/org`, relay `wss`), RPC Fuji `api.avax-test.network`, ảnh `api.dicebear.com` và `img.vietqr.io`, MinIO presigned (`MINIO_PUBLIC_ENDPOINT`), font `fonts.googleapis.com`/`fonts.gstatic.com` (Privy), OCR wasm tự host (`'wasm-unsafe-eval'`, worker `blob:`). Script và style vẫn cần `'unsafe-inline'` (script theme trong `layout.tsx`, inline script của Next, style của motion), nên trước khi bật chặn phải chuyển sang nonce. WebRTC (coturn) không chịu `connect-src`.

### D5. Quét dependency và secret

- Next 14.2.5 → 14.2.35 (cùng dòng 14.2) để vá advisory critical về cache poisoning.
- CI thêm `npm audit --omit=dev --audit-level=high` và `pip-audit`, hiện để `continue-on-error`. Phần còn lại chỉ vá được bằng nâng major (Next 15+, wagmi 3, FastAPI/Starlette mới), là thay đổi stack nên cần owner quyết. Khi đã nâng thì bỏ `continue-on-error`.
- Gitleaks trên toàn bộ lịch sử: không có secret thật. Chi tiết: `docs/security/2026-11-20-secret-scan.md`.

### D6. Audit IDOR

168 route nhận ID ở 7 service, đi từ handler tới usecase tới SQL: không có lỗ. Một rủi ro thấp được chấp nhận: ảnh đã duyệt của asset chưa list vẫn tải được nếu biết cả hai UUID. Chi tiết: `docs/security/2026-11-20-idor-audit.md`.

### D7. N+1

Quét tĩnh mọi lời gọi repository nằm trong vòng lặp ở tầng usecase. Hầu hết là job chạy nền xử lý từng bản ghi trong transaction riêng, như vậy là đúng. Một N+1 trên luồng request đã sửa: `GET /profile-cards` và `GetPublicProfiles` đọc tối đa 50 profile bằng 50 query, nay đọc bằng một query `ListByAccountIDs` (`WHERE id = ANY($1)`). Hàng đợi KYC của admin để nguyên (20 hồ sơ mỗi trang, chỉ admin dùng), có ghi chú `ponytail:` tại chỗ. Postgres prod preload `pg_stat_statements` để tìm query chậm bằng số liệu thật sau này.

### D8. Ops và chi phí (owner làm, hướng dẫn trong `docs/runbooks/deploy.md`)

- Swap 4 GB, `vm.swappiness=10`: tổng `mem_limit` khoảng 20 GiB trên 12 GB, nên khi nhiều container cùng đạt đỉnh, máy chạy chậm lại thay vì bị OOM killer giết process.
- `CREATE EXTENSION pg_stat_statements` một lần sau khi deploy.
- Retention: Prometheus 15 ngày / 2 GB, Loki 7 ngày.
- **Nâng A1 lên 4 OCPU / 24 GB nếu tenancy còn quota Always Free:** gấp đôi tài nguyên với $0, là đòn bẩy chi phí lớn nhất.
- **Chưa bật proxy Cloudflare:** gateway sẽ thấy mọi người dùng là vài IP của Cloudflare (rate limit theo IP bị gộp), gói free giới hạn body 100 MB (hỏng upload presigned lớn), và phải đổi cách Caddy xin chứng chỉ. Lợi ích nhỏ vì Next đã gửi `Cache-Control` dài cho file tĩnh.

## Số đo

Máy dev (Docker Desktop, WSL 6 GB), luồng đọc public, k6 trong mạng compose, mỗi VU một IP (`docs/perf/2026-11-20-baseline.md`):

| Code | VU | Req/s | Lỗi | P99 list / detail / search | Connection Postgres cao nhất |
|---|---|---|---|---|---|
| cũ, pool 20 | 1 000 | 561 | 0 | 2,85 / 2,45 / 3,96 ms | 30 |
| mới, pool 10 | 1 000 | 562 | 0 | 2,66 / 2,34 / 3,75 ms | 30 |

Luồng đọc đi qua cache Redis nên pool không đổi gì ở đây. D1 nhằm vào lúc ghi hoặc đọc không cache dồn dập.

Staging 20/11 (release `32a85c4e`, k6 chạy trên chính VM, `docs/perf/2026-11-20-staging.md`): 100 / 250 / 500 VU đều 0 lỗi, 0 5xx, 0 429. Ở 500 VU: 636 req/s, P99 list/detail 21 ms, search 47 ms, 46 connection Postgres, swap 0.

## Consequences

- Một process cần hơn 10 connection thì đặt `pool_max_conns` trong `DATABASE_URL` của nó, và giữ tổng dưới 100.
- AI match trên 1 OCPU có thể chậm hơn khi nhiều lượt chưa có trong cache chạy cùng lúc. Đổi lại, gateway và Postgres không bị kéo chậm theo. Nâng lên 4 OCPU (D8) thì tăng `cpus` theo.
- Cache AI tính theo từng process: nếu chạy nhiều worker hoặc nhiều host thì cần cache chung (Redis riêng, `allkeys-lru`).
- Rate limit của gateway vẫn giữ trong bộ nhớ, đúng cho một host. Có nhiều host thì chuyển sang Redis.

## Việc còn mở

1. Owner: swap, `CREATE EXTENSION`, nâng A1 (nếu còn quota), chạy k6 trên staging. Tất cả đều trong runbook.
2. Owner quyết nâng Next 15+/wagmi 3/FastAPI mới, rồi chuyển hai bước audit trong CI sang chặn merge.
3. CSP thật: policy Report-Only đã có danh sách nguồn (bổ sung 04/12/2026); còn lại là nonce cho script/style inline, theo dõi báo cáo vài ngày rồi đổi sang header chặn, plan riêng.
4. Sau khi có `pg_stat_statements` trên staging: xem top 20 query, sửa N+1 hoặc thêm index nếu có.
