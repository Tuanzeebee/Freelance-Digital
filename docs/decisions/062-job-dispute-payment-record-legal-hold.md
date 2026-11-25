# ADR-062 — Tranh chấp và bảo vệ quyền lợi trong Job: ghi nhận thanh toán, tiêu chí nghiệm thu, giữ bằng chứng

- **Trạng thái:** Proposed (24/11/2026). Chưa có code.
- **Người quyết định:** Tuan (owner, PO); đề xuất bởi Claude Code.
- **Plan:** [`docs/superpowers/plans/2026-11-24-job-dispute-gd1-legal-hold.md`](../superpowers/plans/2026-11-24-job-dispute-gd1-legal-hold.md) (Giai đoạn 1 + D21).
- **Bổ sung cho:** [ADR-041](041-job-delivery-acceptance.md) (đóng D21, thay D17 về phần ghi nhận thanh toán), [ADR-019](019-contract-termination-reopen.md), [ADR-006](006-dispute-violation.md). **Không sửa ADR-011**: Prova vẫn không thu, giữ hay chi tiền của hợp đồng job.

## Bối cảnh

Job có bàn giao và nghiệm thu theo milestone (ADR-041), nhưng:

1. **Không ghi được thanh toán.** ADR-041 D8/D17: nghiệm thu không tạo đơn, không chạm escrow; `amount_vnd` chỉ để hiển thị. Mà `contract-v1` §6 cho quyền tài sản chuyển (hay giấy phép bắt đầu) khi milestone "được nghiệm thu **và thanh toán**", nên hôm nay không ai chứng minh được quyền đã chuyển hay chưa.
2. **Hợp đồng hứa một quy trình chưa có.** `contract-v1` §10: "tranh chấp trước hết được giải quyết qua quy trình tranh chấp của Prova", nhưng dispute-service chỉ có case gắn với đơn mua asset (`asset_id NOT NULL`).
3. **Milestone không có tiêu chí nghiệm thu**, nên tranh chấp chất lượng không có thước đo.
4. **D21 chưa có:** chưa giữ được file bàn giao khi có tranh chấp, nên production phải chạy `RETENTION_DRY_RUN=true` (rủi ro R10).

Ràng buộc pháp lý không đổi (NĐ 52/2024, ADR-011/038): chưa có đối tác được cấp phép thì Prova **không bảo đảm được tiền** cho bên làm đúng. Prova chỉ làm được: xác định ai đúng bằng bằng chứng, áp hậu quả trong nền tảng, cấp phán quyết có chữ ký để mang ra toà.

## Quyết định

### Lộ trình

| Giai đoạn | Nội dung | Phụ thuộc |
|---|---|---|
| **1** (plan này) | Giữ bằng chứng (D21); ghi nhận thanh toán hai phía; trạng thái quyền theo milestone; mẫu `contract-v2` (tiêu chí, hạn thanh toán) xây sẵn nhưng **không bật** | Không |
| **2** | Case `job_dispute` ở dispute-service, phán quyết theo milestone, hậu quả trong nền tảng, chứng nhận phán quyết | Giai đoạn 1; ADR riêng hoặc bổ sung ADR này |
| **3** | Milestone nạp tiền trước qua `EscrowProvider` được cấp phép | ADR mới theo ADR-011 §3, sau khi luật cho phép |

### Giai đoạn 1

| # | Quyết định |
|---|---|
| G1 | **Giữ bằng chứng (đóng D21 của ADR-041).** Bảng `job.retention_holds` theo hợp đồng. Hợp đồng có hold đang hiệu lực thì vòng retention **không** purge file đã nộp của nó. File chưa nộp vẫn dọn như cũ, vì chưa từng là một lần bàn giao. Hold **không có hạn tự hết**: chỉ gỡ bằng một thao tác có lý do. Vì vậy cách đếm thời hạn giữ không còn chặn kỹ thuật; luật sư chỉ còn phải duyệt khi nào được gỡ. |
| G2 | Hold đến từ hai nguồn. `moderator`: moderator đặt, lý do `dispute`, `legal_request`, `abuse_report`, `other` kèm mô tả 1–500. `dispute_case`: Giai đoạn 2 đặt tự động khi mở case và gỡ khi case FINAL. Gỡ hold của moderator phải do **một moderator khác** người đặt, kèm lý do 1–500. Hold của `dispute_case` chỉ gỡ được qua sự kiện của case. |
| G3 | Hold chỉ moderator thấy. Các bên **không** được báo, vì `legal_request` có thể cần giữ kín. Hold không vào hash chain (proof công khai sẽ lộ việc có hold). Bảng chỉ cho ghi thêm; cột `released_*` chỉ được ghi một lần (trigger). |
| G4 | **Hold có hiệu lực khi `PlaceHold` giữ được khoá `FOR UPDATE` trên dòng hợp đồng** (trước khi commit). Vòng purge xoá **một file mỗi transaction**: khoá file (`FOR UPDATE SKIP LOCKED`), rồi khoá hợp đồng (`FOR SHARE SKIP LOCKED`), rồi kiểm hold bằng một câu lệnh mới, rồi mới xoá object và commit. Hệ quả: (1) hold đang được đặt thì vòng bỏ qua hợp đồng (không lấy được khoá chia sẻ); (2) hold đã commit thì câu kiểm thấy nó; (3) hold đặt đúng lúc một transaction purge đang xoá thì chờ đúng transaction đó, nên **tối đa một file** (file đã được chọn và đang xoá trước khi hold tồn tại) có thể mất; mọi file khác của hợp đồng được giữ. Xoá object MinIO không hoàn tác được, nên không có cách nào cứu file đang xoá dở; ADR ghi nhận giới hạn này. Test: `TestHold_PlacedDuringPurgeRound_OnlyInFlightFileLost`, `TestHold_BeingPlaced_RoundSkipsContract`. |
| G5 | Có G1–G4 thì bỏ lệnh chặn `RETENTION_DRY_RUN=false` ở production. Mặc định vẫn là `true`. Bật purge thật là quyết định vận hành riêng của owner. |
| G6 | **Ghi nhận thanh toán hai phía, cho mọi mẫu kể cả `contract-v1`.** Bảng chỉ-ghi-thêm `job.milestone_payments`. Client **khai đã trả** (`declared`: cách trả `bank_transfer`/`cash`/`other`, mã giao dịch 1–64, ngày trả, ghi chú 0–500, số tiền chụp từ milestone). Freelancer **xác nhận** (`confirmed`) hoặc **phản đối** (`contested`, lý do 1–500). Freelancer cũng tự ghi "đã nhận" được khi client chưa khai (`confirmed` không có `declaration_id`), **có căn cứ** (sửa 24/11/2026 sau review của owner): route riêng `…/payments/receipt`, bắt buộc cách trả, mã giao dịch hoặc số biên nhận, ngày trả (số tiền chụp từ milestone), CHECK ở DB (migration `0027`); web bắt tick "Tôi đã nhận đủ tiền". Đang có lần khai chờ trả lời thì 409 `DECLARATION_OPEN`: freelancer phải trả lời lần khai đó. `confirm` luôn cần `declaration_id`. |
| G7 | Mỗi lần khai = trả **đủ** milestone; trả từng phần thì để thoả thuận ở Giai đoạn 2. Mỗi lần khai có tối đa một phản hồi (`UNIQUE(declaration_id)`). Khai lại chỉ được khi lần trước bị phản đối. Tối đa 3 lần khai mỗi milestone (trigger). Milestone đã `confirmed` thì không ghi thêm. Ghi được khi hợp đồng `signed`, `completed` hoặc `terminated`; trả trước khi nghiệm thu được phép. |
| G6a | **Chuyển trạng thái thanh toán của một milestone** (chỉ freelancer, bên nhường quyền, tạo được `confirmed`; client và moderator không bao giờ):<br>`unpaid` → (client khai) → `declared`<br>`declared` → (freelancer xác nhận lần khai) → `confirmed`<br>`declared` → (freelancer phản đối, có lý do) → `contested` → (client khai lại, tối đa 3 lần) → `declared`<br>`unpaid` hoặc `contested` → (freelancer tự ghi đã nhận, có căn cứ) → `confirmed`<br>`declared` → (freelancer tự ghi đã nhận) → **từ chối** 409 `DECLARATION_OPEN`<br>`confirmed` → mọi thao tác → 409 `PAYMENT_CLOSED`.<br>Quyền: `transferred`/`licensed` **chỉ khi** milestone `accepted`/`auto_accepted` **và** `confirmed`; tự ghi đã nhận trên milestone chưa nghiệm thu thì quyền vẫn của freelancer. Test: `TestPayment_ReceiptWithoutDeclaration_EvidenceRequired_Confirmed`, `TestPayment_ReceiptOnUnacceptedMilestone_RightsStayWithFreelancer`, `TestPayment_ReceiptWhileDeclarationOpen_DeclarationOpen`, `TestPayment_ClientOrModeratorCannotReachConfirmed`, `TestPaymentMigration_ReceiptWithoutEvidence_Refused`, E2E 27i. |
| G8 | **Không tự xác nhận khi freelancer im lặng.** Ngầm định đó làm chuyển quyền, cần luật sư; Giai đoạn 1 không xây. |
| G9 | **Trạng thái quyền theo milestone** (tính, không lưu): `with_freelancer`, `transferred` (khi `rights_kind = assignment`) hoặc `licensed` (khi là giấy phép). Chỉ khác `with_freelancer` khi milestone `accepted`/`auto_accepted` **và** thanh toán `confirmed`. |
| G10 | Thanh toán là nguồn mới `milestone_payment` của hash chain hợp đồng. Mã giao dịch và ghi chú nằm trong payload riêng; proof công khai chỉ có kind, thời điểm, hash (như ADR-041). Ba sự kiện mới `job.payment_declared`, `job.payment_confirmed`, `job.payment_contested`, payload chỉ có id và số milestone, `schema_version` 2. Binding ở notification-service phải có trước (nguyên tắc 30). |
| G11 | **Mẫu `contract-v2`, xây sẵn, không bật.** Mỗi milestone có `acceptance_criteria`: 1–10 dòng, mỗi dòng 1–300 ký tự, khoá cùng trigger D10. Yêu cầu sửa phải chỉ tiêu chí chưa đạt (`criteria_refs`, số thứ tự 1..n, ít nhất một). Có `payment_due_at` và nhắc hạn thanh toán. Hợp đồng mới vẫn tạo bằng `contract-v1` cho tới khi luật sư duyệt văn bản v2; bật v2 là một commit đổi hằng `newContractTemplate`, kèm ADR này chuyển sang Accepted. |
| G12 | **Hạn thanh toán (owner chốt 24/11):** 7 ngày lịch kể từ khi milestone được nghiệm thu, chỉ cho hợp đồng mới dùng `contract-v2`. Cách đếm giống D23: `payment_due_at = 00:00 giờ VN của (ngày nghiệm thu + 7 + 1)`, lưu UTC, quá hạn khi `now ≥ payment_due_at`. Dùng một hàm `paymentDueAt` cho view, nhắc hạn và Giai đoạn 2. |
| G13 | Nhắc thanh toán (chỉ `contract-v2`): `payment_due_soon` cho client 24h trước hạn; `payment_overdue` cho hai bên lúc quá hạn và 7 ngày sau đó, đúng 2 lần (giống D24). Đã `confirmed` thì không nhắc. |
| G14 | `contract-v1` không có tiêu chí và hạn thanh toán, và không đổi văn bản. Hợp đồng v1 vẫn ghi nhận thanh toán (G6) và vẫn có trạng thái quyền (G9). |
| G15 | **Ảnh chuyển khoản thay cho mã (owner 25/11).** Một lần ghi có căn cứ (client khai, hoặc freelancer tự ghi đã nhận) kèm mã giao dịch, ảnh chuyển khoản, hoặc cả hai; ít nhất một. Ảnh là file `payment_proof` của chính người ghi, cho đúng milestone, tải như file bàn giao (quét ClamAV, kiểm loại thật, kiểm duyệt ảnh), chỉ PNG/JPG/WebP ≤ 5 MB. Một ảnh chỉ làm căn cứ cho một lần ghi. Bên kia chỉ xem được ảnh khi nó đã nằm trong một lần ghi và đã qua kiểm duyệt. Chain `milestone_payment` thêm `proof_id` và `proof_sha256` khi có ảnh; bản ghi không có ảnh giữ payload cũ. |
| G16 | **Thông tin nhận tiền của freelancer (owner 25/11).** Theo từng hợp đồng, không theo tài khoản: ngân hàng (BIN VietQR) + số tài khoản + chủ tài khoản, ảnh QR ngân hàng tự tải (`payee_qr`), hoặc cả hai. Chỉ freelancer ghi, khi hợp đồng còn ghi nhận thanh toán; mỗi lần lưu là một dòng mới trong `job.contract_payees` (chỉ-ghi-thêm), client thấy dòng mới nhất kèm thời gian. Client thấy ở từng milestone: mã VietQR do `img.vietqr.io` vẽ với số tiền milestone và nội dung `Prova <8 ký tự đầu id hợp đồng> M<seq>` (giống checkout escrow; dịch vụ đó thấy số tài khoản và số tiền), ảnh QR của freelancer, và số tài khoản để chép. Prova vẫn không nhận, giữ hay chuyển tiền: đây chỉ là lời khai của freelancer. |

### Đã chốt cho Giai đoạn 2 (owner 24/11), chưa code

| # | Quyết định |
|---|---|
| G2-1 | Chặn bên còn nợ **tạo hay ký hợp đồng mới chỉ khi có phán quyết FINAL** xác định nghĩa vụ thanh toán chưa được thực hiện. Case đang mở không chặn gì. Gỡ chặn khi thanh toán của milestone đó `confirmed`. |
| G2-2 | Client bị phán `payment_unpaid` (FINAL) mất quyền **tải trên Prova** file bàn giao của milestone đó, tức sửa ADR-041 D5 cho riêng trường hợp này. Không thu hồi được bản sao đã tải trước đó; UI và văn bản phán quyết phải nói rõ. Gỡ khi `confirmed`. |
| G2-3 | Phán quyết theo từng milestone: `deliverable_accepted`, `deliverable_rejected`, `payment_confirmed`, `payment_unpaid`, `settled`. Không chia nhỏ trong một milestone, trừ khi hai bên tự thoả thuận (`settled`). |
| G2-4 | Nghĩa vụ chứng minh đi theo trạng thái đã ghi. Ví dụ: client đã tải bàn giao (`access_log` `download_delivery`) mà không yêu cầu sửa trong hạn thì client phải chứng minh. Bảng đầy đủ do ADR Giai đoạn 2 viết. |

## Hệ quả

- **Migration job-service:** `0025_retention_holds`, `0026_milestone_payments`, `0027_receipt_evidence` (G6 sửa 24/11), `0028_contract_v2` (Phase 3). Không chạm schema của service khác ở Giai đoạn 1.
- **notification-service:** ba binding mới (Phase 2); deploy trước job-service. Hai loại nhắc `payment_due_soon`/`payment_overdue` (Phase 3) đi qua key nhắc có sẵn nên không cần binding mới.
- **Gateway không đổi:** route mới nằm dưới `/contracts/*` và `/moderation/jobs/*`, hai prefix đã proxy tới job-service.
- **Không thêm dependency.**
- **Dữ liệu cá nhân:** mã giao dịch và ghi chú nằm trong bảng chỉ-ghi-thêm và payload hash chain, nên chưa xoá được theo yêu cầu (cùng nhóm với ADR-018/020/041; NĐ 13/2023).
- **Chat** (notification-service) không có retention và không cho sửa hay xoá tin nhắn (kiểm 24/11), nên G1 chưa cần hold cho chat. Khi chat có retention thì phải tôn trọng `job.retention_holds`.
- **Change Request** (Phần D, ADR-019/020) chưa có, nên yêu cầu ngoài tiêu chí hôm nay chỉ dẫn tới Terminate hoặc hợp đồng mới.
- **Cần luật sư:** văn bản `contract-v2` (tiêu chí, hạn thanh toán, chuyển quyền theo ghi nhận thanh toán, giá trị phán quyết Prova), cách đếm 7 ngày, điều kiện gỡ hold.
- Không được quảng bá Giai đoạn 1–2 là "bảo vệ thanh toán": chỉ Giai đoạn 3 bảo đảm được tiền.

## Kiểm chứng

Mỗi phase của plan ghi kết quả vào đây.

**Phase 1 — Legal hold (G1–G5), 24/11/2026, nhánh `feature/job-dispute`.** Bản đầu (`4d588f01`) khoá các file của hợp đồng khi đặt hold, nhưng vòng purge khoá tới 100 file trong một transaction, nên một hold đặt giữa vòng có thể mất mọi file của hợp đồng đã bị chọn. Sửa (cùng Phase 1): purge từng file một và khoá chia sẻ dòng hợp đồng (G4). Test mới treo tới timeout trên code cũ (RED), xanh trên code mới.

- **Go job-service:** `scripts/go-test.sh job-service ./... -p 1 -cover` xanh (usecase 87.2%, config 91.4%); `-race` xanh trên `Hold|Retention|Delivery` (ảnh `golang:1.26` có cgo); `go vet` sạch. Test mới: `TestHoldMigration_*` (2), `TestHold_*` (7, gồm hold đặt trong lúc vòng purge đang khoá một file), `TestHandler_HoldRoutes_*`, `TestLoad_Retention_DefaultsDryRun_ProductionAllowsRealPurge`.
- **E2E `e2e_job.py` trên `p3e2e`:** 156/156 (mục mới 27a–27c: bên của hợp đồng không đặt được hold; moderator đặt; vòng retention thật lúc khởi động giữ ảnh đã nộp của hợp đồng đã đóng một năm; người đặt tự gỡ 403 `SAME_MODERATOR`; moderator khác gỡ; vòng sau purge, 410 `FILE_EXPIRED`). Migration `0025` chạy trên volume E2E có sẵn dữ liệu.
- **Hạn chế đã biết:** 27a chờ API sẵn sàng + 15 giây vì vòng retention chỉ ghi log khi có purge; bằng chứng chính cho việc "giữ" là test Go.
- **Owner duyệt:** Checkpoint 1 chấp nhận về chức năng (24/11/2026), chưa duyệt merge; Draft PR #124. Staging giữ `RETENTION_DRY_RUN=true`.

**Phase 2 — Ghi nhận thanh toán (G6–G10, G14), 24/11/2026, cùng nhánh, commit riêng, chưa push:**

- **Go job-service:** `scripts/go-test.sh job-service ./... -p 1 -cover` xanh (usecase 87.4%); `-race` xanh trên `Payment|Delivery`; `go vet` sạch. Test mới: `TestPaymentMigration_*` (4), `TestChain_MilestonePayment_AnchoredOnce`, `TestPayment_*` (8, gồm xác nhận và phản đối đồng thời), `TestRightsStatus_Table`, `TestValidatePayment`, `TestApplyPayments_StateAndRights`, `TestHandler_PaymentRoutes_*`. Test usecase chạy lần đầu sau khi đã có code; thay RED bằng kiểm tra đột biến (bỏ kiểm "lần khai đang chờ" → `TestPayment_ContestThenRedeclare` đỏ).
- **notification-service:** `WITH_RABBIT=1 scripts/go-test.sh notification-service ./...` xanh (usecase 87.2%), ba binding mới trong danh sách viết tay.
- **Web:** `tsc` sạch, eslint sạch trên file đã sửa (lỗi của `npm run lint` nằm ở thư mục build cũ `.next-perf/`, bị git bỏ qua), Vitest 2158/2158, `next build` qua. Chưa kiểm bằng mắt trên trình duyệt; UAT U89–U92.
- **E2E `e2e_job.py` trên `p3e2e`:** 161/161 (27d–27h: freelancer không khai được, ngày mai 400, khai, phản đối, khai lại, khai thứ ba khi đang chờ 409, xác nhận → quyền chuyển (hoặc giấy phép theo `rights_kind`), xác nhận lại 409, người ngoài 404, outbox không có mã giao dịch, 4 mục `milestone_payment` ANCHORED, VERIFIED, DELETE/UPDATE bị trigger chặn).
- **Sửa sau review Checkpoint 2 (24/11/2026):** tự ghi đã nhận tiền cần căn cứ (route `receipt`, migration `0027`, G6a). Kiểm tra mới bắt được một lỗi của chính bản sửa: CHECK đầu tiên của `0027` để lọt bản xác nhận mang một phần trường căn cứ; đã siết thành "đủ cả bốn hoặc không có trường nào". Go job-service xanh (usecase 87.4%), `-race` xanh; web Vitest + tsc xanh.
- **Push:** các commit Phase 2 đã push vào `feature/job-dispute` (Draft PR #124, không merge), Phase 1 và Phase 2 là các commit riêng.
- **E2E `e2e_job.py`:** 162/162 (thêm 27i: tự ghi đã nhận không có mã 400, client 403, `confirm` thiếu `declaration_id` 400; có căn cứ thì `confirmed` nhưng quyền vẫn của freelancer vì milestone chưa nghiệm thu).
- **UAT U89–U92 trên trình duyệt (24/11/2026):** `services/asset-service/test/e2e/uat_web_payments.cjs` (Chromium thật, tài khoản thật, web `next dev` trỏ gateway p3e2e) 21/21, chạy hai lần liên tiếp đều đạt; kèm ảnh 390 px (không cuộn ngang) và dark mode. UAT tìm ra một lỗi thật: lịch sử không hiện mã giao dịch của lần freelancer tự ghi đã nhận; đã sửa kèm test. Đây là UAT tự động, owner vẫn nên tự bấm thử trước khi duyệt merge.
- **Owner duyệt:** chưa (Checkpoint 2).

**Phase 3 — `contract-v2` xây sẵn, tắt (G11–G13), 25/11/2026, cùng nhánh, commit riêng, chưa push:**

- **Tắt:** `newContractTemplate = contractTemplateV1`; hợp đồng mới vẫn là v1 (`TestCreate_DefaultTemplate_StillV1`, E2E 27j). Văn bản `templates/contract-v2.txt` mang dòng "BẢN NHÁP — CHỜ LUẬT SƯ DUYỆT"; hash của `contract-v1` không đổi (`TestRenderContract_V1Golden_HashPinned`).
- **Go job-service:** `scripts/go-test.sh job-service ./... -p 1 -cover` xanh (usecase 87.6%); `-race` xanh trên `usecase`, `repository`, `handler`; `go vet` sạch. Test mới: `TestPaymentDueAt_Table`, `TestValidateContract_V2_CriteriaRequired`, `TestContractV2_*` (render, tiêu chí khi ký, v1 từ chối tiêu chí), `TestContractV2Migration_*` (tiêu chí khoá sau khi ký, CHECK, down từ chối), `TestChain_DeliveryReviewWithoutRefs_HashUnchanged`, `TestRequestRevision_V1_RefsGiven_400`, `TestRequestRevision_V2_*`, `TestValidateCriteriaRefs`, `TestMilestoneStates_V2_PaymentDueAndOverdue`, `TestDueReminders_Payment*`, `TestDueReminders_EndedContract_OnlyPayment`, `TestPaymentReminder_*` (4 vòng chạy đồng thời gửi mỗi nhắc một lần; đã xác nhận thì không nhắc; v1 không bao giờ nhắc).
- **Web:** text cho `payment_due_soon`/`payment_overdue` (thông báo + dòng nhắc); Vitest 2161/2161, `tsc` sạch, eslint sạch trên file đã sửa. Chưa có trình soạn tiêu chí và bộ chọn tiêu chí khi yêu cầu sửa: chỉ cần khi bật v2.
- **E2E `e2e_job.py` trên `p3e2e`:** 165/165 (27j–27l: hợp đồng mới là v1 và từ chối tiêu chí; chuyển một bản nháp sang v2 bằng SQL thì bắt buộc tiêu chí; yêu cầu sửa thiếu hoặc sai `criteria_refs` 400 và không ghi gì, `[2]` lưu `{2}`; nghiệm thu → `payment_due_at` = 00:00 VN ngày nghiệm thu + 8, chưa quá hạn, quyền vẫn của freelancer, chưa có nhắc). Thời điểm gửi nhắc chỉ kiểm bằng test Go vì E2E không có đồng hồ giả. Migration `0028` chạy trên volume E2E có sẵn dữ liệu.
- **Owner duyệt:** chưa (Checkpoint 3). Bật v2 chỉ sau khi luật sư duyệt văn bản.

**Phase 4 — Ảnh chuyển khoản và thông tin nhận tiền (G15–G16), 25/11/2026, cùng nhánh, commit riêng, chưa push:**

- **Migration `0029`:** hai mục đích file `payment_proof`, `payee_qr` (CHECK `attachments_delivery_target` mở rộng, giữ tên để `0018.down` vẫn chạy); `milestone_payments.proof_id` UNIQUE, CHECK khai báo cũ của 0026 (không tên) thay bằng `milestone_payments_declared` không đòi mã, `milestone_payments_evidence` đòi mã **hoặc** ảnh; bảng `job.contract_payees` chỉ-ghi-thêm. `down` từ chối khi đã có ảnh hay thông tin nhận tiền.
- **API:** `POST /contracts/:id/payment-files {filename, size, sha256, kind: proof|payee_qr, milestone_seq}`, `…/payment-files/:fid/complete`, `GET …/payment-files/:fid/content`, `PUT /contracts/:id/payee {bank_bin, account_no, account_name, qr_file_id}`; `proof_file_id` trong body khai/tự ghi; `deliveries.payee` trong view.
- **Go job-service:** test mới `TestPaymentProof_*`, `TestPaymentFile_Submit_RulesAndRoles`, `TestPayee_*`, `TestPaymentProofMigration_DownRefusedWithPayee`, `TestValidatePayment_ProofStandsForReference`, `TestValidatePayee_Table`.
- **Web:** ô "Thông tin nhận tiền" của freelancer (tab Ngân hàng & số tài khoản / Ảnh QR ngân hàng), khung "Chuyển khoản cho freelancer" của client ở từng milestone (tab Mã VietQR / QR của freelancer / Số tài khoản), tab "Nhập mã giao dịch / Gửi ảnh chuyển khoản" khi ghi nhận, ảnh trong lịch sử. Test `PayeePanel.test.tsx`, `PaymentPanel.test.tsx`, `payments.test.ts`.
- **Chưa làm:** mobile; thông báo khi freelancer đổi tài khoản nhận tiền; file chưa dùng không được dọn (giới hạn 20 file mỗi người mỗi hợp đồng); moderator chưa có đường tải ảnh thanh toán.
- **Owner duyệt:** chưa (Checkpoint 4).
