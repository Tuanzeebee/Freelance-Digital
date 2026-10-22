# Đợt 3 Phần C — Kế hoạch bắt đầu, cập nhật tiến độ, nhắc hạn theo cấp: kế hoạch triển khai

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
>
> Chạy **native, không subagent**, dừng sau Phần C chờ owner duyệt. Owner duyệt Phần B và bảo "bắt đầu Phần C" (22/10). Như Phần B, plan này không có điểm dừng duyệt riêng; owner duyệt plan cùng lúc với code ở checkpoint cuối Phần C.

**Goal:**
- Sau khi ký, freelancer xác nhận ngày bắt đầu và cập nhật tiến độ. Client được báo.
- Nếu freelancer im lặng, job-service tự nhắc theo cấp 1 → 2 → 3, không nhắc trùng. Ở cấp 3, client thấy "Chấm dứt & tìm người khác" đầu tiên, lý do `late` chọn sẵn.
- Hạn milestone có nhắc trước 24h và cảnh báo khi quá hạn.

**Architecture:**
- job-service:
  - Migration `0013_progress`: ba bảng chỉ-ghi-thêm, ba nguồn mới của hash chain.
  - `ContractUsecase.StartPlan`, `ContractUsecase.Progress`, và `ContractView.progress`.
  - `ReminderUsecase.Run` là vòng nền giống `ChainUsecase.Run`; logic nằm trong hàm thuần `dueReminders`.
  - Bốn routing key mới, đi qua outbox.
- notification-service: bốn binding mới (triển khai **trước** job-service) và nội dung thông báo.
- web: khung "Tiến độ" ở màn hợp đồng, hai hộp thoại có chip, huy hiệu "Quá hạn", nút chấm dứt ở cấp 3. Gateway **không đổi** (đã chuyển `/contracts/*`).

**Tech Stack:** Go 1.26 + Fiber v2 + pgx + golang-migrate; Next.js 14 + React Query + Vitest. Không thêm dependency.

**Spec:** [Đợt 3 design](../specs/2026-10-22-dot3-quy-trinh-hop-dong-design.md) §4 (C1–C7), §6, §7 (G5–G8). Nguồn: [backlog Đợt 3](../../backlog/2026-10-22-job-workflow-requests-dot3.md) mục 5 (5A).

**Điều kiện bắt đầu:**
- Owner duyệt Phần B ngày 22/10 (ADR-019 Accepted).
- E2E và `-race` của Phần B vẫn chờ máy dev.
- Hai việc sau duyệt Phần B đã xong hoặc đang chờ dữ liệu thật: `ended_by_termination` đã làm; hướng (c) chờ kết quả truy vấn.

## Quyết định khi lập plan

| # | Quyết định | Nguồn |
|---|---|---|
| Q1 | **Kế hoạch bắt đầu:** `POST /contracts/:id/start-plan {start_date, note?}`. Chỉ freelancer, chỉ hợp đồng `signed`.<br>• `start_date` từ hôm nay (giờ VN) tới hạn milestone đầu tiên (seq nhỏ nhất). Nếu hạn đó đã qua thì chỉ được chọn hôm nay.<br>• `note` 0–500 ký tự, luật ký tự như văn bản hợp đồng (`checker.signed`).<br>• Mỗi lần sửa thêm một dòng vào `job.contract_start_plans` và phát `job.contract_start_planned` cho client.<br>• Gửi lại đúng ngày và ghi chú của dòng mới nhất thì trả trạng thái hiện tại, không ghi gì.<br>• `contract-v1` không đổi. | C1 |
| Q2 | **Cập nhật tiến độ:** `POST /contracts/:id/progress {note, expected_date?}`. Chỉ freelancer, chỉ hợp đồng `signed`.<br>• `note` 1–500 ký tự.<br>• `expected_date` tuỳ chọn, từ hôm nay tới hôm nay + 365. Chỉ để thông tin, không đổi hạn milestone.<br>• Thêm một dòng vào `job.contract_progress_updates`, phát `job.contract_progress` cho client. | C2 |
| Q3 | **Quyền:** client và moderator ghi thì 403. Người ngoài 404. Hợp đồng không `signed` thì 409 `INVALID_STATE`. Sai trường thì 400 `fields.start_date`, `fields.note`, `fields.expected_date`. Route ghi dùng limiter `write`. | G5, G7 |
| Q4 | **"Có phản hồi"** (C3) là một trong ba việc của freelancer:<br>• một dòng kế hoạch bắt đầu,<br>• một dòng cập nhật tiến độ,<br>• một dòng `board_events` có action trong `timelineActions` (`card_created`, `card_moved`, `card_done`, `checklist_checked`).<br>Ta chỉ dùng **thời điểm phản hồi gần nhất**. Không dùng đăng nhập. | C3 |
| Q5 | **Mốc nhắc** (giờ VN). Số giờ đọc từ env, mặc định ghi trong ngoặc:<br>• `plan_missing`, cấp 1, nhắc freelancer: chưa có kế hoạch và đã qua `signed_at + REMINDER_PLAN_AFTER` (24h). Anchor `signed`.<br>• `start_due`, cấp 1, nhắc freelancer: có kế hoạch P (dòng mới nhất), không có phản hồi sau `P.at`, và đã tới 00:00 của `start_date`. Kế hoạch lập ngay trong ngày bắt đầu (hay sau đó) thì cấp 1 đợi `P.at` + `REMINDER_OVERDUE_AFTER` (24h). Anchor `plan:<P.id>`.<br>• `start_overdue`, cấp 2, báo hai bên: đã có `start_due`, vẫn chưa phản hồi, và đã qua thời điểm **thực gửi** `start_due` + `REMINDER_OVERDUE_AFTER` (24h).<br>• `start_final`, cấp 3, báo hai bên: đã có `start_overdue`, vẫn chưa phản hồi, và đã qua thời điểm thực gửi `start_overdue` + `REMINDER_FINAL_AFTER` (48h).<br>Đếm từ lúc thực gửi nên freelancer luôn có đủ thời gian giữa hai cấp, kể cả sau khi service ngừng lâu hay khi hai pod chạy sát nhau (sửa sau review độc lập).<br>• `milestone_due_soon`, cấp 1, nhắc freelancer: đã tới hạn của milestone − `REMINDER_MILESTONE_BEFORE` (24h) nhưng chưa quá hạn. Hạn của milestone là 00:00 ngày sau `due_date`. Anchor `due:<due_date>`.<br>• `milestone_overdue`, cấp 2, báo hai bên: đã qua hạn của milestone.<br>Hai mốc milestone **bỏ qua** khi milestone đã 100% trên bảng (`MilestoneSummaries`, có ít nhất một đơn vị).<br>Sửa kế hoạch bắt đầu tạo anchor mới, nên lần trễ sau bắt đầu lại từ cấp 1 (C5). | C4, C5 |
| Q6 | **Không nhắc trùng:** bảng chỉ-ghi-thêm `job.contract_reminders` với unique `(contract_id, kind, milestone_seq, anchor)` (`milestone_seq` = 0 khi không có).<br>• Vòng nền đọc dữ kiện của mọi hợp đồng `signed` bằng một truy vấn, tính mốc đến hạn bằng hàm thuần `dueReminders`.<br>• Với mỗi hợp đồng có mốc đến hạn: mở transaction, khoá job → hợp đồng (như `locked`), đọc lại dữ kiện, tính lại, rồi `INSERT … ON CONFLICT DO NOTHING`. Chỉ hàng thật sự được chèn mới phát sự kiện.<br>• Chạy lại hay hai pod cùng chạy thì vẫn chỉ một thông báo.<br>• Mỗi chuỗi tiến tối đa một cấp mỗi vòng, nên vòng bị trễ không bắn nhiều thông báo cùng lúc. | C4, C5 |
| Q7 | **Cấp hiện tại** (`progress.level` 0–3) là cấp cao nhất trong các lần nhắc **chưa được phản hồi**, tức nhắc có `at` sau lần phản hồi gần nhất. Chỉ xét nhắc của anchor hiện hành:<br>• `plan_missing`, khi chưa có kế hoạch;<br>• chuỗi `start_*` của kế hoạch mới nhất;<br>• các mốc milestone theo `due_date` hiện tại.<br>Có phản hồi thì cấp về 0. Web hiện huy hiệu "Quá hạn" ở cấp 2–3 (C7). Milestone quá hạn chưa phản hồi cũng là cấp 2. | C5, C7 |
| Q8 | **Hash chain:** ba nguồn mới, subject `contract`: `start_plan`, `progress_update`, `contract_reminder`. Proof công khai chỉ có kind, thời điểm, hash. `verify_contract_proof.py` không đổi. Ghi chú kế hoạch và tiến độ thuộc cùng [đầu việc dữ liệu cá nhân](../../backlog/2026-10-22-du-lieu-cham-dut-truy-cap-luu-tru.md). | C5 |
| Q9 | **Sự kiện:** dạng `contractEvent`, chỉ có id, không có ngày, ghi chú hay lời nhắn.<br>• `job.contract_start_planned` và `job.contract_progress`: tới client.<br>• `job.contract_reminder`: tới freelancer, payload thêm `reminder` (kind) và `milestone_seq`.<br>• `job.contract_overdue`: tới hai bên, payload thêm `reminder`, `level`, `milestone_seq`.<br>**Giữ `schema_version` 1:** key mới, chưa có consumer cũ nào đọc. Spec §6 ghi "đổi `schema_version`", nhưng spec cũng để plan chốt tên và dạng. | §6 |
| Q10 | **Vòng nền:** goroutine trong `main.go` như vòng neo, `REMINDER_INTERVAL` (mặc định 15m). Lỗi ở một hợp đồng chỉ ghi log rồi chạy tiếp. Tắt service thì vòng dừng cùng relay và vòng neo. | C4 |
| Q11 | **Đọc:** `ContractView.progress` có mặt khi hợp đồng `signed` hoặc `terminated` (`terminated` chỉ để xem lịch sử), cho hai bên và moderator. Gồm:<br>• `plans` và `updates`: mới nhất trước, tối đa 50 mỗi loại;<br>• `reminders`: mới nhất trước, tối đa 50, chỉ kind, cấp, milestone, thời điểm;<br>• `level`, `start_min`, `start_max`.<br>Mỗi mục của `/me/contracts` có `progress_level` (0 khi không `signed`). | C7, G5 |
| Q12 | **Web, khung "Tiến độ":**<br>• Hiện kế hoạch, các lần cập nhật, các lần nhắc và cấp hiện tại.<br>• Freelancer có nút "Xác nhận kế hoạch bắt đầu" ("Sửa kế hoạch bắt đầu" khi đã có) và "Cập nhật tiến độ".<br>• Milestone quá hạn: câu mời ghi lý do bằng một lần cập nhật tiến độ.<br>• Cấp 3: câu C6 cho hai bên. Client có thêm nút "Chấm dứt & tìm người khác" đứng đầu, mở hộp chấm dứt với `late` chọn sẵn (câu mẫu chỉ điền khi ô trống, như Q17 Phần B).<br>• "Đang làm" và danh sách hợp đồng có huy hiệu "Quá hạn" ở cấp 2–3. | C6, C7 |
| Q13 | **Form (A9, P0):**<br>• Kế hoạch: chip Hôm nay / Ngày mai / Thứ Hai tới (giờ VN), mặc định ngày mai. Chip ra ngoài `[start_min, start_max]` thì tắt; ngày mai bị tắt thì mặc định là ngày đầu tiên còn hợp lệ.<br>• Tiến độ: chip "Đúng tiến độ", "Chậm 1–2 ngày", "Cần client phản hồi". Chip chỉ chèn câu khi ô ghi chú trống. "Hạn mới dự kiến" chỉ hiện khi chọn "Chậm 1–2 ngày", điền sẵn hôm nay + 2.<br>• Payload đúng như Q1, Q2. | C7 |
| Q14 | **Ngoài phạm vi:**<br>• Cấp 4 / tranh chấp (C6 hoãn).<br>• Email, mobile.<br>• Chấm dứt tự động.<br>• Nhắc thêm khi freelancer không bao giờ xác nhận kế hoạch: spec chỉ có cấp 1, sau đó còn các mốc milestone (ghi vào việc mở).<br>• Milestone hiệu lực theo phụ lục thuộc Phần D. | C6, G8 |
| Q15 | **ADR-020** (Proposed) cho Phần C, thay vì sửa ADR-019 đã Accepted. Spec ghi "ADR-019", nhưng ADR-019 chỉ nói về chấm dứt và mở lại. | §0 |

## Global Constraints

- Không subagent, không escrow hay luồng tiền, không merge. Không thêm dependency. Gateway không đổi. `contract-v1`, `RenderContract`, `canonicalText`, golden hash không đổi.
- Thứ tự triển khai: notification-service (4 binding) → migration `0013` → job-service → web.
- Layer `handler/ → usecase/ → repository/ → entity/`. Không `return err` trần. SQL có tham số. Nhiều bước thì dùng transaction. Index mọi FK. Bảng mới chỉ-ghi-thêm (trigger `job.forbid_mutation`). `0013.down` từ chối khi đã có dữ liệu.
- Thứ tự khoá: job → hợp đồng (→ bảng).
- Viết test trước:
  - Go: tên `TestUsecaseName_Scenario_ExpectedResult`, usecase ≥ 80%, Postgres dùng một lần, `-p 1`.
  - Web: Vitest, không làm tăng số test hỏng sẵn.
- Conventional Commits + hai dòng footer.

## Review Focus

1. **Hai vòng nhắc chạy cùng lúc:** chỉ một dòng nhắc và một sự kiện. → `TestReminderRun_Concurrent_OneReminderOneEvent`.
2. **Freelancer phản hồi đúng lúc vòng nhắc chạy:** khoá job → hợp đồng làm hai việc nối tiếp nhau, không deadlock. → test khoá trong `TestReminderRun_ResponseStopsEscalation`.
3. **Đồng hồ VN và ranh giới ngày:** `dueReminders` dùng 00:00 giờ VN. → test bảng `TestDueReminders_*`, có ca 23:59 và 00:00.
4. **Payload không lộ ngày, ghi chú hay lời nhắn.** → test khoá payload, cả ở notification-service.
5. **Sự kiện mới chưa có binding sẽ chặn outbox.** → test danh sách binding; triển khai notification-service trước.

---

### Task 1: Migration `0013_progress`, entity, repository

**Files:**
- Create `services/job-service/migrations/0013_progress.{up,down}.sql`
- Modify `internal/entity/contract.go`, `internal/repository/{contracts.go,chain.go}`, create `internal/repository/progress.go`
- Test `internal/usecase/progress_migration_integration_test.go`

- [ ] **Step 1: Test (failing).** `TestProgressMigration_Constraints`:
  - CHECK của `kind` và `level`;
  - unique của lần nhắc;
  - ba bảng từ chối UPDATE, DELETE, TRUNCATE (`55000`);
  - `chain_events` nhận ba kind mới;
  - `0013.down` từ chối khi có dữ liệu (chạy trong transaction rồi rollback).
- [ ] **Step 2–4:** FAIL → code → PASS.
- [ ] **Step 5: Commit.** `feat(job-service): start plan, progress and reminder tables (migration 0013)`

### Task 2: Kế hoạch bắt đầu, tiến độ, `ContractView.progress`

**Files:**
- Create `internal/usecase/progress.go`
- Modify `contract_usecase.go`, `events.go`
- Test `progress_test.go`, `progress_integration_test.go`

- [ ] **Step 1: Test (failing).**
  - `TestValidateStartPlan_Range`
  - `TestValidateProgress_Fields`
  - `TestContractStartPlan_Freelancer_RowEventAndView`
  - `TestContractStartPlan_SameAgain_NoRowNoEvent`
  - `TestContractStartPlan_Edit_NewRow`
  - `TestContractProgress_ClientTold`
  - `TestContractProgress_NotFreelancer_Forbidden_Stranger404_NotSigned409`
  - `TestContractGet_ProgressVisibleToModerator`
  - `TestContractMine_ProgressLevel`
- [ ] **Step 2–4:** FAIL → code → PASS.
- [ ] **Step 5: Commit.** `feat(job-service): start plan and progress updates on a signed contract`

### Task 3: Vòng nhắc

**Files:**
- Create `internal/usecase/reminder.go`, `reminder_usecase.go`
- Modify `internal/config/config.go`, `main.go`
- Test `reminder_test.go`, `reminder_integration_test.go`, `config_test.go`

- [ ] **Step 1: Test (failing).**
  - Thuần: `TestDueReminders_PlanMissing`, `TestDueReminders_StartChain`, `TestDueReminders_ResponseResets`, `TestDueReminders_Milestones`, `TestProgressLevel`.
  - Tích hợp, đồng hồ giả: `TestReminderRun_Escalates_OneLevelPerRound`, `TestReminderRun_ResponseStopsEscalation`, `TestReminderRun_Concurrent_OneReminderOneEvent`, `TestReminderRun_MilestoneDoneOnBoard_Skipped`, `TestReminderRun_PayloadKeys`.
- [ ] **Step 2–4:** FAIL → code → PASS.
- [ ] **Step 5: Commit.** `feat(job-service): remind a silent freelancer by level`

### Task 4: Handler, route

**Files:**
- Modify `internal/handler/{contracts.go,handler.go}`
- Test `contracts_test.go`

Route mới:
- `POST /contracts/:id/start-plan`
- `POST /contracts/:id/progress`

Cả hai dùng `requireIdentity` và limiter `write`.

- [ ] **Step 1–4:** test → code → PASS.
- [ ] **Step 5: Commit.** `feat(job-service): start plan and progress routes`

### Task 5: notification-service

- [ ] **Step 1: Test (failing).**
  - Bốn key mới, mỗi `recipient_ids` một thông báo.
  - `data` có `reminder`, `level`, `milestone_seq` khi payload có; không có khoá nào khác.
  - Danh sách binding có 23 key.
- [ ] **Step 2–4:** FAIL → code → PASS.
- [ ] **Step 5: Commit.** `feat(notification-service): start plan, progress and reminder notifications`

### Task 6: web — lib

**Files:** `apps/web/lib/{contracts.ts,notifications.ts}` (+ test)

- [ ] Type `ProgressView`, `progress_level`.
- [ ] Mutation `startPlan` và `progress`.
- [ ] Hàm thuần `startPlanChips`, `defaultStartDate`, `PROGRESS_CHIPS`, `validateStartPlan`, `validateProgress`.
- [ ] Chữ và đích cho bốn kind thông báo.
- [ ] **Commit.** `feat(web): start plan, progress and reminders in the client libraries`

### Task 7: web — màn hợp đồng và danh sách

**Files:**
- Create `apps/web/app/components/contracts/ProgressPanel.tsx` (+ test)
- Modify `ContractDetail.tsx`, `InProgressView.tsx`, `ContractsView.tsx` (+ test)

- [ ] **Commit.** `feat(web): progress panel, reminders and the level 3 shortcut`

### Task 8: E2E và kiểm tra toàn bộ

- [ ] Thêm đoạn 24 vào `e2e_job.py`:
  - F xác nhận kế hoạch "hôm nay". Client 403, ngày sai 400. C nhận `job.contract_start_planned`.
  - Vòng nhắc ngắn trong `compose.e2e.yml` (`REMINDER_INTERVAL=3s`, `REMINDER_OVERDUE_AFTER=1s`, `REMINDER_FINAL_AFTER=6s`; `PLAN_AFTER`, `MILESTONE_BEFORE` giữ 24h để không chạm hợp đồng của các đoạn trước).
  - Thấy đủ cấp 1 → 2 → 3, `progress.level` 3, `/me/contracts` có `progress_level` 3.
  - F cập nhật tiến độ thì cấp về 0, không có thêm lần nhắc.
  - `DELETE` trên `job.contract_reminders` bị trigger từ chối.
  - Sau khi restart, proof có `start_plan`, `progress_update`, `contract_reminder` ANCHORED, không có chữ.
- [ ] Chạy những gì chạy được ở session; E2E và `-race` chạy trên máy dev.
- [ ] **Commit.** `test(job-service): progress and reminder E2E`

### Task 9: Tài liệu, review, dừng

- [ ] ADR-020 (Proposed).
- [ ] HANDOVER: trạng thái, nguyên tắc 59+, bản đồ code, API, sự kiện, việc còn mở, UAT U68+.
- [ ] Spec (C đã làm), README notification-service, backlog dữ liệu cá nhân (thêm ghi chú kế hoạch và tiến độ).
- [ ] Chạy `graphify update .`.
- [ ] Tự review; sửa lỗi theo TDD.
- [ ] Push, báo cáo bằng số liệu thật, dừng. Không sang Phần D.
