# syntax=docker/dockerfile:1.7
# Build context = repo root (go.mod replaces ../../packages/go-auth).
# Builds on the CI host and cross-compiles (CGO off): no emulation for arm64 images.
FROM --platform=$BUILDPLATFORM golang:1.26-alpine AS builder
ARG TARGETOS TARGETARCH
ENV GOTOOLCHAIN=local
WORKDIR /src
COPY packages/go-auth/ packages/go-auth/
COPY services/mcp-server/go.mod services/mcp-server/go.sum services/mcp-server/
WORKDIR /src/services/mcp-server
RUN --mount=type=cache,target=/go/pkg/mod go mod download
COPY services/mcp-server/ ./
RUN --mount=type=cache,target=/go/pkg/mod --mount=type=cache,target=/root/.cache/go-build \
    CGO_ENABLED=0 GOOS=$TARGETOS GOARCH=$TARGETARCH go build -trimpath -ldflags="-s -w" -o /out/app ./

FROM gcr.io/distroless/static-debian12:nonroot
COPY --from=builder /out/app /app
EXPOSE 8090
ENTRYPOINT ["/app"]
