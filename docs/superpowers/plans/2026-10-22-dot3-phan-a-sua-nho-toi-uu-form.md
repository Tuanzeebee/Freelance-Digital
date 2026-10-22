# Đợt 3 Phần A — Sửa nhỏ và P0 tối ưu form: kế hoạch triển khai

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
>
> Như Đợt 2: chạy **native, không subagent**, dừng sau Phần A chờ owner duyệt.

**Goal:**
- Freelancer thấy đủ yêu cầu của job ở trang ứng tuyển và màn hợp đồng.
- Form hợp đồng đánh dấu rõ trường bắt buộc, "Lĩnh vực" có sẵn theo danh mục.
- Không ai ký được khi thông tin pháp lý của mình chưa lưu.
- Giảm nhập tay: điền sẵn giá và số ngày khi ứng tuyển, chip chọn nhanh trong trình soạn hợp đồng.

**Architecture:**
- **Gần như chỉ sửa web.** Một thay đổi nhỏ ở job-service: `ContractUsecase.Create` điền sẵn `field` theo danh mục job (A3).
- Không migration. Không route mới. Không đổi kiểu dữ liệu gửi server, luật kiểm tra hay văn bản `contract-v1`.
- Một component dùng chung mới, `ChoiceChips` (`project-ui`). Phần B–D của Đợt 3 dùng lại nó cho form mới (A9).

**Tech Stack:** Go 1.26 + Fiber v2 + pgx (job-service); Next.js 14 + React Query + Vitest + Testing Library (web). Không thêm dependency.

**Spec:** [Đợt 3 design](../specs/2026-10-22-dot3-quy-trinh-hop-dong-design.md) §2 (A1–A4) và §2.1 (A5–A9, kèm tiêu chí nghiệm thu). Nguồn: [backlog Đợt 3](../../backlog/2026-10-22-job-workflow-requests-dot3.md) mục 1–3, [đề xuất tối ưu form](../../backlog/2026-10-22-toi-uu-form.md) §6.

**Trạng thái (22/10/2026):** owner duyệt plan với P1–P10 và hai lưu ý (P3: giữ audit NDA, tránh log trùng nếu được; P7: UI không để người dùng nhầm phần chưa lưu là đã chốt). T1–T10 đã làm; kết quả ở HANDOVER job-service (dòng trạng thái Đợt 3 phần A, mục 8). Thêm ngoài plan, theo lưu ý P7: câu nhắc khi client có điều khoản chưa lưu (không chặn ký). E2E chưa chạy được ở session cloud.

**Điều kiện bắt đầu:** owner duyệt plan này. A5 và A6 (ô cam kết, câu cam kết) **đã làm** ở `2eb2425`, không nằm trong các task dưới.

## Phạm vi

| Có trong Phần A | Không có (xem spec §2.2) |
|---|---|
| A1 bàn giao + đối tượng ở trang ứng tuyển và màn hợp đồng | Điền sẵn thông tin pháp lý (P1, chờ [hồ sơ pháp lý](../../backlog/2026-10-22-ho-so-phap-ly.md)) |
| A2 dấu `*` + `aria-required` | "Chia nhanh" milestone, gợi ý tiêu đề milestone (P1) |
| A3 "Lĩnh vực" điền sẵn theo danh mục (server) | Chip đối tượng, thời gian, lọc catalog, tóm tắt tự sinh ở wizard (P1) |
| A4 chặn ký khi thông tin pháp lý chưa lưu hoặc thiếu | Chip lý do từ chối/huỷ, lời mời điền sẵn, thẻ từ milestone (P1) |
| A7 điền sẵn giá + số ngày, chip −25% / Bằng / +25% | Mọi mục P2; chip mức phạt NDA (hoãn) |
| A8 chip của trình soạn hợp đồng | Form mới của Đợt 3 (A9): làm ở Phần B, C, D |

## Quyết định khi lập plan (owner xác nhận khi duyệt)

| # | Quyết định | Lý do |
|---|---|---|
| P1 | **A1 ở màn hợp đồng** là khung "Yêu cầu của job" (bàn giao + đối tượng), đọc job qua `useJob(c.job_id)` có sẵn, hiện **trên** văn bản ở tab "Văn bản". Câu phụ: "Theo job hiện tại. Văn bản hợp đồng bên dưới là bản đã chốt." | Văn bản `contract-v1` đã chụp mô tả và bàn giao lúc render (mục 3), nhưng **không có** đối tượng. Văn bản đã ký luôn là bản có giá trị. |
| P2 | Khung A1 **ẩn** khi đọc job lỗi (freelancer của hợp đồng đã huỷ nhận 404), khi `access` là `summary`, hoặc khi cả hai trường đều trống. | Không thêm quyền đọc mới; `readAccess` giữ nguyên. |
| P3 | **Hệ quả cần biết:** với job NDA, mỗi lần freelancer mở màn hợp đồng sẽ tải job một lần, nên ghi thêm một dòng `access_log` (nguyên tắc 40) và một chain event. Màn trình soạn của client đã gọi `useJob` sẵn nên client không đổi. Đây là đúng nghĩa (họ đang đọc brief mật), nhưng log dày hơn. | Nếu owner không muốn, phương án thay là chỉ hiện "đối tượng" khi bấm "Xem yêu cầu của job". |
| P4 | **A2 gồm cả ô "Lý do"** của hộp thoại từ chối/huỷ hợp đồng, vì server bắt buộc (`checkReason`, 1–500). Các ô của "thành phần có sẵn" không có dấu `*`: cả mục là tuỳ chọn, chỉ bắt buộc từng ô khi đã thêm một dòng. | Theo đúng luật server, như spec A2. |
| P5 | **A3: bảng nhãn danh mục nằm ở hai nơi** phải sửa cùng nhau: `categoryFieldLabels` (Go, `usecase/contract.go`) và `CATEGORY[..].vn` (`apps/web/lib/jobs.ts`). Ghi thành nguyên tắc 51 của HANDOVER. Văn bản hợp đồng luôn tiếng Việt, nên chỉ dùng nhãn VN. | Như nguyên tắc 33 (trường theo dõi ở hai nơi). |
| P6 | **A4: "chưa lưu" là giá trị suy ra**, không phải cờ: form khác `partyOf(v, role)` đã lưu (so `legal_name`, `address`, `background`). Lưu xong mà version tăng thì `Loaded` gắn lại (đã key theo version), ô "Tôi đã đọc…" cũng bỏ tick: đúng, vì phải đọc lại version mới. Lưu y nguyên thì version không đổi, form bằng bản đã lưu, nút bật lại. | Không có trạng thái thừa để lệch. |
| P7 | **A4 chỉ xét thông tin pháp lý.** Client sửa điều khoản ở hợp đồng `sent` mà chưa lưu thì vẫn ký được (giữ như cũ). | Ngoài yêu cầu mục 3; ghi vào "Việc còn mở". |
| P8 | **A7: giá trị điền sẵn tính một lần lúc mở trang**, từ job đã truyền vào view. Job tóm tắt (NDA chưa ký) vẫn có ngân sách và `duration_days`, nên không phải chờ chi tiết tải xong và không bao giờ ghi đè số đã gõ. Chip tính theo **giá trị gốc** (giá điền sẵn, `duration_days`), không theo số đang có trong ô, nên bấm nhiều lần không bị cộng dồn. | Spec A7 |
| P9 | `ChoiceChips` là component mới trong `project-ui`, cùng kiểu với nút nhãn của `CardDialog` (`button type="button"`, `aria-pressed`), bọc trong `role="group"` có `aria-label`. | Dùng lại ở A7, A8 và A9 |
| P10 | Nhánh: làm tiếp trên `feature/contracts-dot2`. | Đợt 2 chưa merge, nhánh của phiên này |

## Global Constraints

- Không subagent. Không escrow hay luồng tiền. Không đổi quyết định đã chốt (spec Đợt 3, ADR-017, ADR-018). Không merge.
- Không thêm dependency. Không migration. Không route mới.
- Không đổi `templates/contract-v1.txt`, `RenderContract`, `canonicalText`. `TestRenderContract_V1Golden_HashPinned` phải xanh, không sửa.
- Go: layer `handler/ → usecase/ → repository/ → entity/`, không `return err` trần; tên test `TestUsecaseName_Scenario_ExpectedResult`; coverage usecase ≥ 80%; integration test chỉ trên Postgres dùng một lần (`job-test-pg`, HANDOVER mục 5), cả bộ `-p 1`.
- Web: chữ song ngữ `t(vn, en)`; giữ `CONTRACT_NOTICES`; chip là `button type="button"` dùng được bằng bàn phím.
- Conventional Commits, scope là tên service hoặc `web`. Mỗi commit kết thúc bằng hai dòng `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` và `Claude-Session: …`.
- **Mốc web trước khi làm:** cả bộ Vitest có 6 test `DashboardView` hỏng sẵn (hook Privy không có provider, đã có việc riêng). Phần A không được làm tăng số test hỏng; báo cáo ghi cả hai số.

## Review Focus

1. **Ký bản cũ khi đang sửa dở thông tin pháp lý** (lỗi gốc của mục 3). → T7 `sign is disabled while the legal identity has unsaved edits`.
2. **Điền sẵn ghi đè số freelancer đã gõ.** → T4 `prefill never overwrites what the freelancer typed`.
3. **Chip đặt giá trị ngoài luật server** (vd. −25% của 100.000 VND, +25% của 365 ngày). → T4 `nudge` kẹp ở biên; T8 chip nằm trong D5.
4. **"Lĩnh vực" điền sẵn làm đổi golden hash.** → T1 chạy `TestRenderContract_V1Golden_HashPinned` không sửa.
5. **Khung A1 lộ brief cho người không còn quyền đọc.** → T5 `hides the job requirements when the job cannot be read in full`.

---

### Task 1: job-service — "Lĩnh vực" điền sẵn theo danh mục (A3)

**Files:**
- Modify: `services/job-service/internal/usecase/contract.go` (bảng `categoryFieldLabels`), `services/job-service/internal/usecase/contract_usecase.go` (`Create`)
- Test: `services/job-service/internal/usecase/contract_test.go`, `services/job-service/internal/usecase/contract_integration_test.go`

**Interfaces:** `categoryFieldLabels = map[string]string{"design": "Thiết kế", "programming": "Lập trình", "blockchain": "Blockchain", "writing": "Viết lách", "marketing": "Marketing", "music": "Âm nhạc"}`. Danh mục lạ thì chuỗi rỗng, như hiện nay.

- [x] **Step 1: Viết test (failing).**
  - `TestCategoryFieldLabels_EveryCategory_HasTheWebLabel`: mọi giá trị trong `categories` (`validate.go`) có nhãn, đúng 6 chuỗi ở trên.
  - `TestContractCreate_FieldPrefilledFromCategory_EditableAfter`: job `design` → nháp có `field = "Thiết kế"`, `doc_text` chứa "Lĩnh vực: Thiết kế"; `Update` đổi `field` thành chuỗi khác thì lưu được (vẫn ≤ 200).
  - Xem lại `TestContractCreate_FromSubmittedProposal_DraftWithOneMilestone`: nếu nó kiểm `field` rỗng thì sửa thành nhãn danh mục.
- [x] **Step 2: Chạy.** Container `golang:1.26-alpine` trên `job-test-pg` (HANDOVER mục 5): `go test -count=1 -run 'CategoryFieldLabels|TestContractCreate' ./internal/usecase/`. Expected: FAIL (undefined / field rỗng).
- [x] **Step 3: Code.** `Create` đặt `Field: categoryFieldLabels[j.Category]` khi tạo `entity.Contract`.
- [x] **Step 4: Chạy lại, rồi cả bộ** `go test -race -p 1 -cover ./...`. Expected: PASS, kể cả `TestRenderContract_V1Golden_HashPinned`; usecase ≥ 80%.
- [x] **Step 5: Commit.** `feat(job-service): prefill the contract field with the job category`

### Task 2: web — `ChoiceChips` dùng chung (P9)

**Files:** Create `apps/web/app/components/project-ui/ChoiceChips.tsx`; Modify `apps/web/app/components/project-ui/index.ts`; Test `apps/web/app/components/project-ui/project-ui.test.tsx`

**Interfaces:** `ChoiceChips<T extends string | number>({ ariaLabel: string; options: { value: T; label: string }[]; value?: T | null; onPick: (v: T) => void; disabled?: boolean })`.

- [x] **Step 1: Viết test (failing).** `role="group"` có `aria-label`; chip trùng `value` có `aria-pressed="true"`, các chip khác `false`; bấm gọi `onPick(value)`; `disabled` tắt mọi chip; chip là `type="button"` (không submit form cha).
- [x] **Step 2:** `npx vitest run app/components/project-ui`. Expected: FAIL.
- [x] **Step 3: Code.** Class theo nút nhãn của `CardDialog`.
- [x] **Step 4:** PASS.
- [x] **Step 5: Commit.** `feat(web): shared choice chips`

### Task 3: web — bàn giao và đối tượng ở trang ứng tuyển (A1)

**Files:** Modify `apps/web/app/components/freelancer/FreelancerApplyJobView.tsx` (ngay dưới khối `job.description`, khoảng dòng 287); Test `FreelancerApplyJobView.test.tsx`

- [x] **Step 1: Viết test (failing).**
  - Job đọc đầy đủ có `deliverables: ['Logo', 'Bộ nhận diện']` và `target_audience` → hiện tiêu đề "Sản phẩm bàn giao" kèm hai mục dạng danh sách, và "Đối tượng người dùng mục tiêu" kèm chữ.
  - Job NDA chưa ký (`access: 'summary'`) → không có hai khối này.
  - `deliverables` rỗng → không có khối bàn giao; `target_audience` rỗng → không có khối đối tượng.
- [x] **Step 2:** `npx vitest run app/components/freelancer/FreelancerApplyJobView.test.tsx`. Expected: FAIL.
- [x] **Step 3: Code.** Điều kiện `!locked` như mô tả. Chữ VN/EN theo nhãn của wizard ("Sản phẩm bàn giao" / "Deliverables", "Đối tượng người dùng mục tiêu" / "Target audience"). Chữ do client nhập hiện bằng text thường (`break-words`), không HTML.
- [x] **Step 4:** PASS.
- [x] **Step 5: Commit.** `feat(web): show deliverables and audience on the apply page`

### Task 4: web — điền sẵn giá và số ngày khi ứng tuyển (A7)

**Files:**
- Modify: `apps/web/lib/jobs.ts` (cạnh `formatBudget`, dùng `MIN_VND`, `MAX_VND`, `MAX_DAYS` có sẵn); `apps/web/app/components/freelancer/FreelancerApplyJobView.tsx` (state `proposedPrice`, `proposedDays`, khoảng dòng 65)
- Test: `apps/web/lib/jobs.test.ts`, `FreelancerApplyJobView.test.tsx`

**Interfaces:**
- `proposalDefaults(j: Pick<Job, 'budget_type' | 'budget_min_vnd' | 'budget_max_vnd' | 'duration_days'>): { priceVND: number | null; days: number | null }`
  - Một mức hợp lệ khi nằm trong `MIN_VND..MAX_VND`.
  - Cả hai mức hợp lệ và min ≤ max → `Math.floor((min + max) / 2)`. Chỉ một mức hợp lệ → mức đó. `fixed` → `budget_min_vnd` (bằng max khi đã đăng). Không có mức hợp lệ → `null`.
  - `days` = `duration_days` khi nằm trong `1..MAX_DAYS`, không thì `null`.
- `nudge(base: number, pct: -25 | 0 | 25, lo: number, hi: number): number` = `Math.round(base * (1 + pct / 100))`, kẹp trong `[lo, hi]`.

- [x] **Step 1: Viết test (failing).**
  - `lib/jobs.test.ts`, theo tiêu chí A7:
    - Khoảng 2.000.000–3.000.001 → 2.500.000; chỉ có max → max; `fixed` 4.000.000 → 4.000.000.
    - Min 0 và max 0, hoặc min > max mà không mức nào dùng được → `null`. Min > max mà cả hai hợp lệ: dùng min (ghi rõ trong test; server không cho đăng job như vậy).
    - `duration_days` 14 → 14; 0 hoặc 400 → `null`.
    - `nudge(2_500_000, -25, MIN_VND, MAX_VND)` = 1.875.000; `nudge(100_000, -25, …)` = 100.000; `nudge(365, 25, 1, MAX_DAYS)` = 365; `nudge(1, -25, 1, MAX_DAYS)` = 1.
  - View:
    - Mở trang → ô giá có sẵn 2.500.000 (dòng xem trước hiện đúng VND), ô ngày có sẵn `duration_days`.
    - Chip "−25%" của giá → 1.875.000; chip "Bằng" → về 2.500.000. Chip của số ngày tương tự.
    - Job không có ngân sách hợp lệ → ô giá trống và không có chip giá.
    - **Không ghi đè:** gõ 3.100.000, rồi render lại với cùng job (rerender, hoặc chi tiết tải xong) → ô vẫn 3.100.000.
    - Gửi đi vẫn là `{price_vnd, days, cover_letter}` kiểu số như test "submits a valid proposal…" hiện có.
  - Sửa các test cũ đang giả định ô trống (ví dụ "previews the typed price…" nếu nó kiểm lúc chưa gõ).
- [x] **Step 2:** `npx vitest run lib/jobs.test.ts app/components/freelancer/FreelancerApplyJobView.test.tsx`. Expected: FAIL.
- [x] **Step 3: Code.**
  - `useState(() => …)` từ `listed.job`, nên điền đúng một lần (P8).
  - Hai `ChoiceChips` ("Gợi ý giá", "Gợi ý thời gian"), `value` là chip đang khớp với số trong ô (nếu có).
  - Câu phụ dưới chip: "Chỉ là gợi ý theo ngân sách của job, bạn sửa được."
  - `proposalTermsError` và luồng gửi giữ nguyên.
- [x] **Step 4:** PASS.
- [x] **Step 5: Commit.** `feat(web): prefill the proposal price and days from the job budget`

### Task 5: web — khung "Yêu cầu của job" ở màn hợp đồng (A1, P1–P3)

**Files:** Modify `apps/web/app/components/contracts/ContractDetail.tsx` (component `JobScope`, render trong `Loaded` trên khối `doc_text`); Test `ContractDetail.test.tsx` (mock `useJob` đã có, mở rộng để trả `deliverables`, `target_audience`, `access`, hoặc lỗi)

- [x] **Step 1: Viết test (failing).**
  - Hai vai thấy "Yêu cầu của job" với danh sách bàn giao, đối tượng và câu "Theo job hiện tại. Văn bản hợp đồng bên dưới là bản đã chốt."
  - **hides the job requirements when the job cannot be read in full:** `useJob` lỗi, `access: 'summary'`, hoặc hai trường trống → không có khung.
  - Tab "Bảng task" không có khung.
- [x] **Step 2:** `npx vitest run app/components/contracts/ContractDetail.test.tsx`. Expected: FAIL.
- [x] **Step 3: Code.** `JobScope({lang, jobId})` gọi `useJob(jobId)`. React Query dùng chung cache với `Editor`, nên client không tải thêm lần nào.
- [x] **Step 4:** PASS.
- [x] **Step 5: Commit.** `feat(web): job requirements on the contract page`

### Task 6: web — dấu `*` cho trường bắt buộc (A2, P4)

**Files:** Modify `apps/web/app/components/contracts/ContractDetail.tsx` (`Field`, `num`, `PartyFields`, `Editor`, `PartyForm`, `ReasonDialog`), `apps/web/app/components/client/MoneyInput.tsx` (prop `required`); Test `ContractDetail.test.tsx`, `apps/web/app/components/client/MoneyInput.test.tsx`

**Interfaces:**
- `Field({…, required?: boolean})`: thêm `<span aria-hidden="true"> *</span>` sau nhãn. `aria-required` đặt trên chính ô nhập, vì `Field` không chạm vào con.
- `num(…, required?)`.
- `MoneyInput({…, required?})` → `aria-required`.

- [x] **Step 1: Viết test (failing).**
  - Trình soạn nháp: các ô có `*` và `aria-required="true"`: lãnh thổ; tiêu đề, giá trị, hạn, ngày nghiệm thu, số lần sửa của **mỗi** milestone; tên pháp lý, địa chỉ.
  - Ô có điều kiện: thời hạn license chỉ có (và có `*`) khi chọn license; số ngày portfolio chỉ khi "sau một số ngày".
  - "Lĩnh vực" và "Portfolio" (ô chọn luôn có giá trị) không có `*`.
  - Form thông tin pháp lý của freelancer: tên, địa chỉ có `*`; các ô thành phần có sẵn không có.
  - Ô "Lý do" của hộp thoại từ chối/huỷ có `*` và `aria-required`.
  - Câu "* là trường bắt buộc" xuất hiện đúng một lần ở đầu trình soạn và một lần ở đầu form của freelancer.
  - `MoneyInput` có `required` → `aria-required="true"`.
- [x] **Step 2:** chạy hai file test. Expected: FAIL.
- [x] **Step 3: Code.** Quyền với sản phẩm (radio, luôn có giá trị) cũng không cần `*`.
- [x] **Step 4:** PASS.
- [x] **Step 5: Commit.** `feat(web): mark required contract fields`

### Task 7: web — chặn ký khi thông tin pháp lý chưa lưu (A4, P6–P7)

**Files:** Modify `apps/web/app/components/contracts/ContractDetail.tsx` (`Loaded`, `Actions`, `PartyForm`, `Editor`); Test `ContractDetail.test.tsx`

**Interfaces:**
- `samePartyInput(a: PartyInput, b: PartyInput): boolean`: so `legal_name`, `address`, `background` theo thứ tự.
- `PartyForm` và `Editor` nhận `onPartyDirty(dirty: boolean)` và gọi trong `useEffect` khi giá trị suy ra thay đổi.
- `Loaded` giữ `partyDirty`. `Actions` nhận `partyReady = savedComplete && !partyDirty`, với `savedComplete` = hàng `v.parties` của vai mình có `legal_name` và `address` khác rỗng sau trim.

- [x] **Step 1: Viết test (failing).** Tiêu chí của spec A4, cho freelancer **và** client:
  - **sign is disabled while the legal identity has unsaved edits:** sửa địa chỉ không lưu, tick "Tôi đã đọc…" → nút Ký tắt, ngay trên nút có "Lưu thông tin pháp lý trước khi ký.", `sign` không được gọi.
  - Sửa lại đúng như bản đã lưu → nút bật lại.
  - Bấm lưu (mock trả version mới, refetch) → form mới, nút bật sau khi tick lại.
  - Bản đã lưu của mình thiếu địa chỉ → nút tắt + câu báo, dù form không sửa.
  - Bên kia thiếu thông tin thì nút **không** bị tắt vì A4; server vẫn trả 400 `PARTY_INFO_REQUIRED` như cũ, và lỗi hiện ở `role="alert"` (test hiện có).
  - Test "signing needs the tick…" hiện có vẫn xanh (fixture đủ thông tin).
- [x] **Step 2:** `npx vitest run app/components/contracts/ContractDetail.test.tsx`. Expected: FAIL.
- [x] **Step 3: Code.** Câu báo nằm trong `Actions`, chỉ khi `canSign` và `!partyReady`.
- [x] **Step 4:** PASS.
- [x] **Step 5: Commit.** `fix(web): no signing while the legal identity is unsaved or missing`

### Task 8: web — chip của trình soạn hợp đồng (A8)

**Files:** Modify `apps/web/app/components/contracts/ContractDetail.tsx` (`Editor`, `num`); Test `ContractDetail.test.tsx`

**Chip (đều trong luật D5 Đợt 2):**
- Ngày nghiệm thu: 3 / 5 / 7 / 14
- Số lần sửa: 0 / 1 / 2 / 3
- Thời hạn license: 12 / 24 / 36 / 60 tháng
- Số ngày portfolio: 30 / 60 / 90 / 180
- Lãnh thổ: "Việt Nam" / "Đông Nam Á" / "Toàn cầu"

- [x] **Step 1: Viết test (failing).**
  - Bấm chip "7" của milestone 1 → ô ngày nghiệm thu = 7, chip có `aria-pressed="true"`.
  - "Lưu nháp" → `update` nhận `review_days: 7` (số), giống khi gõ tay.
  - Chip lãnh thổ "Toàn cầu" → `territory: 'Toàn cầu'` (chuỗi). Gõ tay giá trị khác → không chip nào `aria-pressed`.
  - Chip license chỉ có khi chọn license; chip portfolio chỉ có khi "sau một số ngày".
  - Ô nhập cũ vẫn gõ được.
- [x] **Step 2:** chạy file test. Expected: FAIL.
- [x] **Step 3: Code.** Mỗi `ChoiceChips` đặt ngay dưới ô của nó, `aria-label` nêu rõ ô (vd. "Chọn nhanh ngày nghiệm thu milestone 1").
- [x] **Step 4:** PASS.
- [x] **Step 5: Commit.** `feat(web): quick picks in the contract editor`

### Task 9: Kiểm tra toàn bộ và E2E

**Files:** Modify `services/asset-service/test/e2e/e2e_job.py` (21a), `services/asset-service/test/e2e/README.md` nếu đổi số assert

- [x] **Step 1: E2E 21a.** Thêm assert: nháp mới có `field = "Thiết kế"` (job E2E là `design`), và `doc_text` có dòng "Lĩnh vực: Thiết kế". 21a đến 21g còn lại không đổi (21x đặt `TERMS.field` riêng).
- [ ] **Step 2: Chạy.** *(Một phần: Go và web đã chạy; E2E chưa chạy được ở session cloud, `-race` chưa chạy vì image không có gcc. Xem HANDOVER mục 8.)*
  - Build lại job-service; stack E2E job; `e2e_job.py` cả bộ. Ghi số assert thật.
  - Go: job-service `go test -race -p 1 -cover ./...`.
  - Web: `npx vitest run`, `npx tsc --noEmit`, `npm run lint`, `npm run build`. Số test hỏng không vượt mốc 6 test `DashboardView` có sẵn.
- [x] **Step 3: Commit.** `test(job-service): contract field prefilled in E2E`

### Task 10: Tài liệu, review cuối và dừng

**Files:** Modify:
- `services/job-service/HANDOVER.md`: dòng trạng thái Đợt 3 Phần A, nguyên tắc 51 (P5), bản đồ code (`ChoiceChips`, `proposalDefaults`), việc còn mở (P7, P1 của tối ưu form), UAT U51–U58 (mục 9)
- `docs/superpowers/specs/2026-10-22-dot3-quy-trinh-hop-dong-design.md`: đánh dấu A1–A4, A7, A8 đã làm
- `docs/backlog/2026-10-22-job-workflow-requests-dot3.md`: mục 1–3 "Đã làm"

- [x] **Step 1: Viết tài liệu.** UAT đề xuất:
  - U51: freelancer xem job công khai và job NDA (trước và sau khi ký NDA) ở trang ứng tuyển; bàn giao và đối tượng chỉ hiện khi đọc đầy đủ.
  - U52: giá và số ngày có sẵn, chip −25% / Bằng / +25%, sửa tay được, gửi được.
  - U53: job không có ngân sách hợp lệ thì ô giá trống, không có chip.
  - U54: client thuê, nháp có "Lĩnh vực" = danh mục, sửa được, văn bản ghi đúng.
  - U55: dấu `*` đúng ô ở trình soạn, form của freelancer, hộp thoại lý do; trình đọc màn hình đọc "bắt buộc".
  - U56: freelancer sửa địa chỉ không lưu → không ký được, có câu báo; lưu xong → ký được bản mới.
  - U57: client làm như U56 trên hợp đồng `sent`.
  - U58: chip trong trình soạn, lưu, mở lại thấy đúng giá trị.
- [x] **Step 2:** `graphify update .`
- [x] **Step 3: Commit.** `docs(job-service): Đợt 3 part A done` và `chore(graph): refresh graphify`.
- [x] **Step 4:** Tự review cả Phần A theo `code-reviewer.md` (không subagent). Lỗi Critical hoặc Important thì sửa theo TDD; Minor thì ghi lại.
- [x] **Step 5:** Push lên `feature/contracts-dot2`, báo cáo owner bằng số liệu thật, rồi dừng. Không merge.

## Thứ tự và phụ thuộc

T1 độc lập (server). T2 trước T4 và T8. T3 → T4 cùng file `FreelancerApplyJobView`. T5 → T6 → T7 → T8 cùng file `ContractDetail`, nên làm tuần tự để không đè nhau. T9, T10 cuối.

| Task | Mục spec | Server | Web |
|---|---|---|---|
| T1 | A3 | ✔ | |
| T2 | A7, A8 (nền) | | ✔ |
| T3 | A1 | | ✔ |
| T4 | A7 | | ✔ |
| T5 | A1 | | ✔ |
| T6 | A2 | | ✔ |
| T7 | A4 | | ✔ |
| T8 | A8 | | ✔ |
| T9–T10 | kiểm tra, tài liệu | ✔ | ✔ |
