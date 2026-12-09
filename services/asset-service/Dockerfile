# syntax=docker/dockerfile:1.7
# Build context = repo root (go.mod replaces ../../packages/go-auth — same
# pattern as api-gateway / user-service).
# Builds on the CI host and cross-compiles (CGO off): no emulation for arm64 images.
FROM --platform=$BUILDPLATFORM golang:1.26-alpine AS builder
ARG TARGETOS TARGETARCH
ENV GOTOOLCHAIN=local
WORKDIR /src
COPY packages/go-auth/ packages/go-auth/
COPY packages/go-filescan/ packages/go-filescan/
COPY packages/go-imaging/ packages/go-imaging/
COPY packages/go-profanity/ packages/go-profanity/
COPY services/asset-service/go.mod services/asset-service/go.sum services/asset-service/
WORKDIR /src/services/asset-service
RUN --mount=type=cache,target=/go/pkg/mod go mod download
COPY services/asset-service/ ./
RUN --mount=type=cache,target=/go/pkg/mod --mount=type=cache,target=/root/.cache/go-build \
    CGO_ENABLED=0 GOOS=$TARGETOS GOARCH=$TARGETARCH go build -trimpath -ldflags="-s -w" -o /out/app ./ \
    && CGO_ENABLED=0 GOOS=$TARGETOS GOARCH=$TARGETARCH go build -trimpath -ldflags="-s -w" -o /out/asset-worker ./cmd/asset-worker \
    && CGO_ENABLED=0 GOOS=$TARGETOS GOARCH=$TARGETARCH go build -trimpath -ldflags="-s -w" -o /out/pdf-renderer ./cmd/pdf-renderer \
    && CGO_ENABLED=0 GOOS=$TARGETOS GOARCH=$TARGETARCH go build -trimpath -ldflags="-s -w" -o /out/preview-gateway ./cmd/preview-gateway

# One image, four entrypoints: /app (HTTP API), /asset-worker (pipeline), /pdf-renderer
# (PE-1 Part D: its own container, no secrets, internal network only) and /preview-gateway (PE-2
# Part B: serves packaged sites to the parent page's iframe, read-only storage user only).
FROM gcr.io/distroless/static-debian12:nonroot
COPY --from=builder /out/app /out/asset-worker /out/pdf-renderer /out/preview-gateway /
COPY services/asset-service/NOTICE /NOTICE
EXPOSE 8082
ENTRYPOINT ["/app"]
