# syntax=docker/dockerfile:1.7
# Build context = repo root: installs from the workspace lockfile (npm ci) so the
# image gets the same dependency versions as local dev. Context filter:
# apps/web/Dockerfile.dockerignore.
# Install and build run on the CI host's own CPU, never under emulation: an arm64 image
# (ADR-039) took ~40 min through QEMU. Safe because .next/standalone is plain JS (no .node
# addon is traced into it); only the runner stage below is the target platform.
FROM --platform=$BUILDPLATFORM node:20-alpine AS deps
# For native addons without a prebuild for the build host (e.g. bufferutil on arm64-musl).
RUN apk add --no-cache python3 make g++
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/web/package.json apps/web/
COPY contracts/package.json contracts/
RUN --mount=type=cache,target=/root/.npm npm ci -w apps/web --no-audit --no-fund

FROM deps AS builder
# next.config.mjs rewrites /api/v1/* to this at BUILD time (baked into the
# routes manifest); `localhost` would point at the web container itself.
ARG API_PROXY_URL=http://api-gateway:8080
ENV API_PROXY_URL=$API_PROXY_URL
ARG NEXT_PUBLIC_PRIVY_APP_ID
ENV NEXT_PUBLIC_PRIVY_APP_ID=$NEXT_PUBLIC_PRIVY_APP_ID
# Site origin (ADR-039, one domain); empty is fine too.
ARG NEXT_PUBLIC_APP_URL
ENV NEXT_PUBLIC_APP_URL=$NEXT_PUBLIC_APP_URL
# Operator details on the public legal pages (ADR-055).
ARG NEXT_PUBLIC_LEGAL_ENTITY
ENV NEXT_PUBLIC_LEGAL_ENTITY=$NEXT_PUBLIC_LEGAL_ENTITY
ARG NEXT_PUBLIC_LEGAL_ADDRESS
ENV NEXT_PUBLIC_LEGAL_ADDRESS=$NEXT_PUBLIC_LEGAL_ADDRESS
ARG NEXT_PUBLIC_PRIVACY_EMAIL
ENV NEXT_PUBLIC_PRIVACY_EMAIL=$NEXT_PUBLIC_PRIVACY_EMAIL
# Published evidence-anchor sender, prefilled on /verify (ADR-063); public address only.
ARG NEXT_PUBLIC_ANCHOR_ADDRESS
ENV NEXT_PUBLIC_ANCHOR_ADDRESS=$NEXT_PUBLIC_ANCHOR_ADDRESS
COPY apps/web/ apps/web/
WORKDIR /app/apps/web
RUN --mount=type=cache,target=/app/apps/web/.next/cache npm run build
# A native addon in standalone would be built for the CI host, not the target: refuse it.
RUN addons=$(find .next/standalone -name '*.node'); \
    [ -z "$addons" ] || { echo "native addons in standalone (build them on the target platform): $addons"; exit 1; }

# Target platform.
FROM node:20-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
# outputFileTracingRoot = repo root, so standalone mirrors the monorepo layout.
COPY --from=builder /app/apps/web/.next/standalone ./
COPY --from=builder /app/apps/web/.next/static ./apps/web/.next/static
COPY --from=builder /app/apps/web/public ./apps/web/public
EXPOSE 3000
CMD ["node", "apps/web/server.js"]
