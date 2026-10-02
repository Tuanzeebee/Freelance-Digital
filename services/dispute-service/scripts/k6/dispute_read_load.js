// k6 load test — 06_DISPUTE_VIOLATION.md §14 Phase 9: the read paths that
// take traffic (public proof, party timeline, case detail, staff queue).
//
// Hits dispute-service directly, signing identity headers the way the
// gateway does (go-auth HeaderSigner), so it measures the service + Postgres,
// not the gateway. Each request is a fresh moderator id and client IP, so the
// per-account/per-IP limiters (120/min read, 60/min proof) do not trip —
// that is what real traffic from many users looks like.
//
// Prereqs: a stack with cases (e.g. after e2e_dispute.py on p3e2e), then
//   CASES=$(docker exec p3e2e-postgres-1 psql -U freelance -tAc \
//     "SELECT string_agg(case_no, ',') FROM (SELECT case_no FROM dispute.cases ORDER BY created_at DESC LIMIT 50) x")
//   docker run --rm -i --network p3e2e_default -e BASE_URL=http://dispute-service:8087 \
//     -e CASES=$CASES -e INTERNAL_HMAC_SECRET=dev-internal-secret grafana/k6 run - < dispute_read_load.js
import http from "k6/http";
import crypto from "k6/crypto";
import { check } from "k6";

const BASE = __ENV.BASE_URL || "http://localhost:8087";
const SECRET = __ENV.INTERNAL_HMAC_SECRET || "dev-internal-secret";
const CASES = (__ENV.CASES || "").split(",").filter((s) => s);
const RATE = parseInt(__ENV.RATE || "50"); // arrivals/s per scenario

function scenario(exec) {
  return {
    executor: "constant-arrival-rate",
    rate: RATE,
    timeUnit: "1s",
    duration: "60s",
    preAllocatedVUs: 50,
    maxVUs: 200,
    exec,
  };
}

export const options = {
  scenarios: {
    proof: scenario("proof"),
    timeline: scenario("timeline"),
    detail: scenario("detail"),
    queue: scenario("queue"),
  },
  // [GIẢ ĐỊNH] targets: the spec sets none for M06; these mirror M05/M03 reads.
  thresholds: {
    "http_req_duration{endpoint:proof}": ["p(95)<200", "p(99)<500"],
    "http_req_duration{endpoint:timeline}": ["p(95)<200", "p(99)<500"],
    "http_req_duration{endpoint:detail}": ["p(95)<200", "p(99)<500"],
    "http_req_duration{endpoint:queue}": ["p(95)<200", "p(99)<500"],
    checks: ["rate>0.99"],
  },
};

export function setup() {
  if (CASES.length === 0) throw new Error("set CASES=DSP-...,VIO-...");
}

function uuid() {
  const h = crypto.randomBytes(16);
  const b = new Uint8Array(h);
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const x = Array.from(b, (v) => v.toString(16).padStart(2, "0")).join("");
  return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20)}`;
}

function ip() {
  const b = new Uint8Array(crypto.randomBytes(3));
  return `10.${b[0]}.${b[1]}.${b[2]}`;
}

// A moderator identity as the gateway would forward it.
function staff() {
  const id = uuid();
  const ts = String(Math.floor(Date.now() / 1000));
  const sig = crypto.hmac("sha256", SECRET, [id, "", "MODERATOR", "", ts].join("\n"), "base64rawurl");
  return {
    headers: {
      "X-User-ID": id,
      "X-Username": "",
      "X-User-Roles": "MODERATOR",
      "X-User-Wallet": "",
      "X-Internal-Timestamp": ts,
      "X-Internal-Signature": sig,
      "X-Forwarded-For": ip(),
    },
  };
}

const pick = () => CASES[Math.floor(Math.random() * CASES.length)];

export function proof() {
  const r = http.get(`${BASE}/api/v1/cases/${pick()}/proof`, {
    headers: { "X-Forwarded-For": ip() },
    tags: { endpoint: "proof" },
  });
  check(r, { "proof 200": (x) => x.status === 200 });
}

export function timeline() {
  const p = staff();
  p.tags = { endpoint: "timeline" };
  const r = http.get(`${BASE}/api/v1/cases/${pick()}/timeline`, p);
  check(r, { "timeline 200": (x) => x.status === 200 });
}

export function detail() {
  const p = staff();
  p.tags = { endpoint: "detail" };
  const r = http.get(`${BASE}/api/v1/cases/${pick()}`, p);
  check(r, { "detail 200": (x) => x.status === 200 });
}

export function queue() {
  const p = staff();
  p.tags = { endpoint: "queue" };
  const r = http.get(`${BASE}/api/v1/staff/queue`, p);
  check(r, { "queue 200": (x) => x.status === 200 });
}
