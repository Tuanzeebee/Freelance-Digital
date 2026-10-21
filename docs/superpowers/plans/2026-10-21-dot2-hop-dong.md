# Đợt 2 phần A: hợp đồng, khoá NDA, hash chain + neo: kế hoạch thực hiện

> **Cho agent thực hiện:** dùng superpowers:executing-plans (owner chọn làm native, không subagent). Các bước dùng checkbox (`- [ ]`).
>
> **Điểm dừng:** sau T12 (xong phần A) báo cáo và dừng cho owner duyệt. Phần B (bảng task) có plan riêng, viết sau khi duyệt. Không push, không merge.

**Mục tiêu:** client thuê freelancer từ trang ứng viên bằng một hợp đồng click-wrap có version và hash; hai bên điền thông tin pháp lý và ký; NDA khoá khi hợp đồng đã gửi; mọi bằng chứng (NDA, chữ ký NDA, log truy cập, version, chữ ký và trạng thái hợp đồng) vào hash chain và được neo Merkle lên Fuji (Anvil ở E2E). Không có tiền.

**Kiến trúc:** job-service thêm hợp đồng (migration 0009), hash chain + neo (migration 0010), consumer `anchor.*`; notification-service thêm 6 loại thông báo; gateway thêm route `/contracts*`; web thêm trình soạn hợp đồng và màn Hợp đồng (thay mockup). blockchain-service không đổi.

**Tech stack:** Go 1.26 + Fiber v2 + pgx + golang-migrate · Next.js 14 + React Query + Vitest · E2E Python stdlib trên `p3e2e` + Anvil.

**Spec:** [docs/superpowers/specs/2026-10-21-dot2-hop-dong-design.md](../specs/2026-10-21-dot2-hop-dong-design.md) (D1–D19). HANDOVER job-service phải đọc trước.

## Global Constraints

- Không thêm dependency ở mọi module (D19).
- Layer `handler → usecase → repository → entity`; lỗi luôn wrap `fmt.Errorf("X.Y: %w", err)`; SQL chỉ tham số; mọi thao tác nhiều bước trong một transaction.
- Bảng chỉ-ghi-thêm có trigger `job.forbid_mutation` cho `BEFORE UPDATE OR DELETE` (FOR EACH ROW) và `BEFORE TRUNCATE` (FOR EACH STATEMENT), như 0008. Migration down từ chối khi có dữ liệu.
- Mọi thay đổi người khác cần biết: `Tx.Enqueue` trong cùng transaction (rule 29). Payload chỉ: `event_id, schema_version, job_id, job_title, client_id, contract_id, version, recipient_ids, occurred_at` (D12).
- Không IP, user agent, tên pháp lý, địa chỉ trong log hay trong response cho người ngoài; chữ ký: IP/UA `json:"-"` (rule 19).
- Tiền VND `int64`. Không escrow, không AVAX, không "Smart Contract Escrow" trong câu chữ mới.
- Test Go: `TestUsecaseName_Scenario_ExpectedResult`; chạy trong `golang:1.26-alpine` với `GOTOOLCHAIN=local` và Postgres dùng một lần `job-test-pg` (HANDOVER §5). Usecase coverage ≥ 80%.
- Web: chuỗi song ngữ qua `t`/`isVN`, theme `dark:`; component `project-ui/` dùng lại.

## Review Focus

1. **Hai bên ký hai version khác nhau** (client ký v3, freelancer đổi địa chỉ thành v4 rồi ký v4): không được thành `signed`; client phải ký lại v4. → test ở T4 `TestContractSign_SignaturesOnDifferentVersions_StaysSent`.
2. **Client đóng job trong lúc hợp đồng `sent`**: hợp đồng phải bị huỷ, freelancer được báo, ký sau đó là 409. → T4 `TestJobClose_LiveContract_CancelledAndAnnounced`.
3. **NDA đổi trong lúc hợp đồng còn nháp**: `send` phải render NDA mới (version tăng), không gửi văn bản ghi NDA cũ. → T3 `TestContractSend_NDAChangedWhileDraft_NewVersion`.
4. **Hai request ký cùng lúc của hai bên**: đúng một lần chuyển `signed`, job đóng một lần, một `job.contract_signed`. → T4 `TestContractSign_BothPartiesConcurrently_SignedOnce` (khoá hàng hợp đồng `FOR UPDATE`).
5. **Stack không có blockchain-service**: sự kiện `job.*` vẫn tới notification-service dù `anchor.requested` không có queue. → T5 `TestRelay_AnchorRequestedUnroutable_DoesNotBlockJobEvents` (relay test với publisher giả trả lỗi "returned" cho key mandatory).

---

### Task 1: Migration 0009_contracts, 0010_chain, entity, repository

**Files:**
- Create: `services/job-service/migrations/0009_contracts.{up,down}.sql`, `0010_chain.{up,down}.sql`
- Create: `services/job-service/internal/entity/contract.go`
- Create: `services/job-service/internal/repository/contracts.go`, `repository/chain.go`
- Modify: `services/job-service/internal/usecase/migration_integration_test.go`

**Interfaces — Produces:**
- `entity.Contract{ID, JobID, ProposalID, ClientID, FreelancerID uuid.UUID; Status string; Version int; Template string; ContractHash []byte json:"contract_hash" (hex via handler); RightsKind string; LicenseTermMonths int; Territory, Field, Portfolio string; PortfolioDays int; NDAVersion int; NDAHash []byte; DeclineReason, CancelReason string; SentAt, SignedAt, ClosedAt *time.Time; CreatedAt, UpdatedAt time.Time}`
- `entity.Milestone{ID uuid.UUID; Seq int; Title string; AmountVND int64; DueDate string; ReviewDays, MaxRevisions int}`
- `entity.ContractParty{Role string; AccountID uuid.UUID; LegalName, Address string; Background []BackgroundItem; UpdatedAt time.Time}`; `entity.BackgroundItem{Name, LicenseOrOwner string}`
- `entity.ContractVersion{ContractID uuid.UUID; Version int; Terms json.RawMessage; DocText string; ContractHash []byte; CreatedByRole string; CreatedAt time.Time}`
- `entity.ContractSignature{ContractID uuid.UUID; Version int; ContractHash []byte json:"-"; AccountID uuid.UUID; Role string; SignedAt time.Time; IP, UserAgent string json:"-"}`
- `entity.ChainEvent{ID uuid.UUID; SubjectType string; SubjectID uuid.UUID; Seq int; Kind, SourceKey string; PayloadHash, PrevHash, EventHash []byte; CreatedAt time.Time}`; `entity.AnchorBatch` như dispute (`ID, MerkleRoot, LeafCount, Status, Attempts, RequestedAt, LastError, ChainID, TxHash, BlockNumber, AnchoredBy, AnchoredAt`).
- Repository (`*Tx` trừ khi ghi Store): `InsertContract`, `LockContract(id) (*entity.Contract, error)` (`FOR UPDATE`, `ErrNotFound`), `SaveContract`, `ContractByID` (Store), `LiveContractForJob(jobID) (*entity.Contract, error)` (Tx, status draft|sent|signed, `FOR UPDATE`, `ErrNotFound`), `ContractsForJob` (Store), `ContractsOf(accountID, role string)` (Store; freelancer chỉ `sent_at IS NOT NULL`; ponytail: cap 200), `ReplaceMilestones(contractID, []entity.Milestone)`, `Milestones` (Store và Tx), `UpsertParty`, `Parties` (Store và Tx), `InsertContractVersion`, `ContractVersion(contractID, version)` (Store), `InsertSignature(*entity.ContractSignature) (*entity.ContractSignature, error)` (ON CONFLICT DO NOTHING + đọc lại hàng đầu, như `InsertNDAAcceptance`), `Signatures(contractID)` (Store và Tx), `LogContractStatus(contractID, from, to, actorRole, reason, at)`, `HasSentContract(jobID) (bool, error)` (Tx), `HiredOn(jobID, accountID) (bool, error)` (Store: hợp đồng `signed` của job với freelancer đó).
- Unique index vi phạm khi insert hợp đồng thứ hai → repository trả `ErrContractExists` (mới, kiểm SQLSTATE 23505 + tên index `uq_contracts_live_job`).
- `repository/chain.go`: `LockChaining`, `ChainHeads(subjects) map[subjectKey]head`, `UnchainedSources(limitPerSource int) ([]ChainSource, error)`, `InsertChainEvents([]entity.ChainEvent)`, cộng phần anchor chép từ `dispute-service/internal/repository/anchors.go` đổi schema `job.` và bảng lá `chain_events` (`LockAnchoring`, `UnanchoredEvents`, `InsertAnchorBatch`, `StaleAnchorBatches`, `RerequestAnchorBatch`, `MarkAnchored`, `MarkAnchorFailed`, `SubjectProof(subjectType, subjectID) ([]ProofRow, error)`, `BatchLeafHashes`). `ChainSource{SubjectType string; SubjectID uuid.UUID; Kind, SourceKey string; At time.Time; Payload []byte}`; payload là `jsonb::text` dựng trong SQL với giờ `to_char(x AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')` và bytea là hex.

- [ ] **Step 1:** viết test migration (thêm vào `migration_integration_test.go`): `TestMigration0009_AppendOnlyTables_UpdateDeleteTruncateRefused` (contract_versions, contract_signatures, contract_status_log: UPDATE/DELETE/TRUNCATE trong tx rồi rollback ⇒ SQLSTATE `55000`), `TestMigration0009_SecondLiveContractForJob_Refused` (insert hai hợp đồng `draft` cùng job ⇒ `ErrContractExists`; `declined` + `draft` ⇒ được), `TestMigration0010_ChainEvents_AppendOnly`.
- [ ] **Step 2:** chạy test ⇒ FAIL (bảng chưa có).
- [ ] **Step 3:** viết hai migration theo spec §4 (CHECK theo D2/D5; index cho mọi FK và `client_id`, `freelancer_id`, `proposal_id`; `0009.down`/`0010.down` mở bằng khối `DO $$ … RAISE EXCEPTION 'refusing to roll back …'` khi có dòng), entity và repository.
- [ ] **Step 4:** migrate `job-test-pg` lên 10, chạy `go test ./internal/... -run Migration` ⇒ PASS; thử tay `down 1` khi có dữ liệu ⇒ từ chối.
- [ ] **Step 5:** commit `feat(job-service): contract and hash chain schema (migrations 0009, 0010)`.

### Task 2: Văn bản `contract-v1` và luật trường

**Files:**
- Create: `services/job-service/internal/usecase/templates/contract-v1.txt`, `usecase/contract.go`, `usecase/contract_test.go`
- Modify: `usecase/validate.go` (thêm `checker.contract`, dùng `shown` cho mọi chuỗi vào văn bản)

**Interfaces — Produces:**
- `ContractInput{RightsKind string; LicenseTermMonths int; Territory, Field, Portfolio string; PortfolioDays int; Milestones []MilestoneInput}`; `MilestoneInput{Title string; AmountVND int64; DueDate string; ReviewDays, MaxRevisions int}`; `PartyInput{LegalName, Address string; Background []entity.BackgroundItem}`.
- `validateContract(in ContractInput, now time.Time) error` (`*ValidationError`, khoá `milestones[i].field` như `milestones[0].amount_vnd`), `validateParty(in PartyInput, role string) error` (client gửi `background` ⇒ `fields.background` "only the freelancer lists background components").
- `contractDoc{Contract *entity.Contract; Job *entity.Job; Proposal *entity.Proposal; Milestones []entity.Milestone; Client, Freelancer *entity.ContractParty}`; `RenderContract(d contractDoc) (text string, hash []byte, err error)` dùng `canonicalText` và `formatVND` có sẵn.
- Hằng số `contractTemplateV1 = "contract-v1"`, rights/portfolio enum.

- [ ] **Step 1:** test bảng `TestValidateContract_Rules` (mỗi luật D5 một ca: 0 và 6 milestone, tiêu đề 121 ký tự, số tiền 99.999 và 2.000.000.001, hạn hôm qua theo giờ VN, hạn giảm dần, nghiệm thu 2/15, sửa 4, license thiếu `license_term_months`, `after_days` thiếu `portfolio_days`, RLO U+202E trong `field`, ZWSP trong `title`), `TestValidateParty_Rules` (tên rỗng, 201 ký tự, client có background, 31 mục).
- [ ] **Step 2:** test `TestRenderContract_V1Golden_HashPinned` (hợp đồng cố định: 2 milestone, `exclusive_license` 24 tháng, job NDA phiên bản 2 với hash cố định; ghim SHA-256 hex; thông điệp lỗi "add contract-v2 instead"), `TestRenderContract_NoNDA_SaysNoNDA`, `TestRenderContract_MissingParty_ShowsPlaceholder` (chứa "(chưa điền)"), `TestRenderContract_ContainsDemoLabelAndNoMoneyHandling` (chứa "BẢN DEMO" và "không thu, giữ hay chi tiền"), `TestRenderContract_CRLFInDescription_SameHash`.
- [ ] **Step 3:** chạy ⇒ FAIL.
- [ ] **Step 4:** viết mẫu (nội dung theo D11, tiếng Việt, dòng NDA chính xác: `NDA áp dụng: phiên bản {{N}}, SHA-256 {{hex}}`), `RenderContract`, luật; chạy lần đầu lấy hash rồi ghim.
- [ ] **Step 5:** PASS; commit `feat(job-service): contract-v1 text and contract field rules`.

### Task 3: ContractUsecase — tạo, sửa, thông tin pháp lý, gửi, đọc

**Files:**
- Create: `usecase/contract_usecase.go`, `usecase/contract_integration_test.go`
- Modify: `usecase/events.go` (topic + `contractEvent`)

**Interfaces — Produces:**
- `NewContractUsecase(store *repository.Store) *ContractUsecase` (`now` UTC cắt micro giây như `JobUsecase`).
- `(u) Create(ctx, v Viewer, jobID, proposalID uuid.UUID) (*ContractView, error)`
- `(u) Update(ctx, v Viewer, id uuid.UUID, in ContractInput) (*ContractView, error)` — client, `draft|sent`; nội dung y nguyên ⇒ trả nguyên, không version; khác ⇒ version+1, status `draft` (log `sent→draft` nếu đang sent).
- `(u) SetParty(ctx, v Viewer, id uuid.UUID, in PartyInput) (*ContractView, error)` — bên của người gọi; `draft|sent`; version+1 nếu đổi; đang `sent` thì enqueue `job.contract_changed` tới bên kia.
- `(u) Send(ctx, v Viewer, id uuid.UUID) (*ContractView, error)` — client, `draft` (gửi lại khi `sent` ⇒ 409 `INVALID_STATE`); đề xuất phải còn `submitted`; render lại (D3, D10) rồi `sent`, `sent_at` (giữ lần đầu), log, enqueue `job.contract_sent`.
- `(u) Get(ctx, v *Viewer, id uuid.UUID) (*ContractView, error)`; `(u) ForJob(ctx, v Viewer, jobID uuid.UUID) ([]entity.Contract, error)` (chỉ chủ job, người khác 404); `(u) Mine(ctx, v Viewer, role string) ([]ContractListItem, error)` (`role` ∈ client|freelancer, khác ⇒ 400 `fields.role`).
- `ContractView{Contract *entity.Contract; Milestones []entity.Milestone; Parties []entity.ContractParty; Signatures []entity.ContractSignature; DocText string; NDA *ContractNDA; Previous *ContractPrevious; JobTitle string}`; `ContractNDA{Version int; Hash string}`; `ContractPrevious{Version int; Terms json.RawMessage}`; `ContractListItem{Contract *entity.Contract; JobTitle string; MyRole string}`.
- Mỗi version mới: `InsertContractVersion` với `terms` = JSON `{rights_kind, license_term_months, territory, field, portfolio, portfolio_days, milestones, parties:[{role, legal_name, address, background}], nda:{version, hash}}`, cập nhật `contracts.version/contract_hash/nda_*`.
- Sentinel mới (errors.go): `ErrContractExists`, `ErrContractChanged`, `ErrPartyInfoRequired`, `ErrNDALockedByContract`.
- Topic (events.go): `TopicContractSent = "job.contract_sent"`, `TopicContractChanged = "job.contract_changed"`, `TopicContractPartySigned = "job.contract_party_signed"`, `TopicContractSigned = "job.contract_signed"`, `TopicContractDeclined = "job.contract_declined"`, `TopicContractCancelled = "job.contract_cancelled"`; `jobEvent` thêm `ContractID uuid.UUID json:"contract_id,omitzero"`; `contractEvent(c *entity.Contract, title string, to ...uuid.UUID) jobEvent` (đặt `Version`, `RecipientIDs`).

- [ ] **Step 1:** test integration (helper tạo job open + đề xuất có sẵn trong `proposal_integration_test.go`, dùng lại):
  - `TestContractCreate_FromSubmittedProposal_DraftWithOneMilestone` (số tiền = giá, hạn = hôm nay VN + days, 5/2, portfolio `none` khi NDA, `allowed` khi public, version 1, có `contract_versions` v1)
  - `TestContractCreate_NotOwner_NotFound`, `TestContractCreate_RejectedOrPendingReconfirmProposal_InvalidState`, `TestContractCreate_SecondLive_ContractExists`, `TestContractCreate_JobNotOpen_InvalidState`
  - `TestContractUpdate_ChangedTerms_NewVersionBackToDraft`, `TestContractUpdate_SameTerms_NoNewVersion`, `TestContractUpdate_Freelancer_NotFoundOrForbidden`
  - `TestContractSetParty_Sent_NewVersionAndChangedEventToOtherParty`, `TestContractSetParty_ClientBackground_ValidationError`
  - `TestContractSend_Draft_SentWithEvent` (payload chỉ có khoá cho phép: kiểm bằng `map[string]any` keys), `TestContractSend_NDAChangedWhileDraft_NewVersion` (Review Focus 3), `TestContractSend_ProposalWithdrawn_InvalidState`
  - `TestContractGet_FreelancerBeforeFirstSend_NotFound`, `TestContractGet_Stranger_NotFound`, `TestContractGet_Moderator_Full`, `TestContractGet_HasPreviousTermsAfterEdit`
  - `TestContractMine_RoleFilter_FreelancerSeesOnlySent`
- [ ] **Step 2:** chạy ⇒ FAIL.
- [ ] **Step 3:** code. Mọi thao tác ghi: `lockJob` trước rồi `LockContract` (cùng thứ tự với Close ở T4 để không deadlock). Ngày "hôm nay" theo `vnLoc`.
- [ ] **Step 4:** PASS (`go test -race ./internal/usecase -run Contract`); commit `feat(job-service): draft, edit, party info and send a contract`.

### Task 4: Ký, từ chối, huỷ; hook đóng/xoá job; đọc job đã thuê; khoá NDA

**Files:**
- Modify: `usecase/contract_usecase.go`, `usecase/job_usecase.go` (`Close`, `Delete`), `usecase/access.go`, `usecase/nda_usecase.go` (`PreviewNDAVersion`, `CreateNDAVersion` → `nextNDA`)
- Test: `usecase/contract_integration_test.go`, `usecase/access_integration_test.go`, `usecase/nda_versions_integration_test.go`

**Interfaces — Produces:**
- `(u) Sign(ctx, v Viewer, id uuid.UUID, version int, hashHex, userAgent string) (*ContractView, error)` — luật D7; hash 64 hex sai định dạng ⇒ 400 `fields.contract_hash`.
- `(u) Decline(ctx, v Viewer, id uuid.UUID, reason string) (*ContractView, error)` — freelancer, `sent`, lý do 1–500 (`shown`).
- `(u) Cancel(ctx, v Viewer, id uuid.UUID, reason string) (*ContractView, error)` — client khi `draft|sent`; bất kỳ bên nào khi `signed`; khác ⇒ 409.
- `cancelLiveContract(ctx, tx, j *entity.Job, actorRole, reason string, now time.Time) error` — gọi trong `Close` (sau khi job đổi `closed`) và `Delete`; chỉ huỷ `draft|sent`.
- `readAccess`: thêm nhánh trước `j.Status != statusOpen`: `j.Status == statusClosed && v != nil` và `s.HiredOn(ctx, j.ID, v.AccountID)` ⇒ `AccessFull` (lỗi ⇒ `AccessNone` + err).
- `nextNDA`/`PreviewNDAVersion`: `tx.HasSentContract(jobID)` ⇒ `ErrNDALockedByContract` (kiểm sau quyền chủ job, trước luật nội dung).

- [ ] **Step 1:** test:
  - `TestContractSign_BothSameVersion_SignedJobHiredAndEvents` (job `closed`, `close_reason='hired'`; `job.contract_signed` tới cả hai; `job.closed` với `applicant_ids` không có người được thuê; chuỗi trạng thái trong `contract_status_log`)
  - `TestContractSign_OneParty_PartySignedEventToOther`, `TestContractSign_StaleVersionOrHash_ContractChanged`, `TestContractSign_MissingPartyInfo_PartyInfoRequired`, `TestContractSign_NDAJobFreelancerWithoutCurrentNDA_NDARequired`, `TestContractSign_Twice_Idempotent`, `TestContractSign_Draft_InvalidState`
  - `TestContractSign_SignaturesOnDifferentVersions_StaysSent` (Review Focus 1), `TestContractSign_BothPartiesConcurrently_SignedOnce` (Review Focus 4: hai goroutine, đếm `job.contract_signed` trong outbox = 1)
  - `TestContractDecline_Sent_DeclinedEventToClient_ThenNewContractAllowed`, `TestContractCancel_ClientBeforeSign_CancelledEventOnlyIfSeen`, `TestContractCancel_FreelancerBeforeSign_Forbidden`, `TestContractCancel_EitherAfterSign_Cancelled`
  - `TestJobClose_LiveContract_CancelledAndAnnounced` (Review Focus 2), `TestJobDelete_DraftContract_Cancelled_NoEvent`
  - `TestReadAccess_HiredFreelancerClosedJob_Full`, `TestReadAccess_DeclinedFreelancerClosedJob_None`, `TestJob_Get_HiredFreelancerNDAJob_Logged`
  - `TestCreateNDAVersion_ContractSent_LockedByContract`, `TestPreviewNDAVersion_ContractSent_LockedByContract`, `TestCreateNDAVersion_ContractDraft_Allowed`
- [ ] **Step 2:** FAIL. **Step 3:** code. **Step 4:** PASS với `-race`; toàn bộ `./...` vẫn xanh.
- [ ] **Step 5:** commit `feat(job-service): sign, decline and cancel contracts; NDA lock (4B)`.

### Task 5: Hash chain, neo, consumer, proof

**Files:**
- Create: `usecase/chain.go` (`ChainEventHash`, `VerifyChainEvents`), `usecase/merkle.go` + `merkle_test.go` (chép nguyên từ dispute, thêm comment `ponytail:` bản thứ 3), `usecase/chain_usecase.go`, `usecase/chain_integration_test.go`, `queue/consumer.go`, `queue/consumer_test.go`
- Modify: `queue/relay.go` (+ test), `config/config.go` (+ test), `main.go`

**Interfaces — Produces:**
- `ChainEventHash(prev []byte, e entity.ChainEvent) []byte` — canonical `{"subject_type","subject_id","seq","kind","payload_hash"(hex),"created_at"(RFC3339Nano UTC)}` theo thứ tự đó.
- `NewChainUsecase(store *repository.Store, retryAfter time.Duration, explorerURL string) *ChainUsecase`; `(u) Run(ctx) (int, error)` = dựng chuỗi (giới hạn 5.000 dòng mỗi nguồn mỗi vòng, sắp `(at, kind, source_key)`, `payload_hash` = SHA-256 của JSON payload sau khi unmarshal vào `map[string]any` rồi `json.Marshal` lại) → re-request batch cũ → batch mới (≤ 10.000 lá) + enqueue `anchor.requested` (payload như dispute `anchorRequested`).
- `(u) ApplyConfirmed(ctx, payload []byte) error`, `(u) ApplyFailed(ctx, payload []byte) error` (batch lạ hay root lệch: không đổi gì, nil; payload hỏng: `queue.ErrPermanent`).
- `(u) ContractProof(ctx, id uuid.UUID) (*Proof, error)` (công khai; hợp đồng không có ⇒ `ErrNotFound`); `(u) JobProof(ctx, v Viewer, jobID uuid.UUID) (*Proof, error)` (chủ job, moderator; khác ⇒ `ErrNotFound`). `Proof{SubjectType, SubjectID, Scheme string; Events []ProofEvent}`; `ProofEvent{Seq int; Kind, PayloadHash, CreatedAt, EventHash string; Anchor *EventAnchor}` (`EventAnchor`, `ProofNode` như dispute).
- `queue.ErrPermanent`; `queue.RunConsumer(ctx, url string, handlers map[string]func(context.Context, []byte) error)`: queue bền `job-service.anchors` bind `anchor.confirmed`, `anchor.failed` trên `fdasmart.events`; ack khi nil hoặc `ErrPermanent`; lỗi khác: lần đầu nack requeue, đã giao lại thì ack + log (D14); tự nối lại sau 3 giây.
- `queue.RunOutboxRelay`: publish `mandatory=false` khi routing key là `anchor.requested` (`bestEffortKeys`), còn lại như cũ; `RabbitPublisher.Publish` nhận thêm `mandatory bool`.
- Config: `ANCHOR_INTERVAL` (10m), `ANCHOR_RETRY_AFTER` (15m), `EXPLORER_URL` (`https://testnet.snowtrace.io`), cả hai duration > 0 (không thì `config.Load` lỗi).
- `main.go`: goroutine `every(ctx, cfg.AnchorInterval, chain.Run)` (chạy một lần lúc khởi động) và consumer; dừng trước khi đóng pool như relay.

- [ ] **Step 1:** test: `TestMerkle*` (chép), `TestChainEventHash_FieldOrderPinned` (vector cố định), `TestChainRun_BuildsPerSubjectChainsInOrder_Idempotent` (NDA v1, 2 chữ ký, 1 log, hợp đồng v1–v2 + 2 chữ ký + status: seq 1..n đúng thứ tự, chạy lại không thêm), `TestChainRun_BatchesAndEnqueuesAnchorRequested`, `TestChainRun_StaleBatchRerequested`, `TestChainApplyConfirmed_WrongRootOrForeignBatch_Ignored`, `TestContractProof_NoAccountIDsOrPII` (JSON không chứa account id, tên, địa chỉ, IP), `TestJobProof_Stranger_NotFound`, `TestConsumer_Decide*` (bảng ack/requeue), `TestRelay_AnchorRequestedUnroutable_DoesNotBlockJobEvents` (Review Focus 5), `TestConfig_AnchorDurations_MustBePositive`.
- [ ] **Step 2:** FAIL. **Step 3:** code. **Step 4:** PASS (`-race`).
- [ ] **Step 5:** commit `feat(job-service): hash chain, Merkle anchoring and public contract proof`.

### Task 6: Handler và gateway

**Files:**
- Create: `handler/contracts.go`; Modify: `handler/handler.go` (route, `fail()`), `main.go`; Test: `handler/handler_test.go`
- Modify: `services/api-gateway/internal/proxy/proxy.go`, `proxy_test.go`

**Interfaces:**
- Route theo D17. `fail()`: `ErrContractExists` 409 `CONTRACT_EXISTS`, `ErrContractChanged` 409 `CONTRACT_CHANGED`, `ErrPartyInfoRequired` 400 `PARTY_INFO_REQUIRED`, `ErrNDALockedByContract` 409 `NDA_LOCKED_BY_CONTRACT`.
- Response hợp đồng: `contract_hash` và `nda.hash` là hex; chữ ký không có IP/UA/hash. `handler.New` nhận thêm `*usecase.ContractUsecase`, `*usecase.ChainUsecase`.
- `GET /contracts/:id/proof` dùng `optionalIdentity`.
- Gateway: `api.Get("/contracts/:id/proof", job)` trước vòng RequireAuth; thêm `/contracts`, `/contracts/*`, `/me/contracts`, `/me/contracts/*` vào danh sách RequireAuth của job-service; comment đầu file.

- [ ] **Step 1:** test handler: `TestHandler_ContractRoutes_RequireIdentity`, `TestHandler_ContractProof_Public`, `TestHandler_ContractErrors_MapToCodes` (4 mã mới), `TestHandler_ContractSignature_NoIPOrUserAgent`; proxy: `TestRoutes_Contracts_RequireAuth_ProofPublic`.
- [ ] **Step 2:** FAIL. **Step 3:** code. **Step 4:** PASS (`go test ./...` ở job-service và api-gateway).
- [ ] **Step 5:** commit `feat(job-service): contract routes` và `feat(api-gateway): route /contracts to job-service`.

### Task 7: notification-service — 6 loại thông báo

**Files:** Modify `services/notification-service/internal/usecase/build.go` (+ test), `internal/consumer/consumer.go` (bindings), README.

- 6 hằng `TopicContract*` (cùng tên key như job-service); `contractNotifications(kind, payload)`: mỗi `recipient_ids` một thông báo, `Data` = `{job_id, job_title, contract_id, version}` (version dạng chuỗi như `nda_version_created`); thiếu `contract_id` ⇒ `ErrPermanent`.
- [ ] **Step 1:** test `TestBuildNotifications_ContractEvents_OneEachRecipient`, `TestBuildNotifications_ContractEvent_ExtraKeysIgnored`, `TestBuildNotifications_ContractEvent_NoContractID_Permanent`, binding list có đủ 6 key.
- [ ] **Step 2–4:** FAIL → code → PASS. **Step 5:** commit `feat(notification-service): contract notifications`.

### Task 8: Web — `lib/contracts.ts` và thông báo

**Files:** Create `apps/web/lib/contracts.ts`, `lib/contracts.test.ts`; Modify `lib/notifications.ts` (+ test), `lib/nav.ts` nếu cần.

**Interfaces — Produces:**
- Kiểu `Contract`, `Milestone`, `ContractParty`, `ContractView`, `ContractListItem`, `ContractInput`, `PartyInput`, `RightsKind`, `Portfolio`, `ContractStatus`.
- Hook React Query: `useContract(id)`, `useMyContracts(role)`, `useJobContracts(jobId)`, `useContractProof(id)`; hàm `createContract(jobId, proposalId)`, `updateContract(id, input)`, `sendContract(id)`, `setParty(id, input)`, `signContract(id, version, hash)`, `declineContract(id, reason)`, `cancelContract(id, reason)`.
- `validateContract(input, today)` và `validateParty(input, role)` cùng luật D5 (gồm cấm ký tự Cf, mirror `shown`), trả `Record<string,string>` khoá như server (`milestones.0.amount_vnd`).
- `termsChanges(prev, cur)` → danh sách `{field, before, after}` cho màn so sánh version.
- `notifications.ts`: câu chữ VI/EN cho 6 kind; `notificationTarget` trả `{tab: 'contracts', contractId}`; `OpenRequest` thêm `contractId?`.

- [ ] **Step 1:** test vitest cho validate (mỗi luật một ca), `termsChanges`, câu chữ và đích của 6 kind.
- [ ] **Step 2–4:** FAIL → code → PASS. **Step 5:** commit `feat(web): contract client and notifications`.

### Task 9: Web — trình soạn hợp đồng (client) từ trang ứng viên

**Files:** Create `apps/web/app/components/contracts/ContractEditor.tsx` (+ test); Modify `app/components/client/JobApplicantsView.tsx` (+ test).

- Nút **"Thuê" / "Hire"** trên đề xuất `submitted`, không bị loại, không chờ xác nhận lại, khi job `open` và chưa có hợp đồng sống; bấm ⇒ `createContract` rồi mở editor. Đề xuất có hợp đồng ⇒ huy hiệu trạng thái + nút "Mở hợp đồng".
- Editor: milestone 1–5 (thêm/xoá, `MoneyInput`, `<input type="date">`, nghiệm thu, số lần sửa), thẻ chọn quyền với giải thích ngắn VI/EN, license term/territory/field, portfolio, thông tin pháp lý của client; job `anonymous` có cảnh báo; nút Lưu (PUT, rồi PUT party) và Gửi (validate trước, gọi send). Hiện câu chữ bắt buộc D18.
- [ ] **Step 1:** test: nút Thuê hiện/ẩn đúng điều kiện; validate chặn gửi và hiện lỗi theo trường; cảnh báo ẩn danh; Gửi gọi đúng thứ tự API; 409 `CONTRACT_EXISTS` hiện thông báo.
- [ ] **Step 2–4:** FAIL → code → PASS. **Step 5:** commit `feat(web): hire from the applicants page with a contract editor`.

### Task 10: Web — màn Hợp đồng, xoá mockup, khoá NDA

**Files:** Create `apps/web/app/components/contracts/{ContractsView,ContractDetail}.tsx` (+ test); Modify `app/components/workspace/DashboardView.tsx` (route `contracts` cho cả hai vai, `openContract` qua `requestOpen`, URL `?contract=` qua `lib/nav.ts`), `app/components/nda/NdaVersionDialog.tsx` (+ test); Delete `app/components/workspace/ContractsManagementView.tsx` và test/chuỗi của nó; đổi nhãn menu "Smart Contracts" thành "Contracts".

- Danh sách: `FilterTabs` theo vai (Tôi thuê / Tôi được thuê) và trạng thái; `ProjectCard` mỗi hợp đồng.
- Chi tiết (`DetailsLayout`): văn bản (giữ xuống dòng), version, hash rút gọn, "Thay đổi so với version trước" (`termsChanges`), thông tin pháp lý của mình (form) và của bên kia (chỉ đọc), chữ ký mỗi bên trên version hiện tại, ô "Tôi đã đọc và đồng ý" + Ký (gửi `version` và `contract_hash` đang hiện; 409 `CONTRACT_CHANGED` ⇒ tải lại và báo), Từ chối (freelancer), Huỷ (theo D2), trạng thái neo từ proof (chưa neo / đã neo + link explorer).
- `NdaVersionDialog`: `NDA_LOCKED_BY_CONTRACT` ⇒ "Hợp đồng đã gửi cho freelancer. Sửa hợp đồng (đưa về nháp) rồi mới tạo phiên bản NDA mới; hai bên sẽ phải ký lại."
- [ ] **Step 1:** test: ký cần tick; 409 tải lại; freelancer có Từ chối, client không; Huỷ đúng vai/trạng thái; câu chữ bắt buộc; dialog NDA hiện câu khoá; không còn import `ContractsManagementView`.
- [ ] **Step 2–4:** FAIL → code → PASS; `npx tsc --noEmit`, `npm run lint`, `npx vitest run`, `npm run build` xanh.
- [ ] **Step 5:** commit `feat(web): contracts screen replaces the mockup; NDA lock notice`.

### Task 11: Script kiểm chứng, E2E, kiểm tra toàn bộ

**Files:** Create `services/job-service/scripts/verify_contract_proof.py` (chép `dispute-service/scripts/verify_proof.py`, đổi JSON chuẩn của event và endpoint `/api/v1/contracts/<id>/proof`); Modify `services/asset-service/test/e2e/e2e_job.py` (đoạn 21a–21n), `compose.e2e.yml` (job-service `ANCHOR_INTERVAL: 5s`, `ANCHOR_RETRY_AFTER: 15s`), README E2E.

- E2E 21: tạo từ đề xuất (201, v1) → freelancer GET trước gửi 404 → sửa (v2) → gửi → freelancer thấy + thông báo `job.contract_sent` → hai bên điền thông tin → client ký → freelancer đổi địa chỉ (v mới) → client ký version cũ 409 `CONTRACT_CHANGED` → ký đủ → `signed`, job `closed/hired`, ứng viên khác nhận `job.closed`, freelancer đọc được job đã đóng (job NDA) → hợp đồng thứ hai trên job khác: `sent` ⇒ tạo NDA mới 409 `NDA_LOCKED_BY_CONTRACT` → từ chối ⇒ client nhận thông báo → huỷ → proof: chờ mọi event `ANCHORED` (≤ 90 giây) → `verify_contract_proof.py --rpc <anvil> --anchor-address 0x2361…` exit 0 → proof không chứa id tài khoản/tên/địa chỉ → `DELETE` trên `contract_signatures` bị trigger chặn.
- [ ] **Step 1:** dựng `p3e2e` (thêm `anvil`, `blockchain-service` vào danh sách service của E2E job), build lại job-service, notification-service, api-gateway; migrate.
- [ ] **Step 2:** chạy `e2e_job.py` (đoạn mới + cũ), `e2e_p3.py`, `e2e_dispute.py`, `e2e_escrow.py`; ghi số assert thật.
- [ ] **Step 3:** Go cả bốn module đụng tới (`job-service` có `-race` + coverage usecase, `api-gateway`, `notification-service`), web đủ bộ.
- [ ] **Step 4:** commit `test(job-service): contract E2E and proof verifier`.

### Task 12: Tài liệu và dừng

**Files:** Modify `services/job-service/HANDOVER.md` (trạng thái, nguyên tắc 35+, bản đồ code, API, sự kiện, bẫy, việc còn mở, bảng UAT U36+), `docs/decisions/017-contracts-nda-lock-chain.md` (Proposed), `docs/backlog/2026-10-19-job-workflow-requests.md` (Đợt 2 phần A: đã làm), `services/notification-service/README.md`.

- UAT đề xuất: U36 thuê từ trang ứng viên; U37 freelancer nhận, điền, ký; U38 đổi thông tin làm chữ ký cũ hết hiệu lực; U39 job đóng `hired`, ứng viên khác được báo, freelancer vẫn đọc job; U40 khoá NDA; U41 từ chối/huỷ; U42 proof + script.
- [ ] **Step 1:** viết tài liệu. **Step 2:** `graphify update .`. **Step 3:** commit `docs(job-service): contracts (Đợt 2 phần A), ADR-017 proposed`.
- [ ] **Step 4:** báo cáo owner với số liệu thật, dừng.
