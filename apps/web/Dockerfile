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
# Workspace origin when the landing page has its own domain (ADR-039); empty = one origin.
ARG NEXT_PUBLIC_APP_URL
ENV NEXT_PUBLIC_APP_URL=$NEXT_PUBLIC_APP_URL
# Landing origin: Home and sign-out on the workspace domain go back there; empty = one origin.
ARG NEXT_PUBLIC_LANDING_URL
ENV NEXT_PUBLIC_LANDING_URL=$NEXT_PUBLIC_LANDING_URL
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
