# Phân tích plan: Đăng Job (mockup frontend chưa chốt)

> Ngày: 2026-10-02 · Nhánh `feature/module5-escrow-dual-rail`
> Phạm vi: đọc code frontend (`apps/web`), `ai-service` (matching, pricing), ADR-004, `scope-decision.md`. Không chạy hệ thống, không sửa code.
> Mục đích: chốt hướng trước khi FE đóng băng mockup và BE bắt đầu làm.
> **Cập nhật 2026-10-13:** thêm §9 (an toàn file đính kèm + link), §10 (mở rộng sang tài sản số khác), D9–D11 đã chốt. Số ADR đổi thành **008** (007 đã dùng cho embedded wallet).
> **Cập nhật 2026-10-13 (2):** D1–D13 đã chốt, ghi tại [ADR-008](../decisions/008-job-posting.md) (thêm D13 proposal tối thiểu; D5/D7/D8 chốt giá trị).
> **Cập nhật 2026-10-15 (3) — TRẠNG THÁI:** đã triển khai Phase 1–3 + D13 (job-service: job, file đính kèm có quét, kiểm duyệt, proposal tối thiểu; AI Matching nối với dữ liệu thật; UI U1–U8). Các mục §1–§10 phía dưới là phân tích gốc, giữ nguyên để đối chiếu; phần nào xung đột với [ADR-008](../decisions/008-job-posting.md) thì ADR thắng. Chi tiết triển khai, trần đã biết và việc còn mở: [services/job-service/HANDOVER.md](../../services/job-service/HANDOVER.md). Chưa làm: chấp nhận/thuê/escrow theo job, AI giá thật, event `job.*`, matching tiếng Việt chưa đạt < 500ms (HANDOVER §5a).

> ⚠️ **VIỆC BẮT BUỘC KHI BẮT ĐẦU `job-service` (Phase 2) — AI/dev phải làm trước tiên:** sửa ClamAV (§9.3 F1) và lọc RTLO tên file (§9.3 F2). Hai lỗi này đang có sẵn ở M03/M06; sửa xong phải chạy lại E2E M03 + M06.

## 1. Kết luận nhanh

1. **Luồng Job hiện chỉ là mockup frontend, không có backend.** Không có `job-service` trong `services/`; các view Job không gọi API (không có `fetch`/`axios`), dữ liệu là hằng số trong file.
2. **Luồng Job đang nằm ngoài phạm vi đã chốt.** ADR-004 U2 ghi rõ "Bỏ luồng Job… repo chưa có job-service" ([004-escrow-dual-rail.md:36](../decisions/004-escrow-dual-rail.md#L36)); `scope-decision.md` chỉ giữ asset marketplace làm xương sống. Phần duy nhất đã có backend thật là **AI Matching** (`ai-service`).
3. **Mockup mâu thuẫn với các quyết định đã chốt** ở thanh toán, phí, escrow, mạng blockchain (§3). Nếu chốt UI trước khi chốt các quyết định này thì sẽ phải làm lại.
4. **Bước 4 "AI Giá" là số giả** và sẽ khó bảo vệ: "AI Valuation Engine v3.2", "82/100", "96.8%" đều hard-code. AI Pricing thật phục vụ **asset**, không phải job (§4.2).

**Khuyến nghị:** chốt scope bằng một ADR ngắn (ADR-008) *trước*, rồi mới đóng băng mockup. Làm bản tối thiểu: Job = bản "brief" có lưu trữ + AI Matching thật; hoãn proposal/escrow theo job (§6).

## 2. Hiện trạng mockup (đã đọc)

Luồng màn hình trong [DashboardView.tsx](../../apps/web/app/components/workspace/DashboardView.tsx):

```
Client:    post-job ──publish──▶ ai-matching ──▶ (hết, không có bước mời/thuê)
           manage-jobs (danh sách)    ai-suggest    close-job
Freelancer: job-recommendations / job-list ──▶ apply-job ──submit──▶ job-list
```

> Sơ đồ trên là **hiện trạng mockup**, giữ nguyên để đối chiếu. Luồng đích có bước quét file + kiểm link: xem §9.0.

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
| D5 | Bước 4 "AI Giá" | Bỏ / gắn nhãn "ước lượng tham khảo, dữ liệu mẫu" / làm thật | **Đã chốt 13/10: giữ UI "AI Giá" và nút "AI tối ưu mô tả", gắn nhãn "Ước lượng tham khảo — demo"**; số tính từ ngân sách/dữ liệu client nhập, bỏ "AI Valuation Engine v3.2", "82/100", "96.8%". Làm thật là một nghiên cứu riêng (cần dữ liệu job). |
| D6 | Phí sàn cho Job | 0% / feeBps như asset | Lấy cùng nguồn cấu hình với escrow, không hard-code. |
| D7 | Tập giá trị `level`, `category`, `projectType` | Danh mục cố định (taxonomy M08) | **Đã chốt 13/10:** taxonomy ở mục "Taxonomy (D7)" của [ADR-008](../decisions/008-job-posting.md) (`category` 6 giá trị, `level` `beginner/intermediate/expert`, `project_type` `one_time/long_term`, …). |
| D8 | Vai trò | Một tài khoản vừa client vừa freelancer, hay tách | **Đã chốt 13/10:** một tài khoản đổi vai trò (`PUT /me/role` của user-service); `CLIENT/FREELANCER/BOTH/MODERATOR/ADMIN` và quyền theo hành động ở mục "Vai trò (D8)" của [ADR-008](../decisions/008-job-posting.md). |
| D9 | File đính kèm mô tả dự án | Bỏ / cho phép | **Đã chốt 13/10: cho phép**, allowlist tối thiểu + quét theo §9. |
| D10 | Định dạng thiết kế (`.psd/.ai/.sketch/.fig`), `.rar`, `.doc` | Giữ / bỏ | **Đã chốt 13/10: bỏ.** Job UI/UX dùng **link Figma** hoặc bản xuất **PDF/PNG**; link phải kiểm tra (§9.4). |
| D11 | Thời điểm sửa ClamAV + RTLO | Ngay / khi làm job-service | **Đã chốt 13/10: khi bắt đầu Phase 2** (việc đầu tiên, xem cảnh báo đầu file). |
| D12 | Job có link/liên hệ bị gắn cờ (§9.4) | Hậu kiểm: vẫn `open` + vào hàng chờ / Tiền kiểm: giữ ở `pending_review` tới khi duyệt | **Đã chốt 13/10: hậu kiểm.** Không thêm `pending_review` ở bản đầu; moderator đóng job vi phạm qua `close`. Chuyển sang tiền kiểm khi tỉ lệ job lừa đảo thực tế vượt khả năng hậu kiểm (đo bằng số cờ/ngày và thời gian xử lý hàng chờ). |
| D13 | Proposal ở bản này | Không có / tối thiểu / đủ luồng thuê + escrow | **Đã chốt 13/10: tối thiểu.** Freelancer gửi/rút proposal; client xem danh sách ứng viên và thấy số ứng viên thật. Không accept/thuê/escrow (hoãn cùng D1-c). Xem [ADR-008](../decisions/008-job-posting.md). |

## 6. Kế hoạch đề xuất (theo lựa chọn D1-b)

Mỗi phase kết thúc bằng một checkpoint để duyệt (đúng cách các module trước).

### Phase 0 — Chốt phạm vi (ngắn, không code)
- Viết `docs/decisions/008-job-posting.md`: trả lời D1–D11, liệt kê mục bỏ/hoãn, chép §9 thành mục "Attachment & link safety".
- Đầu ra: danh sách trường Job cuối cùng + state machine Job.

### Phase 1 — Đóng băng hợp đồng FE (không cần backend)
- Tách `lib/jobs.ts` (kiểu `Job`, `JobDraft`, hàm gọi API) theo mẫu `lib/assets.ts`/`lib/orders.ts` đã có; tạm dùng adapter in-memory để FE chạy độc lập. Không thêm dependency mới.
- Bỏ mọi số giả: Bước 4, "Phí sàn 0%", "Gas Arbitrum", danh sách freelancer mẫu → chỉ hiển thị khi có dữ liệu thật hoặc gắn nhãn demo.
- Validation thật cho wizard (hiện chỉ kiểm tiêu đề, ≥1 skill, mô tả, ≥1 deliverable): `budgetMin < budgetMax`, ngân sách > 0, `deadline` ở tương lai (mặc định hiện là `2025-06-15`, đã qua), độ dài mô tả, số skill tối đa; form khởi tạo **rỗng** thay vì điền sẵn dữ liệu mẫu.
- Đính kèm (D9, D10): đổi `accept` ([ClientPostJobView.tsx:1338](../../apps/web/app/components/client/ClientPostJobView.tsx#L1338)) thành `.pdf,.png,.jpg,.jpeg,.webp,.docx,.zip`; bỏ 2 file mẫu điền sẵn (dòng 197); hiển thị trạng thái quét `pending/clean/rejected` từng file; thêm ô **"Link thiết kế (Figma)"** riêng, kiểm tra phía client theo §9.4 (BE kiểm lại, không tin FE).
- `ProjectData` → kiểu có cấu trúc (`budget_min/max` số, `currency`, `duration_days`, `deadline`, `project_type`), không truyền chuỗi.
- Test: Vitest + Testing Library cho validation và mapping (theo yêu cầu CLAUDE.md).
- Checkpoint 1: FE đóng băng, kèm OpenAPI draft cho job-service.

### Phase 2 — `job-service` tối thiểu (Go + Fiber, theo layered architecture)
- **Bước 0 (bắt buộc, trước mọi code job):** F1 ClamAV + F2 RTLO + F3 tách `scan` vào `packages/` (§9.3). Chạy lại E2E M03 + M06, cập nhật HANDOVER hai module.
- File đính kèm theo §9.2 (luồng evidence + `InspectZip` + allowlist); link Figma/link ngoài theo §9.4.
- Hậu kiểm (D12): cột `flags` (lý do gắn cờ) + `flagged_at` trên `jobs`, index `flagged_at` cho hàng chờ; endpoint moderator `GET /moderation/jobs` (lọc job có cờ) và dùng lại `close` với lý do `moderation`. Không thêm trạng thái mới.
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
| File đính kèm job thành kênh phát tán malware tới **mọi** freelancer (khác evidence chỉ staff xem) | Cao | §9.2 allowlist + quét + chặn publish khi còn `pending`. |
| ClamAV mặc định trả `OK` cho file mã hoá / vượt giới hạn quét ("tự PASS") — có sẵn ở M03/M06 | Cao | §9.3 F1, làm ở Bước 0 Phase 2. |
| Tên file giả đuôi bằng RTLO (U+202E) lọt `cleanFilename` | Trung bình | §9.3 F2. |
| Link giả Figma / phishing / kéo giao dịch ra ngoài (Telegram, Zalo) trong job | Cao | §9.4 kiểm link + gắn cờ kiểm duyệt. |
| Spam job làm bẩn index matching, tốn tài nguyên quét | Trung bình | Rate limit theo tài khoản (số job/ngày, số file/job). |
| Ba taxonomy loại tài sản không khớp (asset / pricing / FE) | Trung bình | §10.1, chốt ở D7. |

## 8. Việc cần bạn quyết để tôi triển khai tiếp

1. ~~**D1**: chọn (a), (b) hay (c).~~ — đã chốt 13/10: (b).
2. ~~**D3 + D4**: khóa escrow khi chấp nhận proposal, không milestone ở bản đầu.~~ — đã chốt 13/10: đồng ý.
3. ~~**D5**: Bước 4 bỏ hẳn hay giữ dạng "ước lượng tham khảo"?~~ — đã chốt 13/10: giữ UI, gắn nhãn demo.
4. ~~D9, D10, D11~~ — đã chốt 13/10 (xem §5). Toàn bộ D1–D13 ghi trong [ADR-008](../decisions/008-job-posting.md).

## 9. An toàn file đính kèm và link (D9–D11)

> Nguyên tắc: **mọi file và link người dùng đưa vào đều là dữ liệu không tin cậy**. Không file nào được hiển thị cho freelancer khi chưa quét xong; hạ tầng quét lỗi ⇒ giữ `pending` + 503, **không bao giờ tự PASS** (giống M03/M06).

### 9.0 Luồng đích (sau Phase 2–3)

```
Client:
  post-job (wizard)
    ├─ Bước 2: chọn file ──upload──▶ [QUÉT NỀN ngay khi upload, client vẫn điền tiếp]
    │     size+sha256 → magic khớp allowlist → InspectZip / macro / PDF-JS → ClamAV
    │     ──▶ clean ✓ | rejected ✗ (báo lý do chung, file bị gỡ) | pending ⏳ (clamd lỗi ⇒ tự thử lại)
    ├─ Link Figma ──▶ [kiểm link §9.4] ──▶ hợp lệ | báo lỗi ngay (chặn cứng)
    └─ Mô tả ──▶ [quét link/liên hệ ngoài §9.4] ──▶ gắn cờ (không chặn)
  Lưu nháp: luôn được, kể cả khi file còn pending
  ──publish── [cổng: còn file pending ⇒ chặn "đang quét, thử lại"; có cờ ⇒ vẫn open + vào hàng chờ kiểm duyệt]
  ──▶ ai-matching ──▶ (hết; mời/thuê hoãn tới Phase 4)
  manage-jobs (danh sách) · ai-suggest · close-job

Freelancer:
  job-recommendations / job-list ──▶ xem job
    └─ tải file ──▶ [chỉ file clean; scanned_at > 7 ngày ⇒ quét lại trước; link ngắn hạn, attachment + nosniff]
  ──▶ apply-job (cover letter: quét link như mô tả) ──submit──▶ job-list
```

Ghi chú thiết kế:
- Quét **không phải bước riêng giữa post-job và publish**: chạy theo từng file ngay lúc upload (bất đồng bộ), nên tới Bước 5 thường đã xong. Publish chỉ là **cổng kiểm**: không có file nào `pending`.
- Cờ ở mô tả là hậu kiểm (post-moderation, **D12 đã chốt**): job vẫn `open`, moderator có thể đóng. Bản đầu không thêm trạng thái `pending_review` (giữ `draft | open | closed`); thêm khi spam/lừa đảo thực tế vượt khả năng hậu kiểm.
- Nếu sau này proposal có đính kèm (portfolio) ⇒ dùng đúng pipeline này, không viết riêng.

### 9.1 Đã có trong repo — tái dùng, không viết mới

| Thành phần | Nơi | Dùng cho job |
|---|---|---|
| Presigned PUT → staging → `Complete` (size + sha256 → sniff MIME → ClamAV → seal AES-GCM → bucket chính) | [evidence_usecase.go:238](../../services/dispute-service/internal/usecase/evidence_usecase.go#L238) | Khung luồng upload đính kèm |
| `InspectZip` (chặn `..`, zip bomb theo khai báo + thực tế, số file) | [zip.go](../../services/asset-service/internal/usecase/zip.go) | Kiểm `.zip` và `.docx` |
| ClamAV client (INSTREAM) | `services/{asset,dispute}-service/internal/scan/clamd.go` (2 bản giống hệt) | Tách thành package chung (F3) |
| `cleanFilename` | [evidence_usecase.go:197](../../services/dispute-service/internal/usecase/evidence_usecase.go#L197) | Tên hiển thị (sau khi sửa F2) |
| Quét lại theo thời gian | `TestCheckIntegrity_MalwareOnRescan` (asset-service) | Mẫu cho quét lại trước khi tải |

### 9.2 Pipeline đính kèm job

**Allowlist (D10).** Cặp *(đuôi, magic byte)* phải khớp; không tin `Content-Type`, không tin đuôi.

| Đuôi | Magic (`http.DetectContentType`) | Kiểm thêm |
|---|---|---|
| `.png .jpg .jpeg .webp` | `image/png`, `image/jpeg`, `image/webp` | — |
| `.pdf` | `application/pdf` | Gắn cờ nếu chứa `/JavaScript`, `/JS`, `/Launch`, `/EmbeddedFile`, `/OpenAction`. *ponytail: tìm chuỗi thô, tên mã hoá `#xx` lọt — dựa vào heuristic PDF của ClamAV; parser PDF thật nếu bị vượt qua thực tế.* |
| `.docx` | `application/zip` | `InspectZip`; bắt buộc có `[Content_Types].xml` + `word/`; **từ chối nếu có `vbaProject.bin`** (macro) hoặc `oleObject*.bin` |
| `.zip` | `application/zip` | `InspectZip`; từ chối entry mã hoá, archive lồng (`.zip .rar .7z .tar .gz` bên trong), file thực thi/script: `.exe .dll .scr .com .bat .cmd .ps1 .vbs .js .jse .wsf .hta .jar .msi .apk .lnk .sh` |

Bị loại (D10): `.rar` (stdlib không đọc được ⇒ không có zip guard), `.doc` (OLE2, macro), `.psd .ai .sketch .fig` (không kiểm được magic), `.svg` (script ⇒ XSS). Job UI/UX dùng link Figma (§9.4) hoặc PDF/PNG xuất ra.

**Giới hạn [GIẢ ĐỊNH, chốt trong ADR-008]:** 50MB/file (khớp FE + `EVIDENCE_MAX_BYTES`), 10 file/job. *ponytail: đọc cả file vào RAM như evidence; stream khi trần 50MB tăng.*

**Trạng thái file:** `pending → clean | rejected(reason ∈ infected, heuristic, type_mismatch, archive, size)`.
- Job **không được publish** khi còn file `pending`; file `rejected` bị xoá khỏi job, client thấy lý do chung (không lộ tên chữ ký).
- Upload nhiễm/heuristic ⇒ ghi audit + cộng strike; ≥ 2 lần/30 ngày ⇒ khoá đăng job, đưa vào hàng chờ kiểm duyệt [GIẢ ĐỊNH].
- Phục vụ file: link ngắn hạn, `Content-Disposition: attachment`, `X-Content-Type-Options: nosniff`, không render inline.
- Quét lại: nếu `scanned_at` cũ hơn 7 ngày ⇒ quét lại trước khi cho tải (chữ ký ClamAV cập nhật hằng ngày; file "sạch" hôm qua có thể bị nhận diện hôm nay).
- **Không** upload file lên VirusTotal (file bị chia sẻ cho người đăng ký VT ⇒ lộ brief của client). Nếu cần lớp thứ hai: chỉ tra hash sha256, là dịch vụ ngoài ⇒ cần duyệt riêng.

### 9.3 Việc sửa bắt buộc ở Bước 0 Phase 2 (D11) — ảnh hưởng cả M03/M06

**F1 — ClamAV "tự PASS".** [clamd.conf](../../infrastructure/docker/clamav/clamd.conf) chỉ có giới hạn kích thước. Mặc định ClamAV 1.x: `AlertEncrypted no` (ZIP/PDF có mật khẩu ⇒ `OK`), `AlertExceedsMax no` (phần vượt `MaxScanSize`/`MaxRecursion` không quét mà vẫn `OK`), `AlertOLE2Macros no`. Thêm:
```
HeuristicAlerts yes
AlertEncrypted yes
AlertOLE2Macros yes
AlertExceedsMax yes
AlertBrokenExecutables yes
MaxRecursion 10
```
Cảnh báo heuristic trả chữ ký tiền tố `Heuristics.` (vd `Heuristics.Encrypted.Zip`, `Heuristics.OLE2.ContainsMacros`, `Heuristics.Limits.Exceeded.*` — **xác minh tên thật bằng test**). Một cấu hình chung, mỗi service tự quyết: job ⇒ `rejected`; asset ⇒ có thể chuyển kiểm duyệt (repo source code đôi khi có file test chứa macro); evidence ⇒ `rejected`. Cập nhật cả ConfigMap `clamd-config` (k8s).

**F2 — RTLO.** `cleanFilename` dùng `unicode.IsControl` (chỉ nhóm `Cc`); U+202E và các ký tự bidi thuộc nhóm `Cf` ⇒ `invoice‮fdp.exe` hiển thị `invoiceexe.pdf`. Sửa: bỏ thêm `unicode.Is(unicode.Cf, r)`; đồng thời từ chối đuôi kép kiểu `*.pdf.exe`.

**F3 — Tách `scan/clamd.go` vào `packages/`** (lần dùng thứ ba ⇒ đáng tách), cùng hàm phân loại `Heuristics.*` và `cleanFilename`.

Sau F1–F3: chạy lại E2E M03 (`services/asset-service/test/e2e`) và M06, cập nhật hai HANDOVER.

**Test tối thiểu:** EICAR; EICAR trong zip; EICAR trong zip có mật khẩu; docm/docx có `vbaProject.bin`; pdf có `/JavaScript`; zip chứa `.exe`; zip lồng zip; zip bomb; đuôi `.png` nhưng magic `application/zip`; tên RTLO; file vượt `MaxScanSize`; clamd chết ⇒ 503 + `pending`.

### 9.4 Kiểm tra link (Figma + link trong mô tả)

**Link Figma (ô riêng, chặn cứng nếu sai):** parse bằng `net/url` (BE; FE kiểm giống để báo lỗi sớm), yêu cầu:
- `scheme == "https"`, không có userinfo (`https://figma.com@evil.io` ⇒ từ chối), không có port;
- host **khớp chính xác** `figma.com` hoặc `www.figma.com` (so khớp chính xác tự loại `figma.com.evil.io`, `xn--` punycode giả, `flgma.com`);
- đoạn path đầu ∈ `{file, design, proto, board, slides}`, đoạn thứ hai là file key chữ-số (≥ 10 ký tự); độ dài URL ≤ 2048;
- lưu dạng chuẩn hoá `https://www.figma.com/<loại>/<key>` (+ `node-id` nếu có), bỏ các query khác.
- **Không fetch link phía server** (tránh SSRF; xác minh quyền xem cần Figma API token ⇒ hoãn). UI nhắc client bật "Anyone with the link can view".

**Link khác trong mô tả (không chặn, gắn cờ kiểm duyệt):** chỉ `http(s)`; gắn cờ nếu host là IP, punycode, có userinfo/port lạ, rút gọn link (`bit.ly`, `tinyurl.com`…), trỏ tới file tải về (`.exe .apk .msi .scr`…), hoặc kênh liên lạc ngoài (`t.me`, `zalo.me`, `wa.me`, số điện thoại) ⇒ tín hiệu kéo giao dịch ra ngoài escrow. Hiển thị với `rel="nofollow noopener noreferrer ugc"`, `target="_blank"`. Tra Google Safe Browsing là dịch vụ ngoài ⇒ cần duyệt riêng.

**Test:** link Figma hợp lệ cho từng loại; `http://`; userinfo; host giả; punycode; path sai; key quá ngắn; URL quá dài; các mẫu gắn cờ ở trên.

## 10. Mở rộng sang các loại tài sản số khác

### 10.1 Hiện trạng: ba taxonomy không khớp

| Nơi | Tập giá trị |
|---|---|
| asset-service (ADR-003 Q3) | `source_code, template_web, mobile_app, workflow` — **chỉ ZIP** |
| ai-service pricing | `SOURCE_CODE, DESIGN, MUSIC, MODEL_3D` |
| FE wizard job | `category` tự đặt |

D7 phải chốt **một** taxonomy hai trục: `asset_type` (dạng sản phẩm ⇒ quyết định pipeline kiểm file) và `category` (lĩnh vực ⇒ matching). Đặt trong `packages/` dùng chung; không gọi service-to-service để lấy danh mục.

### 10.2 Điểm mở rộng duy nhất cần thiết kế từ đầu

Bảng "file profile" (Go map): `asset_type → {cặp đuôi+magic cho phép, inspector, max size, có preview}`. Thêm loại tài sản = thêm một dòng + một inspector. Không làm plugin/interface theo từng loại khi chưa có loại thứ hai cần.

### 10.3 Tín hiệu xấu đặc thù khi mở rộng

| Loại | Rủi ro | Cần khi mở |
|---|---|---|
| Ảnh | Polyglot (ảnh kiêm zip/html), EXIF lộ GPS | Re-encode, xoá metadata |
| SVG / font | Script nhúng, lỗi parser | Rasterize hoặc từ chối |
| Audio / video | Vượt trần 600M của clamd; CVE ffmpeg khi tạo preview | Multipart + quét stream, transcode trong sandbox |
| 3D (`.blend`, `.fbx`) | `.blend` tự chạy Python khi mở | Chỉ nhận glTF/GLB |
| Unity / Unreal package | Editor script chạy khi import | Xử lý như source code, cảnh báo người nhận |
| Model ML (`.pkl`, `.pt`) | pickle chạy code tuỳ ý khi load | Chỉ `safetensors` / ONNX |
| Office | Macro, DDE, OLE nhúng | Như §9.2 |

### 10.4 Các khối AI và escrow

- **Matching (BM25, văn bản):** mở rộng được cho mọi category nếu profile freelancer có kỹ năng tương ứng; index hiện từ CSV Upwork (§4.1).
- **Pricing:** có 4 loại nhưng mới đạt baseline, không dùng cho job (§4.2).
- **Similarity:** chỉ `module3_code` ⇒ job thiết kế/nhạc/3D **chưa có kiểm trùng/đạo nhái** sản phẩm giao; cần nghiên cứu riêng (pHash ảnh, fingerprint audio).
- **Escrow:** `CLAIM_WINDOW` tính cho file tải về; video/3D cần nghiệm thu lâu hơn ⇒ cấu hình theo `asset_type` khi làm Phase 4.
