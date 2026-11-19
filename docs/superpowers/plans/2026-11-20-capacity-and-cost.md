# Chịu tải, bảo mật và chi phí VPS — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (native, theo memory `feedback-native-execution-phase-approval`: không subagent, dừng sau mỗi Phần chờ owner duyệt). Steps use checkbox (`- [ ]`) syntax.

**Goal:** Staging/prod trên một máy Oracle A1 chịu được nhiều người dùng đồng thời mà không sập (không cạn connection Postgres, không OOM, AI không chiếm hết CPU), vá các lỗ hổng bảo mật rẻ và phổ biến nhất (header, IDOR, dependency, secret), và giảm RAM/CPU để không phải trả thêm tiền VPS.

**Architecture:** Không thêm service hay dependency của app. Đo trước bằng k6 có sẵn; sửa giới hạn tài nguyên (pool DB, CPU, RAM) trong code Go + `docker-compose.prod.yml`; cache kết quả AI trong bộ nhớ process ai-service (stdlib); header ở Caddy; audit IDOR theo bảng route; quét dependency/secret trong CI; sửa N+1 theo số liệu `pg_stat_statements`; đo lại cùng kịch bản. Ghi số đo và quyết định vào ADR-057.

**Tech Stack:** Go 1.26 + pgx v5, Python 3.11 + FastAPI, Docker Compose, Caddy 2, k6, PostgreSQL 16, GitHub Actions.

**Spec:** Yêu cầu owner 20/11: "chạy nhiều user không bị sập + tối ưu chi phí VPS", thêm "cache kết quả AI" và 4 mục đề xuất (security headers, audit IDOR, npm audit/pip-audit/gitleaks, N+1 + connection pool). Số đo nền: ADR-030 (RAM từng container), ADR-039 (host A1: ARM64, 2 OCPU, 12 GB RAM, 100 GB disk).

## Kết quả thực hiện (20/11, nhánh `feature/capacity`)

Owner giao làm hết rồi duyệt một lần ở cuối, thay vì dừng sau mỗi Phần. Quyết định và số đo: ADR-057.

| Task | Trạng thái | Ghi chú / khác plan |
|---|---|---|
| 0 k6 + baseline | Xong (local) | Script chạy trong mạng compose, mỗi VU một IP qua `X-Forwarded-For`. Máy dev: 1000 VU, 0 lỗi. Compose dev cần override `TRUSTED_PROXIES` (`docs/perf/2026-11-20-baseline.md`). Chưa chạy trên staging (chờ owner) |
| 1 Pool Postgres | Xong | 7 service, test `poolConfig`; prod 120 + `pg_stat_statements` |
| 2 CPU caps | Xong | |
| 3 Cache AI | Xong | Bỏ test "đổi thứ tự skill dùng chung entry": thứ tự skill nằm trong nội dung job và làm SBERT cho embedding khác |
| 4 Swap | Runbook | Owner chạy trên VM |
| 5 Security header | Xong | Thêm `-X-Powered-By` ở Caddy |
| 6 Audit dependency/secret | Xong | Next → 14.2.35. Hai bước audit trong CI để report-only (phần còn lại cần nâng major). Gitleaks: không có secret thật. `npm audit fix` bị huỷ (viết lại khoảng 6000 dòng lockfile) |
| 7 IDOR | Xong | 168 route, không có lỗ, 1 rủi ro thấp được chấp nhận |
| 8 RAM/retention | Xong một phần | Retention xong. Giữ `TRANSLATOR_WARMUP=1` vì `/score` dùng model dịch thường xuyên |
| 9 Free tier / Cloudflare | Runbook | **Đổi đề xuất:** chưa bật proxy Cloudflare (rate limit theo IP, giới hạn upload 100 MB, chứng chỉ TLS) |
| 10 k6 lại | Xong (local) | Code cũ và mới cho kết quả như nhau ở luồng đọc |
| 11 N+1 | Xong | Quét tĩnh. Sửa `/profile-cards` + `GetPublicProfiles` (test fake + test DB thật). Hàng đợi KYC để nguyên, có ghi chú `ponytail:` |
| 12 ADR-057 + PR | Xong | |

## Global Constraints

- Không thêm dependency vào app, không thêm container mới (PgBouncer, redis_exporter… để sau nếu số đo đòi). Công cụ chỉ chạy trong CI hoặc chạy một lần (`pip-audit`, gitleaks) cần owner đồng ý ở bước tương ứng.
- Mục tiêu trong CLAUDE.md: Gateway P99 < 50ms · asset listing (cached) < 10ms · AI matching < 500ms · > 1,000 concurrent users · uptime > 99.5%.
- Go: error wrap `fmt.Errorf("pkg.Func: %w", err)`; tên test `TestUsecaseName_Scenario_ExpectedResult`. Python: pytest.
- `go test` chạy trong docker (AppControl chặn trên Windows, memory `dev-env-quirks`).
- Mọi thao tác trên máy staging (ssh oracle) cần owner đồng ý trước từng lệnh thay đổi.
- Trước khi sửa escrow/dispute/job/asset: đọc `HANDOVER.md` của service đó (CLAUDE.md, bảng "Module đã hoàn tất").
- Nhánh: `feature/capacity` tạo từ `origin/main`. Conventional Commits.

## Hiện trạng đã kiểm (20/11)

| Vấn đề | Bằng chứng | Hậu quả khi đông user |
|---|---|---|
| **Pool Postgres chạm trần** | `cfg.MaxConns = 20` hard-code ở 7 file `services/*/internal/db/postgres.go`, chạy trong 10 process (6 service + billing + 3 worker) = 200 = đúng `max_connections=200` (`docker-compose.prod.yml:38`). Comment ADR-030 vẫn ghi "9 pools" (trước khi có billing-service) | Lúc tải cao, process cuối cùng xin connection bị Postgres từ chối (`too many clients`), `migrate`/`psql` khẩn cấp cũng không vào được |
| `pool_max_conns` trong URL bị ghi đè | `ParseConfig` đọc URL rồi dòng sau gán cứng 20 | Không chỉnh được qua env |
| Không giới hạn CPU container nào | `grep cpus docker-compose*.yml` rỗng | 1 query AI tiếng Việt ≈ 1s CPU (comment `aiPerMinute`); vài user match cùng lúc chiếm hết 2 OCPU → gateway/Postgres chậm theo |
| **AI không cache gì** | `app/matching/router.py:130` `/match` chạy SBERT/BM25 + rerank mỗi lần; `/score` (`router.py:196`) dịch vi→en **mỗi lần** cho mọi job tiếng Việt; ai-service không có Redis client | Cùng một job mở lại / F5 / nhiều freelancer xem cùng job = tính lại từ đầu, tốn CPU nhất hệ thống |
| Không có security header | `infrastructure/docker/caddy/Caddyfile:11-22` chỉ có `encode` + `reverse_proxy`; `next.config.mjs` không có `poweredByHeader: false` | Lỗ hổng rẻ nhất để vá |
| Quét dependency chỉ có Go | `.github/workflows/ci.yml:210` chỉ `govulncheck`; không có `npm audit`, `pip-audit`, quét secret | CVE trong npm/pip và secret lỡ commit không ai thấy |
| IDOR chưa audit tập trung | mỗi service tự kiểm quyền sở hữu trong usecase | Một endpoint `/:id` quên kiểm là lộ dữ liệu người khác |
| ai-service warm translator | `TRANSLATOR_WARMUP: "1"` (`docker-compose.prod.yml:217`), translator 421 MB + torch 179 MB (ADR-030). Nhưng `/score` dùng translator thường xuyên | Chỉ tắt warm nếu số đo cho thấy ít dùng (xem Task 8) |
| Prometheus/Loki không đặt retention | không có `retention` trong `monitoring/` | Disk 100 GB đầy dần |
| Không thấy swap trên host | runbook không nhắc swap | Tổng `mem_limit` ≈ 20 GiB trên 12 GB: khi nhiều container cùng đạt đỉnh, OOM killer giết process thay vì chậm lại |
| Đã ổn, không đụng | Rate limit gateway (`proxy.go:247`), list cache Redis có TTL (`redisx/redis.go:111`), nén zstd/gzip, lazy web (ADR-056), CORS allowlist | — |

## Review Focus

1. **429 trong k6 bị đếm nhầm là lỗi:** rate limit theo IP/account chặn k6 chạy từ một máy. Kịch bản dùng nhiều tài khoản seed (`services/user-service/scripts/loadtest_seed`) và đếm 429 tách khỏi 5xx (Task 0 Step 1).
2. **Cache AI trả kết quả cũ sau khi freelancer sửa hồ sơ:** mọi lần ghi index (`apply_match_card`, `register_freelancer`) phải xoá cache match (test `test_match_cache_cleared_after_index_write`, Task 3).
3. **Pool nhỏ hơn làm request xếp hàng:** hạ `MaxConns` có thể tăng P99 nếu một service cần nhiều connection. Phần 4 so P99 từng service, không chỉ tổng.
4. **Giới hạn CPU đẩy AI quá 500ms:** đo riêng latency `/match` tiếng Việt trước/sau (Task 0, Task 10), có và không có cache hit.
5. **CSP chặn Privy/wagmi/Turnstile/WebRTC/MinIO presigned:** chỉ bật `Content-Security-Policy-Report-Only` trong plan này.

---

## Phần 0: Đo nền (không sửa code) · DỪNG chờ duyệt

### Task 0: Kịch bản k6 marketplace + AI, số đo nền

**Files:**
- Create: `services/asset-service/scripts/k6/marketplace_read.js`
- Create: `docs/perf/2026-11-20-baseline.md`

- [ ] **Step 1:** Viết `marketplace_read.js` theo mẫu `services/user-service/scripts/k6/profile_load.js` (cùng cách đăng nhập tài khoản seed). Luồng mỗi VU: GET danh sách marketplace (trang 1–3) → GET chi tiết 1 asset → GET tìm kiếm → 1/20 VU gọi AI match tiếng Việt, chọn ngẫu nhiên từ 10 job mẫu cố định (để Phần 4 thấy cache hit). Stages: 0→50→200→500 VU, mỗi mức 3 phút. Thresholds: `http_req_failed{status:5xx} < 1%`, `p(99) < 500` cho listing. Đếm `status==429` bằng một `Counter` riêng, tag `name` cho từng loại request để xem P99 riêng.
- [ ] **Step 2:** Owner duyệt chạy trên staging. Trong lúc chạy, trên host: `scripts/mem-snapshot.sh` mỗi 30s, `docker stats --no-stream` mỗi 30s, và `psql -c "select count(*), usename, application_name from pg_stat_activity group by 2,3"` mỗi 30s.
- [ ] **Step 3:** Đếm số lần dùng translator trên staging 7 ngày qua: `docker compose logs ai-service --since 168h | grep -c "POST /api/v1/matching/score"` (mỗi `/score` tiếng Việt = 1 lần dịch).
- [ ] **Step 4:** Ghi `docs/perf/2026-11-20-baseline.md`: mức VU mà 5xx > 1% hoặc P99 > mục tiêu, số connection Postgres cao nhất, RAM/CPU từng container lúc đỉnh, số 429, P99 AI match, số lần `/score`.
- [ ] **Step 5:** Commit `test(asset-service): k6 marketplace read load script` + `docs(perf): baseline 2026-11-20`.

**Kết thúc Phần 0:** báo số đo; owner duyệt rồi mới sang Phần 1. Nếu số đo chỉ ra nút cổ chai khác, thêm task vào Phần 1 trước khi làm.

---

## Phần 1: Không sập · DỪNG chờ duyệt

### Task 1: Pool Postgres đọc được từ URL, mặc định 10

**Files:**
- Modify: `services/{user,asset,billing,dispute,escrow,job,notification}-service/internal/db/postgres.go` (7 file giống nhau)
- Test: `services/<service>/internal/db/postgres_test.go` (7 file)
- Modify: `docker-compose.prod.yml:36-38`, `docker-compose.yml:18` (comment + `max_connections`), `docs/decisions/030-docker-memory-dev-prod.md:49`

**Interfaces:**
- Produces: `func poolConfig(databaseURL string) (*pgxpool.Config, error)` trong mỗi package `db`; `New` gọi nó. Hằng `defaultMaxConns int32 = 10`.

- [ ] **Step 1: Test hỏng trước**

```go
func TestPoolConfig_NoPoolMaxConns_DefaultsTo10(t *testing.T) {
	cfg, err := poolConfig("postgres://u:p@localhost:5432/db")
	if err != nil { t.Fatal(err) }
	if cfg.MaxConns != 10 { t.Fatalf("MaxConns = %d, want 10", cfg.MaxConns) }
}

func TestPoolConfig_PoolMaxConnsInURL_Respected(t *testing.T) {
	cfg, err := poolConfig("postgres://u:p@localhost:5432/db?pool_max_conns=4")
	if err != nil { t.Fatal(err) }
	if cfg.MaxConns != 4 { t.Fatalf("MaxConns = %d, want 4", cfg.MaxConns) }
}
```

- [ ] **Step 2:** Chạy trong docker, xác nhận FAIL (`undefined: poolConfig`): `docker run --rm -v "$PWD/services/user-service:/src" -w /src golang:1.26-alpine go test ./internal/db/`
- [ ] **Step 3:** Tách `poolConfig` từ `New`: giữ `MinConns/MaxConnLifetime/MaxConnIdleTime/HealthCheckPeriod` như cũ; chỉ gán `MaxConns = defaultMaxConns` khi query của URL (`url.Parse`) không có khoá `pool_max_conns`. Lặp lại y hệt ở 6 service còn lại, kèm test.
- [ ] **Step 4:** Chạy lại test 7 service, PASS.
- [ ] **Step 5:** `docker-compose.prod.yml`: `max_connections=120` (10 process × 10 = 100, chừa 20 cho migrate/admin_reader/psql) và thêm `-c shared_preload_libraries=pg_stat_statements` (Task 11 dùng). Sửa comment `docker-compose.yml:18` thành "10 pgx pools (7 services + 3 workers) × 10 = 100". Dòng 49 ADR-030 trỏ sang ADR-057.
- [ ] **Step 6:** Commit `fix(db): pool size from pool_max_conns, default 10; postgres max_connections 120`.

### Task 2: Giới hạn CPU cho container nặng

**Files:**
- Modify: `docker-compose.prod.yml` (khối `ai-service`, `clamav`, `meilisearch`)

- [ ] **Step 1:** Thêm `cpus: "1.0"` cho `ai-service` và `clamav`, `cpus: "0.5"` cho `meilisearch`. Go service, Postgres, Redis, Caddy không giới hạn.
- [ ] **Step 2:** `docker compose -f docker-compose.yml -f docker-compose.prod.yml -f docker-compose.images.yml config --quiet` (với `.env` mẫu) không lỗi.
- [ ] **Step 3:** Commit `chore(infra): cap CPU of ai-service, clamav, meilisearch on the 2-OCPU host`.

### Task 3: Cache kết quả AI matching và bản dịch vi→en

**Files:**
- Create: `services/ai-service/app/matching/services/result_cache.py`
- Create: `services/ai-service/app/matching/tests/test_result_cache.py`
- Modify: `services/ai-service/app/matching/router.py` (`match`, `score`, `apply_match_card`, `register_freelancer`)
- Modify: `services/ai-service/app/matching/README.md` (một đoạn "Cache")

**Interfaces:**
- Produces: `class TTLCache` với `__init__(self, maxsize: int, ttl: float, clock: Callable[[], float] = time.monotonic)`, `get(self, key: Hashable) -> Any | None`, `set(self, key: Hashable, value: Any) -> None`, `clear(self) -> None`, `__len__`. Thread-safe (`threading.Lock`): endpoint sync chạy trong threadpool của FastAPI.
- Trong `router.py`: `_match_cache = TTLCache(maxsize=512, ttl=600)`, `_translate_cache = TTLCache(maxsize=2048, ttl=86400)`; hàm `_translate(text: str) -> str` bọc `_translator.translate_vi_to_en` qua `_translate_cache` (cả `match` và `score` dùng). `TranslationError` không được cache.

Quyết định:
- Chỉ cache trong process, stdlib (`collections.OrderedDict` + `time.monotonic`), không Redis: ai-service không có Redis client, và Redis prod là `noeviction` giữ token đăng nhập, không nên chứa cache. `# ponytail: cache per process; một cache chung (Redis riêng, allkeys-lru) khi chạy nhiều worker/host`.
- Khoá `/match`: `(job_text, tuple(sorted(req.required_skills)), req.top_k)`. Giá trị là `MatchResponse` đã dựng xong. Kết quả chỉ gồm hồ sơ freelancer công khai, nên hai client cùng nội dung job dùng chung là an toàn. Không log khoá (job bảo mật, ADR-012).
- Xoá `_match_cache` mỗi lần ghi index (`apply_match_card`, `register_freelancer`). TTL 10 phút là lưới an toàn. `/score` không cache kết quả (phụ thuộc danh sách freelancer_ids), chỉ cache bản dịch. Bản dịch không phụ thuộc index nên không xoá khi ghi index.

- [ ] **Step 1: Test hỏng trước** (`test_result_cache.py`)

```python
def test_get_returns_value_before_ttl_and_none_after():
    now = [0.0]
    c = TTLCache(maxsize=2, ttl=10, clock=lambda: now[0])
    c.set("k", 1)
    assert c.get("k") == 1
    now[0] = 10.1
    assert c.get("k") is None

def test_evicts_least_recently_used_at_maxsize():
    c = TTLCache(maxsize=2, ttl=60)
    c.set("a", 1); c.set("b", 2); c.get("a"); c.set("c", 3)
    assert c.get("b") is None and c.get("a") == 1 and c.get("c") == 3

def test_match_second_call_hits_cache(monkeypatch):
    calls = []
    monkeypatch.setattr(router, "_sbert_search", lambda t: calls.append(t) or [])
    router._match_cache.clear()
    req = MatchRequest(title="Thiết kế logo", description="cần logo cho quán cà phê", required_skills=["logo"], top_k=5)
    assert router.match(req) == router.match(req)
    assert len(calls) == 1

def test_match_cache_cleared_after_index_write(monkeypatch):
    # same setup, call match, then router.apply_match_card({"account_id": "x", "active": False})
    # (monkeypatch _bm25_index.save to a no-op), call match again -> len(calls) == 2

def test_translation_error_is_not_cached(monkeypatch):
    # translator raises TranslationError once then returns "logo"; two _translate calls -> second returns "logo"
```

- [ ] **Step 2:** `cd services/ai-service && pytest app/matching/tests/test_result_cache.py -v` → FAIL (`ModuleNotFoundError: result_cache`).
- [ ] **Step 3:** Viết `TTLCache` và nối vào `router.py` như Interfaces/Quyết định ở trên.
- [ ] **Step 4:** Chạy lại file test + toàn bộ `pytest app/matching -q` → PASS (không làm hỏng test matching cũ).
- [ ] **Step 5:** Commit `perf(ai-service): cache match results and vi->en translations in process`.

### Task 4: Swap trên host (ops, owner duyệt từng lệnh)

**Files:**
- Modify: `docs/runbooks/deploy.md` (mục "Swap trên host A1")

- [ ] **Step 1:** Ghi vào runbook: `fallocate -l 4G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile`, thêm `/swapfile none swap sw 0 0` vào `/etc/fstab`, `sysctl vm.swappiness=10` + ghi `/etc/sysctl.d/99-swap.conf`.
- [ ] **Step 2:** Owner duyệt, chạy qua `ssh oracle`. Kiểm: `free -h` hiện Swap 4.0Gi.
- [ ] **Step 3:** Commit `docs(runbook): swap on the A1 host`.

**Kết thúc Phần 1:** deploy staging (memory `local-staging-deploy` nếu Actions còn hết phút), chạy lại k6 Phần 0, báo số; owner duyệt.

---

## Phần 2: Bảo mật · DỪNG chờ duyệt

### Task 5: Security header ở Caddy + tắt X-Powered-By

**Files:**
- Modify: `infrastructure/docker/caddy/Caddyfile:11-22`
- Modify: `apps/web/next.config.mjs:5`

- [ ] **Step 1:** Trong khối `{$PUBLIC_WEB_HOST}` thêm:

```caddy
header {
	Strict-Transport-Security "max-age=31536000; includeSubDomains"
	X-Content-Type-Options "nosniff"
	X-Frame-Options "DENY"
	Referrer-Policy "strict-origin-when-cross-origin"
	Permissions-Policy "camera=(self), microphone=(self), geolocation=()"
	Content-Security-Policy-Report-Only "default-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'self'"
	-Server
}
```

`camera/microphone=(self)` vì chat có gọi video (ADR-034) và KYC selfie. HSTS không `preload` (khó gỡ).
- [ ] **Step 2:** `next.config.mjs`: thêm `poweredByHeader: false`.
- [ ] **Step 3:** `docker run --rm -v "$PWD/infrastructure/docker/caddy:/etc/caddy" -e PUBLIC_WEB_HOST=localhost -e MINIO_PUBLIC_ENDPOINT=minio.localhost -e ACME_EMAIL=a@b.c caddy:2 caddy validate --config /etc/caddy/Caddyfile` → `Valid configuration`.
- [ ] **Step 4:** Sau deploy staging: `curl -sI https://provaspace.app | grep -iE "strict-transport|nosniff|x-frame|referrer|x-powered"` hiện đủ 4 header, không còn `x-powered-by`. Đăng nhập Privy, mở chat, xem console: ghi các vi phạm CSP Report-Only vào ADR-057 làm đầu vào cho CSP thật.
- [ ] **Step 5:** Commit `feat(infra): security headers at Caddy, hide X-Powered-By`.

### Task 6: Quét dependency và secret

**Files:**
- Modify: `.github/workflows/ci.yml` (job web, job ai-service)
- Create: `docs/security/2026-11-20-secret-scan.md`

- [ ] **Step 1:** Job web: thêm step `npm audit --omit=dev --audit-level=high` (chạy ở repo root vì npm workspaces). Chạy local trước; nếu đang có lỗ hổng high/critical, ghi danh sách vào ADR-057 và sửa bằng `npm audit fix` không `--force` (đổi major phải hỏi owner).
- [ ] **Step 2 (owner đồng ý dùng `pip-audit` trong CI):** Job ai-service: `pip install pip-audit==2.7.3 && pip-audit -r services/ai-service/requirements.txt --strict`. Chỉ cài trong CI, không vào `requirements.txt`.
- [ ] **Step 3 (owner đồng ý chạy gitleaks một lần):** `docker run --rm -v "$PWD:/repo" zricethezav/gitleaks:v8.21.2 detect --source /repo --redact -v --report-path /repo/gitleaks.json`. Không commit `gitleaks.json`. Với mỗi phát hiện thật: ghi loại secret, commit, đã rotate chưa vào `docs/security/2026-11-20-secret-scan.md` (không chép giá trị secret). Rotate key là việc của owner; viết lại lịch sử git chỉ khi owner quyết.
- [ ] **Step 4:** Commit `ci: npm audit and pip-audit` + `docs(security): secret scan 2026-11-20`.

### Task 7: Audit IDOR từng service

**Files:**
- Create: `docs/security/2026-11-20-idor-audit.md`
- Modify/Test: handler/usecase của endpoint nào có lỗ (xác định trong Step 2)

- [ ] **Step 1:** Lập bảng mọi route nhận ID từ client (path `:id`, query, body), lấy từ `services/api-gateway` route table + `handler/` của user, asset, escrow, dispute, job, notification (chat), billing, blockchain. Cột: route · resource · ai được phép (chủ sở hữu / bên trong hợp đồng / admin / công khai) · chỗ kiểm (file:line) · kết quả (OK / LỖ).
- [ ] **Step 2:** Với mỗi dòng LỖ: viết integration test handler theo mẫu test DB có sẵn của service đó, tên `TestHandler<Action>_OtherAccount_Returns<Status>`, dùng status mà service đó đã dùng cho "không phải của bạn" (giữ quy ước hiện có, thường là 404 để không lộ sự tồn tại). Chạy, xác nhận FAIL.
- [ ] **Step 3:** Sửa ở usecase (so `claims.AccountID` với chủ sở hữu/thành viên, hoặc thêm điều kiện `account_id = $n` vào query repository). Chạy test → PASS, chạy lại toàn bộ test service đó.
- [ ] **Step 4:** Một commit mỗi service có sửa: `fix(<service>): enforce ownership on <route>`. Commit bảng audit: `docs(security): IDOR audit 2026-11-20`.

**Kết thúc Phần 2:** deploy staging, kiểm header (Task 5 Step 4); owner duyệt bảng IDOR.

---

## Phần 3: Giảm chi phí · DỪNG chờ duyệt

### Task 8: Bớt RAM thường trực

**Files:**
- Modify: `docker-compose.prod.yml:217` (`TRANSLATOR_WARMUP`), khối `prometheus`, `loki`
- Modify: file cấu hình Loki trong `monitoring/` (đọc trước khi sửa)

- [ ] **Step 1:** Chỉ khi Task 0 Step 3 cho thấy `/score` hiếm (dưới ~20 lần/ngày): `TRANSLATOR_WARMUP: "0"`. Nếu thường xuyên thì giữ nguyên (cache bản dịch ở Task 3 đã giảm CPU) và ghi lý do vào ADR-057.
- [ ] **Step 2:** Prometheus: thêm `--storage.tsdb.retention.time=15d` và `--storage.tsdb.retention.size=2GB`. Loki: `limits_config.retention_period: 168h` + `compactor.retention_enabled: true`.
- [ ] **Step 3:** `docker compose ... config --quiet` không lỗi; sau deploy, `scripts/mem-snapshot.sh` ghi RAM ai-service trước/sau vào ADR-057.
- [ ] **Step 4:** Commit `chore(infra): retention for prometheus and loki` (+ `lazy translator in prod` nếu Step 1 áp dụng).

### Task 9: Tận dụng gói miễn phí (owner làm trên console, mình ghi hướng dẫn)

**Files:**
- Modify: `docs/runbooks/deploy.md`

- [ ] **Step 1:** Ghi hướng dẫn: Oracle Always Free cho tổng A1 tới 4 OCPU / 24 GB; host hiện 2 OCPU / 12 GB → owner kiểm Console (Governance → Limits, Quotas and Usage) còn quota không; nếu còn thì Edit shape lên 4/24 (reboot, chọn giờ vắng). Gấp đôi tài nguyên, $0.
- [ ] **Step 2:** Ghi hướng dẫn bật Cloudflare proxy cho domain web, rule cache `/_next/static/*` và `/images/*` (Next đã gửi `Cache-Control` đúng). Bản ghi TURN giữ DNS-only.
- [ ] **Step 3:** Commit `docs(runbook): free A1 quota and Cloudflare static cache`.

---

## Phần 4: N+1, đo lại và chốt · DỪNG chờ duyệt

### Task 10: Chạy lại k6

- [ ] **Step 1:** Trên staging (đã có Phần 1–3): `select pg_stat_statements_reset();` rồi chạy đúng kịch bản Task 0 (cùng tài khoản seed, cùng stages). Ghi `docs/perf/2026-11-XX-after.md` cùng cấu trúc baseline, thêm tỉ lệ cache hit AI (P99 `/match` lần đầu vs lặp lại).

### Task 11: Sửa N+1 theo số liệu

**Files:** xác định ở Step 1 (repository/usecase của service có query lỗi) + test tương ứng.

- [ ] **Step 1:** `select calls, round(mean_exec_time::numeric,2) ms, left(query,120) from pg_stat_statements order by calls desc limit 20;` So `calls` với số request k6 cùng loại: câu nào có `calls` ≈ (số request list) × (số dòng mỗi trang) là N+1. Câu nào `mean_exec_time` > 20ms là ứng viên thiếu index (`EXPLAIN ANALYZE`). Ghi danh sách vào ADR-057.
- [ ] **Step 2:** Mỗi N+1: viết test repository/usecase chứng minh danh sách N dòng chỉ gọi repository một lần (fake repo đếm số lần gọi, tên `Test<Usecase>_List_LoadsRelationsInOneQuery`), xác nhận FAIL.
- [ ] **Step 3:** Gộp thành một query (`WHERE id = ANY($1)` hoặc JOIN), parameterized. Thiếu index thì thêm migration `golang-migrate` mới (`CREATE INDEX CONCURRENTLY`). Test PASS, toàn bộ test service PASS.
- [ ] **Step 4:** Một commit mỗi lỗi: `perf(<service>): load <relation> in one query` / `perf(<service>): index <table>(<col>)`. Nếu không có N+1 nào thì ghi "không có" vào ADR-057 và bỏ qua task.

### Task 12: ADR-057 và PR

**Files:**
- Create: `docs/decisions/057-capacity-single-host.md`
- Modify: `CLAUDE.md` + `AGENTS.md` (dòng Infra: nhắc ADR-057)

- [ ] **Step 1:** Nếu Task 11 có sửa: deploy và chạy lại k6 một lần nữa.
- [ ] **Step 2:** ADR-057: bảng trước/sau (VU tối đa không lỗi, P99 listing/gateway/AI match lần đầu và cache hit, connection Postgres đỉnh, RAM/CPU), quyết định Task 1–11, việc còn mở (PgBouncer nếu > 1 host, rate limit/cache AI chung bằng Redis riêng nếu scale-out, CSP thật).
- [ ] **Step 3:** Commit `docs(decisions): ADR-057 capacity on one host`, push, mở PR vào `main`.

---

## Ngoài phạm vi

- Load balancer / nhiều host: chỉ khi Phần 4 cho thấy 4 OCPU / 24 GB vẫn không đủ.
- CSP chặn thật: plan riêng sau khi có danh sách vi phạm từ Report-Only.
