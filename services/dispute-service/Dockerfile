# syntax=docker/dockerfile:1.7
# Build context = repo root (go.mod replaces ../../packages/go-auth, same as escrow-service).
# Builds on the CI host and cross-compiles (CGO off): no emulation for arm64 images.
FROM --platform=$BUILDPLATFORM golang:1.26-alpine AS builder
ARG TARGETOS TARGETARCH
ENV GOTOOLCHAIN=local
WORKDIR /src
COPY packages/go-auth/ packages/go-auth/
COPY packages/go-filescan/ packages/go-filescan/
COPY services/dispute-service/go.mod services/dispute-service/go.sum services/dispute-service/
WORKDIR /src/services/dispute-service
RUN --mount=type=cache,target=/go/pkg/mod go mod download
COPY services/dispute-service/ ./
RUN --mount=type=cache,target=/go/pkg/mod --mount=type=cache,target=/root/.cache/go-build \
    CGO_ENABLED=0 GOOS=$TARGETOS GOARCH=$TARGETARCH go build -trimpath -ldflags="-s -w" -o /out/app ./ \
    && CGO_ENABLED=0 GOOS=$TARGETOS GOARCH=$TARGETARCH go build -trimpath -ldflags="-s -w" -o /out/dispute-worker ./cmd/dispute-worker

FROM gcr.io/distroless/static-debian12:nonroot
# One image, two entrypoints: /app (HTTP API + escrow.disputed consumer) and
# /dispute-worker (outbox relay, response-deadline escalation).
COPY --from=builder /out/app /out/dispute-worker /
EXPOSE 8087
ENTRYPOINT ["/app"]
