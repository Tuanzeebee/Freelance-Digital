# ADR-021: Persistent user chat in notification-service

Date: 2026-10-24. Status: implemented for local validation.

## Decision

Keep direct messaging as a separate handler/usecase/repository module inside notification-service, reusing its PostgreSQL connection, internal HMAC authentication and RabbitMQ multi-pod socket fan-out. No new dependencies or direct service-to-service HTTP calls.

One canonical ordered UUID pair identifies a conversation. Any authenticated user can find another active, non-banned account by public username/display-name prefix and start a text conversation. Search never returns email. The repository reads the shared accounts table for identity/display and availability; chat owns only the chat schema. This explicit shared-database dependency must be replaced with an identity projection if databases are separated.

Send over REST; lock the conversation row and commit the message and sequence together. `(sender_id, client_id)` makes retries idempotent. Reusing the key with different content/conversation returns 409. Read markers advance monotonically and are capped at the committed sequence. Unauthorized conversation access returns 404.

Messages are durable before best-effort `chat.changed` fan-out on the existing notification.created transport. No outbox is added in this release: a broker outage can lose a realtime nudge, never the committed message. REST polling (10 seconds for an open thread, 15 seconds for the list), focus refresh and socket reconnect reconcile the UI. No delivery receipt is claimed; UI shows sent/read only. Existing notification payloads remain compatible.

## API

All routes require gateway auth and share a 120/min/account limiter:

- GET /api/v1/chat/users?q= (2–100 characters, at most 20 public users)
- POST /api/v1/chat/conversations {peer_id}
- GET /api/v1/chat/conversations (100 most recently active)
- GET /api/v1/chat/conversations/:id/messages?before=sequence (50 newest first)
- POST /api/v1/chat/conversations/:id/messages {client_id, body} (1–4000 Unicode characters)
- POST /api/v1/chat/conversations/:id/read {sequence}

The authenticated account is always the sender. SQL is parameterized. History keyset pagination uses a per-conversation sequence, serialized by row locking rather than global sequence allocation.

## Frontend

Reuse the inbox/thread layout and language/theme support. Remove fake contacts, auto-replies, online/typing/read claims, canned external previews and fictitious project budgets. User search starts conversations. Query keys include account ID and the chat subtree remounts on account changes. Failed sends preserve text and retry ID. Backend and UI never render message text as HTML.

Attachments, archive, reactions, online/typing, voice/video and job/contract references are outside this text-chat release. Confidential job metadata is not queried or exposed by chat. Conversation-list pagination beyond 100 and durable fan-out outbox are follow-up work.

## Rollout

Apply notification migrations 0002 and 0003 using golang-migrate, then rebuild notification-service and api-gateway. Existing compose migration discovery already includes this migration. No additional service or environment variable is required.

Tests: Go usecase validation, authorization, both-party push; disposable PostgreSQL integration for reverse-pair uniqueness, outsiders, retries, conflicting retry, concurrent send sequencing, history pagination and monotonic read; frontend merge/retry and existing socket regression tests.

Local validation on 2026-10-24: migrations 0002/0003 applied; Gateway and notification-service rebuilt. Go suites pass (notification usecase coverage 85.9%, Go 1.26.9); 69 targeted frontend/socket/Dashboard tests pass; TypeScript and lint for changed frontend files pass. Live registration-based smoke test is incomplete because existing registration rate limiting returned 429 (5/hour/IP); no rate-limit bypass was made. The script creates clearly named Chat Test accounts and is intended for a fresh local stack. Browser interaction between two real sessions remains unverified. Graph refresh was attempted but graphify is unavailable on PATH and the stored interpreter path belongs to another machine.
