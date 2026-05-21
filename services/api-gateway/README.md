# api-gateway

Go + Fiber API gateway. Handles JWT auth, rate limiting, CORS, and reverse-proxies
requests to downstream services (user, asset, blockchain, ai, notification).

```bash
go run ./
# or
docker build -t freelance-digital/api-gateway .
```
