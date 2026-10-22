# Đợt 3 Phần D — Change Request và phụ lục ký riêng: kế hoạch triển khai

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
>
> Chạy **native, không subagent**. Owner yêu cầu (22/10): **viết plan trước, chỉ code khi owner duyệt plan**. Plan này có một điểm dừng duyệt: mục "Câu hỏi cần owner chốt" phải có câu trả lời trước Task 1.

**Goal:**
- Sau khi ký, mỗi bên mở được một Change Request (CR) để đổi phạm vi: thêm milestone, đổi số tiền, hạn hoặc số lần sửa của milestone có sẵn.
- Client luôn là người duyệt. CR được duyệt sinh một **phụ lục** từ mẫu mới `amendment-v1`; hai bên ký phụ lục riêng.
- Đủ hai chữ ký thì phụ lục có hiệu lực. **Hợp đồng gốc giữ nguyên** `signed`, version, hash và văn bản.
- "Milestone hiệu lực" (milestone gốc cộng các phụ lục đã ký) dùng ở mọi chỗ cần hạn hay số tiền.

**Architecture:**
- job-service:
  - Migration `0014_change_requests`: CR (hàng trạng thái + log chỉ-ghi-thêm), phụ lục và chữ ký phụ lục (chỉ-ghi-thêm), ba nguồn mới của hash chain.
  - Hàm thuần `applyChanges` / `EffectiveMilestones`. `RenderAmendment` với golden hash riêng.
  - `ChangeRequestUsecase`; `Terminate` rút các CR đang mở.
  - Milestone hiệu lực nối vào màn hợp đồng, bảng task, vòng nhắc và nháp thay thế.
- notification-service: bảy binding mới (triển khai **trước** job-service).
- web: khung "Thay đổi phạm vi" ở màn hợp đồng (bộ đếm, danh sách, form CR, xem và ký phụ lục). Gateway **không đổi**: mọi route nằm dưới `/contracts/*`.

**Tech Stack:** Go 1.26 + Fiber v2 + pgx + golang-migrate; Next.js 14 + React Query + Vitest. Không thêm dependency.

**Spec:** [Đợt 3 design](../specs/2026-10-22-dot3-quy-trinh-hop-dong-design.md) §5 (D1–D9), §6, §7 (G5–G8). Nguồn: [backlog Đợt 3](../../backlog/2026-10-22-job-workflow-requests-dot3.md) mục 5 (5B).

**Điều kiện bắt đầu:**
- Owner đã duyệt Phần C ngày 22/10 (ADR-020 Accepted).
- E2E và `-race` của Phần B và C vẫn chờ chạy trên máy dev.
- Hướng (c) cho hợp đồng huỷ trước Đợt 3 vẫn chờ kết quả truy vấn trên DB thật. Việc này độc lập với Phần D.

## Đối chiếu code (đã kiểm 22/10)

- **`contract-v1`:**
  - Văn bản render bằng `text/template` (`templates/contract-v1.txt`), qua `canonicalText`, rồi SHA-256.
  - Golden hash ghim ở `contract_test.go` (`contractV1GoldenHash`).
  - Chữ ký gắn với `(contract_id, version, hash)`, có IP và user agent làm bằng chứng.
- **`job.contract_milestones`:**
  - Là bảng sửa được (`ReplaceMilestones` xoá rồi chèn lại), `seq` 1–5, chỉ sửa khi hợp đồng `draft`/`sent`.
  - Sau khi ký thì không route nào sửa nữa, nên nó là "milestone gốc" đã ký.
- **Nơi đọc milestone:**
  - `ContractUsecase.Get` (`milestones`).
  - Bảng task: kiểm `milestone_seq` của thẻ, `MilestoneSummaries`.
  - Vòng nhắc: `SignedReminderFacts`, `ReminderFactsFor`.
  - Nháp thay thế: `copySource`.
  - Kế hoạch bắt đầu: `startRange`.
- **Gateway** đã chuyển `/contracts` và `/contracts/*` (RequireAuth), nên không phải sửa gateway.
- **Ví dụ của backlog:** "+1.500.000 VND, +4 ngày" chính là chênh lệch của milestone 2. Chi phí phát sinh và số ngày phát sinh suy ra được từ thay đổi milestone.

## Câu hỏi cần owner chốt (trước Task 1)

| # | Câu hỏi | Đề xuất của mình |
|---|---|---|
| H1 | **CR do client mở thì ai viết thay đổi milestone?** Spec D3 nói freelancer "điền báo giá". | Client viết mô tả và lý do, có thể gợi ý thay đổi. Freelancer **báo giá** = chốt danh sách thay đổi milestone (số tiền, hạn, số lần sửa, milestone mới) rồi gửi `pending`. CR do freelancer mở thì freelancer viết hết và gửi thẳng `pending`. Vì cả hai đường đều do freelancer gửi `pending`, **người duyệt luôn là client** (đúng D1 "người duyệt là bên kia"). |
| H2 | **CR đã `approved` mà một bên không ký phụ lục thì sao?** Spec không nói. Nếu không có lối ra, CR đó chiếm suất (D4) mãi. | Trước khi đủ hai chữ ký, **mỗi bên huỷ được phụ lục**: CR sang `withdrawn`, ghi ai huỷ, báo bên kia, trả suất. Phụ lục chưa ký đủ thì không có hiệu lực. |
| H3 | **"Chi phí phát sinh" và "ảnh hưởng tới hạn" do người dùng gõ hay suy ra?** | **Suy ra** từ thay đổi milestone. Chi phí = tổng tiền sau − tổng tiền trước (có thể âm khi giảm phạm vi, có thể 0). Số ngày = hạn muộn nhất sau − hạn muộn nhất trước. Server tính, web chỉ hiện (D9), nên không thể lệch nhau. |
| H4 | **Hai CR cùng đụng một milestone.** Mỗi bên được giữ một CR mở (D4), nên hai CR có thể cùng sửa milestone 2. | Mỗi thay đổi lưu cả giá trị **trước** (theo milestone hiệu lực lúc gửi `pending`). Khi duyệt và khi ký, nếu milestone hiệu lực đã khác giá trị "trước" (vì phụ lục khác vừa có hiệu lực) thì 409 `CHANGE_REQUEST_STALE`: người mở rút CR và mở lại. Thêm luật: **mỗi lúc chỉ một phụ lục chờ ký** trên một hợp đồng; duyệt CR thứ hai khi phụ lục khác chưa ký đủ thì 409 `AMENDMENT_PENDING`. |
| H5 | **CR được giảm tiền hoặc dời hạn sớm hơn không?** | Được, miễn milestone hiệu lực sau khi áp vẫn đúng luật D5 Đợt 2: 1–5 milestone; tiền 100.000–2.000.000.000; hạn từ hôm nay trở đi và không giảm dần; ngày nghiệm thu và số lần sửa trong khoảng cho phép. **Không xoá** milestone (spec chỉ có thêm và đổi), nên `seq` không đổi và thẻ trên bảng vẫn trỏ đúng. |
| H6 | **Văn bản phụ lục có ghi tên và địa chỉ hai bên không?** D9 nói "ký phụ lục không bắt nhập lại thông tin pháp lý". | Có. Lấy từ thông tin pháp lý của hợp đồng (`contract_parties`, bản đã ký), không hỏi lại. |
| H7 | **Nhắc hạn (Phần C) khi hạn đổi qua phụ lục.** | Anchor của mốc milestone đổi thành `due:<ngày>:a<số phụ lục>` (`a0` cho milestone gốc). Hạn đổi thì có chuỗi nhắc mới, và đổi qua đổi lại A → B → A không làm mất nhắc (phát hiện của review Phần C). |

Bảng Q dưới đây viết theo các đề xuất trên. Owner chọn khác ở câu nào thì mình sửa Q tương ứng trước khi code.

## Quyết định khi lập plan

| # | Quyết định | Nguồn |
|---|---|---|
| Q1 | **Trạng thái CR:**<br>• `draft → pending → approved → implemented`; `pending → rejected`.<br>• `draft·pending → withdrawn` (người mở rút).<br>• `approved → withdrawn` (một trong hai bên huỷ phụ lục chưa ký đủ, H2).<br>Hàng `job.change_requests` giữ trạng thái hiện tại. Mọi chuyển trạng thái ghi một dòng `job.change_request_events` (chỉ-ghi-thêm: ai, vai, từ → tới, lúc nào, và bản chụp nội dung khi sang `pending` và `approved`). | D3, H2 |
| Q2 | **Mở CR:** `POST /contracts/:id/change-requests {description, reason, changes[]}`, mỗi bên của hợp đồng `signed`.<br>• Client mở thì CR ở `draft`; `changes` tuỳ chọn, chỉ là gợi ý.<br>• Freelancer mở thì `changes` bắt buộc, CR đi thẳng `pending` sau khi kiểm luật.<br>• Mô tả 1–2000 ký tự, lý do 1–1000 ký tự, luật ký tự như văn bản hợp đồng.<br>• `changes[]`: `{seq, amount_vnd?, due_date?, max_revisions?}` cho milestone có sẵn (chỉ trường đổi), hoặc `{new: {title, amount_vnd, due_date, review_days, max_revisions}}` cho milestone mới. | D1–D3, H1 |
| Q3 | **Sửa và báo giá:**<br>• Khi `draft`, client sửa mô tả, lý do và gợi ý: `PUT /contracts/:id/change-requests/:cr`.<br>• Freelancer báo giá: `POST …/:cr/quote {changes[]}`; server kiểm luật rồi chuyển `pending`.<br>• Sau `pending` không ai sửa được nội dung nữa (D3 "đang chờ thì không đổi gì"). | D3, H1 |
| Q4 | **Duyệt và từ chối:** chỉ client.<br>• `POST …/:cr/approve` (ghi lại giá trị "trước" của từng thay đổi, H4).<br>• `POST …/:cr/reject {reason}` (1–500 ký tự).<br>• Duyệt khi đã có phụ lục khác chờ ký → 409 `AMENDMENT_PENDING`. Giá trị "trước" không còn khớp → 409 `CHANGE_REQUEST_STALE`. | D3, H4 |
| Q5 | **Giới hạn (D4):** mỗi bên tối đa 1 CR ở `draft·pending·approved`; vượt thì 409 `CHANGE_REQUEST_LIMIT`, không ghi gì.<br>`GET /contracts/:id/change-requests` trả danh sách và bộ đếm `{opened: {client, freelancer}, approved_cost_vnd, approved_days}`. Bộ đếm chỉ tính CR `implemented`. Không có nút báo cáo lạm dụng. | D4 |
| Q6 | **Phụ lục (D5):**<br>• Duyệt xong thì tạo `job.amendments` (chỉ-ghi-thêm): số phụ lục (1, 2, … theo hợp đồng), `doc_text`, `amendment_hash`, version và hash của hợp đồng gốc, bản chụp thay đổi.<br>• Văn bản render từ `templates/amendment-v1.txt`. Golden hash ghim trong test như `contract-v1`; sửa chữ thì phải là `amendment-v2`.<br>• Nội dung: mã hợp đồng, số phụ lục, version và hash hợp đồng gốc, tên và địa chỉ hai bên (H6), mô tả, lý do, bảng thay đổi milestone (trước → sau), tổng tiền và hạn sau khi áp, câu "Bản demo: Prova chưa thu, giữ hay chi tiền…". | D5, H6 |
| Q7 | **Ký phụ lục:** `POST /contracts/:id/amendments/:n/sign {amendment_hash}`, mỗi bên một lần.<br>• Hash sai → 409 `AMENDMENT_CHANGED`.<br>• Ký lần hai → trả như cũ.<br>• Lưu chữ ký vào `job.amendment_signatures` (IP, user agent làm bằng chứng như `contract_signatures`).<br>• Đủ hai chữ ký: CR `implemented` và phụ lục có hiệu lực. Trước khi ghi `implemented`, kiểm lại giá trị "trước" (H4); không khớp thì 409 `CHANGE_REQUEST_STALE`. | D5 |
| Q8 | **Huỷ phụ lục chưa ký đủ (H2):** `POST /contracts/:id/amendments/:n/cancel {reason}`, mỗi bên. CR → `withdrawn`, phụ lục giữ nguyên làm bằng chứng nhưng không bao giờ có hiệu lực. | H2 |
| Q9 | **Milestone hiệu lực (D6):** `EffectiveMilestones(base, amendments đã ký theo số)` là hàm thuần. Mỗi milestone trả kèm `from_amendment` (0 = gốc).<br>Dùng ở:<br>• `ContractView.effective_milestones` (`milestones` vẫn là bản đã ký, khớp văn bản);<br>• bảng task (kiểm `milestone_seq`, `milestone_progress`);<br>• vòng nhắc (anchor theo H7);<br>• `startRange`;<br>• `copy_from` của nháp thay thế. | D6, H7 |
| Q10 | **Hợp đồng bị chấm dứt** khi còn CR mở: trong transaction của `Terminate`, mọi CR `draft·pending·approved` chuyển `withdrawn` (actor `system`, lý do `contract_terminated`). Không phát sự kiện CR riêng: `job.contract_terminated` đã báo. | D7 |
| Q11 | **Hash chain:** ba nguồn mới, subject `contract`:<br>• `change_request_event` (payload có bản chụp nội dung);<br>• `amendment` (hash văn bản);<br>• `amendment_signature`.<br>Proof công khai chỉ có kind, thời điểm, hash; `verify_contract_proof.py` không đổi. | D6 |
| Q12 | **Sự kiện:** bảy routing key, dạng `contractEvent` cộng `change_request_id` và `amendment_no` khi có; không mô tả, lý do, số tiền hay ngày.<br>• `job.change_request_opened`, `job.change_request_quoted`: tới client.<br>• `job.change_request_approved`, `job.change_request_rejected`: tới freelancer.<br>• `job.change_request_withdrawn`: tới bên kia.<br>• `job.amendment_party_signed`: tới bên kia.<br>• `job.amendment_signed`: tới hai bên. | §6 |
| Q13 | **Quyền:** moderator chỉ đọc (403 khi ghi), người ngoài 404, sai vai 403, hợp đồng không `signed` 409 `INVALID_STATE`. Route ghi dùng limiter `write`. | G5, G7 |
| Q14 | **Web:**<br>• Khung "Thay đổi phạm vi" ở màn hợp đồng `signed`: bộ đếm D4, danh sách CR theo trạng thái, nút "Đề xuất thay đổi".<br>• Form D9: chọn milestone hiệu lực thì điền sẵn giá trị hiện hành; web hiện chênh lệch tiền và ngày; chip +1 / +3 / +7 ngày; payload chỉ có trường đổi.<br>• Câu D8 (sửa trong phạm vi không tính thêm…).<br>• Xem phụ lục và ký (không hỏi lại thông tin pháp lý).<br>• Bảng "Milestone hiệu lực" ghi phụ lục nào đổi gì. | D8, D9 |
| Q15 | **Ngoài phạm vi:** báo cáo lạm dụng (D4), tiền thật, xoá milestone, sửa phụ lục sau khi tạo, PDF, mobile, email, tranh chấp. | D4, G8 |
| Q16 | **ADR-021** (Proposed) cho Phần D, như ADR-020 cho Phần C. | |

## Global Constraints

- Không subagent, không tiền thật, không merge. Không thêm dependency. Gateway không đổi.
- `contract-v1`, `RenderContract`, `canonicalText` và golden hash của `contract-v1` **không đổi**. `amendment-v1` có golden hash riêng.
- Thứ tự triển khai: notification-service (7 binding) → migration `0014` → job-service → web.
- Layer `handler/ → usecase/ → repository/ → entity/`. Không `return err` trần. SQL có tham số. Nhiều bước thì dùng transaction. Index mọi FK. Bằng chứng chỉ-ghi-thêm. `0014.down` từ chối khi đã có dữ liệu.
- Thứ tự khoá: job → hợp đồng → CR (→ bảng). Vòng nhắc giữ job → hợp đồng như cũ.
- Viết test trước:
  - Go: `TestUsecaseName_Scenario_ExpectedResult`, usecase ≥ 80%, Postgres dùng một lần, `-p 1`.
  - Web: Vitest, không làm tăng số test hỏng sẵn.
- Conventional Commits + hai dòng footer.

## Review Focus

1. **Văn bản phụ lục đổi một byte thì chữ ký vô nghĩa:** golden hash của `amendment-v1`; hash của `contract-v1` không đổi. → `TestRenderAmendment_V1Golden_HashPinned`, `TestRenderContract_V1Golden_HashPinned` (giữ nguyên).
2. **Hai CR cùng sửa một milestone, hay duyệt và ký chạy đua:** khoá job → hợp đồng → CR; 409 `CHANGE_REQUEST_STALE` / `AMENDMENT_PENDING`. → `TestChangeRequest_TwoOnSameMilestone_SecondStale`, `TestAmendmentSign_Concurrent_OneImplemented`.
3. **Milestone hiệu lực sai ở một chỗ đọc:** một hàm duy nhất, test ở từng nơi dùng. → `TestEffectiveMilestones_*`, test bảng, nhắc, `copy_from`, `startRange`.
4. **Chấm dứt khi còn CR mở:** tất cả `withdrawn` trong cùng transaction. → `TestContractTerminate_OpenChangeRequests_Withdrawn`.
5. **Payload và proof không lộ nội dung CR hay số tiền.** → test khoá payload, cả ở notification-service; E2E proof.

---

### Task 1: Migration `0014_change_requests`, entity, repository
- [ ] **Test (failing)** `TestChangeRequestMigration_Constraints`:
  - CHECK trạng thái và vai;
  - unique số phụ lục theo hợp đồng;
  - unique chữ ký `(amendment, role)`;
  - ba bảng bằng chứng từ chối UPDATE, DELETE, TRUNCATE (`55000`);
  - `chain_events` nhận ba kind mới;
  - `0014.down` từ chối khi có dữ liệu.
- [ ] Code: migration, entity (`ChangeRequest`, `ChangeRequestEvent`, `MilestoneChange`, `Amendment`, `AmendmentSignature`), repository, ba nguồn mới trong `unchainedSQL`.
- [ ] PASS → commit `feat(job-service): change request and amendment tables (migration 0014)`

### Task 2: Phần thuần: thay đổi, milestone hiệu lực, văn bản phụ lục
- [ ] **Test (failing):**
  - `TestApplyChanges_*`: đổi trường, thêm milestone, đánh `seq` tiếp, luật D5 sau khi áp, H5.
  - `TestChangeDelta_CostAndDays` (H3).
  - `TestEffectiveMilestones_InAmendmentOrder`.
  - `TestRenderAmendment_V1Golden_HashPinned`; `TestRenderContract_V1Golden_HashPinned` vẫn xanh.
- [ ] Code: `changes.go` (`validateChanges`, `applyChanges`, `changeDelta`, `EffectiveMilestones`), `amendment.go` + `templates/amendment-v1.txt` (`RenderAmendment`).
- [ ] Commit `feat(job-service): amendment text and effective milestones`

### Task 3: Usecase CR
- [ ] **Test (failing):**
  - mở theo vai (client `draft`, freelancer `pending`);
  - sửa `draft`; báo giá;
  - duyệt, từ chối, rút;
  - giới hạn D4 (409 `CHANGE_REQUEST_LIMIT`);
  - quyền (moderator 403, người ngoài 404, không `signed` 409);
  - `AMENDMENT_PENDING`; `CHANGE_REQUEST_STALE`;
  - bộ đếm; payload sự kiện chỉ có khoá cho phép;
  - `TestContractTerminate_OpenChangeRequests_Withdrawn`.
- [ ] Code: `change_request_usecase.go`; `Terminate` rút CR mở.
- [ ] Commit `feat(job-service): change requests on a signed contract`

### Task 4: Ký và huỷ phụ lục; milestone hiệu lực ở mọi chỗ đọc
- [ ] **Test (failing):**
  - ký từng bên, hash sai 409 `AMENDMENT_CHANGED`, ký đủ → `implemented`;
  - ký đồng thời chỉ một lần `implemented`;
  - huỷ phụ lục chưa ký đủ → `withdrawn`;
  - `ContractView.effective_milestones`; bảng nhận `milestone_seq` của milestone mới; `milestone_progress` theo milestone hiệu lực;
  - vòng nhắc dùng hạn mới (anchor `due:<ngày>:a<n>`); `copy_from` chép milestone hiệu lực; `startRange` theo milestone hiệu lực.
- [ ] Code: `AmendmentUsecase` (hoặc trong `ChangeRequestUsecase`), nối `EffectiveMilestones` vào `Get`, `BoardUsecase`, `ReminderFacts`, `copySource`, `startRange`.
- [ ] Commit `feat(job-service): sign amendments; effective milestones everywhere`

### Task 5: Handler, route, mã lỗi
Route mới (đều `requireIdentity`, limiter `write` cho route ghi):
- `GET/POST /contracts/:id/change-requests`
- `PUT /contracts/:id/change-requests/:cr`
- `POST /contracts/:id/change-requests/:cr/{quote,approve,reject,withdraw}`
- `GET /contracts/:id/amendments/:n`
- `POST /contracts/:id/amendments/:n/{sign,cancel}`

Mã lỗi mới: `CHANGE_REQUEST_LIMIT`, `CHANGE_REQUEST_STALE`, `AMENDMENT_PENDING`, `AMENDMENT_CHANGED` (đều 409).

- [ ] Test → code → PASS → commit `feat(job-service): change request and amendment routes`

### Task 6: notification-service
- [ ] Bảy binding (30 key), `data` chỉ có id, `change_request_id`, `amendment_no`; thiếu `contract_id` là lỗi vĩnh viễn.
- [ ] Commit `feat(notification-service): change request and amendment notifications`

### Task 7: web — lib
- [ ] Kiểu `ChangeRequest`, `Amendment`, `EffectiveMilestone`; mutation cho mọi route.
- [ ] Hàm thuần mirror server: `validateChanges`, `applyChanges`, `changeDelta`.
- [ ] `prefillChange` (D9), `DAY_CHIPS` (+1/+3/+7), `changesPayload` (chỉ trường đổi), chữ và đích cho bảy kind thông báo, mã lỗi mới.
- [ ] Commit `feat(web): change requests and amendments in the client libraries`

### Task 8: web — màn hợp đồng
- [ ] `ChangeRequestPanel` (bộ đếm, danh sách, nút theo vai và trạng thái).
- [ ] `ChangeRequestDialog` (form D9, chênh lệch, chip, câu D8).
- [ ] `AmendmentView` (văn bản, ký, huỷ).
- [ ] Bảng "Milestone hiệu lực".
- [ ] Test Vitest theo tiêu chí D9: giá trị điền sẵn đúng milestone hiệu lực, chênh lệch hiện đúng, payload chỉ chứa trường đổi.
- [ ] Commit `feat(web): change request panel and amendment signing`

### Task 9: E2E và kiểm tra toàn bộ
- [ ] Đoạn 25 của `e2e_job.py`, trên một hợp đồng đã ký mới:
  - client mở CR → freelancer báo giá (+1.500.000, +4 ngày ở milestone 2);
  - giới hạn 409; client duyệt → phụ lục;
  - hash sai 409; hai bên ký → `implemented`;
  - `effective_milestones` đúng, `milestones` gốc và hash hợp đồng không đổi;
  - freelancer mở CR thêm milestone → client từ chối;
  - chấm dứt khi còn CR mở → `withdrawn`;
  - proof có ba kind mới, ANCHORED, không có chữ; DELETE bị trigger từ chối.
- [ ] Chạy những gì chạy được ở session; E2E và `-race` chạy trên máy dev.
- [ ] Commit `test(job-service): change request and amendment E2E`

### Task 10: Tài liệu, review, dừng
- [ ] ADR-021 (Proposed).
- [ ] HANDOVER: trạng thái, nguyên tắc 65+, bản đồ code, API, sự kiện, việc còn mở, UAT U76+.
- [ ] Spec (D đã làm), README notification-service.
- [ ] Chạy `graphify update .`.
- [ ] Review độc lập; sửa lỗi theo TDD.
- [ ] Push, báo cáo bằng số liệu thật, dừng.
