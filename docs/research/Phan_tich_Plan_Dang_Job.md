# Phân tích plan: Đăng Job (mockup frontend chưa chốt)

> Ngày: 2026-10-02 · Nhánh `feature/module5-escrow-dual-rail`
> Phạm vi: đọc code frontend (`apps/web`), `ai-service` (matching, pricing), ADR-004, `scope-decision.md`. Không chạy hệ thống, không sửa code.
> Mục đích: chốt hướng trước khi FE đóng băng mockup và BE bắt đầu làm.

## 1. Kết luận nhanh

1. **Luồng Job hiện chỉ là mockup frontend, không có backend.** Không có `job-service` trong `services/`; các view Job không gọi API (không có `fetch`/`axios`), dữ liệu là hằng số trong file.
2. **Luồng Job đang nằm ngoài phạm vi đã chốt.** ADR-004 U2 ghi rõ "Bỏ luồng Job… repo chưa có job-service" ([004-escrow-dual-rail.md:36](../decisions/004-escrow-dual-rail.md#L36)); `scope-decision.md` chỉ giữ asset marketplace làm xương sống. Phần duy nhất đã có backend thật là **AI Matching** (`ai-service`).
3. **Mockup mâu thuẫn với các quyết định đã chốt** ở thanh toán, phí, escrow, mạng blockchain (§3). Nếu chốt UI trước khi chốt các quyết định này thì sẽ phải làm lại.
4. **Bước 4 "AI Giá" là số giả** và sẽ khó bảo vệ: "AI Valuation Engine v3.2", "82/100", "96.8%" đều hard-code. AI Pricing thật phục vụ **asset**, không phải job (§4.2).

**Khuyến nghị:** chốt scope bằng một ADR ngắn (ADR-007) *trước*, rồi mới đóng băng mockup. Làm bản tối thiểu: Job = bản "brief" có lưu trữ + AI Matching thật; hoãn proposal/escrow theo job (§6).

## 2. Hiện trạng mockup (đã đọc)

Luồng màn hình trong [DashboardView.tsx](../../apps/web/app/components/workspace/DashboardView.tsx):

```
Client:    post-job ──publish──▶ ai-matching ──▶ (hết, không có bước mời/thuê)
           manage-jobs (danh sách)    ai-suggest    close-job
Freelancer: job-recommendations / job-list ──▶ apply-job ──submit──▶ job-list
```

| Màn hình | File | Thực trạng |
|---|---|---|
| Đăng job (wizard 5 bước) | [ClientPostJobView.tsx](../../apps/web/app/components/client/ClientPostJobView.tsx) (2070 dòng) | State cục bộ. `handlePublishJob` = `setTimeout(600ms)` rồi gọi `onContinueToMatching(ProjectData)` (dòng 522-545). Không có job id, không lưu. |
| Lưu nháp | cùng file | Chỉ hiện toast (`triggerToast(t.draftSuccess)`), không lưu gì. |
| Quản lý job | [ClientManageJobs.tsx](../../apps/web/app/components/client/ClientManageJobs.tsx) | `jobsData` hard-code 5 job mẫu (dòng 47) — không liên quan job vừa đăng. |
| Matching | [ClientAIMatchingView.tsx](../../apps/web/app/components/client/ClientAIMatchingView.tsx) | Danh sách freelancer hard-code (`initialFreelancers` dòng 146, `extraFreelancers` dòng 377), "Analyzed 128 freelancers" cố định. |
| Danh sách job / ứng tuyển | [FreelancerJobListView.tsx](../../apps/web/app/components/freelancer/FreelancerJobListView.tsx), [FreelancerApplyJobView.tsx](../../apps/web/app/components/freelancer/FreelancerApplyJobView.tsx) | Không có API. Proposal chỉ có giá/số ngày/cover letter, thành công = modal. |
| Đóng/xóa job | [ClientCloseJob.tsx](../../apps/web/app/components/client/ClientCloseJob.tsx) | `setTimeout` rồi modal thành công. |

**Dữ liệu wizard** (đây là "hợp đồng" FE hiện có):

| Bước | Trường |
|---|---|
| 1 Cơ bản | `jobTitle`, `category`, `projectType` (once/long), `level`, `skills[]` |
| 2 Yêu cầu | `description`, `deliverables[]`, `targetAudience`, `attachments[]` |
| 3 Ngân sách | `pricingType` (range/fixed), `budgetMin/Max/fixed`, `currency` (USDC/USDT/ETH), `durationDays`, `deadlineDate`, `escrowMilestones` (1/2/3) |
| 4 AI Giá | `aiPriceTier`, `sliderPrice`, `appliedAISuggestion` |
| 5 Xem lại | `agreedTerms` |

Chỉ 8 trường được truyền sang bước sau qua `ProjectData` ([dòng 40-49](../../apps/web/app/components/client/ClientPostJobView.tsx#L40)): `title, category, budget (chuỗi "450 - 650 USDC"), duration (chuỗi "7 ngày"), skills, description, deliverables, level`. Các trường còn lại (`projectType`, `targetAudience`, `attachments`, `deadlineDate`, `escrowMilestones`, `pricingType` dạng có cấu trúc) **bị mất khi publish**.

## 3. Mâu thuẫn giữa mockup và quyết định đã chốt

| # | Mockup | Quyết định/thực tế trong repo | Hệ quả |
|---|---|---|---|
| C1 | Tiền tệ `USDC / USDT / ETH` (dòng 211) | ADR-004: hai rail **VND-QR** và **ví AVAX** (`Currency` = `VND`/`AVAX_WEI`). `scope-decision.md` mục A: cấm "luồng cho phép dùng crypto trực tiếp làm phương tiện thanh toán hàng hoá", cấm stablecoin dạng sàn crypto. | Phải đổi sang VND (hiển thị) + rail đã có, hoặc ghi rõ là demo testnet. |
| C2 | "Gas fee Arbitrum ~0.05 USDC" (dòng 1688) | Mạng là **Avalanche Fuji** (CLAUDE.md). | Sai mạng; lộ ngay khi demo. |
| C3 | "Phí sàn Prova 0% (Free)" (dòng 1685) | escrow-service thu `PlatformFee = amount × feeBps` ([money.go](../../services/escrow-service/internal/usecase/money.go)). | Số liệu trái với hệ thống thật. |
| C4 | Escrow theo mốc 1/2/3 (100 / 50-50 / 30-40-30) | Escrow-service chỉ có **đơn mua asset**: `CLAIM_WINDOW`, holdback, không có milestone/`job_id`/`proposal_id` (ADR-004 U2, dòng 64). `EscrowView` cũ (mock job escrow) được giữ nguyên, không nối thật (dòng 129). | Milestone cần thiết kế state machine mới, không có sẵn. |
| C5 | Bước 3: "Tổng ký quỹ cần nạp" ngay lúc đăng; còn màn apply nói "khóa ký quỹ **khi client chấp nhận**" (`successDesc`) | Hai màn tự mâu thuẫn về thời điểm khóa tiền. | Phải chốt một thời điểm (khuyến nghị: khi chấp nhận proposal). |
| C6 | Luồng kết thúc ở màn Matching | Không có bước "mời / thuê / chấp nhận proposal" → không có chỗ sinh `job.proposal_accepted` mà escrow cần. | Chuỗi Job → Escrow bị đứt. |
| C7 | Chữ lẫn lộn ngôn ngữ (nhiều chuỗi VN hard-code khi chọn EN: "Tối thiểu (Min)", "Phí sàn Prova"…) | — | Nhỏ, sửa khi đóng băng. |

## 4. Hai khối đã có backend và độ khớp với mockup

### 4.1 AI Matching (có thật, gần khớp)

Endpoint `POST /api/v1/matching/match` ([router.py](../../services/ai-service/app/matching/router.py), [schemas.py](../../services/ai-service/app/matching/schemas.py)), BM25 là lõi, dịch vi→en rồi BM25, SBERT chỉ là fallback (benchmark NDCG@10 0.210 vs 0.127, xem [AI_MATCHING_MODULE.md](../../services/ai-service/app/matching/AI_MATCHING_MODULE.md)).

| `ProjectData` (FE) | `MatchRequest` (BE) | Ghi chú |
|---|---|---|
| `title` | `title` | khớp |
| `description` | `description` | khớp |
| `skills[]` | `required_skills[]` | khớp |
| `budget` (chuỗi) | `budget: float` | cần số, không phải chuỗi; **BE hiện bỏ qua** (`# not used in ranking yet`) |
| `level` ('Intermediate'…) | `experience_level: str` | cần thống nhất tập giá trị; **BE bỏ qua** |
| `category`, `deliverables[]` | — | không có trong hợp đồng; có thể nối vào văn bản truy vấn |
| — | `top_k` (1–50) | FE chọn |

Khoảng trống:
- **Chỉ mục freelancer chưa nối với dữ liệu thật.** Index nạp offline từ CSV/Upwork (`scripts/build_index.py`); `ai-service` chỉ có consumer RabbitMQ cho similarity ([main.py](../../services/ai-service/main.py)), **không có consumer** `profile.*` để gọi `/freelancer/register`. Cần consumer (đúng nguyên tắc "không gọi service-to-service trực tiếp") hoặc job đồng bộ.
- `FreelancerProfile` cần `id, title, skills, bio, specializations, rating, completion_rate` — phải lấy từ hồ sơ user-service.
- Index nằm **trong bộ nhớ từng process**, `add_one` rebuild toàn bộ (ghi chú `TODO` trong spec). Nhiều replica sẽ lệch index. Ổn cho demo một pod; ghi lại trần này.
- Ranking mới dùng text + skills; ngân sách/level chưa ảnh hưởng — UI không nên hứa "match theo ngân sách".

### 4.2 AI Pricing (có thật nhưng **không dùng được cho Job**)

Mockup Bước 4 dùng số cố định: 3 mức `300–420 / 450–650 / 750–1,200` ([dòng 1758-1813](../../apps/web/app/components/client/ClientPostJobView.tsx#L1758)), "AI Valuation Engine v3.2", "82/100", "96.8%", và các yếu tố "+35%/+25%/…". Hai nút "Apply" đều ghi đè ngân sách bằng hằng số 450–650 ([dòng 513-520](../../apps/web/app/components/client/ClientPostJobView.tsx#L513)).

Dịch vụ thật ([schemas.py](../../services/ai-service/app/pricing/schemas.py)): đầu vào `asset_type ∈ {SOURCE_CODE, DESIGN, MUSIC, MODEL_3D}`, đầu ra **VND**, `p25/p50/p75`, `confidence: high|medium|low`, `top_factors`. Theo ghi chú nội bộ của dự án, kết quả đánh giá cuối là **phục vụ `median_subcategory_baseline`** vì mô hình XGBoost không vượt baseline (kèm khoảng tin cậy conformal). Do đó:
- Mô hình giá này **định giá asset bán**, chưa được validate cho **giá thuê dịch vụ theo job**.
- Con số "96.8%" không có nguồn; câu hỏi phản biện (`05_DEFENSE_QA.md`) sẽ chạm đúng chỗ này.

## 5. Các quyết định cần chốt trước khi đóng băng mockup

| ID | Câu hỏi | Lựa chọn | Khuyến nghị |
|---|---|---|---|
| D1 | Job có thuộc phạm vi bản này không? | (a) Chỉ demo UI, gắn nhãn; (b) Job tối thiểu có lưu trữ + Matching thật; (c) Đủ luồng Job → proposal → escrow | **(b)**: giữ lại giá trị đã đầu tư vào AI Matching mà không mở lại bài toán escrow job. |
| D2 | Tiền tệ/rail của Job | VND + rail QR, AVAX testnet, hay chỉ hiển thị tham khảo | Theo C1: dùng VND hiển thị; không hứa thanh toán crypto thật. |
| D3 | Thời điểm khóa escrow | Lúc đăng / lúc chấp nhận proposal | **Lúc chấp nhận** (khớp màn apply, tránh khóa tiền cho job chưa có người làm). |
| D4 | Có milestone không | Bỏ / 1 mốc / nhiều mốc | Bỏ trong bản đầu (C4); thêm khi làm (c). |
| D5 | Bước 4 "AI Giá" | Bỏ / gắn nhãn "ước lượng tham khảo, dữ liệu mẫu" / làm thật | **Bỏ hoặc gắn nhãn demo** trong bản đầu; làm thật là một nghiên cứu riêng (cần dữ liệu job). |
| D6 | Phí sàn cho Job | 0% / feeBps như asset | Lấy cùng nguồn cấu hình với escrow, không hard-code. |
| D7 | Tập giá trị `level`, `category`, `projectType` | Danh mục cố định (taxonomy M08) | Chốt enum dùng chung FE/BE/AI. |
| D8 | Vai trò | Một tài khoản vừa client vừa freelancer, hay tách | Cần kiểm tra với auth passwordless (ADR-005) — chưa xác minh trong phân tích này. |

## 6. Kế hoạch đề xuất (theo lựa chọn D1-b)

Mỗi phase kết thúc bằng một checkpoint để duyệt (đúng cách các module trước).

### Phase 0 — Chốt phạm vi (ngắn, không code)
- Viết `docs/decisions/007-job-posting.md`: trả lời D1–D8, liệt kê mục bỏ/hoãn.
- Đầu ra: danh sách trường Job cuối cùng + state machine Job.

### Phase 1 — Đóng băng hợp đồng FE (không cần backend)
- Tách `lib/jobs.ts` (kiểu `Job`, `JobDraft`, hàm gọi API) theo mẫu `lib/assets.ts`/`lib/orders.ts` đã có; tạm dùng adapter in-memory để FE chạy độc lập. Không thêm dependency mới.
- Bỏ mọi số giả: Bước 4, "Phí sàn 0%", "Gas Arbitrum", danh sách freelancer mẫu → chỉ hiển thị khi có dữ liệu thật hoặc gắn nhãn demo.
- Validation thật cho wizard (hiện chỉ kiểm tiêu đề, ≥1 skill, mô tả, ≥1 deliverable): `budgetMin < budgetMax`, ngân sách > 0, `deadline` ở tương lai (mặc định hiện là `2025-06-15`, đã qua), độ dài mô tả, số skill tối đa; form khởi tạo **rỗng** thay vì điền sẵn dữ liệu mẫu.
- `ProjectData` → kiểu có cấu trúc (`budget_min/max` số, `currency`, `duration_days`, `deadline`, `project_type`), không truyền chuỗi.
- Test: Vitest + Testing Library cho validation và mapping (theo yêu cầu CLAUDE.md).
- Checkpoint 1: FE đóng băng, kèm OpenAPI draft cho job-service.

### Phase 2 — `job-service` tối thiểu (Go + Fiber, theo layered architecture)
- Bảng `jobs` (+ `deleted_at` soft delete), index theo `client_id`, `status`, `created_at`; migration `golang-migrate`.
- Trạng thái theo tab đang có: `draft → open → in_progress → completed`, và `closed`. Bản đầu chỉ cần `draft | open | closed`.
- Endpoint: tạo/sửa nháp, `publish`, danh sách của client, danh sách `open` cho freelancer (phân trang + lọc), đóng job. Chuẩn response/mã lỗi theo CLAUDE.md; rate limit mọi endpoint công khai; sanitize mô tả; tệp đính kèm phải kiểm MIME thật.
- Phát `job.published` / `job.closed` qua outbox → RabbitMQ (cùng mẫu escrow/dispute). Đi qua API Gateway.
- Test usecase ≥ 80%, integration cho handler/repository.

### Phase 3 — Nối AI Matching thật
- Consumer trong ai-service nhận `profile.updated`/`profile.created` → `register_freelancer` (cần xác nhận user-service đã phát event này; nếu chưa, thêm vào outbox của user-service).
- Gateway route `POST /jobs/:id/matches` → ai-service; ánh xạ theo §4.1; trả `retrieval_method` để FE hiển thị trung thực.
- Thay danh sách freelancer hard-code bằng kết quả thật; trạng thái rỗng/lỗi rõ ràng (index trống → báo, không fallback sang dữ liệu mẫu).
- Đo: p95 `/match` so với mục tiêu AI Matching < 500 ms (CLAUDE.md).

### Phase 4 — Hoãn (chỉ làm nếu D1-c)
- Proposal (`proposals`, accept → `job.proposal_accepted`), escrow theo job + milestone (migration/state mới trong escrow-service, chưa có), nghiệm thu, đánh giá, tranh chấp theo job.
- Đây là phần lớn nhất và đụng tới M05/M06 đã đóng; cần ADR riêng và sửa HANDOVER tương ứng.

### Phase 5 — AI giá cho Job (tùy chọn, nghiên cứu)
- Chỉ khi có dữ liệu job thật hoặc bộ dữ liệu phù hợp; áp dụng cùng kỷ luật đã dùng cho Module 2 (gate đo lường, báo cáo cả kết quả âm).

## 7. Rủi ro

| Rủi ro | Mức | Giảm thiểu |
|---|---|---|
| Chốt UI trước khi chốt D1–D6 → làm lại 2000 dòng wizard | Cao | Phase 0 trước Phase 1. |
| Demo hiện số giả (AI 96.8%, phí 0%, Arbitrum) rồi bị hỏi | Cao | Xóa/gắn nhãn ở Phase 1. |
| Mở lại luồng Job làm lệch trọng tâm luận văn (`scope-decision.md`) | Trung bình | Giữ D1-b, Phase 4 tách hẳn. |
| Index matching không đồng bộ với hồ sơ thật, đa replica lệch | Trung bình | Consumer sự kiện + chạy 1 replica; ghi trần trong ADR. |
| Thanh toán crypto cho dịch vụ tại VN (pháp lý) | Cao nếu làm (c) | Theo C1; xin ý kiến pháp lý trước Phase 4. |
| File wizard 2070 dòng khó bảo trì/test | Thấp-Trung bình | Tách theo từng bước thành component khi làm Phase 1. |

## 8. Việc cần bạn quyết để tôi triển khai tiếp

1. **D1**: chọn (a), (b) hay (c). Khuyến nghị (b).
2. **D3 + D4**: khóa escrow khi chấp nhận proposal, không milestone ở bản đầu — đồng ý không?
3. **D5**: Bước 4 bỏ hẳn hay giữ dạng "ước lượng tham khảo"?
