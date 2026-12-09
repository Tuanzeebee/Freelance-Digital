# syntax=docker/dockerfile:1.7
# office-renderer (PE-2, ADR-065): converts one seller Office file to PDF with LibreOffice
# headless, in its own container with no secret and no route to anything but asset-worker.
# Build context = repo root. Bump monthly (LibreOffice gets parser fixes often), like PDFium.
#
#   docker build -f infrastructure/docker/office-renderer/Dockerfile .              # image
#   docker build -f infrastructure/docker/office-renderer/Dockerfile --target test -t office-test .  # then see soffice_test.go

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
    CGO_ENABLED=0 GOOS=$TARGETOS GOARCH=$TARGETARCH go build -trimpath -ldflags="-s -w" -o /out/office-renderer ./cmd/office-renderer

# Only the test target builds this.
FROM builder AS testbin
RUN --mount=type=cache,target=/go/pkg/mod --mount=type=cache,target=/root/.cache/go-build \
    CGO_ENABLED=0 GOOS=$TARGETOS GOARCH=$TARGETARCH go test -c -tags soffice -o /out/office.test ./cmd/office-renderer

# No Java (macros in Java and the Java-based filters cannot run), no recommends, no GUI.
# Fonts: Liberation (metric-compatible Arial/Times/Courier), Carlito (Calibri), Caladea
# (Cambria), DejaVu fallback; all cover Vietnamese.
FROM debian:trixie-slim@sha256:8aa5a7bf5a1955bddbe7d74fcdd0b91ab30e74362a8b73af672b0481b35b44a0 AS runtime
RUN apt-get update \
    && apt-get install -y --no-install-recommends \
       libreoffice-core-nogui libreoffice-writer-nogui libreoffice-calc-nogui libreoffice-impress-nogui \
       fonts-liberation2 fonts-crosextra-carlito fonts-crosextra-caladea fonts-dejavu-core \
    && rm -rf /var/lib/apt/lists/* /var/cache/apt/* \
    && groupadd -g 65532 nonroot && useradd -u 65532 -g 65532 -M -d /work -s /usr/sbin/nologin nonroot
USER 65532:65532
WORKDIR /work

# Run with the container's restrictions (command in cmd/office-renderer/soffice_test.go).
FROM runtime AS test
COPY --from=testbin /out/office.test /office.test
ENTRYPOINT ["/office.test", "-test.v", "-test.timeout", "20m"]

FROM runtime
COPY --from=builder /out/office-renderer /office-renderer
COPY services/asset-service/NOTICE /NOTICE
EXPOSE 8095
ENTRYPOINT ["/office-renderer"]
