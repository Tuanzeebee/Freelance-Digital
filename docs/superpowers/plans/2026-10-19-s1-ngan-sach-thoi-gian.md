# S1 — Ngân sách đơn giá VN × ngày công + ước lượng thời hạn: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans (owner chose "thực thi giúp mình"; chạy inline). Steps use checkbox (`- [ ]`).

**Goal:** thay gợi ý ngân sách Upwork (khoảng 4–12×) bằng đơn giá ngày công VN × khối lượng (khoảng ~1,6–1,8×), và thêm gợi ý ngày công và thời hạn từ hợp đồng thật.

**Architecture:**
- ai-service đọc 2 file JSON đã commit:
  - `vn_day_rates.json`: soạn tay, nguồn TopCV.
  - `job_estimate_tables.json`: build từ `Freelance Contracts`, kèm gate.
- Route `/pricing/job-budget` giữ nguyên, chỉ đổi request và response.
- Web: bước 3 thêm ô ngày công, card hiện công thức, có gợi ý thời hạn.

**Tech stack:** Python 3.11 + FastAPI + pandas (đã có) · Next.js 14 + React Query + Vitest. Không thêm dependency.

**Đã thực thi 19/10:** phần thời hạn theo ngày lịch được build và qua gate, nhưng sau đó bị gỡ vì nhãn sai nghĩa (commit `80ed1cd`, ADR-013 D8). Thay cho nút "Dùng d50 ngày", dưới ô thời hạn có một dòng "làm toàn thời gian cần N ngày" kèm cảnh báo khi thời hạn ngắn hơn số ngày công.

**Spec:** [docs/superpowers/specs/2026-10-19-s1-ngan-sach-thoi-gian-design.md](../specs/2026-10-19-s1-ngan-sach-thoi-gian-design.md). Mọi con số (đơn giá, regex dịch vụ, gate) lấy đúng từ spec.

## Global Constraints

- Không thêm dependency. Không đổi gateway, không đổi job-service.
- Không sửa ngưỡng gate hay danh sách regex sau khi đã chạy build (spec §6).
- Ngân sách làm tròn đến 100.000 ₫ và kẹp trong 100.000–2.000.000.000.
- Python ghi file bằng `newline=''` vì working copy dùng CRLF.
- Mỗi task chạy test trước khi commit. Commit theo Conventional Commits, scope là `ai-service` hoặc `web`.

## Review Focus

1. Title tiếng Việt có chữ "dịch vụ" không được nhận là dịch thuật. Title có "description" không được nhận là automation.
2. Không có `level` thì dùng đơn giá `intermediate`. Không có `title` thì dùng ngày công theo nhóm `category`.
3. Thời hạn không bao giờ nhỏ hơn số ngày công.
4. `effort_days` ngoài khoảng 1–365 trả 422 ở API. Ở web, giá trị đó không được gửi lên.
5. Hook không gọi API khi wizard còn ở bước 1–2, tức không gọi theo từng phím gõ title.

---

### Task 1: Bảng đơn giá + dò dịch vụ + estimator serve (ai-service)

**Files:**
- Tạo: `app/pricing/vn_day_rates.json`.
- Viết lại: `app/pricing/job_budget.py`, `app/pricing/schemas.py` (JobBudget*), `app/pricing/router.py` (handler job-budget).
- Test: `app/pricing/tests/test_job_budget.py`, viết lại.

**Interfaces (sinh ra):**
- `SERVICES: dict[str, tuple[tuple[str, str], ...]]` · `service_of(category, text) -> str | None`.
- `effort_band(days: float) -> str` cho các dải `le_1d | 1_3d | 3_10d | 10_30d | gt_30d`.
- `hours_to_days(h) -> int` · `round_vnd(v) -> int` · `validate_rates(rates) -> list[str]`.
- `JobEstimator(tables, rates).suggest(category, level, title, skills, effort_days) -> dict` (shape theo spec §7) · `get_estimator()`.
- Artifact `tables`:
  ```
  {"effort":   {"serving", "levels": {"global": row, "category": {...}, "category_service": {...}}},
   "duration": {"serving", "levels": {"global": row, "band": {...}, "category_band": {...}}}}
  ```
  Mỗi `row` là `[p25, p50, p75, n]`.

- [ ] Viết test trước:
  - `validate_rates` trên file thật trả `[]`, và bắt được ô thiếu hoặc điểm giữa giảm.
  - Đơn giá ngày: 10.182.000 ÷ 22 × 1,215 → 562.000.
  - `service_of`: `"Thiết kế logo"` → `logo`; `"Viết bài dịch vụ spa"` → `article`, không phải `translation`; `"product description"` trong programming → `None`.
  - Thứ tự lùi nhóm effort và duration.
  - Thời hạn ≥ ngày công.
  - Ưu tiên `effort_days` client gửi; thiếu `level` thì dùng `intermediate`.
  - Note `music_uses_design_rates`.
  - Endpoint 200, bỏ qua `duration_days`, các trường hợp 422.
- [ ] Chạy test, mong đợi FAIL. Sau đó implement. Chạy `python -m pytest app/pricing/tests/test_job_budget.py -q`, mong đợi PASS. Test artifact thật ở bước này dùng một `tables` giả lập; Task 2 mới tạo file thật.
- [ ] Commit `feat(ai-service): VN day-rate x effort job budget estimator`.

### Task 2: Build bảng khối lượng và thời hạn + gate (ai-service)

**Files:**
- Viết lại `app/pricing/src/job_budget/build.py`:
  - Bỏ các loader Upwork.
  - Giữ `KEYWORD_CATEGORY`/`category_from_text`.
  - Thêm `category_of`, `load_contracts`, `fit_effort`, `fit_duration`, `choose_serving`, `evaluate_*`, `main`.
- Tạo `app/pricing/job_estimate_tables.json`; xoá `app/pricing/job_budget_quantiles.json`.

**Interfaces:**
- `choose_serving(medae: dict[str, float], base: str, finer: list[str], lift=0.10) -> str`: trả nhóm mịn nhất có `1 − medae[g] / medae[base] ≥ lift`.

- [ ] Viết test trước:
  - `choose_serving` với lift 9,9% thì vẫn giữ `base`; lift 10% thì chọn nhóm mịn nhất qua gate.
  - `category_of("Video Editor")` → `design`.
  - `fit_effort` bỏ các nhóm có n < 30.
- [ ] Chạy `python -m app.pricing.src.job_budget.build`. Ghi số holdout_2024 vào ADR-013 ở Task 4. Chạy toàn bộ `app/pricing/tests` và mong đợi PASS, kể cả test artifact thật cho đủ danh mục × cấp độ.
- [ ] Commit `feat(ai-service): build effort and duration tables from real contracts with a pre-registered gate`.

### Task 3: Web — ô ngày công, card công thức, gợi ý thời hạn

**Files:**
- `apps/web/lib/jobs.ts`:
  - Đổi `JobBudgetSuggestion`.
  - `useJobBudgetSuggestion(category, level, title, skills, effortDays, enabled)`.
  - Thêm `WizardState.effortDays`.
- `apps/web/app/components/client/ClientPostJobView.tsx`: ô ngày công, điền sẵn một lần, card, gợi ý thời hạn, đổi các nhãn Upwork.
- Test trong `ClientPostJobView.test.tsx` và `lib/jobs.test.ts` / `lib/jobDraft.test.ts`.

- [ ] Viết test trước:
  - Body hook có `title`, `skills`, `effort_days`, và hook không chạy ở bước 1.
  - Ô ngày công trống thì được điền P50; client đã gõ thì giữ.
  - Card hiện "8 ngày công × …".
  - Nút "Dùng d50 ngày" đặt thời hạn và deadline.
  - Draft khôi phục được `effortDays`.
- [ ] Chạy `npx vitest run` (apps/web) và `npx tsc --noEmit`, mong đợi PASS và 0 lỗi.
- [ ] Commit `feat(web): effort-days field, VN rate formula card and duration hint in job wizard`.

### Task 4: Tài liệu + smoke test

- [ ] Viết `docs/decisions/013-job-budget-vn-rates-effort.md`, gồm quyết định, bảng đơn giá, kết quả gate và giới hạn.
- [ ] Ghi chú "Thay thế một phần bởi ADR-013" vào ADR-009.
- [ ] Cập nhật mục job budget trong `app/pricing/README.md`, dòng pricing trong `services/ai-service/README.md`, dòng 140 trong `services/job-service/HANDOVER.md`, và `scripts/smoke_test.py`.
- [ ] Chạy `graphify update .`.
- [ ] Commit `docs(ai-service): ADR-013 job budget from VN rates x effort`.
