# api-gateway

Go + Fiber API gateway. Handles JWT auth, rate limiting, CORS, and reverse-proxies
requests to downstream services (user, asset, blockchain, ai, notification).

The route table, with each route's auth and rate limit, is the comment at the top of
`internal/proxy/proxy.go`. Wave 1 (ADR-016 D18) added `/me/invitations*` (job-service),
`POST /matching/score` (ai-service, 30/min per account) and `GET /profile-cards`
(user-service, 120/min per account), all behind an access token.

```bash
go run ./
# or
docker build -t freelance-digital/api-gateway .
```
