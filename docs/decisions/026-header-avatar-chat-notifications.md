# ADR-026: Header avatar and durable chat notifications

## Behavior

The header renders the signed-in account's real avatar from the session with
Next Image (`unoptimized`, because the API returns storage/public media URLs).
The existing avatar upload flow reloads `/me`, so a new upload updates the header
without signing out. Missing or broken images keep the existing initials fallback.
Profile storage keys are never treated as image URLs.
Both the workspace `DashboardHeader` and public/home `Header` use
`shared/UserProfileDropdown.tsx` for the same avatar, trigger, account summary,
verified KYC badge, profile/wallet/settings links and secure logout action.
The public header no longer renders a separate logout icon or a duplicate
account/logout panel in its mobile navigation sheet. The dropdown trigger is
available in the navbar at all viewport widths. Landing links use real dashboard
URLs; the workspace supplies an onNavigate callback for its existing SPA tabs.
At the user's request, the workspace sidebar no longer repeats the theme switch
or personal-account summary. Both remain in the navbar; dark mode itself remains
available. Sidebar navigation and the profile screen are unchanged.

New chat messages create a `chat.message` row in the existing
`notification.notifications` table in the same PostgreSQL transaction as the
message and conversation sequence. Data contains only conversation ID, sender
display name and sequence (all strings), with source `chat.message:<message id>`.
No private message body is copied to the bell, and no sender notification is
created. Existing idempotency and conversation locking prevent duplicate rows
when a send is retried. There is no new table or dependency.

After commit the chat usecase publishes the new row through the existing
notification RabbitMQ/WebSocket fanout. Failure only loses the immediate nudge;
the bell's 15-second REST poll and reconnect invalidation recover the saved row.
Notification queries are scoped to the current account in the frontend cache.
Migration notification-service `0005_chat_notifications` adds an index for unread
chat notifications by recipient/conversation.

## Navigation and reads

Clicking a chat notification marks that bell entry read and opens `messages` for
its conversation ID, retaining the current dashboard role. `conversation` in
the query string survives reload. The authenticated conversation-detail endpoint
supports links to older conversations outside the list's 100-row window and
returns 404 to nonparticipants. Selecting another thread updates the URL.

Reading messages marks the reader's matching bell entries read up to the
effective read sequence, in the same transaction as the read cursor. Later
messages and other recipients/conversations are untouched. A recipient-only
`notifications.changed` nudge refreshes other open tabs. Marking bell entries or
all bell notifications read does not fabricate chat read receipts.

## Checks

Component tests cover real/changed/broken avatar URLs, incoming-message bell
copy and navigation, selected thread opening and URL round trips. Go tests cover
atomic notification creation, send retry, partial/full reads, recipient isolation
and fanout. The local SIWE smoke flow checks the persisted unread badge, live
notification push, retry uniqueness, conversation detail and cleared badge after
reading chat, alongside existing chat/presence checks.

Local validation on 2026-10-25: the complete notification-service Go suite passes
with real PostgreSQL/Redis (usecase coverage 89.9%). Frontend component, socket,
navigation and dashboard tests pass, along with TypeScript and changed-file
ESLint. The live SIWE smoke test confirms a persisted/live bell notification,
one row on retry, sender isolation, conversation details and read synchronization.
Migration 0005 is applied and notification-service rebuilt locally. Graph update
was attempted; graphify remains unavailable on this machine.
