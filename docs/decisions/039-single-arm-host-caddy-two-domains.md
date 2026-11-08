# ADR-039: One Oracle A1 (ARM64) host, Caddy in front, landing and workspace domains

Status: Proposed (2026-11-07). Builds on ADR-030 (production compose) and ADR-031 (CI images,
SSH compose deploy). Changes neither: every push to main still bakes the images and deploys
`staging` over SSH, with rollback.

## Context

- The owner's server is an Oracle Cloud A1 Flex VM: **ARM64**, 2 OCPU, 12 GB RAM, 100 GB disk.
  CI built amd64 images only, and `clamav/clamav:1.4` has no arm64 build.
- Two domains on that one host: `provaspace.me` for the landing page and `provaspace.app`
  for the workspace. The web app is one SPA (`?v=` picks the screen), so both domains serve
  the same image.
- Sessions, SIWE (`SIWE_DOMAIN`), OAuth redirects, Privy origins and MinIO CORS are each
  bound to one origin, so sign-in can only happen on one of them.
- The stack published web (3000), api-gateway (8080) and MinIO (9000) over plain http.
  Behind TLS, presigned upload URLs were still `http://` (mixed content, blocked by browsers),
  and behind any proxy the gateway would see one client IP for everyone (one rate-limit bucket).

## Decision

**Images.** Repository variable `IMAGE_PLATFORMS` (default `linux/amd64`) sets the bake
platform in `cd-staging.yml`; for this host it is `linux/arm64`. Go images cross-compile
(`FROM --platform=$BUILDPLATFORM`, `GOOS/GOARCH=$TARGETOS/$TARGETARCH`, CGO off), so they
build at native speed. web and ai-service build under QEMU, which is slower (every Python
dependency has an aarch64 wheel, torch `2.14.1+cpu` included). The production overlay uses
`clamav/clamav-debian:1.4`, the same release built for both CPUs.

**Caddy** (`caddy` service in `docker-compose.prod.yml`, `infrastructure/docker/caddy/Caddyfile`)
is the only public HTTP listener (80, 443 tcp+udp). Let's Encrypt certificates are automatic
and kept in the `caddy-data` volume.
- `LANDING_DOMAIN` and `PUBLIC_WEB_HOST` serve the same routes: `/api/*` and `/media/*` go to
  api-gateway (websockets included), everything else to web.
- On the workspace domain a bare `/` redirects to `/?v=dashboard`, which opens the workspace,
  or the sign-in when there is no session.
- The `MINIO_PUBLIC_ENDPOINT` host proxies to MinIO with the Host header unchanged, because
  presigned signatures bind the host.
- web, api-gateway and MinIO now bind 127.0.0.1. coturn stays public (UDP, ADR-034).

**Landing → workspace.** `NEXT_PUBLIC_APP_URL` (repository variable, baked into the web
image) names the workspace origin. On any other origin, a signed-in screen sends the browser
to `<APP_URL>/?v=dashboard` (`workspaceRedirect` in `lib/nav.ts`). Sign-in opens on the
landing domain. Only the method picked in it moves: `<APP_URL>/?v=dashboard&login=<method>`,
with an email address in the fragment, which never reaches a server log
(`loginHandoffUrl`/`readLoginHandoff`). The workspace domain starts that method once:
Google/GitHub redirect to the provider, an email gets its code sent, a wallet connects as soon
as its connector is announced. So the user first sees the workspace domain once they are signed
in, or on the code step, or with a wallet prompt open. Unset means one origin, as before (dev, E2E).

**Workspace → landing.** `NEXT_PUBLIC_LANDING_URL` names the landing origin. On the workspace
domain, Home, sign-out (after the revoke request finishes) and closing sign-in while signed out
send the browser to `<LANDING_URL>/?ws=1|0`. The landing page keeps that bit in localStorage
and labels its sign-in button "Vào workspace" while it is 1. It is only a label hint: the
button still goes to `<APP_URL>/?v=dashboard`, which opens the workspace when the session is
there and asks to sign in otherwise.

**HTTPS presigned URLs.** `MINIO_PUBLIC_ENDPOINT` may carry `https://`. asset, dispute, job
and notification-service then sign https URLs for that host, while their own traffic to
`minio:9000` stays plain http. A bare `host:port` value behaves as before.

**Client IP.** The gateway's `TRUSTED_PROXIES` (CIDRs; the overlay sets the docker private
ranges) makes Fiber read the client from `X-Forwarded-For`, but only when the TCP peer is in
that list. Caddy overwrites any client-sent value. Unset means the TCP peer, as before.

## Consequences

- QEMU builds of web and ai-service take most of a CD run. Actions minutes count against the
  private repo's quota. If they run out, move those two jobs to an arm64 runner.
- The landing domain cannot hold a session. A link to a signed-in screen on it always lands
  on the workspace domain.
- `TRUSTED_PROXIES` trusts every container on the host's docker networks. That is safe only
  while api-gateway has no public port, so keep it on 127.0.0.1.
- One host runs everything (ADR-031's "separate hosts" still holds for a future production
  box). `staging` is this host's GitHub Environment, so pushes to main deploy it automatically.

## Verified (2026-11-07, dev machine)

- The prod and dev compose configs pass (`config -q`, CI's dummy-env check).
- A Caddy smoke test with fake upstreams checked every route above, the bare-`/` redirect, and
  that a spoofed `X-Forwarded-For` was replaced. `caddy validate` passes with the real domains.
- Go unit tests: https signing in all 4 storage packages, and the gateway's trusted-proxy IP.
  web: `workspaceRedirect`.
- All base images publish linux/arm64 (`imagetools inspect`). The ai-service wheels resolve
  for aarch64.
- Not run: an arm64 CD run on GitHub and the real host (no server secrets yet).

## Addendum (2026-11-08): one domain

The owner chose a single domain, `provaspace.app`, for the landing and the workspace.

- Caddy serves only `PUBLIC_WEB_HOST` (plus the MinIO host). The bare-`/` redirect to
  `/?v=dashboard` is gone, since `/` is now the landing. `LANDING_DOMAIN` is removed.
- `NEXT_PUBLIC_LANDING_URL` is no longer passed to the web build (CI, Dockerfile, compose), so a
  leftover repository variable cannot send Home or sign-out to another domain.
  `NEXT_PUBLIC_APP_URL` may stay `https://provaspace.app` (same origin, so no redirects; it also
  names the canonical URL). The landing ↔ workspace handoff code stays, idle.
- Why: everything a search engine credits (links, history) builds up on one domain, sign-in
  needs no cross-domain handoff, and Google ranks `.app` and `.me` the same, so the second
  domain bought nothing for SEO.
- `provaspace.me` stays registered for the brand and has no DNS records on this host. Giving
  it a site on another server later needs only its own DNS records; nothing here changes.
