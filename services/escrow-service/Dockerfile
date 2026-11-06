# syntax=docker/dockerfile:1.7
# Build context = repo root (go.mod replaces ../../packages/go-auth — same
# pattern as api-gateway / user-service).
# Builds on the CI host and cross-compiles (CGO off): no emulation for arm64 images.
FROM --platform=$BUILDPLATFORM golang:1.26-alpine AS builder
ARG TARGETOS TARGETARCH
ENV GOTOOLCHAIN=local
WORKDIR /src
COPY packages/go-auth/ packages/go-auth/
COPY services/escrow-service/go.mod services/escrow-service/go.sum services/escrow-service/
WORKDIR /src/services/escrow-service
RUN --mount=type=cache,target=/go/pkg/mod go mod download
COPY services/escrow-service/ ./
RUN --mount=type=cache,target=/go/pkg/mod --mount=type=cache,target=/root/.cache/go-build \
    CGO_ENABLED=0 GOOS=$TARGETOS GOARCH=$TARGETARCH go build -trimpath -ldflags="-s -w" -o /out/app ./ \
    && CGO_ENABLED=0 GOOS=$TARGETOS GOARCH=$TARGETARCH go build -trimpath -ldflags="-s -w" -o /out/escrow-worker ./cmd/escrow-worker

# One image, two entrypoints: /app (HTTP API) and /escrow-worker (outbox relay, expiry, auto-complete,
# holdback release, anchoring, ops metrics on :9090).
FROM gcr.io/distroless/static-debian12:nonroot
COPY --from=builder /out/app /out/escrow-worker /
EXPOSE 8086
ENTRYPOINT ["/app"]
