# syntax=docker/dockerfile:1.7
# Build context = repo root (go.mod replaces ../../packages/go-auth, go-filescan and go-imaging, same as dispute-service).
# Builds on the CI host and cross-compiles (CGO off): no emulation for arm64 images.
FROM --platform=$BUILDPLATFORM golang:1.26-alpine AS builder
ARG TARGETOS TARGETARCH
ENV GOTOOLCHAIN=local
WORKDIR /src
COPY packages/go-auth/ packages/go-auth/
COPY packages/go-filescan/ packages/go-filescan/
COPY packages/go-imaging/ packages/go-imaging/
COPY packages/go-profanity/ packages/go-profanity/
COPY services/job-service/go.mod services/job-service/go.sum services/job-service/
WORKDIR /src/services/job-service
RUN --mount=type=cache,target=/go/pkg/mod go mod download
COPY services/job-service/ ./
RUN --mount=type=cache,target=/go/pkg/mod --mount=type=cache,target=/root/.cache/go-build \
    CGO_ENABLED=0 GOOS=$TARGETOS GOARCH=$TARGETARCH go build -trimpath -ldflags="-s -w" -o /out/app ./

FROM gcr.io/distroless/static-debian12:nonroot
COPY --from=builder /out/app /app
EXPOSE 8088
ENTRYPOINT ["/app"]
