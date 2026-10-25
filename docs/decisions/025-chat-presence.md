# ADR-025: Redis presence for user chat

## Decision

Notification-service owns connection presence. Reuse `go-redis/v9` v9.21.0,
already used by user-service (dependency addition approved by the user).
Each authenticated WebSocket gets a random connection ID. A Redis sorted set per
account stores connection IDs scored by the last server-confirmed heartbeat.
Control pings run every 30 seconds; a connection expires after 90 seconds.
The gateway already checks browser pongs and closes its upstream on timeout or
JWT expiry. Notification-service pings the gateway and renews leases only on pong.

Lua scripts atomically prune expired connections and touch/remove one socket.
Keys use a per-account hash tag, with a 180-second socket-key TTL and a 7-day
last-seen cache TTL. Multiple tabs/devices/pods share the same set. A disconnect
removes only its own socket. Reading presence also prunes stale scores, so a pod
crash requires neither a disconnect callback nor Redis keyspace notifications.
Redis server time is not used: service hosts must have synchronized clocks.

Local Compose readiness: notification-service depends on Redis with
`condition: service_healthy`, so Redis must declare its `redis-cli ping`
healthcheck. Without it, Compose leaves notification-service and its dependent
API Gateway in Created state. Next's API rewrite then returns 500 because port
8080 refuses connections, including on wallet nonce and refresh routes. On
2026-10-25 this failure was reproduced, the healthcheck added, and Redis,
notification-service and Gateway successfully started. A full SIWE login,
refresh-cookie rotation, authenticated /me and logout through localhost:3000
all returned 200. No auth or migration schema change was necessary.

## Persistence and ownership

Migration user-service `0011_account_last_seen` adds nullable
`accounts.last_seen_at`; no presence-session/history table is created. Never
derive last seen from last login or fabricate a timestamp for existing accounts.
Notification-service emits persistent `user.presence_seen` events over RabbitMQ
on disconnect and at most once per account per minute during normal heartbeats.
User-service validates the event and applies a monotonic PostgreSQL update, so
out-of-order/repeated delivery cannot move the timestamp backwards.
The Redis checkpoint claim is released on a detected publish failure.

These checkpoints are approximate presence data, not a durable activity audit:
there is no outbox or publisher-confirm guarantee. Redis/broker failures can lose
a recent checkpoint; Redis data and later heartbeats normally recover it.
Notification-service reads the existing account projection for chat, including
the durable fallback timestamp, and never writes accounts directly.

## API and UI

Existing authenticated `GET /api/v1/chat/conversations` returns
`peer.online` (boolean or null when Redis is unavailable) and
`peer.last_seen_at` (nullable RFC3339 timestamp). A single Redis pipeline reads
all listed peers; no request queries presence for arbitrary accounts. User search
does not expose presence. Only participants can see a conversation's peer data.
Deleted/inactive/banned peers are excluded from the list.

On first/last live connection transitions, existing `chat.changed` events nudge
only conversation partners through the existing per-pod WebSocket fanout. The
15-second conversation poll recovers missed events and detects expired leases
after a crash; no global online-user broadcast is sent. Thus abrupt loss can
take up to about 90 seconds plus one poll to appear offline.

The chat header displays active now or elapsed minutes/hours/days, and the inbox
avatar shows a green dot only for confirmed online peers. A Redis failure keeps
chat usable and shows unknown presence; it never reports a fabricated offline
state. Online means a live authenticated app connection, not proof that a person
is looking at that conversation.

## Validation

Tests cover multi-socket membership, expiration without cleanup, monotonic Redis
timestamps, checkpoint throttling/retry, restricted fanout, PostgreSQL event
validation, chat fallback on Redis outage, and translated relative-time labels.
The local SIWE smoke flow also covers two sockets, closing one, closing the last,
and normal chat sending/read receipts.

Validated locally on 2026-10-25: notification-service full Go suite with real
Redis and disposable PostgreSQL passes (usecase coverage 89.4%); user-service
full Go suite with disposable migrated PostgreSQL passes (usecase coverage
82.3%). All 50 targeted frontend tests, TypeScript and changed-file ESLint pass.
The SIWE smoke test passes, including waiting over 30 seconds to observe an
actual server pong refreshing the lease, partial/last disconnects and last seen.
The RabbitMQ checkpoint was also confirmed in the local accounts database.
Migration 0011 is applied locally and both affected services have been rebuilt.
Graph refresh was attempted but the graphify command is unavailable on this host.
