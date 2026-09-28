# 2026-09-28 — Compose profiles cho dev + BuildKit cache

## Bối cảnh
Windows 11 + Docker Desktop (WSL2), máy 16GB. `make up` bật cả 19 service
(clamav ~1.2GB, ai-service, stack observability...), vmmemWSL chạm trần 50% RAM,
`docker_data.vhdx` 31.8GB. Image ai-service kéo torch CUDA (~4GB lib) và
gửi cả dataset gitignored (CodeNet, pricing data) vào build context.

## Quyết định
- `docker-compose.yml`: service tùy chọn nằm sau profiles `worker`, `ai`, `chain`,
  `obs`, `web`; tất cả cùng thuộc `full`. `make up` = core (10 service).
  Staging/production/Jenkins đặt `COMPOSE_PROFILES=full` → hành vi không đổi.
- `mem_limit` cho clamav 3g, ai-service 3g, rabbitmq/meilisearch 1g, obs 512m.
- api-gateway `depends_on` chỉ còn user-service + asset-service (chỉ proxy 2 service này).
- ai-service: `.dockerignore` loại dataset thô, giữ artifact runtime
  (`models/bm25_index.pkl`, `app/pricing/models/`, `module3_code/data/index/`);
  torch bản CPU; pytest/shap/matplotlib chuyển sang `requirements-dev.txt`.
- Dockerfile Go: một builder `golang:1.26-alpine` (go.mod giữ nguyên `go` directive),
  copy go.mod trước, cache mount `/go/pkg/mod` + `/root/.cache/go-build`.
- Web: build context = repo root, `npm ci -w apps/web` từ workspace `package-lock.json`
  (trước đó `npm install` không lockfile kéo `@coinbase/cdp-sdk` mới → thiếu `@x402/*`,
  build fail). Context filter: `apps/web/Dockerfile.dockerignore`;
  `experimental.outputFileTracingRoot` = repo root; cd-staging truyền `file:` qua matrix.
  Build arg `API_PROXY_URL` (mặc định `http://api-gateway:8080`, đúng cả compose lẫn k8s):
  rewrites của Next được chốt lúc build, `localhost` trong container là chính web.
- ai-service: `xgboost` → `xgboost-cpu` (cùng `import xgboost`, bỏ `nvidia-nccl` 345MB).
- cd-staging: api-gateway / user-service / asset-service build với context repo root
  (Dockerfile của chúng vốn yêu cầu vậy — trước đây build sai context).
- `make clean` không còn xóa volume; xóa volume phải gọi `make clean-volumes`.
- rabbitmq healthcheck `check_port_connectivity` + dependents `service_healthy`
  (`ping` pass trước khi listener 5672 mở → asset-service exit 1 lúc khởi động).
- Pin observability: prometheus v3.15.0, grafana 13.2.2 (mem 1g), loki 3.7.8;
  sửa `monitoring/loki/loki-config.yml` (chunks/rules_directory thuộc `common.storage`).
- CI ruff pin 0.16.9, `src: services/ai-service`; notebooks pricing loại khỏi lint.

## Hệ quả
- `make health` báo lỗi cho service chưa bật profile — dùng `make up-full` trước.
- Upload asset cần `--profile worker --profile ai` (asset-worker + clamav + ai-service) — `make up-assets`.
  Bổ sung 2026-09-28: ai-service phải có `RABBITMQ_URL` (trước đó compose thiếu → consumer detection tắt
  im lặng, asset kẹt DETECTING); rabbitmq có volume + `hostname` cố định để không mất queue khi recreate.
