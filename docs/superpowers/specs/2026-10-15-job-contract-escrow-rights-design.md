# Spec: Luồng A — Job bảo mật, hợp đồng, escrow theo milestone, bàn giao, chứng nhận quyền

- **Ngày:** 15/10/2026 · **Nhánh nền:** `feature/job-posting` · **Trạng thái:** P0 đã code (nhánh `feature/luong-a-p0`), chờ owner duyệt checkpoint P0; P1–P4 chưa làm
- **Phân tích nền:** [Luồng A](../../research/Phan_tich_Luong_A_Job_Marketplace.md), [Luồng B](../../research/Phan_tich_Luong_B_Digital_Asset_Marketplace.md), [Kiểm chứng pháp lý tiền ví](../../rules%20and%20regulations/law_Kiểm%20chứng%20pháp%20lý%20thanh%20toán%20bằng%20tiền%20ví%20(ví%20điện%20tử%20và%20tiền%20mã%20hoá)%20tại%20Việt%20Nam.md)
- **Liên quan:** ADR-004 (escrow, mở lại U2), ADR-006 (dispute), ADR-008 (job posting), ADR-007 (ví nhúng, chưa code). Quyết định chốt sẽ ghi vào **một ADR mới** khi bắt đầu code (ADR-010 đã dùng cho đăng nhập Privy, ADR-011 cho thanh toán).
- **Đọc trước khi code:** `services/job-service/HANDOVER.md`, `services/escrow-service/HANDOVER.md`, `services/dispute-service/HANDOVER.md` + `RUNBOOK.md`, `.claude/skills/{go-service,smart-contract,nextjs}`.

---

## 1. Mục tiêu

Client giao việc mà không lộ tài liệu cho người ngoài. Hai bên ký một hợp đồng đúng luật Việt Nam, trong đó ghi rõ ai có quyền gì. Tiền khoá theo từng milestone và chỉ giải ngân khi nghiệm thu. Bàn giao có phiên bản và hash. Hợp đồng đóng lại thì có một bản ghi quyền kiểm chứng được trên chain, và client có thể nhận chứng nhận không chuyển nhượng được vào ví.

**Hoàn thành khi** E2E trên stack `p3e2e` chạy hết vòng:
1. Đăng job NDA, freelancer ký NDA.
2. Freelancer ứng tuyển, hai bên ký hợp đồng có 2 milestone.
3. Nạp milestone 1 qua QR sandbox; freelancer tạo task, bàn giao; client yêu cầu sửa; freelancer bàn giao lại; client duyệt.
4. Nạp milestone 2, bàn giao, để hết hạn thì hệ thống tự duyệt.
5. Có bản ghi quyền, Merkle proof khớp; client nhận chứng nhận (Anvil).

Thêm một nhánh: tranh chấp qua M06 rồi hoàn tiền. Đồng thời E2E M05 (80/80) và E2E M06 vẫn xanh.

## 2. Quyết định đã chốt

| # | Quyết định |
|---|---|
| D1 | Một spec gồm P0 bảo mật, P1 hợp đồng, P2 escrow theo milestone + bảng task, P3 bàn giao, P4 chứng nhận. Mỗi phase có checkpoint riêng. |
| D2 | Kiến trúc: job-service giữ job, NDA, hợp đồng, bàn giao và task. escrow-service giữ tiền của từng milestone (loại đơn mới `job_milestone`). Hai bên nối bằng RabbitMQ qua outbox. Không thêm service mới. |
| D3 | Mỗi hợp đồng có 1–5 milestone. Mỗi milestone là **một đơn escrow**. Client **nạp từng milestone trước khi làm**: milestone i chỉ nạp được khi milestone i−1 đã `COMPLETED`. |
| D4 | `review_days` và `max_revisions` ghi trong hợp đồng: mặc định 5 ngày và 2 lần sửa, chọn được trong khoảng 3–14 ngày và 0–3 lần. Giá trị được snapshot vào đơn. |
| D5 | Hiển thị job có `public`, `anonymous`, `nda`. Ký NDA (khớp hash hiện tại) là đọc được ngay. "Chỉ người được mời" và watermark để sau. |
| D6 | Bảng task: freelancer sửa, client chỉ xem. Task không ảnh hưởng tới tiền. Log task đi vào hash chain. |
| D7 | Nghiệm thu, yêu cầu sửa và tranh chấp là **endpoint của escrow**, dùng lại `Confirm`, `Dispute`, `AutoCompleteDue`. job-service chỉ phát `job.delivery_submitted`. |
| D8 | Chứng nhận: contract EIP-5192 trên Fuji, theo cơ chế "ghi trước, nhận sau". `recordHash` được neo bằng Merkle; client có ví thì tự gửi tx `claim` bằng chữ ký EIP-712 của registrar. Void cũng cần chữ ký registrar; anchor key chỉ chuyển tiếp tx. |
| D9 | Chỉ dùng sandbox QR và Fuji, không có tiền thật. Giá tính bằng VND; `amount_avax_wei` là tuỳ chọn cho bản demo. Client nạp milestone bằng cách quét VietQR; rail ví chỉ là demo trên Fuji ([ADR-011](../../decisions/011-payment-vietqr-primary-crypto-demo.md)). |
| D10 | Mỗi job có một freelancer và một hợp đồng đang hiệu lực. |
| D11 | Hợp đồng ký bằng click-wrap và lưu đủ bằng chứng (Luật GDĐT Điều 11). Ký EIP-712 để sau. |
| D12 | Fingerprint chống bán lại để sang **spec Luồng B**. Spec này chỉ phát `job.rights_vested` và giữ lại các file đã nghiệm thu. |
| D13 | **Phụ thuộc mới phải owner duyệt cùng spec:** `github.com/rabbitmq/amqp091-go v1.13.0` vào `go.mod` của job-service. Thư viện này đã có ở escrow-service và dispute-service, nhưng với module job-service thì là mới. Không thêm phụ thuộc nào khác: contract dùng OZ 5.x có sẵn, web dùng wagmi/viem có sẵn, kéo thả bằng HTML5 gốc. |

## 3. Kiến trúc

```
web ─▶ api-gateway ─▶ job-service     (job, NDA, access log, hợp đồng, bàn giao, task, bản ghi quyền, hash chain + anchor)
                  └─▶ escrow-service  (đơn asset như cũ + đơn job_milestone)
job-service ─outbox─▶ RabbitMQ (fdasmart.events) ─▶ escrow-service ─outbox─▶ job-service, dispute-service, user-service
job-service ─anchor.requested / certificate.*─▶ blockchain-service ─▶ Fuji (anchor tx, RightsCertificate)
escrow.disputed ─▶ dispute-service ─dispute.resolved─▶ escrow-service
job.portfolio_eligible ─▶ user-service (mục "job đã xác minh")
```

Nguyên tắc giữ nguyên:
- Không gọi trực tiếp giữa các service.
- Danh tính chỉ lấy từ header do gateway ký (`goauth.InternalAuth`).
- Lỗi được wrap kèm ngữ cảnh.
- Mọi bước nhiều thao tác chạy trong một transaction.
- Có index cho khoá ngoại.
- Migration dùng `golang-migrate`.
- Xoá mềm job.

## 4. P0 — Bảo mật job (job-service, gateway, web)

### 4.1 Dữ liệu (migration `0003_confidential`)
- `job.jobs`:
  - `visibility TEXT NOT NULL DEFAULT 'public' CHECK (visibility IN ('public','anonymous','nda'))`
  - `summary TEXT NOT NULL DEFAULT ''`: tối đa 300 ký tự, bắt buộc khi `nda`.
  - `nda_penalty_vnd BIGINT NULL`: trong khoảng 100.000–2.000.000.000.
  - `nda_extra_terms TEXT NOT NULL DEFAULT ''`: tối đa 2000 ký tự.
  - `nda_template TEXT NULL`: ví dụ `nda-v1`.
  - `nda_hash BYTEA NULL`
- `job.nda_acceptances(job_id, account_id, nda_hash, accepted_at, ip INET, user_agent TEXT)`
  - PK `(job_id, account_id, nda_hash)`.
  - Chỉ INSERT.
- `job.access_log(id, job_id, account_id, attachment_id NULL, action, content_hash BYTEA NULL, at, ip INET)`
  - `action ∈ view_details | download | download_delivery`.
  - Chỉ INSERT; index `(job_id, at DESC)`.

### 4.2 Quy tắc
- **NDA:**
  - Văn bản dựng bằng `text/template` từ mẫu `nda-v1` nhúng trong binary, cộng các trường của job.
  - Văn bản chuẩn hoá: UTF-8, xuống dòng LF, không có khoảng trắng cuối dòng.
  - `nda_hash = SHA-256(văn bản)`.
  - Hash được tính lúc publish. Sau đó **mọi trường NDA đều không sửa được** (400 `fields.nda_*`).
- **`canRead`** (`internal/usecase/job_usecase.go:409`) là cổng duy nhất:
  - `public` và `anonymous`: giữ quy tắc hiện tại.
  - `nda`: người chưa ký chỉ nhận phần công khai (tiêu đề, danh mục, cấp độ, kỹ năng, ngân sách, thời hạn, `summary`).
  - Phần chi tiết chỉ mở cho chủ job, moderator, hoặc người có dòng `nda_acceptances` khớp `nda_hash` hiện tại. Phần chi tiết gồm: mô tả, deliverables, đối tượng, Figma, danh sách và nội dung file.
- **Freelancer đã được thuê** (có hợp đồng `signed|completed` với job) luôn đọc được đầy đủ job và file đính kèm, kể cả khi job đã `closed` vì `hired`. Hiện `canRead` chỉ cho người ngoài đọc job `open`; nếu không thêm quy tắc này thì freelancer mất brief ngay sau khi ký.
- **Che dữ liệu:** `publicJob` che `client_id` với **mọi** người không phải chủ job hay moderator, ở cả 3 mức. Web không dùng `client_id` trong logic, đã kiểm.
- **Proposal** vào job `nda` thì trả 403 `NDA_REQUIRED` nếu chưa ký.
- **Log truy cập:** mỗi lần trả phần chi tiết hoặc trả nội dung file đều ghi `access_log`. Riêng `view_details`, mỗi người mỗi job chỉ ghi tối đa 1 dòng mỗi giờ.

### 4.3 API
| Method + path | Ai | Kết quả |
|---|---|---|
| `GET /jobs/:id/nda` | đã đăng nhập | `{text, nda_hash, template, accepted}` |
| `POST /jobs/:id/nda/accept {nda_hash}` | đã đăng nhập, không phải chủ job | 201; hash lệch → 409 `NDA_CHANGED`; job không phải `nda` → 400 |
| `GET /jobs/:id/access-log?cursor=` | chủ job | trang log (người xem, hành động, file, thời điểm) |
| `POST/PUT /jobs` | client | nhận thêm `visibility, summary, nda_penalty_vnd, nda_extra_terms` |

Gateway: `/jobs/:id/nda*` và `/jobs/:id/access-log` đều `RequireAuth`.

## 5. P1 — Hợp đồng (job-service)

### 5.1 Dữ liệu (migration `0004_contracts`)
- **`job.contracts`:**
  - `id, job_id, proposal_id, client_id, freelancer_id`
  - `status ∈ draft|sent|signed|completed|declined|cancelled`
  - `version INT`, `template TEXT` (`contract-v1`), `doc_text TEXT`, `contract_hash BYTEA`
  - `rights_kind ∈ assignment|exclusive_license|non_exclusive_license`
  - `license_term_months INT NULL` (1–120, bắt buộc với license), `territory TEXT` (≤100, mặc định `Việt Nam`), `field TEXT` (≤200)
  - `portfolio ∈ none|after_days|allowed`, `portfolio_days INT NULL` (1–365)
  - `background JSONB` (≤30 mục `{name, license_or_owner}`, mỗi trường ≤120), `decline_reason`
  - `created_at, updated_at, signed_at, closed_at`
  - Unique `(job_id)` WHERE `status IN ('draft','sent','signed','completed')`.
  - Mặc định `portfolio` là `none` nếu job ở mức `nda`, còn lại là `allowed`.
- **`job.contract_milestones`:**
  - `id, contract_id, seq` (1–5), `title` (≤120)
  - `amount_vnd` (100.000–2.000.000.000), `amount_avax_wei NUMERIC(78,0) NULL`
  - `due_date DATE`, `review_days` (3–14, mặc định 5), `max_revisions` (0–3, mặc định 2)
  - `money_status ∈ unfunded|awaiting_payment|funded|claim_window|disputed|completed|refund_pending|refunded|cancelled` (projection từ escrow), `order_id NULL`
  - Unique `(contract_id, seq)`.
- **`job.contract_parties(contract_id, role, account_id, legal_name, address, updated_at)`:**
  - `legal_name` ≤200, `address` ≤300.
  - PII: đọc được bởi hai bên và moderator. Giữ 3 năm sau khi đóng hợp đồng rồi xoá; con số này lấy theo thời hiệu BLDS Điều 429 và CHƯA XÁC MINH là áp dụng được cho việc lưu trữ.
- **`job.contract_signatures(contract_id, version, contract_hash, account_id, role, signed_at, ip, user_agent)`:** chỉ INSERT.

### 5.2 Luồng và quy tắc
1. Client gọi `POST /jobs/:id/contracts {proposal_id}`. Proposal phải `submitted` và job phải `open`. Hệ thống tạo `draft` có sẵn 1 milestone (giá trị = `price_vnd` của proposal, hạn = hôm nay + `days`).
2. Client sửa bằng `PUT /contracts/:id` khi `draft|sent`. Mỗi lần sửa thì `version+1`, render lại văn bản và tính lại hash; status quay về `draft`.
3. `POST /contracts/:id/send`: chuyển `draft → sent`. Bắt buộc có 1–5 milestone hợp lệ và dữ liệu quyền hợp lệ.
4. Mỗi bên gọi `PUT /contracts/:id/party {legal_name, address[, background]}`. Chỉ freelancer được gửi `background`. Mỗi lần gọi cũng `version+1`, nhưng **không đổi status** (`sent` vẫn là `sent`). Mọi chữ ký của version cũ hết hiệu lực.
5. `POST /contracts/:id/sign {version, contract_hash}`:
   - Trả 409 `CONTRACT_CHANGED` nếu version hoặc hash lệch.
   - Trả 400 `PARTY_INFO_REQUIRED` nếu một trong hai bên chưa có thông tin pháp lý.
   - Status phải là `sent`.
   - Khi có chữ ký của cả hai bên trên **cùng** `(version, hash)`, trong một transaction:
     - `status=signed`, `signed_at`.
     - Job chuyển `closed`, `close_reason='hired'`.
     - Ghi hash chain, enqueue `job.contract_signed`.
6. `POST /contracts/:id/decline {reason}` (freelancer, khi `sent`): chuyển `declined`. Client được tạo hợp đồng khác.
7. `POST /contracts/:id/cancel`:
   - Trước khi ký: client huỷ.
   - Sau khi ký: bất kỳ bên nào, **chỉ khi không có milestone nào ở `awaiting_payment|funded|claim_window|disputed`**. Đơn đang `awaiting_payment` sẽ bị escrow huỷ khi nhận event.
   - Kết quả: `cancelled`, enqueue `job.contract_cancelled`. Có ≥1 milestone `completed` thì tạo bản ghi quyền (§8).
8. Hợp đồng chuyển `completed` khi milestone cuối `completed` (theo projection từ `escrow.completed`).

### 5.3 Nội dung văn bản `contract-v1` (đủ yêu cầu Điều 46/48 Luật SHTT)
- **Các bên:** tên, địa chỉ.
- **Căn cứ:** job, proposal.
- **Phạm vi công việc:** tiêu đề, mô tả, deliverables.
- **Giá và phương thức thanh toán:** từng milestone qua escrow Prova.
- **Quyền:** theo `rights_kind`.
  - Chuyển nhượng quyền tài sản có hiệu lực **theo từng milestone đã thanh toán**.
  - License ghi thời hạn, lãnh thổ, lĩnh vực.
- **Điều khoản cố định:**
  - Tài liệu đầu vào và tài sản thương hiệu luôn thuộc client, chỉ dùng cho job.
  - Thành phần có sẵn theo danh sách chỉ được cấp license, không chuyển nhượng.
  - Freelancer luôn được ghi là tác giả (Điều 19, 45 khoản 2).
  - Portfolio theo lựa chọn.
  - Bảo mật.
  - **Phạt vi phạm và bồi thường thiệt hại** (BLDS Điều 418).
  - Giải quyết tranh chấp qua Prova (M06).
- **Lưu ý:** mẫu `contract-v1` và `nda-v1` phải được luật sư xem trước khi dùng với người dùng thật.

### 5.4 Hash chain và neo (job-service)
- **Mã nguồn:** chép `hashchain.go`, `merkle.go`, `anchor_usecase.go` từ dispute-service. Ghi `ponytail:` rằng đây là bản sao thứ 3 và nên gom vào `packages/` khi có bản thứ 4.
- **Bảng `job.chain_events(subject_type ∈ job|contract, subject_id, seq, kind, payload_hash, prev_hash, event_hash, created_at)`:** chuỗi riêng cho từng subject.
  - Subject `job` gồm: NDA đã publish, `nda_acceptances`, `access_log` (trừ `download_delivery`).
  - Subject `contract` gồm: mỗi version, mỗi chữ ký, đổi status, bàn giao, `access_log` loại `download_delivery`, task, bản ghi quyền, void.
- **Batch:** cứ mỗi `ANCHOR_INTERVAL`, Merkle root được gửi qua `anchor.requested`. Khi có `anchor.confirmed` thì lưu tx. Neo lỗi **không** chặn luồng nào.
- **Proof công khai:** `GET /contracts/:id/proof` trả chuỗi hash, đường Merkle và tx neo; **không** có nội dung. Có script `scripts/verify_contract_proof.py` chỉ dùng stdlib.

### 5.5 API P1
- Client: `POST /jobs/:id/contracts`, `PUT /contracts/:id`, `POST /contracts/:id/send`.
- Mỗi bên: `PUT /contracts/:id/party`, `POST /contracts/:id/sign`, `POST /contracts/:id/cancel`.
- Freelancer: `POST /contracts/:id/decline`.
- Hai bên và moderator: `GET /contracts/:id` (có kèm diff với version trước).
- `GET /me/contracts?role=client|freelancer&status=&cursor=`.
- Công khai: `GET /contracts/:id/proof`.
- Gateway: `/contracts*` đặt `RequireAuth`, riêng `/contracts/:id/proof` công khai. Rate limit giống các route ghi của job.

### 5.6 Event `job.contract_signed`
```json
{"contract_id","job_id","client_id","freelancer_id","contract_hash","version","signed_at",
 "milestones":[{"milestone_id","seq","amount_vnd","amount_avax_wei|null","due_date","review_days","max_revisions"}]}
```

## 6. P2 — Escrow theo milestone (escrow-service) và bảng task (job-service)

### 6.1 escrow-service
- **Migration:**
  - `orders` thêm `kind TEXT NOT NULL DEFAULT 'asset' CHECK (kind IN ('asset','job_milestone'))`, `contract_id, milestone_id, milestone_seq, review_days, max_revisions, revisions_used INT DEFAULT 0`.
  - `asset_id` cho phép NULL.
  - CHECK: hoặc có asset, hoặc có milestone.
  - Partial unique index: mỗi `milestone_id` có tối đa một đơn ở `AWAITING_PAYMENT|FUNDED|CLAIM_WINDOW|DISPUTED|REFUND_PENDING|COMPLETED`.
  - Status thêm `FUNDED`.
- **Projection `job_contracts` / `job_milestones`:** dựng từ `job.contract_signed` và `job.contract_cancelled`. Gồm hai bên, số tiền, hạn, review và revision.
- **Cạnh mới (chỉ áp dụng khi `kind=job_milestone`):**
  - `AWAITING_PAYMENT→FUNDED`, `EXPIRED→FUNDED` (trả muộn, với điều kiện hợp đồng chưa huỷ).
  - `FUNDED→CLAIM_WINDOW`: nhận `job.delivery_submitted`, đặt `ClaimWindowEndsAt = now + review_days`.
  - `CLAIM_WINDOW→FUNDED`: request-revision, xoá `ClaimWindowEndsAt`.
  - `FUNDED→REFUND_PENDING`: cancel-overdue hoặc freelancer tự hoàn.
  - Đơn asset giữ nguyên bảng cạnh cũ. Có test chứng minh đơn asset không đi được cạnh mới.
  - **Milestone đã `REFUNDED`** (cancel-overdue, freelancer tự hoàn, hoặc tranh chấp nghiêng về client) thì không nạp lại được, và các milestone sau cũng không nạp được. Muốn đi tiếp thì phải huỷ hợp đồng (§5.2 bước 7) rồi tạo hợp đồng mới.
  - Đơn `EXPIRED` hoặc `CANCELLED` không chiếm milestone: client được tạo đơn mới cho milestone đó.
- **`fund()`:**
  - `kind=asset`: như cũ.
  - `kind=job_milestone`: chuyển `FUNDED` và phát `escrow.funded`, **không** phát `payment.completed` (consumer của asset-service sẽ hỏng nếu nhận event này mà không có asset).
- **API:**

| Method + path | Ai | Điều kiện |
|---|---|---|
| `POST /orders {kind:"job_milestone", milestone_id, payment_method}` | client của hợp đồng | Hợp đồng `signed`; milestone `seq=1` hoặc milestone trước đã `COMPLETED`; rail ví chỉ khi có `amount_avax_wei`. Số tiền và người nhận lấy từ projection |
| `POST /orders/:id/confirm` *(có sẵn)* | client | `CLAIM_WINDOW` |
| `POST /orders/:id/dispute` *(có sẵn)* | client | `CLAIM_WINDOW`, còn trong hạn |
| `POST /orders/:id/request-revision {reason}` | client | `CLAIM_WINDOW`, `revisions_used < max_revisions`; reason ≤1000 ký tự |
| `POST /orders/:id/cancel-overdue` | client | `FUNDED`, đã quá `due_date` |
| `POST /orders/:id/refund` | freelancer | `FUNDED` |

- **Phí:** thêm dòng policy `job` vào seed (phí, holdback). Không hardcode. `GET /orders/:id` trả về `platform_fee`, `seller_net`, và web hiện hai số này trước khi nạp.
- **Event:**
  - Payload `escrow.*` thêm `kind, contract_id, milestone_id`.
  - Event mới `escrow.funded`, `escrow.revision_requested {order_id, milestone_id, reason, revisions_used}`.
  - `escrow.completed` và `escrow.refunded` giữ nguyên, có thêm các trường mới.
  - **Phải kiểm consumer:**
    - user-service đang nghe `escrow.completed` để mở quyền review: phải bỏ qua đơn `kind=job_milestone` cho tới khi có review theo job.
    - dispute-service: projection đơn phải nhận được `asset_id` NULL.
- **Nhận event từ job:**
  - `job.delivery_submitted`: chuyển `FUNDED→CLAIM_WINDOW`.
  - `job.contract_cancelled`: huỷ đơn `AWAITING_PAYMENT` của hợp đồng đó và chặn tạo đơn mới. Tiền về sau khi đã huỷ thì đi luồng refund P6 sẵn có.

### 6.2 dispute-service (M06, sửa hẹp)
- `Case.AssetID` cho phép NULL (migration). Thêm `contract_id`, `milestone_id` lấy từ `escrow.disputed`.
- Staff xem hợp đồng, bàn giao và log task bằng quyền moderator của job-service.
- `dispute.resolved` / `dispute.withdrawn` giữ nguyên.
- Luồng vi phạm của asset không đổi.

### 6.3 Bảng task (job-service, migration `0005_tasks`)
- **`job.milestone_tasks(id, contract_id, milestone_id, title, status ∈ todo|doing|done, position INT, created_at, updated_at, deleted_at)`:** title ≤120 ký tự, tối đa 50 task chưa xoá mỗi milestone.
- **`job.task_events(task_id, action ∈ create|rename|move|delete, from_status, to_status, at)`:** chỉ INSERT, đi vào hash chain của hợp đồng.
- **API:**
  - `GET /contracts/:id/tasks`: hai bên và moderator.
  - `POST /contracts/:id/milestones/:mid/tasks {title}`, `PATCH /tasks/:id {title?, status?, position?}`, `DELETE /tasks/:id`: chỉ freelancer. Hợp đồng phải `signed` và milestone chưa `completed|refunded|cancelled`.

### 6.4 job-service nhận event escrow
Các event `escrow.*` có `kind=job_milestone` cập nhật `money_status` và `order_id` của milestone. Riêng đơn `EXPIRED` hoặc `CANCELLED` đưa milestone về `unfunded`. Consumer idempotent bằng `processed_events`; event cũ hơn trạng thái hiện tại thì bỏ qua.

## 7. P3 — Bàn giao (job-service)

- **Migration `0006_deliveries`:**
  - `job.deliveries(id, contract_id, milestone_id, version INT, note TEXT ≤2000, manifest_hash BYTEA NULL, status ∈ draft|submitted|revision_requested|accepted|superseded, revision_reason, created_at, submitted_at)`, unique `(milestone_id, version)`.
  - `job.attachments` thêm `delivery_id UUID NULL REFERENCES job.deliveries(id)`.
- **Luồng (freelancer):**
  1. `POST /contracts/:id/milestones/:mid/deliveries` tạo bản nháp, `version` = bản trước + 1. Chỉ khi `money_status=funded`.
  2. Tải file bằng các endpoint attachment có sẵn, gắn với `delivery_id`. Dùng lại khai báo, PUT presigned, `complete`, quét và mã hoá.
  3. `POST /deliveries/:id/submit`. Mọi file phải `clean`, nếu không trả 409 `ATTACHMENTS_PENDING` như khi publish job.
     - `manifest_hash = SHA-256(sha256 của các file, sắp xếp + "\n" + note)`.
     - Bản trước chuyển `superseded`. Ghi hash chain, enqueue `job.delivery_submitted {contract_id, milestone_id, order_id, delivery_id, version, manifest_hash}`.
- **Kết quả nghiệm thu:**
  - `escrow.revision_requested`: delivery chuyển `revision_requested` kèm lý do.
  - `escrow.completed`: delivery `submitted` mới nhất chuyển `accepted`, milestone `completed`.
- **Quyền đọc:** file bàn giao chỉ hai bên và moderator đọc được (không theo `canRead` của job). Mỗi lần tải ghi `access_log` với action `download_delivery`.
- **API đọc:** `GET /contracts/:id/milestones/:mid/deliveries`: các phiên bản, file, hash, trạng thái.

## 8. P4 — Bản ghi quyền và chứng nhận

### 8.1 Bản ghi quyền (job-service)
- **Khi nào tạo:** hợp đồng `completed`, hoặc `cancelled` mà có ≥1 milestone `completed`. Tạo `job.rights_records`:
  - `id, contract_id, record_json, salt BYTEA(32), record_hash BYTEA`
  - `status ∈ recorded|claimable|claimed|voided`
  - `token_id NULL, claim_tx NULL, void_reason, created_at`
- **Nội dung `record_json`** (chuẩn hoá, khoá sắp xếp):
  - `contract_hash`, `rights_kind`, phạm vi (thời hạn/lãnh thổ/lĩnh vực)
  - `milestones[{seq, manifest_hash, completed_at}]` của các milestone đã hoàn tất
  - `author_ref` / `owner_ref` dưới dạng ID tài khoản (không có tên)
  - `issued_at`
- **Hash:** `record_hash = SHA-256(salt ‖ record_json)`. `record_hash` vào hash chain và được neo (= **ghi trước**).
- **Event:**
  - Enqueue `job.rights_vested {record_id, record_hash, contract_id, rights_kind, owner_id, author_id, milestones}`, để spec Luồng B consume khi làm fingerprint.
  - Enqueue `job.portfolio_eligible` theo chính sách portfolio:
    - `allowed`: ngay.
    - `after_days`: worker định kỳ quét.
    - `none`: không bao giờ.

### 8.2 Contract `contracts/contracts/RightsCertificate.sol`
- Solidity ^0.8.24, OZ 5.x: `ERC721`, `AccessControl`, `EIP712`. Thứ tự khai báo theo SKILL smart-contract.
- **Lưu trữ:** `struct Cert { bytes32 recordHash; uint8 rightsKind; uint64 issuedAt; bool voided; }`, `tokenId = uint256(recordHash)`.
- **`claim(bytes32 recordHash, uint8 rightsKind, uint256 deadline, bytes sig)`:**
  - Kiểm `block.timestamp ≤ deadline`, chưa mint.
  - Signer của `Claim(recordHash, to=msg.sender, rightsKind, deadline)` phải có `REGISTRAR_ROLE`.
  - Mint, emit `Locked(tokenId)` và `CertificateClaimed`.
- **`voidCertificate(uint256 tokenId, bytes32 reasonHash, uint256 deadline, bytes sig)`:** signer phải có `REGISTRAR_ROLE`, ai gửi tx cũng được. Đặt `voided=true` và emit `CertificateVoided`.
- **Không chuyển nhượng:** `locked()` luôn `true`; `_update` revert khi `from != 0`; `supportsInterface` gồm `0xb45a3c0e`. Không có burn.
- **`tokenURI`:** `baseURI + tokenId (hex)`, với `baseURI` truyền qua constructor.
- **Custom error:** `AlreadyClaimed`, `Expired`, `InvalidSignature`, `Soulbound`, `NotFound`, `AlreadyVoided`.
- **Kiểm thử:** Hardhat phủ 100% nhánh (happy path, revert, event, state, interface). Chạy Slither với `--exclude-informational`. Deploy Fuji bằng script, không hardcode địa chỉ.

### 8.3 blockchain-service
- **Binding:** thêm ABI và binding `RightsCertificate`. Registrar ký thêm typed data `Claim`/`Void` theo domain `RightsCertificate/1`.
- **Luồng claim** (cùng mẫu `registry.*` của M03):
  1. `certificate.attestation_requested {record_id, record_hash, to, rights_kind}` → ký → `certificate.attestation_issued {record_id, sig, deadline}`.
  2. `certificate.tx_submitted {record_id, tx_hash}` → đợi receipt (≤30 phút), kiểm `to == certificate` và log `CertificateClaimed(tokenId, to)` → `certificate.confirmed` (ok, hoặc lý do lỗi).
- **Luồng void:**
  1. `certificate.void_requested {record_id, token_id?}`.
  2. Đã mint: ký `Void`, anchor key gửi tx, kiểm receipt, rồi `certificate.voided`.
  3. Chưa mint: trả `certificate.voided` luôn, không có tx.
- **Biến môi trường:** `RIGHTS_CERTIFICATE_ADDRESS`. Để trống thì tắt luồng chứng nhận; trang kiểm chứng vẫn chạy bằng Merkle proof.

### 8.4 API P4 (job-service)
| Method + path | Ai | Kết quả |
|---|---|---|
| `GET /certificates/:record_id` | công khai | loại quyền, ngày, các hash, tx neo, tx mint, trạng thái; job `nda` chỉ hiện "Job bảo mật" |
| `GET /contracts/:id/certificate/claim-params` | client, ví đã liên kết (lấy từ claims của gateway) | 202 khi đang ký; 200 trả `{record_hash, rights_kind, deadline, sig, contract_address}`; 409 nếu đã `voided`/`claimed` |
| `POST /contracts/:id/certificate/claim-tx {tx_hash}` | client | 202, chờ `certificate.confirmed` |
| `POST /moderation/contracts/:id/void {reason}` | moderator/admin | 202; ghi hash chain |

Gateway: `/certificates/:id` công khai; route claim và moderation đặt `RequireAuth`.

### 8.5 user-service
Consume `job.portfolio_eligible`, tạo `PortfolioItem{kind:'job', metadata:{contract_id, record_id}}`. Freelancer ẩn được mục này. Cập nhật `token_id`/`tx_hash` khi nhận `certificate.confirmed`.

## 9. Web (apps/web)

Theo pattern sẵn có: `lib/jobs.ts` (kiểu + hook React Query), `MoneyInput`, `lib/nav` (giữ màn khi reload), `LoadingOverlay`, chuỗi song ngữ dạng `t`.

| Màn | Thay đổi |
|---|---|
| Wizard đăng job, bước 1 | Chọn hiển thị. Chọn NDA thì nhập tóm tắt, mức phạt, phạm vi mật, có xem trước văn bản NDA |
| Chi tiết job (freelancer) | Thẻ "Ký NDA để xem chi tiết": modal hiện văn bản, ô tick để trống sẵn, ký xong thì tải lại phần chi tiết |
| Quản lý job (client) | Tab "Ai đã xem / tải" |
| Danh sách ứng viên | Nút **Thuê**, mở trình soạn hợp đồng: milestone 1–5 dùng `MoneyInput`, ngày nghiệm thu, số lần sửa, thẻ chọn quyền có giải thích dễ hiểu, portfolio, thông tin pháp lý. Job ẩn danh có cảnh báo "hai bên sẽ thấy tên và địa chỉ của nhau" |
| Xem hợp đồng (freelancer) | Diff so với version trước, nhập thông tin pháp lý và thành phần có sẵn, Ký / Từ chối |
| Không gian hợp đồng | Timeline milestone. Mỗi milestone có: trạng thái escrow, nút Nạp (QR/Fuji) kèm phí và số tiền thực nhận; **bảng task** 3 cột (kéo thả HTML5 + nút ←/→, client chỉ xem, làm mới mỗi 15 giây, có %); phiên bản bàn giao kèm hash; Duyệt / Yêu cầu sửa (x/N) / Tranh chấp (client); Nộp bàn giao / Hoàn tiền (freelancer) |
| `/certificates/:id` | Trang kiểm chứng. Ô kéo file vào: tính SHA-256 trong trình duyệt bằng `sha256Hex`, so với manifest, không tải file lên. Client có ví thì có nút "Nhận chứng nhận vào ví" (wagmi `writeContract`) |

**Câu chữ bắt buộc:**
- "Escrow nằm trong ví của nền tảng, chưa phải smart contract."
- "AVAX trên Fuji là tiền thử, không có giá trị."
- "Chứng nhận không phải bản quyền; quyền nằm trong hợp đồng #hash."
- "NDA giúp răn đe và truy vết, không chặn tuyệt đối việc rò rỉ."

## 10. Lỗi, bảo mật, dữ liệu cá nhân

- **Event:**
  - Mọi event đi qua outbox, publish trong cùng transaction với thay đổi dữ liệu.
  - Consumer idempotent.
  - Cạnh không hợp lệ trả 409 và không ghi gì.
- **Chống lệch dữ liệu:** hash, version hay NDA lệch thì trả 409, client phải tải lại. Chữ ký luôn gắn với `(version, hash)`.
- **Fail-closed:** file chưa `clean` thì không submit. Quét lỗi thì trả 503 `SCAN_UNAVAILABLE` như hiện tại.
- **Neo và chứng nhận lỗi** không chặn tiền hay hợp đồng. Attestation chưa ký xong thì trả 202 để client hỏi lại.
- **Phân quyền:**
  - Hợp đồng, bàn giao, task và đơn chỉ hai bên cộng moderator đọc được.
  - Không route mới nào trả thẳng entity cho người ngoài. Phải đi qua view che dữ liệu, như nguyên tắc 4 trong HANDOVER của job.
- **Không log** tên, địa chỉ, nội dung NDA hay hợp đồng.
- **On-chain chỉ có hash có salt.** PII nằm off-chain và xoá được theo §5.1.
- **Rate limit:**
  - Ghi hợp đồng và bàn giao dùng limiter có sẵn của job-service.
  - `POST /jobs/:id/nda/accept`: 10 lần/phút mỗi tài khoản.

## 11. Kiểm thử

| Tầng | Bắt buộc |
|---|---|
| Go unit (usecase) | Độ phủ ≥ 80%. Đặt tên `TestUsecase_Scenario_Expected`. Chạy trong docker `golang:1.26-alpine` với `GOTOOLCHAIN=local` |
| job-service | Ma trận `canRead`: 3 mức hiển thị × (khách / đã đăng nhập / đã ký NDA / NDA cũ / chủ job / moderator). NDA bị khoá sau publish. Proposal NDA trả 403. Sửa hợp đồng thì chữ ký cũ mất hiệu lực. Thiếu thông tin pháp lý thì không ký được. Unique 1 hợp đồng mỗi job. Huỷ khi milestone còn mở thì 409. Không submit được khi chưa `funded` hoặc file chưa `clean`. Task chỉ freelancer sửa; giới hạn 50 task. Portfolio `after_days`. `manifest_hash` và `record_hash` ổn định |
| escrow-service | Test dạng bảng cho cạnh mới; đơn asset không đi được cạnh job; nạp tuần tự; giới hạn số lần sửa; cancel-overdue; refund; không phát `payment.completed` cho đơn job; giữ nguyên projection khi event lặp. **Regression: E2E M05 80/80** |
| dispute-service | Case có `asset_id` NULL; **regression E2E M06** |
| Integration | Postgres dùng xong bỏ cho từng service (không dùng DB dev) |
| Contract | Hardhat 100%: claim (hợp lệ, hai lần, sai người ký, quá hạn, `to≠sender`), soulbound (`transferFrom` revert), void (hợp lệ, sai người ký, void hai lần), interface ID, `tokenURI`. Slither sạch |
| blockchain-service | Typed data `Claim`/`Void` khớp contract (vector cố định); kiểm receipt `CertificateClaimed` |
| Web | Vitest + Testing Library cho từng màn trong §9; kiểm câu chữ bắt buộc |
| E2E | `services/job-service/test/e2e/e2e_contract.py` (stdlib) trên `p3e2e` với Anvil: đúng kịch bản §1 cộng nhánh tranh chấp |

## 12. Phase và checkpoint

| Phase | Gồm | Checkpoint (owner duyệt) |
|---|---|---|
| P0 | §4: migration, `canRead`, NDA, access log, gateway, web bước 1 và chi tiết job | Ma trận `canRead` xanh; demo job NDA |
| P1 | §5: outbox + publisher (amqp có sẵn trong monorepo), hash chain + anchor, hợp đồng, web soạn/xem/ký | Ký hai bên trên stack dev; proof hợp đồng verify được |
| P2 | §6: escrow job_milestone, projection, dispute NULL asset, consumer user-service bỏ qua đơn job, bảng task | E2E M05 và M06 vẫn xanh; nạp milestone 1 qua QR sandbox |
| P3 | §7: bàn giao, sửa, tự duyệt, tranh chấp | Kịch bản §1 tới hết milestone 2 |
| P4 | §8: bản ghi quyền, contract và deploy Fuji, blockchain-service, trang kiểm chứng, portfolio | Toàn bộ E2E §1; Slither sạch |

Sau mỗi phase: chạy `graphify update .`, cập nhật HANDOVER, ghi ADR-010.

## 13. Ngoài phạm vi
- Mức "chỉ người được mời"; watermark.
- Ký hợp đồng bằng EIP-712.
- Fingerprint chống bán lại (spec Luồng B).
- Sửa milestone sau khi ký.
- Nhiều freelancer cho một job.
- Provider thanh toán thật và chi trả tự động.
- Bình luận, nhắn tin.
- Review theo job.
- Mainnet.

## 14. Rủi ro

| Rủi ro | Giảm thiểu |
|---|---|
| Sửa M05 và M06, hai module đã đóng | Thay đổi theo `kind`; regression E2E bắt buộc ở P2 |
| Anchor key có thêm việc chuyển tiếp tx void | Void cần chữ ký registrar; anchor key không tự quyết được việc gì |
| Mẫu hợp đồng và NDA chưa qua luật sư | Gắn nhãn demo; luật sư xem trước khi có người dùng thật |
| Thu hộ chi hộ khi chạy tiền thật (NĐ 340/2025 Điều 31) | Chỉ chạy sandbox; trước production phải có đối tác giữ tiền được cấp phép |
| Spec lớn, rủi ro lịch trình | Dừng được sau mỗi phase mà vẫn có giá trị dùng được (P0 đứng riêng được; P0–P1 có hợp đồng có bằng chứng) |
| Consumer cũ hỏng khi `asset_id` NULL | Liệt kê và kiểm ở P2 (user-service, dispute-service, asset-service không nhận `payment.completed` của đơn job) |
