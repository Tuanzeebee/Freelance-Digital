# Đợt 2 Phần B — Bảng task theo hợp đồng: kế hoạch triển khai

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
>
> Với dự án này, owner chỉ định chạy **native, không subagent** (superpowers:executing-plans), dừng sau Phần B chờ duyệt.

**Goal:** Mỗi hợp đồng đã ký có một bảng task kiểu Trello. Freelancer cấu hình và cập nhật bảng; client chỉ xem tiến độ (% hoàn thành, số thẻ mỗi cột, thẻ quá hạn, dòng thời gian, bảng chỉ đọc).

**Architecture:**
- Bảng nằm trong job-service, cạnh hợp đồng (schema `job`, migration `0011_boards`), theo lớp handler → usecase → repository → entity.
- Mọi thao tác ghi thêm một dòng vào `job.board_events` (chỉ ghi thêm). Bảng này là nguồn thứ bảy của hash chain, subject `contract`.
- Mỗi thao tác ghi cũng phát `job.board_changed` qua outbox. notification-service không lưu sự kiện này thành thông báo, chỉ đẩy một tin WebSocket `board.changed` để màn bảng tải lại ngay.
- Web làm mới mỗi 15 giây phòng khi mất tin đẩy.

**Tech Stack:** Go 1.26 + Fiber v2 + pgx + golang-migrate (job-service, notification-service); Next.js 14 + React Query + Vitest (web); kéo thả dùng HTML5 Drag and Drop có sẵn của trình duyệt.

**Spec:**
- [Đợt 2 design](../specs/2026-10-21-dot2-hop-dong-design.md) §7 (tóm tắt Phần B).
- Mục "Quyết định Phần B" ngay dưới đây: owner trả lời ngày 21/10/2026, cộng với backlog mục 8 và Q4/Q8.
- Phần A ([ADR-017](../../decisions/017-contracts-nda-lock-chain.md)) là nền: hợp đồng, hash chain, outbox, WebSocket.

**Điều kiện bắt đầu:** owner đã duyệt Phần A (21/10/2026, ADR-017 Accepted) **và** bảo làm Phần B theo plan này (cũng ngày 21/10/2026); bảng giới hạn và nhánh `feature/contracts-dot2` lấy theo đề xuất. Trailer commit là `Co-Authored-By: Claude Sonnet 5.5` (model thực tế), không phải dòng Opus 5.5 ở Global Constraints. Phần B đã làm xong, xem [ADR-018](../../decisions/018-task-board.md).

## Quyết định Phần B

| # | Quyết định | Nguồn |
|---|---|---|
| B1 | Mỗi hợp đồng `signed` có tối đa một bảng. Bảng chỉ do **freelancer** tạo, khi lần đầu mở tab "Bảng task": chọn 1 trong 3 mẫu, mẫu được gợi ý theo category của job. Trước đó client thấy "Freelancer chưa tạo bảng task". | Owner 21/10 (chọn mẫu) |
| B2 | Mẫu cột (tên theo ngôn ngữ đang dùng lúc tạo, VI hoặc EN). Cột cuối là cột "Xong":<ul><li>`code`: Việc cần làm / Đang làm / Review / Xong;</li><li>`uiux`: Ý tưởng / Phác thảo / Chỉnh sửa / Duyệt;</li><li>`assets`: Nội dung / Thiết kế / Hoàn thiện / Xong.</li></ul>Gợi ý: `programming`, `blockchain` → `code`; `design` → `uiux`; `writing`, `marketing`, `music` → `assets`. | Backlog mục 8; owner 21/10 |
| B3 | Cột: 1–6 cột. Đổi tên, thêm, đổi thứ tự được. Luôn có đúng một cột "Xong"; dời được dấu "Xong" sang cột khác, nhưng không xoá được cột "Xong". **Chỉ xoá được cột rỗng**; còn thẻ (kể cả thẻ đã lưu trữ thuộc cột đó) thì 409 `COLUMN_NOT_EMPTY` kèm câu "Chuyển hết thẻ sang cột khác trước". | Backlog; owner 21/10 |
| B4 | Thẻ có: tiêu đề, mô tả, checklist, hạn, nhãn, milestone tuỳ chọn (một `seq` milestone của hợp đồng đã ký). **Chưa có tệp đính kèm**; phần này làm cùng phần bàn giao ở P3. | Backlog; owner 21/10 |
| B5 | Nhãn: bộ 6 màu cố định (`red`, `orange`, `yellow`, `green`, `blue`, `purple`). Mỗi bảng đặt được tên cho từng màu; một thẻ gắn 0–6 màu. | Owner 21/10 |
| B6 | **Lưu trữ thay cho xoá thẻ.** Thẻ lưu trữ ra khỏi bảng và không tính vào %. Nó nằm trong mục "Đã lưu trữ", ai xem được bảng đều đọc được mục này. Freelancer khôi phục được: thẻ về lại cột cũ (luôn còn, vì B3 cấm xoá cột còn thẻ lưu trữ), ở cuối cột. | Owner 21/10 |
| B7 | **% hoàn thành tính theo đơn vị:** mỗi mục checklist là 1 đơn vị; thẻ không có checklist là 1 đơn vị.<ul><li>Thẻ ở cột "Xong": mọi đơn vị của thẻ đều xong.</li><li>Thẻ ở cột khác: mục checklist xong khi đã tick; thẻ không có checklist thì chưa xong.</li></ul>% = đơn vị xong / tổng đơn vị, làm tròn xuống. Thẻ lưu trữ không tính. Bảng chưa có thẻ ⇒ 0% kèm chữ "Chưa có thẻ". | Owner 21/10 |
| B8 | **Quá hạn:** thẻ có hạn trước hôm nay (giờ VN), không nằm ở cột "Xong" và chưa lưu trữ. | Backlog |
| B9 | **Ai làm gì:** chỉ freelancer của hợp đồng sửa được bảng. Client và moderator **chỉ đọc**: tóm tắt (thanh %, số thẻ mỗi cột, danh sách quá hạn, dòng thời gian) cộng toàn bộ bảng ở chế độ chỉ đọc. Người khác nhận 404, như hợp đồng (D6). Không bình luận, không duyệt thẻ (Q4). | Q4; owner 21/10 |
| B10 | **Khoá:** hợp đồng `signed` bị huỷ ⇒ bảng chỉ đọc với cả hai bên, mọi thao tác ghi trả 409 `BOARD_LOCKED`. Hợp đồng chưa `signed` thì không tạo được bảng (409 `INVALID_STATE`). | Owner 21/10 |
| B11 | **`job.board_events` chỉ ghi thêm:** mỗi thao tác ghi thêm đúng một dòng (`action`, `card_id`, `data` gồm tiêu đề thẻ, tên cột trước và sau…), với trigger `job.forbid_mutation`. **Dòng thời gian cho client chỉ hiện mốc tiến độ:** `card_created`, `card_moved` (đổi cột), `card_done` (vào cột "Xong"), `checklist_checked`; 50 dòng mới nhất. Các thao tác khác vẫn được ghi nhưng không hiện. | Spec §7; owner 21/10 |
| B12 | **Hash chain:** `board_events` là nguồn thứ bảy của `unchainedSQL`, subject `contract`, kind `board_event`; migration nới CHECK của `chain_events.kind`. Proof công khai chỉ thêm kind, thời điểm và hash, không có nội dung thẻ. Script `verify_contract_proof.py` không đổi. | Spec §7, D13 |
| B13 | **Cập nhật gần như tức thời:**<ul><li>Web làm mới bảng mỗi 15 giây.</li><li>Mỗi thao tác ghi phát `job.board_changed` qua outbox. Payload chỉ có `job_id`, `contract_id` và `recipient_ids` = [client, freelancer].</li><li>notification-service **không lưu** thông báo và không có chuông, chỉ đẩy qua fan-out tin WebSocket `{"type":"board.changed","contract_id":"…"}`.</li><li>Web nhận tin này thì tải lại bảng đó, không đụng chuông.</li></ul> | Owner 21/10 |
| B14 | **Chỗ hiện trên web:**<ul><li>Tab "Bảng task" trong chi tiết hợp đồng, cạnh tab "Văn bản"; có khi hợp đồng `signed`, hoặc `cancelled` mà đã có bảng.</li><li>Tab "Đang thực hiện" (đang để trống) ở Quản lý job của client liệt kê hợp đồng đã ký kèm %.</li><li>Freelancer có mục menu mới "Đang làm" với cùng danh sách.</li><li>Bấm vào thì mở hợp đồng ở tab bảng; URL có `?contract=…&ctab=board`.</li></ul> | Owner 21/10 |
| B15 | **Thao tác của freelancer:** kéo thả thẻ giữa các cột và trong một cột, kéo thả cột; mỗi thẻ có thêm nút ←/→ để chuyển sang cột kề bên (cho bàn phím và điện thoại). | Backlog |
| B16 | **Ngoài phạm vi Phần B:** tệp đính kèm, bình luận, duyệt thẻ, giao việc cho nhiều người, automation, chuông thông báo về bảng, app mobile, email, đánh dấu hợp đồng hoàn thành (tab "Hoàn thành" của Quản lý job vẫn trống). | Backlog; Q4; D19 |

**Anh cần xác nhận khi duyệt plan:**
1. Bảng giới hạn dưới đây là **đề xuất của mình**; anh sửa con số nào thì mình làm theo.
2. Nhánh: mặc định làm tiếp trên `feature/contracts-dot2`, để một PR chứa trọn Đợt 2. Nếu anh muốn nhánh riêng thì mình tách `feature/task-board` từ HEAD của Phần A.

| Giới hạn (đề xuất) | Giá trị |
|---|---|
| Cột | 1–6; tên 1–40 ký tự |
| Thẻ đang hiện mỗi bảng | ≤ 300 (thẻ lưu trữ không tính) |
| Tiêu đề thẻ / mô tả | 1–120 / ≤ 4000 ký tự |
| Checklist | ≤ 30 mục mỗi thẻ, mỗi mục 1–200 ký tự |
| Tên nhãn | ≤ 30 ký tự mỗi màu |
| Hạn | ngày `YYYY-MM-DD` hợp lệ, muộn nhất là hôm nay + 730 ngày, không có giới hạn dưới (thẻ đã quá hạn vẫn lưu lại được) |
| Ký tự | mọi chữ trên bảng cấm ký tự điều khiển và ký tự định dạng ẩn (Cf), như hợp đồng |
| Rate limit ghi bảng | limiter riêng `board` 120 lần/phút/tài khoản, vì kéo thả sinh nhiều lượt ghi; đọc dùng `read` 120/phút |

## Global Constraints

- Không subagent. Không escrow, không nạp, giữ hay giải ngân tiền. Không đổi quyết định đã chốt (Phần A, B1–B16). Không push, không merge khi owner chưa đồng ý.
- **Không thêm dependency:** kéo thả dùng HTML5 Drag and Drop (`draggable`, `onDragStart`, `onDragOver`, `onDrop`), không dùng thư viện dnd.
- Layer `handler/ → usecase/ → repository/ → entity/`. Không `return err` trần: `fmt.Errorf("BoardUsecase.MoveCard: %w", err)`. SQL chỉ dùng tham số. Thao tác nhiều bước chạy trong transaction. Index cho mọi khoá ngoại.
- **Thứ tự khoá** của mọi thao tác ghi bảng: job → hợp đồng → bảng (`FOR UPDATE`), cùng thứ tự với `ContractUsecase.locked`, để không deadlock với `Cancel`.
- Payload sự kiện chỉ có id (nguyên tắc 42 của HANDOVER job-service). Routing key `job.*` mới phải được bind ở notification-service **trước** khi job-service phát (nguyên tắc 30).
- Test viết cùng code. Tên test Go: `TestUsecaseName_Scenario_ExpectedResult`. Coverage usecase job-service ≥ 80%. Integration test chỉ chạy trên Postgres dùng một lần (`job-test-pg`), cả bộ dùng `-p 1`.
- Conventional Commits, scope là tên service; mỗi commit kết thúc bằng `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Chữ trên web song ngữ qua `t(vn, en)`. Màn hợp đồng vẫn giữ hai câu bắt buộc (`CONTRACT_NOTICES`).

## Review Focus

1. **Hai tab của freelancer cùng kéo thẻ một lúc:** vị trí trong cột vẫn liền mạch 0..n-1, không trùng. → T3 `TestBoardMoveCard_Concurrent_PositionsStayContiguous` (khoá hàng bảng).
2. **Hợp đồng bị huỷ trong lúc freelancer đang mở bảng:** lượt ghi kế tiếp trả 409 `BOARD_LOCKED` và web chuyển sang chỉ đọc, kèm câu giải thích. → T3 `TestBoardWrite_ContractCancelled_BoardLocked`, T8 test BoardView 409.
3. **`column_id`, milestone hay màu nhãn không thuộc bảng hay hợp đồng này** (id cột của bảng khác, milestone `seq` 9 khi chỉ có 2, màu `pink`): 404 hoặc 400, không ghi gì. → T3 `TestBoardMoveCard_ForeignColumn_NotFound`, T2 `TestValidateCard_BadMilestoneOrLabel_FieldErrors`.
4. **`job.board_changed` chưa có binding ở notification-service** thì chặn outbox. → T6 thêm key vào danh sách binding, test kiểm danh sách; T10 E2E 22j nhận tin `board.changed` thật qua WebSocket.
5. **Tin `board.changed` không được tạo thông báo chuông hay tăng `unread_count`.** → T6 `TestIngest_BoardChanged_NoStoredNotification_SignalPushed`, T10 E2E 22j kiểm `unread_count` không đổi.

---

### Task 1: Migration `0011_boards`, entity, repository

**Files:**
- Create: `services/job-service/migrations/0011_boards.{up,down}.sql`, `services/job-service/internal/entity/board.go`, `services/job-service/internal/repository/boards.go`
- Test: `services/job-service/internal/usecase/board_migration_integration_test.go`

**Interfaces:**
- Produces, entity:
  - `Board{ContractID uuid.UUID; Template string; LabelNames map[string]string; CreatedAt, UpdatedAt time.Time}`
  - `BoardColumn{ID, ContractID uuid.UUID; Name string; Position int; IsDone bool}`
  - `BoardCard{ID, ContractID, ColumnID uuid.UUID; Position int; Title, Description string; DueDate *string; Labels []string; MilestoneSeq *int; ArchivedAt *time.Time; CreatedAt, UpdatedAt time.Time}`
  - `ChecklistItem{ID, CardID uuid.UUID; Position int; Text string; Done bool; DoneAt *time.Time}`
  - `BoardEvent{ID, ContractID, ActorID uuid.UUID; Action string; CardID *uuid.UUID; Data json.RawMessage; At time.Time}`
- Produces, `*repository.Tx`:
  - `LockBoard(ctx, contractID) (*entity.Board, error)` (`ErrNotFound` khi chưa có bảng), `InsertBoard`, `SaveBoard`
  - `BoardColumns(ctx, contractID) ([]entity.BoardColumn, error)` (theo `position`), `InsertColumn`, `SaveColumns(ctx, []entity.BoardColumn)`, `DeleteColumn(ctx, id)`
  - `BoardCards(ctx, contractID) ([]entity.BoardCard, error)` (kể cả thẻ lưu trữ), `InsertCard`, `SaveCard`, `SaveCardPositions(ctx, []entity.BoardCard)`
  - `ChecklistItems(ctx, contractID) ([]entity.ChecklistItem, error)`, `ReplaceChecklist(ctx, cardID, []entity.ChecklistItem)`
  - `InsertBoardEvent(ctx, *entity.BoardEvent)`
- Produces, `*repository.Store`: `BoardTimeline(ctx, contractID, actions []string, limit int) ([]entity.BoardEvent, error)`.

- [ ] **Step 1: Viết test migration (failing).** `TestBoardMigration_Constraints`:
  - Cột thứ hai `is_done` trên cùng bảng bị unique index chặn.
  - Nhãn ngoài 6 màu bị CHECK chặn.
  - `board_events` từ chối UPDATE, DELETE, TRUNCATE (SQLSTATE `55000`).
  - `chain_events` nhận kind `board_event`.
  - `0011.down` từ chối khi còn một `board_event` (chạy trong transaction rồi rollback, như test của 0009).
- [ ] **Step 2: Chạy.** `sh .superpowers/sdd/<plan>/gotest.sh job-service -count=1 -run TestBoardMigration ./internal/usecase/` (chưa migrate 0011). Expected: FAIL, `relation "job.boards" does not exist`.
- [ ] **Step 3: Viết migration và code.**
  - Bảng: `job.boards` (PK `contract_id` → `contracts`, `template` CHECK ∈ code·uiux·assets, `label_names JSONB`), `job.board_columns`, `job.board_cards` (`labels TEXT[]` CHECK `<@` 6 màu, `archived_at`), `job.card_checklist_items`, `job.board_events` (append-only, `action` CHECK, index `(contract_id, at)`).
  - Unique partial index một `is_done` mỗi bảng; index mọi FK và `(column_id, position)`.
  - Nới CHECK `chain_events.kind` thêm `board_event`. `down` từ chối khi có dữ liệu, và trả CHECK về như cũ.
  - Entity và repository theo Interfaces ở trên.
- [ ] **Step 4: Migrate `job-test-pg` lên 11, chạy lại.** Expected: PASS.
- [ ] **Step 5: Commit.** `feat(job-service): board tables and repository (migration 0011)`

### Task 2: Luật bảng: mẫu, kiểm trường, tính tiến độ (thuần, không DB)

**Files:** Create `services/job-service/internal/usecase/board.go`; Test `services/job-service/internal/usecase/board_test.go`

**Interfaces:**
- Produces:
  - `boardTemplates map[string][]string` theo `lang` (`"VN"`, `"EN"`); cột cuối là "Xong".
  - `SuggestedTemplate(category string) string`
  - `type CardInput struct{Title, Description string; DueDate *string; Labels []string; MilestoneSeq *int; Checklist []ChecklistInput}`, `type ChecklistInput struct{ID *uuid.UUID; Text string; Done bool}`
  - `validateColumnName(name string) error`; `validateCard(in CardInput, now time.Time, milestones int) error`, với key lỗi `title`, `checklist.3.text`, `labels`, `milestone_seq`, `due_date`.
  - `type BoardSummary struct{Percent, UnitsDone, UnitsTotal int; CardsPerColumn map[uuid.UUID]int; Overdue []OverdueCard}`
  - `SummarizeBoard(cols []entity.BoardColumn, cards []entity.BoardCard, items []entity.ChecklistItem, now time.Time) BoardSummary`

- [ ] **Step 1: Viết test (failing).**
  - `TestSuggestedTemplate_EachCategory`: 6 category ra đúng B2.
  - `TestBoardTemplates_VNAndEN_LastIsDone`.
  - `TestSummarizeBoard_Units`: bảng 3 thẻ, mong đợi 3/6 ⇒ 50.
    - A ở cột "Xong", có 2 mục, chưa tick mục nào: 2/2.
    - B ở cột khác, có 3 mục, tick 1: 1/3.
    - C ở cột khác, không có checklist: 0/1.
  - `TestSummarizeBoard_ArchivedNotCounted_EmptyIsZero`.
  - `TestSummarizeBoard_Overdue_VNToday`: hạn hôm qua theo giờ VN, không ở "Xong" ⇒ quá hạn; thẻ ở "Xong" thì không.
  - `TestValidateCard_Limits` (bảng case theo giới hạn đã duyệt; có ZWSP và RLO).
  - `TestValidateCard_BadMilestoneOrLabel_FieldErrors`.
- [ ] **Step 2:** `gotest.sh job-service -count=1 -run 'Template|SummarizeBoard|ValidateCard' ./internal/usecase/`. Expected: FAIL (undefined).
- [ ] **Step 3: Code.** Dùng lại `checker` có sẵn (`shown` cho chữ hiện trên bảng) và `vnToday` cho "hôm nay giờ VN".
- [ ] **Step 4:** chạy lại. Expected: PASS.
- [ ] **Step 5: Commit.** `feat(job-service): board templates, card rules and progress`

### Task 3: `BoardUsecase`: tạo, đọc, sửa, khoá, sự kiện

**Files:**
- Create: `services/job-service/internal/usecase/board_usecase.go`
- Modify: `internal/usecase/{errors.go,events.go}`
- Test: `internal/usecase/board_integration_test.go`

**Interfaces:**
- Consumes: T1 repository, T2 luật; `contractRole`, `lockJob`, `enqueueJobEvent` của Phần A.
- Produces:
  - Lỗi: `ErrBoardExists`, `ErrBoardLocked`, `ErrColumnNotEmpty`.
  - Sự kiện: `TopicBoardChanged = "job.board_changed"`, `boardChangedEvent(c *entity.Contract) jobEvent`.
  - `type BoardView struct{Board *entity.Board; Columns []BoardColumnView; Archived []BoardCardView; Summary BoardSummary; Timeline []entity.BoardEvent; Locked bool; MyRole string; SuggestedTemplate string; Milestones []entity.Milestone}`. `Board` nil khi chưa tạo; mỗi cột có thẻ (thẻ kèm checklist) theo `position`.
  - Phương thức của `BoardUsecase` (mọi phương thức ghi trả `*BoardView` mới):
    - `Create(ctx, v Viewer, contractID uuid.UUID, template, lang string)`
    - `Get(ctx, v *Viewer, contractID uuid.UUID)`
    - `SetLabels(ctx, v, contractID, names map[string]string)`
    - `AddColumn(…, name)`, `RenameColumn(…, colID, name)`, `MoveColumn(…, colID, position)`, `MarkDone(…, colID)`, `DeleteColumn(…, colID)`
    - `AddCard(…, colID, title)`, `UpdateCard(…, cardID, CardInput)`, `MoveCard(…, cardID, colID, position)`, `ArchiveCard(…, cardID)`, `RestoreCard(…, cardID)`
  - `lockedBoard(ctx, v, contractID, fn)`: khoá job → hợp đồng → bảng, kiểm vai trò (chỉ freelancer, còn lại 404/403 như `contractRole`), trạng thái (`cancelled` ⇒ `ErrBoardLocked`), rồi chạy `fn`. Mỗi thao tác ghi đúng một `board_event` và một `job.board_changed`.
  - `UpdateCard` so checklist cũ với mới để ghi `checklist_checked` khi một mục chuyển sang tick. `MoveCard` sang cột "Xong" ghi `card_done`.

- [ ] **Step 1: Viết test (failing).**
  - `TestBoardCreate_FreelancerOnSigned_ColumnsFromTemplate`
  - `TestBoardCreate_ClientOrUnsigned_Refused` (client 403, `sent` 409, lần hai `ErrBoardExists`)
  - `TestBoardGet_ClientAndModeratorReadOnly_StrangerNotFound`
  - `TestBoardColumns_LimitSix_DeleteOnlyEmpty_DoneKept` (cột có thẻ lưu trữ vẫn tính là còn thẻ)
  - `TestBoardMarkDone_MovesTheMark`
  - `TestBoardMoveCard_RenumbersBothColumns`
  - `TestBoardMoveCard_Concurrent_PositionsStayContiguous`
  - `TestBoardMoveCard_ForeignColumn_NotFound`
  - `TestBoardArchiveRestore_BackToItsColumn_NotCounted`
  - `TestBoardUpdateCard_ChecklistTick_LogsCheckedEvent`
  - `TestBoardWrite_ContractCancelled_BoardLocked`
  - `TestBoardWrite_OneEventAndOneOutboxRow` (`recipient_ids` = client + freelancer; payload chỉ có khoá trong danh sách cho phép)
  - `TestBoardTimeline_OnlyProgressActions`
  - `TestBoardCards_LimitActive300`
- [ ] **Step 2:** `gotest.sh job-service -count=1 -run 'TestBoard' ./internal/usecase/`. Expected: FAIL.
- [ ] **Step 3: Code.** Vị trí được đánh lại 0..n-1 trong transaction sau mỗi lần chuyển.
- [ ] **Step 4:** chạy lại, rồi chạy cả bộ `-race -p 1 -cover ./...`. Expected: PASS, usecase ≥ 80%.
- [ ] **Step 5: Commit.** `feat(job-service): task board usecase`

### Task 4: Hash chain và tóm tắt tiến độ trong `/me/contracts`

**Files:**
- Modify: `internal/repository/chain.go` (`unchainedSQL`), `internal/usecase/chain.go` (`kindBoardEvent`), `internal/usecase/contract_usecase.go` (`ContractListItem.Board`), `internal/repository/contracts.go`
- Test: `chain_integration_test.go`, `contract_integration_test.go`

**Interfaces:**
- Produces:
  - `ContractListItem.Board *BoardBrief` với `BoardBrief{Percent int; Overdue int}`; nil khi chưa có bảng.
  - `Store.BoardBriefs(ctx, contractIDs []uuid.UUID) (map[uuid.UUID]BoardBrief, error)`: tính bằng `SummarizeBoard` trên dữ liệu đọc một lần cho cả trang.

- [ ] **Step 1: Viết test (failing).**
  - `TestChain_BoardEvents_ChainedUnderContract_ProofHasNoCardText`: proof không chứa tiêu đề thẻ.
  - `TestContractMine_SignedWithBoard_CarriesPercent`.
- [ ] **Step 2:** chạy hai test. Expected: FAIL.
- [ ] **Step 3: Code.** Thêm nhánh thứ bảy vào `unchainedSQL`, payload `jsonb_build_object` theo kiểu của các nhánh khác; thêm `Board` vào `Mine`.
- [ ] **Step 4:** PASS; cả bộ job-service xanh.
- [ ] **Step 5: Commit.** `feat(job-service): board events in the contract chain; board progress in my contracts`

### Task 5: Handler và route

**Files:**
- Create: `services/job-service/internal/handler/boards.go`
- Modify: `internal/handler/handler.go` (field `Boards`, limiter `board`, `fail()`), `main.go`
- Test: `internal/handler/boards_test.go`; `services/api-gateway/internal/proxy/proxy_test.go` (một case đường lồng `/contracts/:id/board/cards/:cid/move`)

**Interfaces (đều `requireIdentity`; ghi dùng limiter `board` 120/phút, đọc dùng `read`; route ghi trả `BoardView` mới):**

| Method | Route |
|---|---|
| GET | `/contracts/:id/board` |
| POST | `/contracts/:id/board {template, lang}` (201) |
| PUT | `/contracts/:id/board/labels {red,…}` |
| POST | `/contracts/:id/board/columns {name}` |
| PUT | `/contracts/:id/board/columns/:col {name}` |
| POST | `/contracts/:id/board/columns/:col/move {position}` |
| POST | `/contracts/:id/board/columns/:col/done` |
| DELETE | `/contracts/:id/board/columns/:col` |
| POST | `/contracts/:id/board/cards {column_id, title}` |
| PUT | `/contracts/:id/board/cards/:card` (`CardInput`) |
| POST | `/contracts/:id/board/cards/:card/move {column_id, position}` |
| POST | `/contracts/:id/board/cards/:card/archive` |
| POST | `/contracts/:id/board/cards/:card/restore` |

`fail()`: `BOARD_EXISTS` 409, `BOARD_LOCKED` 409, `COLUMN_NOT_EMPTY` 409. Gateway không cần sửa, vì `/contracts/*` đã chuyển sang job-service kèm xác thực.

- [ ] **Step 1: Viết test (failing).**
  - `TestHandler_Board_Routes_StatusAndErrorCodes` (fake usecase).
  - `TestHandler_Board_WriteLimiterIsBoard`.
  - Case gateway cho đường lồng.
- [ ] **Step 2:** chạy. Expected: FAIL.
- [ ] **Step 3: Code.**
- [ ] **Step 4:** PASS; `go vet` sạch.
- [ ] **Step 5: Commit.** `feat(job-service): board routes`

### Task 6: notification-service đẩy `board.changed` mà không lưu thông báo

**Files:**
- Modify:
  - `services/notification-service/internal/usecase/{build.go,notification_usecase.go}`
  - `internal/consumer/{consumer.go,fanout.go}`
  - `main.go`
  - `README.md`
- Test: `internal/usecase/build_dot2_test.go`, `internal/usecase/notification_usecase_test.go`, `internal/consumer/{consumer_test.go,fanout_test.go}`

**Interfaces:**
- Produces:
  - `TopicBoardChanged = "job.board_changed"` (có binding).
  - `type Signal struct{RecipientID, ContractID uuid.UUID; Type string}`
  - `BuildSignals(exchange, routingKey string, payload []byte) ([]Signal, error)`
  - `Pusher` thêm `Signal(ctx, Signal)`; `FanoutPublisher.Signal`.
  - `fanoutMessage` thêm `Type string json:"type,omitempty"` và `ContractID`. `decodeFanout` trả tin `{"type":"board.changed","contract_id":"…"}` khi `Type` khác rỗng; tin cũ (không có `Type`) vẫn ra `{"type":"notification",…}`.

- [ ] **Step 1: Viết test (failing).**
  - `TestBuildSignals_BoardChanged_BothRecipients`
  - `TestIngest_BoardChanged_NoStoredNotification_SignalPushed`
  - `TestDecodeFanout_BoardChanged_SocketMessage`
  - `TestDecodeFanout_OldNotificationBody_Unchanged`
  - Danh sách binding trong `consumer_test.go` thêm `job.board_changed`.
- [ ] **Step 2:** `DB=notif gotest.sh notification-service -count=1 -p 1 ./...`. Expected: FAIL.
- [ ] **Step 3: Code.** README thêm dòng vào bảng Events và mục WebSocket (loại tin thứ hai).
- [ ] **Step 4:** PASS với `-race`.
- [ ] **Step 5: Commit.** `feat(notification-service): push board changes over the websocket without a notification`

### Task 7: Web `lib/boards.ts` và socket

**Files:**
- Create: `apps/web/lib/boards.ts`, `apps/web/lib/boards.test.ts`
- Modify: `apps/web/lib/notifications.ts` (`onmessage`), `apps/web/lib/notifications.test.tsx`, `apps/web/lib/api.ts` (thông báo VI cho ba mã lỗi mới), `apps/web/lib/nav.ts` (khoá `ctab`), `apps/web/lib/contracts.ts` (`ContractListItem.board`)

**Interfaces:**
- Produces:
  - Kiểu `Board`, `BoardColumn`, `BoardCard`, `ChecklistItem`, `BoardSummary`, `BoardEvent`, `BoardView`, `CardInput`, giống JSON của server.
  - `LABEL_COLORS`, `TEMPLATES = ['code','uiux','assets']`.
  - `validateCard(in, now, milestones, lang)`, cùng key lỗi với server.
  - `boardKeys.detail(contractId)`; `useBoard(contractId, enabled)` với `refetchInterval: 15_000`.
  - `useBoardMutations()` gồm `create`, `setLabels`, `addColumn`, `renameColumn`, `moveColumn`, `markDone`, `deleteColumn`, `addCard`, `updateCard`, `moveCard`, `archiveCard`, `restoreCard`. Mỗi lượt ghi đặt kết quả trả về vào cache bằng `setQueryData`, rồi làm mới `contractKeys.all`.
  - Socket: tin `board.changed` ⇒ `invalidateQueries(boardKeys.detail(id))` và **không** làm mới chuông; tin khác vẫn như cũ.

- [ ] **Step 1: Viết test (failing).**
  - `validateCard` theo bảng giới hạn.
  - `onmessage` với `board.changed` chỉ làm mới bảng, không gọi `/me/notifications`.
  - Tin `notification` vẫn làm mới chuông.
- [ ] **Step 2:** `npx vitest run lib/boards.test.ts lib/notifications.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Code.**
- [ ] **Step 4:** PASS; `npx tsc --noEmit` sạch.
- [ ] **Step 5: Commit.** `feat(web): board client and live board updates`

### Task 8: Web màn bảng (freelancer sửa, client chỉ đọc)

**Files:**
- Create: `apps/web/app/components/contracts/{BoardTab,BoardView,CardDialog,BoardProgress}.tsx` (+ `.test.tsx`)
- Modify: `apps/web/app/components/contracts/ContractDetail.tsx` (tab "Văn bản" | "Bảng task", prop `initialTab`)

**Interfaces:**
- `BoardTab({lang, contract, myRole})` chọn chế độ: chưa có bảng thì freelancer thấy hộp chọn mẫu (gợi ý sẵn), client thấy câu chờ; có bảng thì hiện `BoardProgress` và `BoardView`.
- `BoardView({lang, view, readOnly})`.
- `CardDialog({lang, card, milestones, labelNames, readOnly, onClose})`.
- `BoardProgress({lang, summary, columns, timeline})` dùng `ProgressBar` của `project-ui`.

- [ ] **Step 1: Viết test (failing).**
  - Freelancer chọn mẫu ⇒ `create({template, lang})`.
  - Kéo một thẻ sang cột khác (`fireEvent.dragStart`, `dragOver`, `drop`) ⇒ `moveCard` đúng `column_id` và `position`.
  - Nút → ⇒ `moveCard` sang cột kề bên; ở cột cuối thì nút bị tắt.
  - Xoá cột còn thẻ ⇒ hiện câu của `COLUMN_NOT_EMPTY`; cột "Xong" không có nút xoá.
  - Thêm thẻ, mở thẻ, tick checklist ⇒ `updateCard` với checklist mới.
  - Lưu trữ rồi khôi phục.
  - Gặp 409 `BOARD_LOCKED` ⇒ chuyển sang chỉ đọc, kèm câu "Hợp đồng đã huỷ, bảng chỉ còn để xem".
  - Client: không có nút sửa hay `draggable`, nhưng mở thẻ xem được ở chế độ chỉ đọc; thấy thanh % đúng `summary.percent`, số thẻ mỗi cột, danh sách quá hạn, dòng thời gian.
  - `ContractDetail` của hợp đồng `sent` không có tab "Bảng task"; hợp đồng `signed` thì có.
- [ ] **Step 2:** `npx vitest run app/components/contracts`. Expected: FAIL.
- [ ] **Step 3: Code.**
- [ ] **Step 4:** PASS.
- [ ] **Step 5: Commit.** `feat(web): task board on signed contracts`

### Task 9: Web "Đang làm" và "Đang thực hiện"

**Files:**
- Create: `apps/web/app/components/contracts/InProgressView.tsx` (+ test)
- Modify:
  - `apps/web/app/components/workspace/DashboardView.tsx`: mục menu `in-progress` của freelancer, `openContract(id, 'board')`, `ctab` trên URL.
  - `apps/web/app/components/client/ClientManageJobs.tsx`: tab `in_progress` dùng `useMyContracts('client')` lọc `signed`, số đếm thật.
  - Các file test tương ứng.

**Interfaces:** `InProgressView({lang, role, onOpen(contractId)})`: mỗi hợp đồng `signed` là một `ProjectCard`, có thanh % (`board.percent`, hoặc "Chưa có bảng") và số thẻ quá hạn.

- [ ] **Step 1: Viết test (failing).**
  - Freelancer có mục "Đang làm" ⇒ danh sách; bấm ⇒ mở hợp đồng ở tab bảng, URL `?tab=contracts&contract=k1&ctab=board`.
  - Tải lại trang thì vẫn ở tab bảng.
  - Client: tab "Đang thực hiện" có số đếm và thẻ kèm %.
- [ ] **Step 2:** chạy các file test này. Expected: FAIL.
- [ ] **Step 3: Code.**
- [ ] **Step 4:** PASS. Cả bộ web: `npx vitest run`, `npx tsc --noEmit`, `npm run lint`, `npm run build` đều xanh.
- [ ] **Step 5: Commit.** `feat(web): in-progress lists with board progress`

### Task 10: E2E và kiểm tra toàn bộ

**Files:** Modify `services/asset-service/test/e2e/e2e_job.py` (đoạn 22a–22l), `services/asset-service/test/e2e/README.md`

- [ ] **Step 1:** Build lại job-service, notification-service, api-gateway, mỗi lần một image; migrate 0011; notification-service lên trước job-service.
- [ ] **Step 2: Viết đoạn 22, nối tiếp hợp đồng `signed` của 21g.**
  - 22a: client tạo bảng ⇒ 403; freelancer tạo từ mẫu `code` ⇒ 201, 4 cột, cột cuối `is_done`.
  - 22b: lần hai ⇒ 409 `BOARD_EXISTS`; người lạ GET ⇒ 404; moderator đọc được, ghi ⇒ 403.
  - 22c: thêm 3 thẻ và checklist; % đúng theo B7.
  - 22d: chuyển thẻ vào "Xong" ⇒ % tăng; dòng thời gian của client có `card_done`, không có lần sửa chữ.
  - 22e: thẻ quá hạn hiện trong `summary.overdue`.
  - 22f: thêm tới cột thứ 7 ⇒ 400; xoá cột còn thẻ ⇒ 409 `COLUMN_NOT_EMPTY`; xoá cột "Xong" ⇒ 409.
  - 22g: `column_id` của bảng khác ⇒ 404; milestone `seq` 9 ⇒ 400.
  - 22h: lưu trữ ⇒ không tính vào %; khôi phục ⇒ về cột cũ.
  - 22i: `/me/contracts?role=client` có `board.percent`.
  - 22j: WebSocket của client nhận `{"type":"board.changed","contract_id":…}` sau một lượt chuyển thẻ; `unread_count` không đổi.
  - 22k: hợp đồng bị huỷ ⇒ ghi ⇒ 409 `BOARD_LOCKED`, GET vẫn 200.
  - 22l: sau một vòng neo, proof của hợp đồng có `board_event` ANCHORED; `verify_contract_proof.py` VERIFIED; proof không có tiêu đề thẻ; DELETE trên `board_events` bị trigger chặn.
- [ ] **Step 3: Chạy.** `e2e_job.py` (cả bộ), rồi `e2e_p3`, `e2e_dispute`, `e2e_escrow`; ghi số assert thật. Go: job-service `-race -p 1 -cover`, notification-service, api-gateway. Web: đủ bộ.
- [ ] **Step 4: Commit.** `test(job-service): task board E2E`

### Task 11: Tài liệu, review cuối và dừng

**Files:** Modify:
- `services/job-service/HANDOVER.md`: nguyên tắc 45+, bản đồ code, API, sự kiện, bẫy, việc mở, UAT U43+
- `docs/superpowers/specs/2026-10-21-dot2-hop-dong-design.md` §7: chép B1–B16 và bảng giới hạn đã duyệt
- `docs/decisions/018-task-board.md` (Proposed)
- `docs/backlog/2026-10-19-job-workflow-requests.md`: mục 8 "Đã làm"
- `services/notification-service/README.md`

- [ ] **Step 1: Viết tài liệu.** UAT đề xuất:
  - U43: freelancer tạo bảng từ mẫu gợi ý.
  - U44: kéo thả và nút ←/→.
  - U45: checklist và %.
  - U46: client chỉ đọc, thấy cập nhật ngay không cần tải lại.
  - U47: quá hạn và dòng thời gian.
  - U48: lưu trữ và khôi phục.
  - U49: hợp đồng huỷ ⇒ bảng khoá.
  - U50: "Đang làm" / "Đang thực hiện".
- [ ] **Step 2:** `graphify update .`
- [ ] **Step 3: Commit.** `docs(job-service): task board (Đợt 2 phần B), ADR-018 proposed` và `chore(graph): refresh graphify`.
- [ ] **Step 4:** Tự review cả Phần B theo `code-reviewer.md` (không subagent). Lỗi Critical hoặc Important thì sửa theo TDD; Minor thì ghi lại.
- [ ] **Step 5:** Báo cáo owner bằng số liệu thật, rồi dừng. Không push, không merge.
