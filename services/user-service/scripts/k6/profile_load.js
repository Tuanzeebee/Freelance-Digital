// Module 02 Phase 7 load test — public read path (cached).
//
//   docker run --rm --network freelance-digital_default \
//     -v ./services/user-service/scripts/k6:/scripts -e USERNAME=<public-username> \
//     grafana/k6 run -e BASE_URL=http://api-gateway:8080 /scripts/profile_load.js
//
// Targets (CLAUDE.md): cached read p95 well under 50ms end-to-end.
import http from "k6/http";
import { check } from "k6";

const BASE = __ENV.BASE_URL || "http://localhost:8080";
const USERNAME = __ENV.USERNAME;
const RATE = Number(__ENV.RATE || 50);
const DURATION = __ENV.DURATION || "30s";

export const options = {
  scenarios: {
    public_profile: {
      executor: "constant-arrival-rate",
      rate: RATE,
      timeUnit: "1s",
      duration: DURATION,
      preAllocatedVUs: 50,
      maxVUs: 200,
    },
  },
  thresholds: {
    http_req_failed: ["rate<0.01"],
    "http_req_duration{endpoint:profile}": ["p(95)<50"],
    "http_req_duration{endpoint:skills}": ["p(95)<50"],
  },
};

export default function () {
  const p = http.get(`${BASE}/api/v1/profiles/${USERNAME}`, {
    tags: { endpoint: "profile" },
  });
  check(p, { "profile 200": (r) => r.status === 200 });

  const s = http.get(`${BASE}/api/v1/skills`, { tags: { endpoint: "skills" } });
  check(s, { "skills 200": (r) => r.status === 200 });
}
