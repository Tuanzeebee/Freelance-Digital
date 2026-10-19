# Đợt 0: nền thông báo + vá xác thực WebSocket — kế hoạch thực hiện

> **Cho agent thực hiện:** BẮT BUỘC dùng sub-skill superpowers:subagent-driven-development (khuyến nghị) hoặc superpowers:executing-plans, làm lần lượt từng task. Các bước dùng checkbox (`- [ ]`). **Dừng lại cho owner duyệt plan rồi mới code. Code xong T8 thì dừng; không push, không merge.**

**Mục tiêu:** khi có đề xuất mới, đề xuất bị rút hoặc job bị đóng/gỡ, đúng người nhận được thông báo thật:
- thông báo được lưu lại, đọc được qua REST;
- được đẩy realtime qua WebSocket có xác thực;
- hiện trên chuông ở header web.

Lỗ hổng `GET /ws/:user_id` (ai cũng nghe được thông báo của người khác) bị gỡ.

**Kiến trúc:**
- job-service ghi sự kiện vào outbox trong cùng transaction với thay đổi, relay publish lên `fdasmart.events`.
- notification-service tiêu thụ sự kiện, lưu vào Postgres với khoá chống trùng, rồi fan-out sang mọi pod để đẩy qua hub WS.
- Gateway là cửa vào duy nhất: kiểm JWT lấy từ subprotocol, rồi proxy WS tới notification-service bằng header `X-User-*` đã ký HMAC.

**Tech stack:** Go 1.26 + Fiber v2 + pgx + amqp091-go + golang-migrate · gofiber/websocket v2 · Next.js 14 + React Query + Vitest · E2E Python (chỉ stdlib) trên `p3e2e`.

**Spec:** [docs/superpowers/specs/2026-10-19-dot0-thong-bao-design.md](../specs/2026-10-19-dot0-thong-bao-design.md). Các mã D1–D14 bên dưới trỏ vào spec này. Backlog nguồn: [2026-10-19-job-workflow-requests.md](../../backlog/2026-10-19-job-workflow-requests.md).

## Global Constraints

- **Dependency:** chỉ thêm đúng những gì D12 cho phép:
  - `github.com/gofiber/websocket/v2 v2.2.1` vào api-gateway, cộng `github.com/fasthttp/websocket` ở đúng phiên bản mà module đó kéo theo;
  - `github.com/jackc/pgx/v5 v5.9.2` và `packages/go-auth` (replace `../../packages/go-auth`) vào notification-service;
  - `github.com/rabbitmq/amqp091-go v1.13.0` vào job-service.
  - Web không thêm gì. Muốn thêm thứ khác thì dừng lại hỏi owner.
- **Kiến trúc service:** layer `handler → usecase → repository → entity`; không service nào gọi thẳng service khác (chỉ qua gateway hoặc queue).
- **Lỗi:** luôn wrap kèm context (`fmt.Errorf("usecase.X: %w", err)`).
- **SQL:** chỉ dùng tham số. Schema chỉ đổi qua migration.
- **Response:** envelope `{success, data, error, meta{timestamp, request_id}}`.
- **Bí mật:**
  - Không log token, không log header `Sec-WebSocket-Protocol`, không chuyển token xuống service.
  - `INTERNAL_HMAC_SECRET` là bắt buộc khi `APP_ENV=production`; ở dev giữ mặc định `dev-internal-secret`, giống các service khác.
- **Payload sự kiện:** chỉ chứa các khoá liệt kê ở spec §3. Tuyệt đối không có mô tả, deliverables, cover letter, giá hay số ngày.
- **Trước khi sửa job-service:** đọc `services/job-service/HANDOVER.md`; các rule cũ vẫn áp dụng.
- **Test Go:**
  - Chạy trong docker, vì AppControl chặn `go test` trên host. Dùng `golang:1.26-alpine` với `GOTOOLCHAIN=local`; chạy `-race` thì dùng `golang:1.26` với `CGO_ENABLED=1`.
  - Build và test lần lượt từng module, không chạy song song.
  - Test tích hợp chỉ chạy trên Postgres dùng một lần (`job-test-pg`, `notif-test-pg`), không bao giờ trên DB dev.
  - Tên test theo dạng `TestUsecaseName_Scenario_ExpectedResult`. Coverage usecase ≥ 80%.
- **E2E:** chỉ chạy trên `p3e2e`, không đụng stack `freelance-digital-*`. Python chỉ dùng stdlib, ghi file với `newline=''`.
- **Commit:**
  - Theo Conventional Commits, scope là tên service: `job-service`, `notification-service`, `api-gateway`, `web`, `e2e`, `docs`.
  - Kết thúc bằng `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
  - File giữ nguyên kiểu xuống dòng (CRLF/LF) đang có.
  - Sửa code xong thì chạy `graphify update .`.

## Review Focus

1. **Token hết hạn khi đang nối.** Gateway đóng socket với mã `4001`, web refresh một lần rồi nối lại. Nếu refresh thất bại, web dừng hẳn, không lặp nối lại liên tục. Test: `TestWS_TokenExpiry_Closes4001` (T5), `useNotificationSocket: close 4001 → refresh rồi nối lại` và `refresh thất bại → không nối lại` (T6).
2. **RabbitMQ chết lúc job-service khởi động hoặc giữa chừng.** API vẫn trả 201, dòng outbox nằm chờ và được gửi khi broker sống lại. Relay chết giữa lúc publish và lúc đánh dấu khiến một message bị gửi hai lần; hộp thư vẫn chỉ có một dòng. Test: `TestRunOutboxRelay_BrokerDown_RowsStayPendingThenDrain` (T1), `TestIngest_SameMessageTwice_OneRowOnePush` (T3), E2E 18i và 18j (T7).
3. **Freelancer nộp → rút → nộp lại → rút trên cùng job.** Client nhận đúng 2 thông báo rút. Gọi rút lặp lại trên đề xuất đã rút thì không sinh thêm sự kiện. Test: `TestWithdraw_ResubmitCycle_OneEventPerTransition` (T2).
4. **Lối cũ và header giả.** `GET /ws/<id của người khác>` gọi thẳng vào 8085 trả 404. Gọi `/ws` với `X-User-ID` tự đặt mà không có chữ ký trả 401. Test: `TestHandler_OldWSPath_404`, `TestWS_UnsignedUserHeader_401` (T4), E2E 18d.
5. **Tiêu đề job hoặc lý do kiểm duyệt có HTML, emoji hay rất dài.** Web hiển thị như chữ thường, không chạy markup, và cắt bớt bằng CSS (`line-clamp-2`). Test: `NotificationBell: tiêu đề có markup hiện như text` (T6).

---

### Task 1: job-service — outbox, publisher và relay

**Files:**
- Tạo `services/job-service/migrations/0006_outbox.{up,down}.sql`.
- Tạo `services/job-service/internal/repository/outbox.go`.
- Tạo `services/job-service/internal/queue/{rabbitmq.go,relay.go}`.
- Sửa `services/job-service/internal/config/config.go`, `services/job-service/main.go` và `go.mod`.
- Sửa `docker-compose.yml` (khối `job-service`).
- Test:
  - `internal/repository/outbox_integration_test.go`
  - `internal/queue/relay_test.go`
  - `internal/config/config_test.go`

**Interfaces (sinh ra):**
- `func (t *Tx) Enqueue(ctx context.Context, exchange, routingKey string, payload []byte) error`
- `func (s *Store) PublishPending(ctx context.Context, batch int, publish func(id uuid.UUID, exchange, routingKey string, payload []byte) error) (int, error)`: bản chép của `services/dispute-service/internal/repository/store.go` (từ dòng 475), đổi schema thành `job`.
- Gói `queue`:
  - `const ExchangePlatformEvents = "fdasmart.events"`
  - `type Publisher interface { Publish(ctx context.Context, exchange, routingKey string, body []byte, messageID string) error }`
  - `func NewRabbitPublisher(url string) *RabbitPublisher`: **chỉ dial ở lần publish đầu**, dial lại khi kết nối chết. Constructor không trả lỗi, để job-service vẫn khởi động khi broker chết.
  - `func (p *RabbitPublisher) Close() error`
  - `type OutboxStore interface { PublishPending(...) (int, error) }`
  - `func RunOutboxRelay(ctx context.Context, store OutboxStore, pub Publisher, interval time.Duration)`: bản chép của relay trong dispute-service nhưng bỏ metrics. Khi lỗi, chờ `5 * time.Second` trước vòng sau; khi batch đầy (100), chạy vòng sau ngay.
- `config.Config.RabbitURL`: lấy từ `RABBITMQ_URL`, mặc định `amqp://guest:guest@rabbitmq:5672/`. Nếu `APP_ENV=production` mà URL có `guest:guest@` thì `Load()` trả lỗi.

**Các bước:**

- [ ] **Bước 1: viết test (đang fail).**
  ```text
  TestPublishPending_PublishesInSeqOrderAndMarksThem: enqueue 3 → publish nhận id theo seq tăng dần; cả 3 có published_at; lần gọi sau trả 0
  TestPublishPending_StopsAtFirstFailure_KeepsRestPending: publish lỗi ở dòng 2 → trả (1, err); dòng 2 attempts=1; dòng 2 và 3 vẫn published_at IS NULL
  TestPublishPending_TwoRelaysConcurrently_NoRowTwice: 2 goroutine × 50 dòng → tổng số lần publish == 50
  TestEnqueue_RolledBackTx_LeavesNoRow: InTx trả lỗi sau Enqueue → count(job.outbox) == 0
  TestRunOutboxRelay_BrokerDown_RowsStayPendingThenDrain: publisher giả lỗi 2 lần rồi thành công → cuối cùng mọi dòng đều đã publish; không mất dòng nào
  TestConfig_ProductionGuestRabbitURL_Refused: APP_ENV=production, không đặt RABBITMQ_URL → Load() trả lỗi
  TestMigration0006_DownWithPending_Refuses: còn dòng chưa publish → down báo lỗi 'refusing'
  ```
- [ ] **Bước 2: chạy test, xác nhận fail.** Dựng `job-test-pg` và chạy migration như HANDOVER §5. Lệnh:
  ```bash
  MSYS_NO_PATHCONV=1 docker run --rm --network job-test -v "$(pwd -W):/src" -v gomodcache:/go/pkg/mod \
    -w /src/services/job-service -e GOTOOLCHAIN=local -e TEST_DATABASE_URL='postgres://t:t@job-test-pg:5432/t?sslmode=disable' \
    golang:1.26-alpine go test ./internal/repository/ ./internal/queue/ ./internal/config/ -run 'Outbox|PublishPending|Enqueue|Relay|RabbitURL|0006' -v
  ```
  Kết quả mong đợi: FAIL vì `Enqueue` và `PublishPending` chưa tồn tại.
- [ ] **Bước 3: viết code.**
  - Migration theo spec §3.
  - Repo, gói queue và config theo Interfaces ở trên.
  - `main.go`: tạo publisher, chạy `go queue.RunOutboxRelay(ctx, store, pub, time.Second)`, `defer pub.Close()`.
  - Compose: thêm `RABBITMQ_URL: amqp://guest:guest@rabbitmq:5672/` và `depends_on: rabbitmq: condition: service_healthy`.
- [ ] **Bước 4: chạy lại lệnh ở bước 2.** Mong đợi: PASS. Sau đó chạy `go vet ./...` và `go test ./... -race` (image `golang:1.26`, `CGO_ENABLED=1`).
- [ ] **Bước 5: commit** `feat(job-service): transactional outbox and RabbitMQ relay`.

### Task 2: job-service — phát 3 sự kiện từ usecase

**Files:**
- Tạo `services/job-service/internal/usecase/events.go`.
- Sửa `internal/usecase/{proposal_usecase.go,job_usecase.go}`.
- Sửa `internal/repository/proposals.go` (thêm 2 hàm đọc).
- Test: `internal/usecase/events_integration_test.go`.

**Interfaces:**
- Dùng: `Tx.Enqueue` và `queue.ExchangePlatformEvents` từ T1.
- Sinh ra:
  - Các routing key `TopicProposalSubmitted = "job.proposal_submitted"`, `TopicProposalWithdrawn = "job.proposal_withdrawn"`, `TopicJobClosed = "job.closed"`.
  - `type jobEvent struct`: các khoá JSON đúng như spec §3; `SchemaVersion = 1`; các trường không áp dụng thì `omitempty`, riêng `applicant_ids` luôn có mặt trong `job.closed`.
  - `func enqueueJobEvent(ctx context.Context, tx *repository.Tx, key string, ev jobEvent) error`: tự gán `EventID` và `OccurredAt` (UTC).
  - `func (t *Tx) SubmittedFreelancerIDs(ctx context.Context, jobID uuid.UUID) ([]uuid.UUID, error)`: chỉ lấy `status='submitted'`, không giới hạn số lượng.
  - `func (t *Tx) JobRef(ctx context.Context, id uuid.UUID) (clientID uuid.UUID, title string, err error)`: không khoá, đọc được cả job đã soft-delete.
- **Quy tắc phát** (đều trong transaction sẵn có):
  - `Submit`: phát ngay sau khi `InsertProposal` thành công.
  - `Withdraw`: chỉ phát khi trạng thái thật sự đổi từ `submitted` sang `withdrawn`. Thông tin job lấy từ `JobRef`.
  - `Close`: chỉ phát khi job thật sự chuyển sang `closed`.
    - `closed_by` = `owner`, hoặc `moderation` nếu người đóng không phải chủ job.
    - `reason` chỉ có khi `moderation`, là lý do đã trim và **không** kèm tiền tố `moderation: `.
  - `Delete`: chỉ phát `job.closed` (`closed_by=owner`) khi job đang `open` **và** có ít nhất một đề xuất `submitted`.

**Các bước:**

- [ ] **Bước 1: viết test (đang fail).** Đọc payload từ `job.outbox` theo `routing_key`.
  ```text
  TestSubmit_Success_EnqueuesProposalSubmitted: payload có đúng các khoá {event_id,schema_version,job_id,job_title,client_id,proposal_id,freelancer_id,occurred_at}
  TestSubmit_Rejected_NoEvent: ErrAlreadyApplied, ErrNDARequired, ErrOwnJob → count(outbox)==0
  TestWithdraw_ResubmitCycle_OneEventPerTransition: nộp, rút, nộp, rút, rút → đúng 2 dòng job.proposal_withdrawn
  TestClose_Owner_EnqueuesApplicantsOnlyLive: 2 đề xuất submitted + 1 withdrawn → applicant_ids có 2 id; closed_by=owner; không có reason
  TestClose_Moderator_ReasonWithoutPrefix: lý do "spam link" → reason=="spam link"; closed_by=moderation; jobs.close_reason vẫn là "moderation: spam link"
  TestClose_AlreadyClosed_NoEvent
  TestClose_NoApplicants_EventWithEmptyList: applicant_ids == [] (không phải null)
  TestClose_300Applicants_OneEventAllIDs
  TestDelete_OpenJobWithApplicants_EnqueuesClosed / TestDelete_DraftOrNoApplicants_NoEvent
  TestEvents_NDAJob_PayloadHasNoConfidentialFields: payload không chứa description, deliverables, cover_letter, price_vnd, days, và không chứa chuỗi mô tả của job
  ```
- [ ] **Bước 2: chạy test, xác nhận fail.** Dùng lệnh ở T1 bước 2 với `./internal/usecase/ -run 'Event|Submit_|Withdraw_|Close_|Delete_'`. Mong đợi: FAIL.
- [ ] **Bước 3: viết code** theo Interfaces và Quy tắc phát.
- [ ] **Bước 4: chạy toàn bộ `./...` của job-service với `-race`.** Mong đợi: PASS, cả các test cũ của P0 và S2. Coverage usecase vẫn ≥ 80% (`go test -cover ./internal/usecase/`).
- [ ] **Bước 5: commit** `feat(job-service): publish proposal and job-closed events`.

### Task 3: notification-service — lưu thông báo, ingest và consumer

**Files:**
- Tạo `services/notification-service/migrations/0001_notifications.{up,down}.sql`.
- Tạo trong `services/notification-service/internal/`:
  - `config/config.go`, `db/postgres.go` (chép từ job-service);
  - `entity/notification.go`;
  - `repository/store.go`;
  - `usecase/{build.go,notification_usecase.go,errors.go}`.
- Viết lại `internal/consumer/consumer.go`.
- Sửa `go.mod`.
- Test:
  - `usecase/build_test.go`, `usecase/notification_usecase_test.go` (dùng store giả);
  - `repository/store_integration_test.go`;
  - `consumer/consumer_test.go` (bỏ hai test `BuildNotification` cũ; trường hợp của chúng chuyển sang `build_test.go`).

**Interfaces (sinh ra):**
- `entity.Notification{ID uuid.UUID; RecipientID uuid.UUID; Kind string; Data map[string]any; SourceEventID string; CreatedAt time.Time; ReadAt *time.Time}`.
  - Thẻ JSON: `id`, `kind`, `data`, `created_at`, `read_at`.
  - `RecipientID` và `SourceEventID` mang `json:"-"`.
- `usecase.BuildNotifications(exchange, routingKey string, payload []byte, messageID string) ([]entity.Notification, error)`:
  - hàm thuần, mapping theo bảng ở spec §3;
  - payload hỏng, thiếu người nhận hoặc routing key lạ thì trả `ErrPermanent`;
  - `messageID` rỗng thì dùng hex của sha256(exchange + "|" + routingKey + "|" + payload).
- `usecase.Pusher interface { Push(ctx context.Context, n entity.Notification) }`. Mặc định là no-op; T4 sẽ thay bằng fan-out.
- `usecase.NotificationUsecase`:
  - `NewNotificationUsecase(store Store, push Pusher) *NotificationUsecase`
  - `Ingest(ctx, exchange, routingKey string, payload []byte, messageID string) error`: chỉ `Push` các dòng **mới chèn**.
  - `List(ctx, recipient uuid.UUID, cursor string, limit int) (*Page, error)`:
    - `Page{Items []entity.Notification; NextCursor string; UnreadCount int}`, JSON `items`, `next_cursor,omitempty`, `unread_count`;
    - `limit == 0` nghĩa là 20; ngoài khoảng 1–50 trả `ErrValidation`;
    - cursor hỏng trả `ErrValidation`.
  - `MarkRead(ctx, recipient, id uuid.UUID) (*entity.Notification, error)`: trả `ErrNotFound` khi không tìm thấy hoặc không phải của người gọi.
  - `MarkAllRead(ctx, recipient uuid.UUID) (int, error)`
- `repository.Store`:
  - `InsertMany(ctx, []entity.Notification) ([]entity.Notification, error)`: một câu `INSERT … ON CONFLICT (source_event_id, recipient_id) DO NOTHING RETURNING …`;
  - `List(ctx, recipient uuid.UUID, after *Cursor, limit int)`, `UnreadCount`, `MarkRead(ctx, recipient, id, now)`, `MarkAllRead(ctx, recipient, now)`.
- `consumer.Run(ctx context.Context, url string, ingest func(ctx context.Context, exchange, routingKey string, payload []byte, messageID string) error) error`:
  - Hàng đợi bền `notification-service.events`, dead-letter `notification-service.dlq`.
  - Khai báo cả hai exchange (`asset.events`, `fdasmart.events`), cùng là topic và durable.
  - Bind 3 key `job.*` và 2 key asset.
  - `Decide(err, redelivered)` và vòng nối lại chép từ `services/dispute-service/internal/queue/consumer.go`, gồm `ConsumeForever` (chờ 3 giây giữa các lần nối lại).

**Các bước:**

- [ ] **Bước 1: viết test (đang fail).**
  ```text
  TestBuildNotifications_Table: mỗi dòng của bảng mapping → đúng người nhận, kind, tập khoá data
  TestBuildNotifications_ModerationClose_ApplicantsPlusClient / _OwnerClose_ApplicantsOnly / _EmptyApplicants_None
  TestBuildNotifications_BadJSONOrUnknownKey_ErrPermanent / _MissingMessageID_StableHashFallback
  TestBuildNotifications_DataOnlyAllowlistedKeys: thêm khoá "description" vào payload → không lọt vào data
  TestIngest_SameMessageTwice_OneRowOnePush (store giả + đếm số lần Push)
  TestList_LimitOutOfRange_ErrValidation / _BadCursor_ErrValidation
  TestStore_InsertMany_SameEventTwice_OneRow (integration)
  TestStore_List_KeysetNewestFirstNoOverlap: 45 dòng, trang 20/20/5, không trùng
  TestStore_MarkRead_OthersNotification_NotFound / _Twice_KeepsFirstReadAt
  TestStore_Trigger_UpdateOtherColumn_Rejected / _Delete_Rejected / _Truncate_Rejected
  TestStore_UnreadCount_AfterMarkAllRead_Zero
  TestIngest_300Recipients_AllInserted (integration)
  TestMigration0001_DownWithRows_Refuses
  TestDecide_PermanentAck_TransientRequeueThenDLQ
  ```
- [ ] **Bước 2: chạy test, xác nhận fail.** Dựng `notif-test-pg`, chạy migration với `x-migrations-table=notification_service_schema_migrations`. Lệnh: như T1 bước 2, nhưng network `notif-test`, thư mục `services/notification-service`, và `./...`. Mong đợi: FAIL.
- [ ] **Bước 3: viết code** theo Interfaces và spec §3.
- [ ] **Bước 4: chạy `./...` với `-race`.** Mong đợi: PASS; coverage usecase ≥ 80%.
- [ ] **Bước 5: commit** `feat(notification-service): persist notifications from job and asset events`.

### Task 4: notification-service — REST, WS có xác thực, fan-out và hạ tầng

**Files:**
- Tạo `services/notification-service/internal/handler/{handler.go,response.go}`. `response.go` chép từ job-service.
- Tạo `internal/consumer/fanout.go`.
- Sửa `internal/websocket/hub.go`, `main.go`, `Dockerfile` và `README.md`.
- Sửa `docker-compose.yml` (khối `notification-service`) và `.github/workflows/cd-staging.yml` (`add_entry "notification-service" "." "services/notification-service/Dockerfile"`).
- Test: `handler/handler_test.go`, `websocket/hub_test.go`, `consumer/fanout_test.go`.

**Interfaces:**
- Dùng: `NotificationUsecase` và `Pusher` từ T3.
- Routes (thứ tự đăng ký đúng như sau, tất cả qua `goauth.InternalAuth(cfg.InternalHMACSecret)`):
  1. `GET /me/notifications`
  2. `POST /me/notifications/read-all`
  3. `POST /me/notifications/:id/read`
  4. `GET /ws`: chạy InternalAuth **trước** upgrade, sau đó `hub.Register(accountID)`.
  - `GET /health` không cần xác thực.
  - **Không còn `/ws/:user_id`.**
  - Map lỗi: `ErrValidation` → 400 `VALIDATION_ERROR`; `ErrNotFound` → 404 `NOT_FOUND`; id sai định dạng → 400.
- Hub:
  - `const MaxConnsPerUser = 10`; `var ErrTooManyConnections`.
  - `Register(userID string, c Conn) error`: socket thứ 11 trả lỗi; handler đóng socket đó với mã `4008`.
  - Mỗi conn có một mutex cho thao tác ghi, để `Broadcast` chạy song song vẫn an toàn.
- Fan-out:
  - `consumer.NewFanoutPublisher(url string) *FanoutPublisher` cài `usecase.Pusher`. Nó publish `notification.created` lên `fdasmart.events`, body `{"recipient_id":"…","notification":{…}}`. Lỗi publish chỉ ghi log.
  - `consumer.RunFanout(ctx, url string, b Broadcaster)`: hàng đợi tên do server đặt, exclusive và auto-delete, bind `notification.created`. Mỗi message gọi `Broadcast(recipient, {"type":"notification","notification":{…}})`. Kết nối chết thì nối lại.
- Hạ tầng:
  - Dockerfile: build context là gốc repo, giống job-service, có `COPY packages/go-auth/`.
  - Compose: bỏ `profiles`; `build: {context: ., dockerfile: services/notification-service/Dockerfile}`; env `DATABASE_URL`, `RABBITMQ_URL`, `INTERNAL_HMAC_SECRET: ${INTERNAL_HMAC_SECRET:-dev-internal-secret}`, `APP_ENV: development`; `depends_on` gồm postgres (healthy), rabbitmq (healthy) và migrate (completed).

**Các bước:**

- [ ] **Bước 1: viết test (đang fail).** Header được ký bằng `goauth.NewHeaderSigner("test-secret")`.
  ```text
  TestHandler_NoSignature_401: cả 4 route
  TestWS_UnsignedUserHeader_401: chỉ có X-User-ID, không có chữ ký → 401, không upgrade
  TestHandler_OldWSPath_404: GET /ws/<uuid> → 404
  TestHandler_List_EnvelopeAndUnreadCount / TestHandler_ReadAll_RouteNotShadowedByID
  TestHandler_MarkRead_BadIDOrOthers_400Or404 / TestHandler_List_Limit51_400
  TestWS_Signed_ReceivesBroadcast: fiber app nghe trên cổng thật; dial bằng fasthttp/websocket; hub.Broadcast → client nhận JSON type=notification
  TestRegister_EleventhConnection_ErrTooManyConnections; WS: socket thứ 11 bị đóng với mã 4008
  TestBroadcast_ConcurrentWithRegister_RaceFree (-race)
  TestFanout_PayloadRoundTrip: payload của NewFanoutPublisher giải mã lại được thành đúng recipient và notification
  ```
- [ ] **Bước 2: chạy test, xác nhận fail.** Lệnh như T3 bước 2. Mong đợi: FAIL.
- [ ] **Bước 3: viết code** theo Interfaces.
  - `main.go`: nối config → db → store → usecase (Pusher = fan-out) → handler. Chạy `consumer.Run` và `consumer.RunFanout` mỗi cái trong một goroutine.
  - README: ghi API, sự kiện, giao thức WS, biến môi trường, và ghi chú cho ingress (`/api/v1/ws` cần chuyển header Upgrade tới gateway).
- [ ] **Bước 4: chạy test và kiểm hạ tầng.**
  - `./...` với `-race`: mong đợi PASS.
  - `docker compose -f docker-compose.yml config -q`: không có lỗi.
  - Build image từ gốc repo: `docker compose build notification-service` thành công.
- [ ] **Bước 5: commit** `feat(notification-service): authenticated REST and WebSocket with multi-pod fan-out`.

### Task 5: api-gateway — route thông báo và proxy WS

**Files:**
- Sửa `services/api-gateway/internal/proxy/proxy.go`.
- Tạo `services/api-gateway/internal/proxy/ws.go`.
- Sửa `go.mod` và `docker-compose.yml` (khối `api-gateway`: `NOTIFICATION_SERVICE_URL: http://notification-service:8085`).
- Test: `internal/proxy/ws_test.go`, và thêm các dòng vào `proxy_test.go`.

**Interfaces:**
- `proxy.Config.NotificationServiceURL`: lấy từ env `NOTIFICATION_SERVICE_URL`, mặc định `http://notification-service:8085`.
- `func perAccountLimit(perMinute int) fiber.Handler`: chính là `aiLimit` đổi tên và nhận tham số. Hai route ai-service đổi sang dùng `perAccountLimit(aiPerMinute)`; test `TestRegister_MatchingLimitedPerAccount` giữ nguyên.
- Routes, đăng ký **trước** catch-all `api.All("/*", …, user)`:
  - `api.All("/me/notifications", cfg.RequireAuth, perAccountLimit(120), notif)`
  - `api.All("/me/notifications/*", cfg.RequireAuth, perAccountLimit(120), notif)`
  - `api.Get("/ws", wsBearer, cfg.RequireAuth, perAccountLimit(10), wsProxy(wsURL))`, với `wsURL` = `NotificationServiceURL` đổi `http` thành `ws`, thêm `/ws`.
- `wsBearer` (fiber.Handler):
  - Request không phải upgrade: 426.
  - Lấy mục `bearer.` trong `Sec-WebSocket-Protocol` (danh sách cách nhau bằng dấu phẩy) và đặt vào `Authorization: Bearer <token>`. Thiếu mục này: 401 theo envelope.
- `wsProxy(upstream string) fiber.Handler`:
  - `websocket.New(…, websocket.Config{Subprotocols: []string{"prova.v1"}})`.
  - Dial upstream, chỉ kèm 8 header danh tính của goauth: `HeaderUserID`, `HeaderUsername`, `HeaderUserRoles`, `HeaderUserWallet`, `HeaderInternalTimestamp`, `HeaderInternalSignature`, `HeaderUserAMR`, `HeaderUserAMRSignature`. Đọc giá trị từ request đã được `RequireAuth` ký; chép chúng vào `c.Locals` trước khi upgrade.
  - Dial upstream lỗi: đóng socket với mã 1011.
  - Chuyển text frame từ upstream xuống client.
  - Frame từ client lên bị bỏ; giới hạn đọc 512 byte.
  - Ping client mỗi 30 giây.
  - Hẹn giờ theo `claims.ExpiresAt`: tới hạn thì đóng với mã `4001`, lý do `token_expired`.
  - Một phía đóng thì đóng cả phía kia.

**Các bước:**

- [ ] **Bước 1: viết test (đang fail).**
  - Upstream WS giả: fiber + gofiber/websocket trên `httptest`, ghi lại header nhận được.
  - Stub `RequireAuth` set `goauth.LocalClaims` (với `ExpiresAt`) và các header danh tính, giống middleware thật.
  ```text
  TestRegister_NotificationRoutes_RequireAuthAndForward: GET/POST /api/v1/me/notifications[/…] → không auth thì 401, có auth thì body "notification"
  TestRegister_NotificationRoutes_NotShadowedByUserCatchAll
  TestWS_NotUpgrade_426 / TestWS_NoBearerSubprotocol_401
  TestWS_Valid_SelectsProvaV1AndRelaysUpstreamText: response chọn "prova.v1"; upstream gửi "x" → client nhận "x"
  TestWS_UpstreamGetsSignedIdentityNeverToken: upstream không thấy Authorization, cũng không thấy "bearer." trong Sec-WebSocket-Protocol
  TestWS_TokenExpiry_Closes4001: ExpiresAt = now+1s → client nhận close 4001 trong vòng 3s
  TestWS_ConnectRateLimited_429: lần mở thứ 11 trong một phút → 429
  TestWS_UpstreamDown_Closes1011
  TestWS_ClientFrameOver512Bytes_Closed: client gửi 600 byte → gateway đóng cả hai phía
  ```
- [ ] **Bước 2: chạy test, xác nhận fail.**
  ```bash
  MSYS_NO_PATHCONV=1 docker run --rm -v "$(pwd -W):/src" -v gomodcache:/go/pkg/mod -w /src/services/api-gateway \
    -e GOTOOLCHAIN=local golang:1.26-alpine go test ./internal/proxy/ -run 'WS|Notification' -v
  ```
  Mong đợi: FAIL.
- [ ] **Bước 3: viết code** theo Interfaces.
- [ ] **Bước 4: chạy `./...` với `-race`.** Mong đợi: PASS, kể cả toàn bộ test route cũ.
- [ ] **Bước 5: commit** `feat(api-gateway): notification routes and authenticated WebSocket proxy`.

### Task 6: web — chuông thông báo thật

**Files:**
- Tạo `apps/web/lib/notifications.ts`.
- Tạo `apps/web/app/components/notifications/NotificationBell.tsx`.
- Sửa `apps/web/app/components/workspace/DashboardHeader.tsx`: xoá mảng `notifications` giả, state `unreadNotiCount` và khối dropdown của chuông; thay bằng `<NotificationBell …/>`.
- Test:
  - `apps/web/lib/notifications.test.ts`
  - `apps/web/app/components/notifications/NotificationBell.test.tsx`

**Interfaces:**
- Dùng: REST và WS theo spec §4; `api`, `getAccessToken` và `refreshSession` từ `lib/api.ts`.
- Kiểu dữ liệu:
  - `AppNotification {id: string; kind: string; data: Record<string, string>; created_at: string; read_at: string | null}`
  - `NotificationPage {items: AppNotification[]; next_cursor?: string; unread_count: number}`
- `notificationKeys = { all: ['notifications'] as const, list: ['notifications', 'list'] as const }`
- Hook và hàm:
  - `useNotifications(enabled: boolean)`: gọi `GET /me/notifications?limit=20`.
  - `useNotificationMutations()`: `markRead(id)` và `markAllRead()`; thành công thì invalidate `notificationKeys.all`.
  - `useNotificationSocket(enabled: boolean)`:
    - chỉ nối khi có access token;
    - `new WebSocket(wsUrl(), ['prova.v1', 'bearer.' + token])`;
    - có message thì invalidate;
    - đóng với `4001`: gọi `await refreshSession()`; `true` thì nối lại ngay, `false` thì dừng;
    - đóng với mã khác: nối lại với backoff 1s, 2s, 4s… tối đa 30s, reset khi `onopen`;
    - unmount hoặc `enabled=false` thì đóng với 1000.
  - `notificationText(n: AppNotification, lang: 'VN' | 'EN'): string`: câu chữ đúng như bảng ở spec §4.
  - `notificationTarget(n: AppNotification): { role?: 'client' | 'freelancer'; tab: string } | null`
  - `wsUrl(): string`: dùng `process.env.NEXT_PUBLIC_WS_URL`; nếu không có thì `ws(s)://${location.host}/api/v1/ws` (dùng `wss` khi trang chạy `https:`).
- `NotificationBell` props `{lang; enabled: boolean; setUserRole?; setActiveSidebar?}`:
  - Badge hiện `unread_count`; trên 9 thì hiện `9+`.
  - Danh sách hiện chữ, có `line-clamp-2`, thời gian tương đối bằng `Intl.RelativeTimeFormat`.
  - Bấm một mục: gọi `markRead`, rồi điều hướng theo `notificationTarget`, rồi đóng dropdown.
  - Nút "Đã đọc tất cả" gọi `markAllRead`.
  - Khi trống: "Chưa có thông báo" / "No notifications yet".
  - Bỏ nút "Xem tất cả hoạt động" (nút này đang trỏ tới trang giao dịch giả).
  - `DashboardHeader` truyền `enabled={!!currentUser}`.

**Các bước:**

- [ ] **Bước 1: viết test (đang fail).** Dùng `WebSocket` giả và `vi.useFakeTimers()`.
  ```text
  notificationText: đủ 6 kind × VN/EN khớp bảng spec; kind lạ → "Bạn có thông báo mới"
  notificationTarget: job.proposal_submitted → {role:'client', tab:'manage-jobs'}; job.closed → {role:'freelancer', tab:'job-list'}; kind lạ → null
  wsUrl: không có env + https → bắt đầu bằng "wss://"
  useNotificationSocket: subprotocol đúng là ['prova.v1','bearer.T']; message → invalidateQueries(['notifications']); không có token → không mở socket
  useNotificationSocket: close 4001 → refresh rồi nối lại / refresh thất bại → không nối lại / close 1006 → nối lại sau 1s rồi 2s
  NotificationBell: badge "9+" khi unread_count=12; trạng thái trống; bấm mục → markRead(id) + setUserRole('client') + setActiveSidebar('manage-jobs'); "Đã đọc tất cả" → markAllRead
  NotificationBell: tiêu đề có markup hiện như text: job_title '<img src=x onerror=alert(1)>' → không có phần tử <img>, chữ hiện nguyên văn
  ```
- [ ] **Bước 2: chạy test, xác nhận fail.** Lệnh: `cd apps/web && npx vitest run lib/notifications.test.ts app/components/notifications`. Mong đợi: FAIL.
- [ ] **Bước 3: viết code** theo Interfaces. Thử `next dev`: nếu rewrite không chuyển WS, thêm `NEXT_PUBLIC_WS_URL=ws://localhost:8080/api/v1/ws` vào phần hướng dẫn env của web và vào env của service `web` trong compose.
- [ ] **Bước 4: chạy lại test ở bước 2, rồi chạy kiểm tra toàn bộ.** Mong đợi:
  - test ở bước 2 PASS;
  - `npx vitest run` PASS toàn bộ;
  - `npm run lint`: 0 lỗi, cảnh báo không tăng so với mốc 9;
  - `npm run typecheck` sạch;
  - `npm run build` OK.
- [ ] **Bước 5: commit** `feat(web): real notification bell with live updates`.

### Task 7: E2E trên `p3e2e`

**Files:**
- Sửa `services/asset-service/test/e2e/compose.e2e.yml`: `notification-service` với `ports: !override ["28085:8085"]`.
- Sửa `services/asset-service/test/e2e/e2e_job.py`: thêm mục 18.
- Sửa `services/asset-service/test/e2e/README.md`: thêm notification-service vào danh sách build và cập nhật số check.

**Interfaces:**
- Dùng: các helper sẵn có của `e2e_job.py` (`login`, `register`, `api`, `http`, psql qua `docker exec`).
- Sinh ra: `ws_open(url, protocols) -> socket` và `ws_recv_text(sock, timeout) -> str`. Đây là client WS tối giản bằng `socket`, `base64`, `os` và `struct`: gửi handshake, kiểm 101, đọc một frame text không mask, có độ dài 7 bit hoặc 16 bit.

**Các check:** 18a–18k. Mỗi check chờ tối đa 15 giây cho thông báo tới.
- **18a.** F nộp đề xuất vào job công khai của C. C thấy `job.proposal_submitted` với `data.job_id` đúng, và `unread_count ≥ 1`.
- **18b.** C mở `ws://localhost:28080/api/v1/ws` với `prova.v1, bearer.<C>`, nhận 101 kèm `Sec-WebSocket-Protocol: prova.v1`. F rút đề xuất, socket của C nhận `type=notification`, `kind=job.proposal_withdrawn`.
- **18c.** WS qua gateway không có token trả 401; token rác trả 401.
- **18d.** `ws://localhost:28085/ws` không có chữ ký trả 401. `/ws/<id của C>` trả 404.
- **18e.** F nộp lại, C đóng job. F nhận `job.closed`. C không nhận thông báo cho chính hành động đóng của mình.
- **18f.** Moderator đóng một job có ứng viên. Client nhận `job.removed_by_moderation` với `reason` không có tiền tố; ứng viên nhận `job.closed`.
- **18g.** Job NDA: tập khoá trong `data` của thông báo nằm gọn trong `{job_id, job_title, proposal_id}`.
- **18h.** `POST …/:id/read` làm `read_at` có giá trị. F đánh dấu đã đọc thông báo của C thì nhận 404. `read-all` đưa `unread_count` về 0.
- **18i.** `UPDATE job.outbox SET published_at = NULL WHERE id = <id>`: sau khi relay chạy lại, C vẫn chỉ có đúng một thông báo cho sự kiện đó.
- **18j.** `docker stop p3e2e-rabbitmq-1`. F nộp đề xuất vào job mới, vẫn nhận 201, và dòng outbox đang chờ. `docker start` rồi chờ broker healthy: C nhận thông báo, vì consumer tự nối lại.
- **18k.** psql `UPDATE notification.notifications SET kind = 'x.y'` và `DELETE` đều báo lỗi từ trigger.

**Các bước:**

- [ ] **Bước 1: dựng lại stack.**
  - Build lần lượt các image job-service, notification-service và api-gateway từ worktree, theo các bước "Run" 1–4 của README (một image một lần).
  - Chạy migration (notification-service có thư mục migrations mới).
  - `docker compose -p p3e2e … up -d --no-build notification-service job-service api-gateway`.
- [ ] **Bước 2: viết mục 18** và chạy `PYTHONIOENCODING=utf-8 python e2e_job.py`. Mong đợi: tất cả PASS (63 cũ + 11 mới = 74/74).
- [ ] **Bước 3: chạy lại `e2e_p3`, `e2e_escrow` và `e2e_dispute`** để chắc chắn không hỏng gì. Chạy `e2e_dispute` **trước** `e2e_escrow`, hoặc tạo lại anvil như README hướng dẫn. Mong đợi: 35/35, 80/80, 137/137.
- [ ] **Bước 4: commit** `test(e2e): notifications end to end through the gateway`.

### Task 8: tài liệu

**Files:**
- Tạo `docs/decisions/015-notifications-outbox-websocket-auth.md` (Proposed): tóm tắt D1–D14, hệ quả, việc còn mở (retention, mobile, email, sự kiện dispute).
- Sửa `services/job-service/HANDOVER.md`:
  - **Rule 29:** mọi thay đổi trạng thái mà người khác cần biết phải đi qua `Tx.Enqueue` trong cùng transaction; payload chỉ chứa khoá có trong danh sách cho phép.
  - **Rule 30:** không bao giờ publish thẳng từ usecase.
  - Cập nhật bản đồ code, API, sự kiện, và UAT U23–U27 (bên dưới).
- Sửa `services/notification-service/README.md` (nếu T4 chưa ghi đủ).
- Sửa `docs/backlog/2026-10-19-job-workflow-requests.md`: Đợt 0 → "Đã làm (chờ owner duyệt)".
- Sửa `CLAUDE.md`: dòng `notification-service` trong sơ đồ monorepo thêm "thông báo lưu Postgres + WS qua gateway (ADR-015)".

**UAT cho owner:** chạy `make up`, mở hai trình duyệt.
- **U23:** freelancer nộp đề xuất → chuông của client đổi số **mà không cần tải lại trang**.
- **U24:** freelancer rút đề xuất → client nhận thông báo.
- **U25:** client đóng job → chuông của freelancer báo "đã đóng".
- **U26:** moderator gỡ job → client thấy lý do.
- **U27:** bấm thông báo → về đúng tab, mục đó hết đậm; "Đã đọc tất cả" → badge mất; tải lại trang → trạng thái giữ nguyên.

**Các bước:**

- [ ] **Bước 1: viết các tài liệu trên.**
- [ ] **Bước 2: chạy CI cục bộ.**
  - Go đủ 9 module, theo script của CI: `go mod tidy`, `vet`, `test -race`, `build`.
  - Web: lint, typecheck, vitest, build.
  - Mong đợi: tất cả xanh.
- [ ] **Bước 3: cập nhật graph.** Chạy `graphify update .`.
- [ ] **Bước 4: commit** `docs: ADR-015 notifications, HANDOVER rules and UAT`. Sau đó **dừng lại cho owner duyệt**.

## Thứ tự và điểm dừng

| Task | Phụ thuộc | Mức model khi chạy subagent |
|---|---|---|
| T1 outbox job-service | — | trung bình |
| T2 sự kiện job | T1 | trung bình |
| T3 lưu thông báo + consumer | hợp đồng payload ở T2 (spec §3) | trung bình |
| T4 REST/WS/fan-out/hạ tầng | T3 | mạnh (WS + đồng thời) |
| T5 proxy WS ở gateway | hợp đồng `/ws` ở T4 | mạnh (WS + bảo mật) |
| T6 web | REST/WS ở T4 và T5 | trung bình |
| T7 E2E | T1–T6 | trung bình |
| T8 tài liệu | T7 | rẻ |

**Điểm dừng duy nhất:** sau T8, cho owner duyệt plan, UAT U23–U27 và ADR-015. Không push, không mở PR.
