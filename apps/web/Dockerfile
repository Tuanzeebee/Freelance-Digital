# syntax=docker/dockerfile:1.7
# Build context = repo root: installs from the workspace lockfile (npm ci) so the
# image gets the same dependency versions as local dev. Context filter:
# apps/web/Dockerfile.dockerignore.
FROM node:20-alpine AS deps
# Native addons with no linux-arm64-musl prebuild (bufferutil, used by ws) compile at
# install time on arm64 images (ADR-039). Build stages only; the runner stays without them.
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
COPY apps/web/ apps/web/
WORKDIR /app/apps/web
RUN --mount=type=cache,target=/app/apps/web/.next/cache npm run build

FROM node:20-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
# outputFileTracingRoot = repo root, so standalone mirrors the monorepo layout.
COPY --from=builder /app/apps/web/.next/standalone ./
COPY --from=builder /app/apps/web/.next/static ./apps/web/.next/static
COPY --from=builder /app/apps/web/public ./apps/web/public
EXPOSE 3000
CMD ["node", "apps/web/server.js"]
