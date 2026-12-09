// Load test of preview-gateway (PE-2 D1, ADR-065): a published static site fetched the way the
// sandboxed iframe fetches it (Host = <label>.<domain>, Sec-Fetch-Dest per resource), 0 -> MAX_VUS.
// Each label has a token bucket of 300 requests (30/s refill), so VUs share LABELS round-robin
// like several viewers of one session would not: pass about one label per 5 VUs.
//
// Run it INSIDE the compose network, against the proxy in front of the gateway (Caddy on a host,
// compose.e2e.yml's preview-proxy locally). Labels come from real sessions (site-session API):
//
//   docker run --rm -i --network p3e2e_default grafana/k6:2.1.0 run \
//     -e BASE_URL=http://preview-proxy:8096 -e DOMAIN=preview.localhost -e LABELS=<l1,l2,...> \
//     -e MAX_VUS=200 - < preview_site.js
import http from "k6/http";
import { check, sleep } from "k6";
import { Counter } from "k6/metrics";

const BASE = __ENV.BASE_URL || "http://preview-proxy:8096";
const DOMAIN = __ENV.DOMAIN || "preview.localhost";
const LABELS = (__ENV.LABELS || "").split(",").filter(Boolean);
const MAX_VUS = parseInt(__ENV.MAX_VUS || "200");
const STEP = __ENV.STEP || "3m";
// What one page view loads, and the Sec-Fetch-Dest a browser sends for each.
const FILES = (__ENV.FILES || "/:iframe,/style.css:style,/app.js:script").split(",").map((f) => f.split(":"));

const rateLimited = new Counter("rate_limited_429");
const serverErrors = new Counter("server_errors_5xx");

export const options = {
  stages: [
    { duration: "30s", target: MAX_VUS },
    { duration: STEP, target: MAX_VUS },
    { duration: "15s", target: 0 },
  ],
  thresholds: {
    server_errors_5xx: ["count<1"],
    "http_req_duration{name:file}": ["p(99)<100"],
  },
  summaryTrendStats: ["avg", "p(50)", "p(95)", "p(99)", "max"],
};

export function setup() {
  if (LABELS.length === 0) throw new Error("LABELS is empty: open sessions first");
}

export default function () {
  const label = LABELS[(__VU - 1) % LABELS.length];
  for (const [path, dest] of FILES) {
    const r = http.get(BASE + path, { headers: { Host: `${label}.${DOMAIN}`, "Sec-Fetch-Dest": dest }, tags: { name: "file" } });
    if (r.status === 429) rateLimited.add(1);
    if (r.status >= 500) serverErrors.add(1);
    check(r, { "200": (x) => x.status === 200 });
  }
  sleep(1 + Math.random());
}
