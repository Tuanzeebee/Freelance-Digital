# notification-service

Stores in-app notifications built from job and asset events, serves them over REST, and pushes
new ones to the recipient's open sockets. Design: `docs/superpowers/specs/2026-10-19-dot0-thong-bao-design.md`.

Every route except `/health` requires the gateway's HMAC-signed `X-User-*` headers
(`goauth.InternalAuth`). Browsers never call this service directly; they go through the api-gateway.

Chat presence uses `REDIS_URL` (default `redis://redis:6379/5`). Apply user-service
migration `0011_account_last_seen` before deploying this version. Each WebSocket
has an independent Redis lease; control pings run every 30s and expire after 90s.
Conversation peers receive `online: true|false|null` and nullable `last_seen_at`
through the existing chat list endpoint. Null means unavailable, never offline.
Last-seen checkpoints reach user-service through RabbitMQ. See
[`ADR-025`](../../docs/decisions/025-chat-presence.md) for failure behavior and tests.

## REST

Responses use the standard envelope `{success, data, error, meta{timestamp, request_id}}`. The
gateway forwards `/api/v1/...` unchanged.

| Route | Returns |
|---|---|
| `GET /api/v1/me/notifications?limit=20&cursor=…` | `{items:[{id,kind,data,created_at,read_at}], next_cursor, unread_count}`, newest first. `limit` 1–50 (default 20), otherwise 400 `VALIDATION_ERROR`. `cursor` is the `next_cursor` of the previous page; any other value is 400. |
| `POST /api/v1/me/notifications/read-all` | `{updated: n}` |
| `POST /api/v1/me/notifications/:id/read` | the notification. A second call keeps the first `read_at`. Someone else's or unknown id: 404 `NOT_FOUND`; malformed id: 400. |
| `GET /ws` | websocket (below) |
| `GET /health` | `{status, service}`, no auth |

Notifications carry `kind` + `data` only; the web renders the text in the user's language.

## Events

Consumed by the durable queue `notification-service.events` (manual ack; a transient failure is
requeued once, 3 seconds later, then parked in `notification-service.dlq`; a malformed event is
acked and logged):

| Exchange | Routing key | Recipients | `kind` |
|---|---|---|---|
| `fdasmart.events` | `job.proposal_submitted` | `client_id` | `job.proposal_submitted` |
| `fdasmart.events` | `job.proposal_withdrawn` | `client_id` | `job.proposal_withdrawn` |
| `fdasmart.events` | `job.closed` | every `applicant_ids`, plus `client_id` when `closed_by=moderation` | `job.closed` / `job.removed_by_moderation` |
| `asset.events` | `detection.completed` | `owner_id` | `asset.detection_completed` |
| `asset.events` | `registry.confirmed` | `owner_id` | `asset.registry_confirmed` |
| `fdasmart.events` | `job.proposal_rejected` (wave 1) | `freelancer_id` | `job.proposal_rejected` |
| `fdasmart.events` | `job.invitation_created` (wave 1) | every `freelancer_ids` | `job.invitation_created` |
| `fdasmart.events` | `job.updated` (wave 1) | every `applicant_ids`; `data.fields` joins `changed_fields` with commas, `data.important` is "1" or "" | `job.updated` |
| `fdasmart.events` | `job.nda_version_created` (wave 1) | every `recipient_ids`; `data.version` is a string | `job.nda_version_created` |
| `fdasmart.events` | `job.contract_sent`, `job.contract_changed`, `job.contract_party_signed`, `job.contract_signed`, `job.contract_declined`, `job.contract_cancelled` (Dot 2, ADR-017) | every `recipient_ids`; `data` is `job_id`, `job_title`, `contract_id`, `version` (a string), never terms, amounts or legal identities | same as the routing key |

| `fdasmart.events` | `job.contract_terminated`, `job.contract_termination_response` (Dot 3 part B, ADR-019) | every `recipient_ids` (the other party; for a reply, the party who terminated); `data` as for the contract events above, never the reason code, explanation or reply | same as the routing key |
| `fdasmart.events` | `job.reopened` (Dot 3 part B) | every `applicant_ids` (live, not rejected); `data.fields` / `data.important` as for `job.updated` (`deadline` and "1" when the reopening moved it), never the deadline itself | `job.reopened` |
| `fdasmart.events` | `job.contract_start_planned`, `job.contract_progress` (Dot 3 part C, ADR-020) | every `recipient_ids` (the client); `data` as for the contract events above, never the start date, note or expected date | same as the routing key |
| `fdasmart.events` | `job.contract_reminder` (level 1, the freelancer), `job.contract_overdue` (levels 2-3, both parties) (Dot 3 part C) | every `recipient_ids`; `data` as for the contract events plus `reminder` (the kind: `plan_missing`, `start_due`, `start_overdue`, `start_final`, `milestone_due_soon`, `milestone_overdue`, and from ADR-041 `review_due_soon` (level 1, the client) and `review_overdue` (levels 2-3, both parties)), `level` and `milestone_seq` (strings, "0" for no milestone); a payload without `reminder` is permanent | same as the routing key |
| `fdasmart.events` | `job.delivery_submitted` (the client), `job.delivery_revision_requested` (the freelancer), `job.delivery_accepted` (the freelancer; both parties when the system accepted), `job.contract_completed` (both parties) (deliveries, ADR-041; `schema_version` 2) | every `recipient_ids`; `data` as for the contract events plus, for the three delivery keys, `milestone_seq` and `delivery_version` (strings; a delivery payload without them is permanent) and for `job.delivery_accepted` `auto` ("1" when the system accepted, else ""); never the note, links, file names or revision reason | same as the routing key |
| `fdasmart.events` | `job.board_changed` (Dot 2 part B) | no notification and no bell; a live signal to every `recipient_ids` (client and freelancer), see WebSocket | none |

A transient failure waits 3 seconds before its requeue (prefetch is 1, so the redelivery would
otherwise come straight back), which rides out a short database restart. If it fails again it lands
in `notification-service.dlq`; there is no replay tool and no per-message ingest timeout yet. To replay by hand, move the messages back to
`notification-service.events` with a RabbitMQ shovel, or re-publish them from the RabbitMQ UI.

A redelivered event inserts nothing (`UNIQUE (source_event_id, recipient_id)`, where
`source_event_id` is the AMQP `MessageId`).

**Fan-out across pods.** Each newly stored notification is published as `notification.created` on
`fdasmart.events`, body `{"recipient_id":"…","notification":{…}}`. Every pod consumes it from its
own server-named, exclusive, auto-delete queue and pushes it to the sockets it holds. This publish
has no confirms: if it is lost, only the live push is lost; the row is stored and the web shows it
on its next fetch.

## WebSocket

- The browser opens `wss://<host>/api/v1/ws` with subprotocols `["prova.v1", "bearer.<access token>"]`.
  The gateway checks the token, then dials `ws://notification-service:8085/ws` with only the signed
  `X-User-*` headers; the token never reaches this service.
- `/ws` runs `InternalAuth` before the upgrade: no or a bad signature is 401 and no socket opens.
  `/ws/<anything>` is 404 (the old `/ws/:user_id` route is gone).
- Server message: `{"type":"notification","notification":{"id":"…","kind":"…","data":{},"created_at":"…","read_at":null}}`.
  Clients send nothing.
- Second message type, a signal that is never stored: `{"type":"board.changed","contract_id":"…"}`, sent
  to both parties when a task board changes (`job.board_changed`). It has no `notification`, adds no
  row and does not touch `unread_count`; the web reloads that board when it arrives.
- Never write to a socket outside the hub. gofiber/websocket pools its `*Conn` wrappers, so a write
  that races an unregister can reach another account's socket. Each hub entry is `{mu, gone}`:
  `Unregister` waits for an in-flight write (10 s deadline) and `Broadcast` skips entries marked
  gone. One fan-out goroutine writes serially, so a stalled socket delays pushes on its pod by up to
  10 s.
- At most 10 sockets per account; the 11th is closed with code `4008`. The gateway closes with
  `4001` when the access token expires; `1000` is a normal close.
- The web reconnects after 1 s, 2 s, 4 s… up to 30 s. The gateway accepts the browser before it
  dials this service, so an open proves nothing: the backoff resets only when a socket that stayed
  open at least 10 s closes. Every reconnect refetches the list once open.

## Environment

| Variable | Default | Notes |
|---|---|---|
| `PORT` | `8085` | |
| `DATABASE_URL` | `postgres://freelance:freelance@postgres:5432/freelance?sslmode=disable` | schema `notification`, migration `migrations/0001` |
| `RABBITMQ_URL` | `amqp://guest:guest@rabbitmq:5672/` | the guest login is refused when `APP_ENV=production` |
| `INTERNAL_HMAC_SECRET` | `dev-internal-secret` | must equal the gateway's; required when `APP_ENV=production` |
| `APP_ENV` | `development` | |

The service starts without a broker and reconnects every 3 seconds.

## Ingress (production)

The ingress must route `/api/v1/ws` to the api-gateway and pass the `Upgrade` and `Connection`
headers through (websocket upgrade). Without them the browser never gets a socket and the bell only
updates when the page refetches. In dev, `next dev` (Next 14.2.5) rewrites do forward the websocket
upgrade (checked: 101 plus a pushed frame), so `NEXT_PUBLIC_WS_URL` is optional there. `next start`
in production has not been checked.

## Known gaps

Decisions: `docs/decisions/015-notifications-outbox-websocket-auth.md`. Not done yet: DLQ replay and
per-message ingest timeout (above), retention for `notification.notifications` (and `job.outbox`),
mobile, email, dispute and violation events, paging beyond the 20 newest items in the bell.

## Tests

Go runs in docker (see `services/job-service/HANDOVER.md` §5). Integration tests read
`TEST_DATABASE_URL` (a disposable Postgres with the migration applied) and `TEST_RABBITMQ_URL` (a
disposable broker; the consumer test deletes and recreates its queues) and skip without them.
