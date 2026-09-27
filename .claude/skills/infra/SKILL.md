# SKILL: Infrastructure & DevOps

## Khi nào dùng skill này?
- Viết Dockerfile, docker-compose
- Viết Kubernetes manifests hoặc Helm charts
- Setup GitHub Actions CI/CD
- Viết Terraform cho VPS provisioning
- Config Prometheus, Grafana, Loki

---

## Docker Rules

```dockerfile
# LUÔN dùng multi-stage build cho Go
FROM golang:1.26-alpine AS builder
WORKDIR /app
COPY go.mod go.sum ./
RUN go mod download          # Cache layer riêng
COPY . .
RUN CGO_ENABLED=0 go build -o service ./cmd/main.go

FROM alpine:3.19             # Final image nhỏ nhất
RUN adduser -D appuser       # KHÔNG chạy root
USER appuser
COPY --from=builder /app/service .
EXPOSE 8080
HEALTHCHECK --interval=30s CMD wget -qO- http://localhost:8080/health
ENTRYPOINT ["./service"]

# KHÔNG: FROM golang:1.26 (bản không -alpine, image 1GB+)
# KHÔNG: USER root trong production
```

---

## Kubernetes Manifest Template

```yaml
# deployments/asset-service.yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: asset-service
  namespace: freelance-prod
spec:
  replicas: 2
  selector:
    matchLabels:
      app: asset-service
  template:
    spec:
      containers:
      - name: asset-service
        image: ghcr.io/org/asset-service:{{ .Values.image.tag }}
        resources:
          requests:
            memory: "64Mi"
            cpu: "50m"
          limits:
            memory: "128Mi"
            cpu: "200m"
        livenessProbe:
          httpGet:
            path: /health
            port: 8080
          initialDelaySeconds: 10
        readinessProbe:
          httpGet:
            path: /ready
            port: 8080
        env:
        - name: DB_PASSWORD
          valueFrom:
            secretKeyRef:
              name: db-secret
              key: password
```

---

## CI/CD Pipeline Flow

```
Push to feature/* → Run tests only
Push to develop   → Test + Build + Deploy staging (auto)
Push to main      → Test + Build + Deploy production (manual approve)
```

---

## Monitoring Setup

```yaml
# Grafana Dashboards cần có:
# 1. Service Overview: RPS, Latency P50/P95/P99, Error Rate
# 2. Database: Connection pool, Query time, Slow queries
# 3. Cache: Hit rate, Memory usage, Evictions
# 4. Queue: Message rate, Consumer lag, Dead letters
# 5. Blockchain: TX success rate, Gas usage, Pending TXs
# 6. AI Service: Inference time, Model accuracy drift
```

---

## Resource Limits (Hetzner CX21 — 2CPU/4GB)

| Service | CPU Request | CPU Limit | Memory Request | Memory Limit |
|---------|-------------|-----------|----------------|--------------|
| api-gateway | 50m | 500m | 32Mi | 128Mi |
| user-service | 50m | 200m | 32Mi | 64Mi |
| asset-service | 50m | 200m | 32Mi | 64Mi |
| blockchain-service | 50m | 300m | 32Mi | 128Mi |
| ai-service | 100m | 1000m | 256Mi | 512Mi |
| notification-service | 50m | 100m | 32Mi | 64Mi |
| postgres | 100m | 500m | 256Mi | 512Mi |
| redis | 50m | 200m | 64Mi | 128Mi |
| rabbitmq | 50m | 200m | 128Mi | 256Mi |

---

## Secret Management

```bash
# LOCAL: dùng .env (KHÔNG commit)
# STAGING: dùng k8s Secrets
# PRODUCTION: dùng HashiCorp Vault

# KHÔNG BAO GIỜ:
# ❌ Hardcode secrets trong code
# ❌ Commit .env file
# ❌ Log secret values
# ❌ Print env vars trong container logs
```
