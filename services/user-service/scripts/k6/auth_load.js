// k6 load test — 01_AUTH_WALLET.md §11 Phase 6 / §13 DoD:
// p95 of /login and /refresh < 200ms @ 100 rps.
//
// Prereqs:
//   1. Seed accounts:      go run ./scripts/loadtest_seed   (default 200 users)
//   2. Start the service with RATE_LIMIT_ENABLED=false (single-IP k6 traffic
//      would hit the per-IP limiter instantly; never do this in production).
//   3. Run on the compose network:
//      docker run --rm -i --network freelance-digital_default \
//        -e BASE_URL=http://user-service:8081 grafana/k6 run - < auth_load.js
import http from "k6/http";
import { check } from "k6";

const BASE = __ENV.BASE_URL || "http://localhost:8081";
const USERS = parseInt(__ENV.USERS || "200");
const RATE = parseInt(__ENV.RATE || "100"); // arrivals/s per scenario
const PASSWORD = __ENV.LOADTEST_PASSWORD || "LoadTest-Passw0rd!2026";

export const options = {
  scenarios: {
    login: {
      executor: "constant-arrival-rate",
      rate: RATE,
      timeUnit: "1s",
      duration: "60s",
      preAllocatedVUs: 150,
      maxVUs: 400,
      exec: "login",
    },
    refresh: {
      executor: "constant-arrival-rate",
      rate: RATE,
      timeUnit: "1s",
      duration: "60s",
      startTime: "70s", // let the login scenario drain first
      preAllocatedVUs: 150,
      maxVUs: 400,
      exec: "refresh",
    },
  },
  // Thresholds key on the endpoint tag, not the scenario: the refresh
  // scenario also fires seeding logins that must not pollute its numbers.
  thresholds: {
    "http_req_duration{endpoint:login}": ["p(95)<200"],
    "http_req_duration{endpoint:refresh}": ["p(95)<200"],
    checks: ["rate>0.99"],
  },
};

const jsonHeaders = { headers: { "Content-Type": "application/json" } };

function doLogin(i) {
  return http.post(
    `${BASE}/api/v1/auth/login`,
    JSON.stringify({ email: `loadtest${i}@fdasmart.local`, password: PASSWORD }),
    { ...jsonHeaders, tags: { endpoint: "login" } }
  );
}

export function login() {
  // Spread iterations across seeded accounts.
  const i = (__VU * 7919 + __ITER) % USERS;
  const res = doLogin(i);
  check(res, { "login 200": (r) => r.status === 200 });
}

// Each VU maintains its own rotating refresh-token chain (rotation means a
// token is single-use; sharing one across VUs would trip reuse detection).
let chained = null;
export function refresh() {
  if (!chained) {
    const res = doLogin(__VU % USERS);
    chained = res.json("data.refresh_token");
    if (!chained) return; // login failed; retry chain next iteration
  }
  const res = http.post(
    `${BASE}/api/v1/auth/refresh`,
    JSON.stringify({ refresh_token: chained }),
    { ...jsonHeaders, tags: { endpoint: "refresh" } }
  );
  const ok = check(res, { "refresh 200": (r) => r.status === 200 });
  chained = ok ? res.json("data.refresh_token") : null;
}
