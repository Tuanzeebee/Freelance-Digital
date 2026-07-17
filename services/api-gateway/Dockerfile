# syntax=docker/dockerfile:1.7
# Build context = repo root (go.mod replaces ../../packages/go-auth).
FROM golang:1.26-alpine AS builder
WORKDIR /src
COPY packages/go-auth/ packages/go-auth/
COPY services/api-gateway/ services/api-gateway/
WORKDIR /src/services/api-gateway
RUN go mod download
RUN CGO_ENABLED=0 GOOS=linux go build -trimpath -ldflags="-s -w" -o /out/app ./

FROM gcr.io/distroless/static-debian12:nonroot
COPY --from=builder /out/app /app
EXPOSE 8080
ENTRYPOINT ["/app"]
