// k6 load test — CP6 acceptance for Module 01 (ADR-010 §5.1, replaces the
// old password-/login target, Q5 2026-10-16). Every scenario runs alone at
// RATE arrivals/s so each endpoint is measured on its own:
//
//   email    POST /auth/email/start → code from Mailhog → /auth/email/verify
//            (a wrong code first, then the right one)
//   siwe     POST /auth/wallet/nonce → secp256k1 sign in k6 → /auth/wallet/verify
//   refresh  POST /auth/refresh, one rotating chain per VU
//   me       GET /me and GET /auth/wallets with a Bearer token
//   gateway  api-gateway must answer 401 to bad-signature, alg=none and
//            garbage tokens. Expired / wrong-aud / wrong-iss tokens need the
//            signing key, so their correctness lives in go-auth's
//            TestVerify_RejectsBadTokens; this measures reject latency.
//
// Prereqs: the compose stack with RATE_LIMIT_ENABLED=false (single-IP k6
// traffic would hit the per-IP limiters; never do this in production):
//   RATE_LIMIT_ENABLED=false docker compose up -d user-service
//   docker compose up -d --no-deps api-gateway
// Run on the compose network:
//   docker run --rm -i --network freelance-digital_default \
//     -e BASE_URL=http://user-service:8081 -e GW_URL=http://api-gateway:8080 \
//     -e MAILHOG_URL=http://mailhog:8025 grafana/k6:2.1.0 run - < auth_load.js
import http from "k6/http";
import { check, sleep } from "k6";
import { Rate } from "k6/metrics";
import encoding from "k6/encoding";
import { secp256k1 } from "https://cdn.jsdelivr.net/npm/@noble/curves@1.4.0/secp256k1/+esm";
import { keccak_256 } from "https://cdn.jsdelivr.net/npm/@noble/hashes@1.4.0/sha3/+esm";

const BASE = (__ENV.BASE_URL || "http://localhost:8081") + "/api/v1";
const GW = (__ENV.GW_URL || "http://localhost:8080") + "/api/v1";
const MAILHOG = __ENV.MAILHOG_URL || "http://localhost:8025";
const RATE = parseInt(__ENV.RATE || "100");
const DURATION = parseInt(__ENV.DURATION || "60"); // seconds per scenario
const CHAIN_ID = 43113;

const order = ["email", "siwe", "refresh", "me", "gateway"];
const scenarios = {};
order.forEach((name, i) => {
  scenarios[name] = {
    executor: "constant-arrival-rate",
    rate: RATE,
    timeUnit: "1s",
    duration: `${DURATION}s`,
    startTime: `${i * (DURATION + 10)}s`, // 10s gap lets the previous one drain
    preAllocatedVUs: 100,
    maxVUs: 400,
    exec: name,
  };
});

const p95 = ["p(95)<200"];
export const options = {
  scenarios,
  // Thresholds key on the endpoint tag: seeding requests are tagged "seed"
  // so they never pollute the measured endpoints.
  thresholds: {
    "http_req_duration{endpoint:email_start}": p95,
    "http_req_duration{endpoint:email_verify}": p95,
    "http_req_duration{endpoint:email_verify_wrong}": p95,
    "http_req_duration{endpoint:siwe_nonce}": p95,
    "http_req_duration{endpoint:siwe_verify}": p95,
    "http_req_duration{endpoint:refresh}": p95,
    "http_req_duration{endpoint:me}": p95,
    "http_req_duration{endpoint:wallets}": p95,
    "http_req_duration{endpoint:gw_reject}": ["p(99)<50"],
    server_errors: ["rate<0.01"],
    gw_rejected: ["rate==1"], // not a single bad token may get through
    checks: ["rate>0.99"],
    dropped_iterations: ["count<" + Math.ceil(RATE * DURATION * order.length * 0.01)],
  },
};

const serverErrors = new Rate("server_errors");
const gwRejected = new Rate("gw_rejected");
const json = { "Content-Type": "application/json" };

function post(url, body, endpoint, headers) {
  const res = http.post(url, JSON.stringify(body), { headers: { ...json, ...headers }, tags: { endpoint } });
  if (endpoint !== "seed") serverErrors.add(res.status >= 500);
  return res;
}

function get(url, endpoint, token) {
  const res = http.get(url, { headers: { Authorization: `Bearer ${token}` }, tags: { endpoint } });
  if (endpoint !== "seed") serverErrors.add(res.status >= 500);
  return res;
}

// ---- secp256k1 / SIWE helpers (k6 has no TextEncoder) -----------------------
const utf8 = (s) => Uint8Array.from(unescape(encodeURIComponent(s)).split(""), (c) => c.charCodeAt(0));
const hex = (b) => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
function concat(a, b) {
  const out = new Uint8Array(a.length + b.length);
  out.set(a);
  out.set(b, a.length);
  return out;
}

// Deterministic throwaway key per label; the address is EIP-55 checksummed
// because SIWE messages carry it verbatim.
function wallet(label) {
  const priv = keccak_256(utf8(`k6-loadtest-${label}`));
  const lower = hex(keccak_256(secp256k1.getPublicKey(priv, false).slice(1)).slice(12));
  const h = hex(keccak_256(utf8(lower)));
  const address = "0x" + lower.split("").map((c, i) => (parseInt(h[i], 16) >= 8 ? c.toUpperCase() : c)).join("");
  return { priv, address };
}

// EIP-191 personal_sign, 65-byte r||s||v with v = 27/28.
function personalSign(priv, message) {
  const body = utf8(message);
  const digest = keccak_256(concat(utf8(`\x19Ethereum Signed Message:\n${body.length}`), body));
  const sig = secp256k1.sign(digest, priv);
  return "0x" + sig.toCompactHex() + (27 + sig.recovery).toString(16);
}

function siweLogin(w, tag) {
  const n = post(`${BASE}/auth/wallet/nonce`, { address: w.address, chainId: CHAIN_ID }, tag === "seed" ? "seed" : "siwe_nonce");
  const message = n.json("data.message");
  if (!message) return null;
  return post(`${BASE}/auth/wallet/verify`, { message, signature: personalSign(w.priv, message) }, tag === "seed" ? "seed" : "siwe_verify");
}

// ---- per-VU state ------------------------------------------------------------
let vuWallet = null;
let chain = null; // refresh token, single use (rotation)
let access = null;

function seedSession() {
  vuWallet = vuWallet || wallet(`vu${__VU}`);
  const res = siweLogin(vuWallet, "seed");
  chain = res && res.json("data.refresh_token");
  access = res && res.json("data.access_token");
}

export function setup() {
  const res = siweLogin(wallet("setup"), "seed");
  const token = res && res.json("data.access_token");
  if (!token) throw new Error(`setup SIWE login failed: ${res && res.status} ${res && res.body}`);
  return { run: Date.now().toString(36), token };
}

// ---- scenarios -----------------------------------------------------------------
function mailhogCode(addr) {
  for (let i = 0; i < 5; i++) {
    const r = http.get(`${MAILHOG}/api/v2/search?kind=to&query=${encodeURIComponent(addr)}&limit=1`, { tags: { endpoint: "mailhog" } });
    const item = r.status === 200 && r.json("items.0");
    if (item) {
      http.del(`${MAILHOG}/api/v1/messages/${item.ID}`, null, { tags: { endpoint: "mailhog" } }); // keep searches O(small)
      const m = /(?:là|is): (\d{6})/.exec(item.Content.Body);
      if (m) return m[1];
    }
    sleep(0.05);
  }
  return null;
}

export function email(data) {
  const addr = `k6-${data.run}-${__VU}-${__ITER}@loadtest.local`;
  const start = post(`${BASE}/auth/email/start`, { email: addr }, "email_start");
  if (!check(start, { "email start 202": (r) => r.status === 202 })) return;
  const code = mailhogCode(addr);
  if (!check(code, { "code arrived in mailhog": (c) => !!c })) return;
  const wrong = post(`${BASE}/auth/email/verify`, { email: addr, otp: code === "000000" ? "111111" : "000000" }, "email_verify_wrong");
  check(wrong, { "wrong code 4xx": (r) => r.status >= 400 && r.status < 500 });
  const ok = post(`${BASE}/auth/email/verify`, { email: addr, otp: code }, "email_verify");
  check(ok, { "right code 200 + token": (r) => r.status === 200 && !!r.json("data.access_token") });
}

export function siwe() {
  vuWallet = vuWallet || wallet(`vu${__VU}`);
  const res = siweLogin(vuWallet, "measure");
  check(res, { "siwe 200 + token": (r) => !!r && r.status === 200 && !!r.json("data.access_token") });
}

export function refresh() {
  if (!chain) seedSession();
  if (!chain) return;
  const res = post(`${BASE}/auth/refresh`, { refresh_token: chain }, "refresh");
  const ok = check(res, { "refresh 200": (r) => r.status === 200 });
  chain = ok ? res.json("data.refresh_token") : null;
}

export function me() {
  if (!access) seedSession();
  if (!access) return;
  check(get(`${BASE}/me`, "me", access), { "me 200": (r) => r.status === 200 });
  check(get(`${BASE}/auth/wallets`, "wallets", access), { "wallets 200": (r) => r.status === 200 });
}

// Bad tokens built from a real one: same header/payload, broken trust.
function badTokens(token) {
  const [h, p, s] = token.split(".");
  const claims = JSON.parse(encoding.b64decode(p, "rawurl", "s"));
  claims.exp = claims.exp + 3600; // a forged extension: signature no longer matches
  const forged = encoding.b64encode(JSON.stringify(claims), "rawurl");
  const none = encoding.b64encode(JSON.stringify({ alg: "none", typ: "JWT" }), "rawurl");
  return [`${h}.${forged}.${s}`, `${none}.${p}.`, "not.a.jwt"];
}

let bad = null;
export function gateway(data) {
  bad = bad || badTokens(data.token);
  const token = bad[__ITER % bad.length];
  const res = get(`${GW}/profiles/me`, "gw_reject", token);
  const rejected = res.status === 401;
  gwRejected.add(rejected);
  check(res, { "gateway 401 on bad token": () => rejected });
}
