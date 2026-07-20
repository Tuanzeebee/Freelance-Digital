# syntax=docker/dockerfile:1.7
# Build context = repo root (go.mod replaces ../../packages/go-auth — same
# pattern as api-gateway).
FROM golang:1.26-alpine AS builder
WORKDIR /src
COPY packages/go-auth/ packages/go-auth/
COPY services/user-service/ services/user-service/
WORKDIR /src/services/user-service
RUN go mod download
RUN CGO_ENABLED=0 GOOS=linux go build -trimpath -ldflags="-s -w" -o /out/app ./
# nonroot-owned mount points for the media/KYC volumes (distroless has no shell)
RUN mkdir -p /out/media /out/kyc && chown 65532:65532 /out/media /out/kyc

# distroless static: no shell, no libc, runs as nonroot (DoD §13: small image).
FROM gcr.io/distroless/static-debian12:nonroot
COPY --from=builder /out/app /app
COPY --from=builder --chown=nonroot:nonroot /out/media /data/media
COPY --from=builder --chown=nonroot:nonroot /out/kyc /data/kyc-docs
EXPOSE 8081
ENTRYPOINT ["/app"]
