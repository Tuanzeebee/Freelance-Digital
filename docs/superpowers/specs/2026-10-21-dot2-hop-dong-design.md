# Đợt 2: hợp đồng, khoá NDA, hash chain + neo, bảng task

- **Ngày:** 21/10/2026.
- **Nhánh:** `feature/contracts-dot2`, tách từ `develop` (`c134bd7`, đã có Đợt 0 và Đợt 1).
- **Nguồn yêu cầu:**
  - "Đợt 2" trong [backlog 19/10](../../backlog/2026-10-19-job-workflow-requests.md): nút Thuê → hợp đồng, mục 4B, mục 8.
  - Spec Luồng A ([2026-10-15](2026-10-15-job-contract-escrow-rights-design.md)) §5 (P1 hợp đồng) và §6.3. Spec này **thay** các phần đó ở những chỗ ghi khác.
  - Owner chốt ngày 21/10:
    - Q4: client chỉ xem tiến độ task; chưa có bình luận hay duyệt thẻ.
    - Q8: bảng task cấu hình được theo backlog mục 8: tối đa 6 cột, thẻ có checklist, client thấy % hoàn thành.
    - Q9: làm hash chain và neo hash lên Fuji trong Đợt 2, sau khi kiểm khả năng dùng lại code của dispute-service (§3).
    - Q10: làm phần A trước, báo cáo rồi dừng. Owner duyệt xong mới làm phần B.
  - Ràng buộc của owner: không subagent; **không escrow, không nạp, giữ hay giải ngân tiền** trong Đợt 2; không đổi quyết định đã chốt.
- **Chia phần:**
  - **Phần A:** hợp đồng (soạn, gửi, thông tin pháp lý, ký, từ chối, huỷ), mục 4B, hash chain + neo, proof công khai, web.
  - **Phần B:** bảng task (§7). Plan phần B viết sau khi owner duyệt phần A.
- **Kết quả:** code xong phần A thì ghi ADR-017 (Proposed).

## 1. Quyết định (phần A)

| # | Quyết định | Nguồn |
|---|---|---|
| D1 | **Không có tiền trong hợp đồng.** Milestone chỉ có tiêu đề, số tiền VND, hạn, số ngày nghiệm thu, số lần sửa. Bỏ `money_status`, `order_id`, `amount_avax_wei` của spec §5.1: escrow đang chờ làm lại theo NĐ 52/2024, và rail ví chỉ là demo (ADR-011). Hợp đồng không chuyển sang `completed` ở Đợt 2, vì `completed` cần nghiệm thu (P3). Văn bản ghi rõ Prova không thu, giữ hay chi tiền trong bản demo. | Owner |
| D2 | **Trạng thái:** `draft → sent → signed`; `draft·sent → cancelled` (client); `sent → declined` (freelancer); `signed → cancelled` (bất kỳ bên nào; chưa có tiền nên không cần kiểm milestone). Client sửa điều khoản khi `sent` thì hợp đồng quay về `draft`. Mỗi job có tối đa một hợp đồng `draft·sent·signed` (unique index); vi phạm trả 409 `CONTRACT_EXISTS`. | Spec §5.2 + D1 |
| D3 | **Version:** mọi thay đổi nội dung (điều khoản, milestone, thông tin pháp lý, NDA áp dụng) tạo version mới, render lại văn bản và tính lại `contract_hash`. Gửi lại y nguyên thì không tạo version. Chữ ký gắn với `(version, contract_hash)`; version mới làm chữ ký cũ hết hiệu lực. `send` render lại văn bản với dữ liệu hiện tại; nếu hash khác version đang có thì tạo version mới (bắt được NDA đổi trong lúc nháp). Mỗi version là một dòng `contract_versions` chỉ-ghi-thêm (điều khoản dạng JSON + văn bản + hash), nên `GET /contracts/:id` trả được version trước để web so sánh. | Spec §5.2 + ruling |
| D4 | **Tạo:** chủ job gọi `POST /jobs/:id/contracts {proposal_id}`. Job phải `open`; đề xuất phải thuộc job, `submitted`, chưa bị loại và không chờ xác nhận lại (`reconfirm_revision` NULL), không thì 409 `INVALID_STATE`. Nháp có sẵn 1 milestone: số tiền = giá đề xuất, hạn = hôm nay (giờ VN) + số ngày đề xuất, 5 ngày nghiệm thu, 2 lần sửa. `portfolio` mặc định `none` với job NDA, `allowed` với job khác; `rights_kind` mặc định `assignment`; `territory` mặc định "Việt Nam". | Spec §5.1–5.2 |
| D5 | **Luật trường:** 1–5 milestone; tiêu đề 1–120 ký tự; số tiền 100.000–2.000.000.000 VND; hạn từ hôm nay (giờ VN) trở đi, các hạn không giảm dần; nghiệm thu 3–14 ngày; sửa 0–3 lần. `rights_kind` ∈ `assignment · exclusive_license · non_exclusive_license`; license bắt buộc `license_term_months` 1–120. `territory` 1–100, `field` ≤ 200. `portfolio` ∈ `none · after_days · allowed`; `after_days` bắt buộc `portfolio_days` 1–365. Thông tin pháp lý: `legal_name` 1–200, `address` 1–300; `background` (chỉ freelancer) ≤ 30 mục, mỗi trường 1–120. Mọi chuỗi cấm ký tự điều khiển và ký tự định dạng Unicode (Cf), như văn bản NDA (HANDOVER rule 22), vì chúng nằm trong văn bản được ký. | Spec §5.1 |
| D6 | **Ai thấy gì:** client thấy hợp đồng của job mình ở mọi trạng thái. Freelancer chỉ thấy từ khi hợp đồng đã được gửi ít nhất một lần (`sent_at` khác NULL); trước đó là 404. Moderator đọc mọi hợp đồng. Người khác nhận 404. Mỗi bên chỉ sửa được thông tin pháp lý của mình. Danh sách và chi tiết không bao giờ có IP hay user agent của chữ ký. | Spec §10 |
| D7 | **Ký:** `POST /contracts/:id/sign {version, contract_hash}`.<ul><li>Trạng thái phải `sent`, job phải `open`, đề xuất vẫn `submitted` (không thì 409 `INVALID_STATE`).</li><li>Version hay hash lệch: 409 `CONTRACT_CHANGED`.</li><li>Một bên chưa có thông tin pháp lý: 400 `PARTY_INFO_REQUIRED`.</li><li>Job NDA: freelancer phải đã ký NDA hiện hành (`HasCurrentNDAAcceptance`), không thì 403 `NDA_REQUIRED`.</li><li>Ký lại cùng version là idempotent (trả chữ ký đầu).</li><li>Khi đủ hai chữ ký trên **cùng** `(version, hash)`, trong một transaction: hợp đồng `signed`; job `closed` với `close_reason = 'hired'`; phát `job.closed` cho các ứng viên còn lại (trừ người được thuê) và `job.contract_signed` cho hai bên.</li></ul>Chữ ký lưu IP và user agent làm bằng chứng (Luật GDĐT Điều 11), như chữ ký NDA. | Spec §5.2 |
| D8 | **Đóng hay xoá job khi còn hợp đồng `draft·sent`:** `Close` (cả của moderator) và `Delete` huỷ hợp đồng đó trong cùng transaction (lý do `job_closed`) và phát `job.contract_cancelled` nếu freelancer đã thấy nó. Không đổi `Close` khi hợp đồng đã `signed` (job lúc đó đã đóng). | Ruling |
| D9 | **Freelancer được thuê đọc được job đã đóng** (spec §4.2, dời từ ADR-012): `readAccess` cho `AccessFull` khi job `closed` và người xem là freelancer của hợp đồng `signed` của job. Với job NDA, lần đọc đó vẫn ghi `access_log` như mọi người không phải chủ job. | Spec §4.2 |
| D10 | **Khoá NDA (mục 4B):** khi job có hợp đồng `sent`, `POST /jobs/:id/nda/versions` và `…/preview` trả 409 `NDA_LOCKED_BY_CONTRACT`. Muốn đổi NDA thì client sửa hợp đồng (về `draft`), tạo phiên bản NDA mới, rồi gửi lại: `send` render lại nên văn bản ghi NDA mới, version tăng và hai bên phải ký lại. Hợp đồng `signed` thì job đã `closed`, nên `CreateNDAVersion` đã trả `INVALID_STATE` sẵn. | Backlog 4B |
| D11 | **Văn bản `contract-v1`** (`templates/contract-v1.txt`, `text/template`, `canonicalText` dùng chung với NDA, SHA-256, golden test như NDA). Gồm: nhãn **BẢN DEMO, phải được luật sư xem trước khi dùng thật**; mã hợp đồng, version; hai bên (tên, địa chỉ); căn cứ (job, đề xuất); phạm vi (tiêu đề, mô tả, bàn giao, chụp lúc render); milestone; thanh toán (D1); quyền theo `rights_kind` (chuyển nhượng theo từng milestone đã nghiệm thu, hoặc license có thời hạn, lãnh thổ, lĩnh vực); điều khoản cố định của spec §5.3 (tài liệu đầu vào thuộc client, thành phần có sẵn chỉ được license, quyền tác giả của freelancer, portfolio, bảo mật, phạt và bồi thường theo BLDS Điều 418, tranh chấp qua Prova); dòng **"NDA áp dụng: phiên bản N, SHA-256 …"** hoặc "Job này không áp dụng NDA". Thông tin pháp lý chưa điền hiện "(chưa điền)". Đổi câu chữ = mẫu mới (`contract-v2`), không sửa `contract-v1`. | Spec §5.3 + backlog 4B |
| D12 | **Sự kiện** (outbox, `fdasmart.events`, payload chỉ có id, tiêu đề job, version và người nhận; không điều khoản, số tiền hay thông tin pháp lý):<ul><li>`job.contract_sent` → freelancer (cả khi gửi lại);</li><li>`job.contract_changed` → bên kia, khi version tăng lúc `sent` (đổi thông tin pháp lý);</li><li>`job.contract_party_signed` → bên kia, khi một bên vừa ký và còn chờ bên còn lại;</li><li>`job.contract_signed` → hai bên;</li><li>`job.contract_declined` → client;</li><li>`job.contract_cancelled` → bên kia (freelancer chỉ khi đã từng thấy hợp đồng).</li></ul>Payload: `event_id, schema_version, job_id, job_title, client_id, contract_id, version, recipient_ids, occurred_at`. notification-service bind cả 6 key và phải lên trước job-service (HANDOVER rule 30). | Ruling (theo Đợt 1 D15, D19) |
| D13 | **Hash chain, chép có chọn lọc từ dispute-service (Q9, §3).** Bảng `job.chain_events(subject_type ∈ job·contract, subject_id, seq, kind, source_key UNIQUE, payload_hash, prev_hash, event_hash, created_at)`, chỉ-ghi-thêm.<ul><li>**Nguồn**, đều là bảng chỉ-ghi-thêm: subject `job` gồm `nda_versions` (`nda_version`), `nda_acceptances` (`nda_accepted`), `access_log` (`access`); subject `contract` gồm `contract_versions` (`contract_version`), `contract_signatures` (`contract_signature`), `contract_status_log` (`contract_status`).</li><li>**Chuỗi được dựng sau** bởi vòng neo (`ChainUsecase.Run`), không chèn vào đường ghi: đường đọc job NDA và ký NDA không đổi. Nguồn không sửa được (trigger), nên dựng sau không làm yếu bằng chứng; chuỗi trễ tối đa một chu kỳ `ANCHOR_INTERVAL`.</li><li>`payload_hash` = SHA-256 của JSON chuẩn của dòng nguồn (có cả IP, user agent): cam kết, không lộ. `event_hash` = SHA-256(`prev_hash` ‖ JSON chuẩn `{subject_type, subject_id, seq, kind, payload_hash, created_at}`).</li></ul> | Spec §5.4 + Q9 |
| D14 | **Neo:** cùng cơ chế của dispute-service. Mỗi `ANCHOR_INTERVAL` (mặc định 10 phút): dựng chuỗi → gom event chưa neo thành Merkle root (lá = SHA-256(0x00‖event_hash), nút = SHA-256(0x01‖trái‖phải), nút lẻ được đẩy lên nguyên) → `anchor.requested` qua outbox. blockchain-service **không sửa gì**: nó đã nhận `anchor.requested` và trả `anchor.confirmed/failed` cho mọi service. job-service thêm consumer `job-service.anchors`; batch không phải của mình thì bỏ qua. Batch chưa neo sau `ANCHOR_RETRY_AFTER` (15 phút) được yêu cầu lại. Neo lỗi không chặn luồng nào. | Q9 |
| D15 | **`anchor.requested` không `mandatory`.** Relay của job-service publish `mandatory=true` (rule 30), nên trên stack không có blockchain-service (ví dụ stack E2E job), một yêu cầu neo không có queue nhận sẽ chặn mọi sự kiện job phía sau. Yêu cầu neo bị rơi chỉ làm chậm: batch được yêu cầu lại sau `ANCHOR_RETRY_AFTER`. Relay đánh dấu riêng key `anchor.requested`; mọi key `job.*` vẫn `mandatory`. | Ruling |
| D16 | **Proof:** `GET /contracts/:id/proof` công khai (ai có id đều kiểm được); `GET /jobs/:id/proof` chỉ chủ job và moderator (lộ số lượt xem của job NDA). Proof chỉ có `kind, seq, payload_hash, created_at, event_hash` và đường Merkle + tx neo; không id tài khoản, không nội dung, không PII. Script `services/job-service/scripts/verify_contract_proof.py` (stdlib) tính lại chuỗi, đường Merkle và đọc tx neo qua RPC, như `verify_proof.py` của dispute. | Spec §5.4 |
| D17 | **API phần A** (đều `requireIdentity`, trừ proof hợp đồng):<ul><li>Chủ job: `POST /jobs/:id/contracts {proposal_id}` (201), `GET /jobs/:id/contracts` (lịch sử hợp đồng của job), `PUT /contracts/:id {rights_kind, license_term_months, territory, field, portfolio, portfolio_days, milestones[]}`, `POST /contracts/:id/send`.</li><li>Mỗi bên: `PUT /contracts/:id/party {legal_name, address, background?}`, `POST /contracts/:id/sign`, `POST /contracts/:id/cancel {reason}`.</li><li>Freelancer: `POST /contracts/:id/decline {reason}`.</li><li>Hai bên và moderator: `GET /contracts/:id` → `{contract, milestones, parties, signatures[{role, version, signed_at}], doc_text, nda, previous{version, terms}|null}`; `GET /me/contracts?role=client|freelancer`.</li><li>`GET /contracts/:id/proof` (công khai), `GET /jobs/:id/proof` (chủ job, moderator).</li></ul>Rate limit: ghi dùng limiter `write` (30/phút), đọc `read`. Gateway: `/contracts*` và `/me/contracts*` RequireAuth, riêng `GET /contracts/:id/proof` công khai. | Spec §5.5 |
| D18 | **Web:**<ul><li>Trang ứng viên: nút **"Thuê"** trên đề xuất mở **trình soạn hợp đồng** (milestone dùng `MoneyInput`, thẻ chọn quyền có giải thích, portfolio, thông tin pháp lý của client). Job ẩn danh có cảnh báo "hai bên sẽ thấy tên và địa chỉ của nhau". Đề xuất đang có hợp đồng hiện huy hiệu trạng thái hợp đồng.</li><li>Màn **"Hợp đồng"** (mục menu `contracts` của cả hai vai) thay mockup `ContractsManagementView`: danh sách hợp đồng của tôi và trang chi tiết (văn bản, version, những gì đổi so với version trước, thông tin pháp lý của mình, Ký kèm ô "Tôi đã đọc và đồng ý", Từ chối, Huỷ, trạng thái neo). Sau đó **xoá** mockup, test và chuỗi liên quan, như Đợt 1 D1.</li><li>`NdaVersionDialog` hiện câu giải thích khi gặp `NDA_LOCKED_BY_CONTRACT`.</li><li>Chuông: 6 loại thông báo mới, bấm mở hợp đồng.</li><li>Câu chữ bắt buộc: "Bản demo: Prova chưa thu, giữ hay chi tiền cho hợp đồng này."; "Mẫu hợp đồng chưa được luật sư xem."</li></ul> | Spec §9 + D1 |
| D19 | **Ngoài phạm vi phần A:** escrow và mọi luồng tiền, nghiệm thu và bàn giao (P3), bản ghi quyền và chứng nhận (P4), ký EIP-712, sửa milestone sau khi ký, nhiều freelancer cho một job, PDF/DOCX hợp đồng, xoá thông tin pháp lý sau 3 năm (cần thiết kế cùng bảng chỉ-ghi-thêm), mobile, email, tab "Đang làm" của Quản lý job. Không thêm dependency nào. | Ruling |

## 2. Luồng

```
Thuê:   trang ứng viên ─POST /jobs/:id/contracts─▶ draft (v1) ─PUT /contracts/:id (v+1)─▶ ─POST …/send─▶ sent
        ─outbox job.contract_sent─▶ chuông freelancer ─▶ màn Hợp đồng ─PUT …/party (v+1, job.contract_changed)─▶
        ─POST …/sign (version, hash)─▶ job.contract_party_signed ─▶ bên kia ký ─▶ signed + job closed(hired)
        + job.contract_signed + job.closed (ứng viên khác)
Khoá:   hợp đồng sent ─▶ POST /jobs/:id/nda/versions → 409 NDA_LOCKED_BY_CONTRACT
Chứng:  ANCHOR_INTERVAL ─▶ ChainUsecase: dựng chain_events từ 6 bảng nguồn ─▶ Merkle root ─outbox anchor.requested─▶
        blockchain-service ─▶ Fuji (Anvil ở E2E) ─▶ anchor.confirmed ─▶ consumer job-service.anchors ─▶ batch ANCHORED
        ─▶ GET /contracts/:id/proof ─▶ verify_contract_proof.py
```

## 3. Dùng lại code của dispute-service (Q9)

Đã kiểm ngày 21/10:

| Phần | Kết luận |
|---|---|
| `merkle.go` | Bản của escrow và dispute **giống hệt từng dòng**, thuần hàm, không phụ thuộc entity. **Chép nguyên** vào job-service kèm test. Đây là bản thứ 3; ghi `ponytail:` rằng tới bản thứ 4 thì gom vào `packages/go-merkle`. Không gom ngay: phải sửa escrow và dispute (hai module đã đóng) mà không được gì cho Đợt 2. |
| `hashchain.go` | `EventHash` gắn với `entity.CaseEvent` (case_id, status, actor). **Viết mới** cho job-service theo cùng công thức (`SHA-256(prev ‖ canonical_json)`), field theo D13. |
| `anchor_usecase.go`, `repository/anchors.go` | Khuôn dùng lại được (khoá advisory, batch, re-request, `MarkAnchored` so cả root, proof). **Chép và đổi** schema `dispute.` → `job.`, nguồn lá là `chain_events`. |
| Consumer RabbitMQ | job-service chưa có consumer. Thêm một consumer nhỏ cho đúng 2 key, theo khuôn `dispute-service/internal/queue/consumer.go`, bỏ DLQ: lỗi tạm thời sau một lần giao lại thì ack và ghi log, vì batch tự được yêu cầu lại. |
| blockchain-service | **Không sửa.** `anchor.Requested`/`Result` đã chung cho mọi service. |
| `scripts/verify_proof.py` | Chép và đổi phần JSON chuẩn của event; phần Merkle và RPC giữ nguyên. |

## 4. Dữ liệu

### Migration `0009_contracts`

- `job.contracts(id, job_id, proposal_id, client_id, freelancer_id, status, version, template, contract_hash, rights_kind, license_term_months, territory, field, portfolio, portfolio_days, nda_version, nda_hash, decline_reason, cancel_reason, sent_at, signed_at, closed_at, created_at, updated_at)`; CHECK theo D2/D5; unique `(job_id) WHERE status IN ('draft','sent','signed')`; index `proposal_id`, `client_id`, `freelancer_id`.
- `job.contract_milestones(id, contract_id, seq 1–5, title, amount_vnd, due_date, review_days, max_revisions)`; unique `(contract_id, seq)`. Ghi lại toàn bộ ở mỗi lần sửa khi chưa ký.
- `job.contract_parties(contract_id, role ∈ client·freelancer, account_id, legal_name, address, background JSONB, updated_at)`; PK `(contract_id, role)`.
- Chỉ-ghi-thêm (trigger `job.forbid_mutation` cho UPDATE/DELETE và TRUNCATE):
  - `job.contract_versions(contract_id, version, terms JSONB, doc_text, contract_hash, created_by_role, created_at)`, PK `(contract_id, version)`;
  - `job.contract_signatures(contract_id, version, contract_hash, account_id, role, signed_at, ip INET, user_agent)`, PK `(contract_id, version, role)`, FK `(contract_id, version) → contract_versions`;
  - `job.contract_status_log(id, contract_id, from_status, to_status, actor_role ∈ client·freelancer·moderator·system, reason, at)`.
- `0009.down` từ chối khi đã có hợp đồng (như 0005, 0008).

### Migration `0010_chain`

- `job.chain_events` (D13), unique `(subject_type, subject_id, seq)` và `source_key`; chỉ-ghi-thêm.
- `job.anchor_batches(id, merkle_root, leaf_count, status ∈ PENDING·FAILED·ANCHORED, attempts, requested_at, last_error, chain_id, tx_hash, block_number, anchored_by, anchored_at, created_at)`, như dispute.
- `job.anchor_leaves(event_id PK → chain_events, batch_id, leaf_index)`; chỉ-ghi-thêm; unique `(batch_id, leaf_index)`.
- `0010.down` từ chối khi đã có chain event.

## 5. Kiểm thử phần A

- **Go (usecase ≥ 80%):** máy trạng thái hợp đồng (bảng cạnh hợp lệ/không), version tăng khi sửa và khi đổi thông tin pháp lý, chữ ký cũ mất hiệu lực, `CONTRACT_CHANGED`, `PARTY_INFO_REQUIRED`, `NDA_REQUIRED` khi ký job NDA, `CONTRACT_EXISTS`, freelancer không thấy nháp, ký đủ thì job `hired` + sự kiện, `Close`/`Delete` huỷ nháp, `readAccess` cho freelancer được thuê, khoá NDA, golden hash `contract-v1`, luật trường (gồm ký tự Cf), dựng chuỗi đúng thứ tự và idempotent, Merkle (chép test), batch + re-request + `MarkAnchored` sai root, proof không có PII, relay không `mandatory` cho `anchor.requested`.
- **notification-service:** 6 key → đúng người nhận, payload lạ bị bỏ.
- **Gateway:** route `/contracts*`, proof công khai.
- **Web (Vitest):** trình soạn hợp đồng (validate, cảnh báo ẩn danh), màn Hợp đồng (ký cần tick, 409 thì tải lại, từ chối, huỷ), câu chữ bắt buộc, `NDA_LOCKED_BY_CONTRACT`, thông báo mới.
- **E2E `e2e_job.py` đoạn 21:** soạn → gửi → thông tin pháp lý → đổi thông tin làm chữ ký cũ mất hiệu lực (409) → ký đủ → job `closed/hired`, ứng viên khác nhận `job.closed`, freelancer đọc được job đã đóng; khoá NDA 409; từ chối; huỷ; proof neo trên Anvil và `verify_contract_proof.py` ra VERIFIED. Regression: `e2e_job` các đoạn cũ, `e2e_p3`, `e2e_dispute`, `e2e_escrow`.

## 6. Rủi ro

| Rủi ro | Giảm thiểu |
|---|---|
| Mẫu `contract-v1` chưa qua luật sư | Nhãn BẢN DEMO nằm trong văn bản được hash; câu chữ bắt buộc ở web |
| Văn bản chụp mô tả job lúc render; client sửa job khi hợp đồng `sent` | Văn bản đã ký là bản ràng buộc; ghi trong HANDOVER. Khoá sửa job khi `sent` để sau nếu cần |
| `access_log` lớn làm chuỗi job dài | Dựng theo lô (giới hạn mỗi nguồn mỗi vòng), batch tối đa 10.000 lá như dispute |
| Thông tin pháp lý nằm trong `contract_versions` chỉ-ghi-thêm, không xoá được | Ghi trong việc còn mở; chính sách lưu trữ cần luật sư |

## 7. Phần B: bảng task (đã chốt khi lập và làm plan phần B)

Chi tiết ở [plan phần B](../plans/2026-10-21-dot2-phan-b-bang-task.md) và [ADR-018](../../decisions/018-task-board.md). Theo backlog mục 8, Q4/Q8 và các câu trả lời của owner ngày 21/10/2026:

| # | Quyết định |
|---|---|
| B1 | Mỗi hợp đồng `signed` có tối đa một bảng, do **freelancer** tạo lần đầu mở tab "Bảng task", chọn một trong ba mẫu (gợi ý theo category của job). Trước đó client thấy "Freelancer chưa tạo bảng task". |
| B2 | Mẫu cột theo ngôn ngữ lúc tạo, cột cuối là "Xong": `code` (Việc cần làm / Đang làm / Review / Xong), `uiux` (Ý tưởng / Phác thảo / Chỉnh sửa / Duyệt), `assets` (Nội dung / Thiết kế / Hoàn thiện / Xong). `programming`, `blockchain` → `code`; `design` → `uiux`; `writing`, `marketing`, `music` → `assets`. |
| B3 | 1–6 cột; đổi tên, thêm, đổi thứ tự; luôn đúng một cột "Xong" (dời được, không xoá được). Chỉ xoá được cột rỗng, kể cả thẻ lưu trữ: 409 `COLUMN_NOT_EMPTY`. |
| B4 | Thẻ: tiêu đề, mô tả, checklist, hạn, nhãn, milestone tuỳ chọn. Chưa có tệp đính kèm (làm cùng bàn giao ở P3). |
| B5 | Nhãn: sáu màu cố định; mỗi bảng đặt tên cho từng màu; một thẻ gắn 0–6 màu. |
| B6 | Lưu trữ thay cho xoá thẻ: thẻ lưu trữ không tính vào %, nằm ở mục "Đã lưu trữ" (ai xem được bảng đều đọc), freelancer khôi phục về cuối cột cũ. |
| B7 | % theo đơn vị: mỗi mục checklist là một đơn vị, thẻ không checklist là một; thẻ ở "Xong" thì mọi đơn vị xong, ở cột khác thì mục đã tick; làm tròn xuống; bảng chưa có thẻ ⇒ 0% kèm "Chưa có thẻ". |
| B8 | Quá hạn: hạn trước hôm nay (giờ VN), không ở cột "Xong", chưa lưu trữ. |
| B9 | Chỉ freelancer sửa. Client và moderator chỉ đọc (tóm tắt cộng cả bảng); người khác 404. Không bình luận, không duyệt thẻ (Q4). |
| B10 | Hợp đồng `signed` bị huỷ ⇒ bảng chỉ đọc, ghi trả 409 `BOARD_LOCKED`. Hợp đồng chưa `signed` thì không tạo được bảng (409 `INVALID_STATE`). |
| B11 | `job.board_events` chỉ ghi thêm, mỗi thao tác ghi một dòng. Dòng thời gian của client chỉ hiện `card_created`, `card_moved`, `card_done`, `checklist_checked` (50 dòng mới nhất). |
| B12 | `board_events` là nguồn thứ bảy của hash chain (subject `contract`, kind `board_event`); proof công khai không có nội dung thẻ; `verify_contract_proof.py` không đổi (D13). |
| B13 | Web làm mới mỗi 15 giây; mỗi lượt ghi phát `job.board_changed` (chỉ id); notification-service không lưu thông báo, chỉ đẩy tin WebSocket `board.changed`; web tải lại đúng bảng đó. |
| B14 | Tab "Bảng task" cạnh tab "Văn bản"; tab "Đang thực hiện" của Quản lý job (client) và menu "Đang làm" (freelancer) liệt kê hợp đồng đã ký kèm %; URL `?contract=…&ctab=board`. |
| B15 | Kéo thả HTML5 (thẻ giữa các cột và trong một cột, cột) cộng nút ←/→ trên mỗi thẻ. |
| B16 | Ngoài phạm vi: tệp đính kèm, bình luận, duyệt thẻ, giao việc cho nhiều người, automation, chuông thông báo về bảng, mobile, email, đánh dấu hợp đồng hoàn thành. |

Giới hạn: cột 1–6, tên 1–40; thẻ đang hiện ≤ 300 mỗi bảng; tiêu đề 1–120, mô tả ≤ 4000; checklist ≤ 30 mục, mỗi mục 1–200; tên nhãn ≤ 30; hạn muộn nhất hôm nay + 730 ngày (không giới hạn dưới); mọi chữ cấm ký tự điều khiển và ký tự định dạng ẩn; limiter ghi `board` 120/phút/tài khoản.
