# ADR-046: Mobile push notifications through FCM

- **Status:** Accepted (13/11/2026; owner approved approach A, the packages, and the staging deploy of notification-service at `dfd73b4e`)
- **Context:** ADR-015 (notifications, outbox, WebSocket), ADR-034 (chat, calls), ADR-045 (mobile data layer)

## Context

Android stops the app's WebSocket soon after the app leaves the screen, so a notification
(new chat message, contract sent, order paid…) reaches the phone only while the app is open.
The owner wants them in the Android system tray. A WorkManager poll (≥ 15 min, later under Doze)
is too slow, and a foreground service that keeps the socket open costs battery and runs into
Play policy. Firebase Cloud Messaging is the delivery channel Android itself keeps alive.

## Decision

1. **Devices.** notification-service stores push tokens in `notification.devices`
   (migration `0010`): `token` (primary key), `account_id`, `platform` (`android`), `updated_at`.
   `PUT /api/v1/me/notifications/devices {token, platform}` registers or moves a token to the
   caller (a phone that changes account must not keep notifying the old one);
   `DELETE /api/v1/me/notifications/devices {token}` removes it (sign-out). Under
   `/me/notifications/*`, so the gateway route and its 120/min limit already cover them.
   At most 10 devices per account: registering an 11th drops the oldest.
2. **Sending.** Every stored notification already passes through one `Push` (job/asset events
   via `Ingest`, chat messages and missed calls via the chat usecase). A wrapper also sends it
   to the recipient's devices over the **FCM HTTP v1 API** (`messages:send`), asynchronously
   with a 10 s bound, so a slow FCM never holds up the consumer or a chat send. A token that
   FCM reports `UNREGISTERED` (404) is deleted. Other errors are
   logged without the token. The OAuth2 access token comes from the service-account key (JWT
   RS256 signed with the Go standard library, cached until 5 min before expiry): **no new Go
   dependency**.
3. **Payload: data-only, high priority**, `{id, kind, data}` (data as a JSON string). The text is
   still not stored or built by the server (ADR-015 D5): the phone builds it with the same
   `notificationText(kind, data)` the inbox uses and shows it with `flutter_local_notifications`.
   `data` is what the notification row already holds (names, titles, ids); chat **message bodies
   are never in it**. The data does pass through Google's servers (TLS).
4. **Secrets.** `FCM_SERVICE_ACCOUNT_JSON` (the key on one line, server `.env` / Vault) or
   `FCM_SERVICE_ACCOUNT_FILE` (a path), never in git. Neither set → push is off and logged once; devices still register, so turning it on
   later needs no app update. The app's Firebase client values (`FIREBASE_*`) go through
   `--dart-define` (`dart_defines.local.json`, git-ignored), so `google-services.json` and the
   Google Services Gradle plugin are not needed.
5. **Mobile.** `firebase_core`, `firebase_messaging`, `flutter_local_notifications` (owner approved
   13/11). After sign-in: ask for `POST_NOTIFICATIONS` (Android 13+), register the token, re-register
   on token refresh; sign-out deletes it first. Channels: Tin nhắn, Công việc & đơn hàng, Cuộc gọi.
   Tapping opens `notificationRoute(kind, data)`. While the app is on screen nothing is added to
   the tray: the socket already updates the inbox.

## Not now

- Ringing a call when the app is closed (high-priority message + full-screen call UI) — later.
- iOS (APNs) — mobile is Android-only.
- Per-kind mute settings.

## Consequences

- A notification reaches a closed app in seconds; delivery is best effort (FCM may delay under
  Doze) and the bell list stays the record.
- Google sees which account gets which notification kind and its names/titles, not chat text.
- One more secret to rotate (service-account key).
