# syntax=docker/dockerfile:1.7
# Build context = repo root (go.mod replaces ../../packages/go-auth — same
# pattern as api-gateway).
# Builds on the CI host and cross-compiles (CGO off): no emulation for arm64 images.
FROM --platform=$BUILDPLATFORM golang:1.26-alpine AS builder
ARG TARGETOS TARGETARCH
WORKDIR /src
COPY packages/go-auth/ packages/go-auth/
COPY packages/go-profanity/ packages/go-profanity/
# go.mod/go.sum first so a code-only change reuses the module download layer.
COPY services/user-service/go.mod services/user-service/go.sum services/user-service/
WORKDIR /src/services/user-service
RUN --mount=type=cache,target=/go/pkg/mod go mod download
COPY services/user-service/ ./
RUN --mount=type=cache,target=/go/pkg/mod --mount=type=cache,target=/root/.cache/go-build \
    CGO_ENABLED=0 GOOS=$TARGETOS GOARCH=$TARGETARCH go build -trimpath -ldflags="-s -w" -o /out/app ./
# nonroot-owned mount points for the media/KYC volumes (distroless has no shell)
RUN mkdir -p /out/media /out/kyc && chown 65532:65532 /out/media /out/kyc

# distroless static: no shell, no libc, runs as nonroot (DoD §13: small image).
FROM gcr.io/distroless/static-debian12:nonroot
COPY --from=builder /out/app /app
COPY --from=builder --chown=nonroot:nonroot /out/media /data/media
COPY --from=builder --chown=nonroot:nonroot /out/kyc /data/kyc-docs
EXPOSE 8081
ENTRYPOINT ["/app"]
