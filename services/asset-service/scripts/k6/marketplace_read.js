// Capacity test of the public read path (ADR-057): marketplace list, asset detail, search,
// and, with a TOKEN, a few Vietnamese AI matches. Ramps 0 -> 50 -> 200 -> MAX_VUS.
//
// Run it INSIDE the compose network, against api-gateway (not caddy): the gateway trusts
// X-Forwarded-For from that network, so every VU gets its own client IP and the per-IP
// limits (asset reads 120/min) apply per simulated user, as for real visitors.
//
//   docker run --rm -i --network <project>_default grafana/k6:2.1.0 run \
//     -e BASE_URL=http://api-gateway:8080 -e MAX_VUS=500 - < marketplace_read.js
//
// Optional: TOKEN=<access token of one account> adds AI matches. That account is limited to
// 30 matches/min at the gateway, so they stay a light sample (cache hit vs miss).
import http from "k6/http";
import { check, sleep } from "k6";
import { Counter, Trend } from "k6/metrics";

const BASE = (__ENV.BASE_URL || "http://localhost:8080") + "/api/v1";
const MAX_VUS = parseInt(__ENV.MAX_VUS || "500");
const STEP = __ENV.STEP || "3m";
const TOKEN = __ENV.TOKEN || "";

const rateLimited = new Counter("rate_limited_429");
const serverErrors = new Counter("server_errors_5xx");
const aiLatency = new Trend("ai_match_ms", true);

export const options = {
  stages: [
    { duration: "30s", target: 50 },
    { duration: STEP, target: 50 },
    { duration: "30s", target: 200 },
    { duration: STEP, target: 200 },
    { duration: "30s", target: MAX_VUS },
    { duration: STEP, target: MAX_VUS },
    { duration: "30s", target: 0 },
  ],
  thresholds: {
    server_errors_5xx: ["count<1"],
    "http_req_duration{name:list}": ["p(99)<500"],
    "http_req_duration{name:detail}": ["p(99)<500"],
    "http_req_duration{name:search}": ["p(99)<500"],
  },
  summaryTrendStats: ["avg", "p(50)", "p(95)", "p(99)", "max"],
};

// Ten fixed Vietnamese jobs: repeats are what the ai-service cache is for.
const JOBS = [
  ["Thiết kế logo cho quán cà phê", ["logo", "illustrator"]],
  ["Làm website bán hàng Next.js", ["nextjs", "react"]],
  ["Viết bài chuẩn SEO về du lịch", ["seo", "content"]],
  ["Dựng video quảng cáo 30 giây", ["premiere", "video"]],
  ["App Flutter đặt lịch spa", ["flutter", "dart"]],
  ["Thiết kế UI dashboard quản trị", ["figma", "ui"]],
  ["Smart contract đấu giá NFT", ["solidity", "hardhat"]],
  ["Dịch tài liệu kỹ thuật Anh Việt", ["translation"]],
  ["Chụp ảnh sản phẩm thời trang", ["photography"]],
  ["Xây API Go cho hệ thống kho", ["go", "postgresql"]],
];
const QUERIES = ["logo", "website", "music", "template", "ui kit", "font", "icon", "video"];

function vuIP() {
  // A stable private-looking address per VU, so each VU is one "visitor".
  const n = __VU;
  return `10.${(n >> 16) & 255}.${(n >> 8) & 255}.${n & 255}`;
}

function get(url, name, extra = {}) {
  const headers = Object.assign({ "X-Forwarded-For": vuIP() }, extra);
  const r = http.get(url, { headers, tags: { name } });
  if (r.status === 429) rateLimited.add(1, { name });
  if (r.status >= 500) serverErrors.add(1, { name });
  return r;
}

export function setup() {
  const r = http.get(`${BASE}/assets?limit=24`);
  const items = (r.json("data.items") || r.json("data") || []).map((a) => a.id).filter(Boolean);
  if (items.length === 0) console.warn("no listed assets: detail requests are skipped");
  return { ids: items };
}

export default function (data) {
  const list = get(`${BASE}/assets?limit=24&sort=newest`, "list");
  check(list, { "list 200": (r) => r.status === 200 || r.status === 429 });

  if (data.ids.length > 0) {
    const id = data.ids[Math.floor(Math.random() * data.ids.length)];
    check(get(`${BASE}/assets/${id}`, "detail"), { "detail 200": (r) => r.status === 200 || r.status === 429 });
  }

  const q = QUERIES[Math.floor(Math.random() * QUERIES.length)];
  check(get(`${BASE}/assets/search?q=${encodeURIComponent(q)}`, "search"), {
    "search 200": (r) => r.status === 200 || r.status === 429,
  });

  // About one VU iteration in 200 asks for a match: under the 30/min account limit at 500 VUs.
  if (TOKEN && Math.random() < 0.005) {
    const [title, skills] = JOBS[Math.floor(Math.random() * JOBS.length)];
    const r = http.post(`${BASE}/matching/match`, JSON.stringify({ title, required_skills: skills, top_k: 5 }), {
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${TOKEN}` },
      tags: { name: "ai_match" },
    });
    if (r.status === 200) aiLatency.add(r.timings.duration);
    if (r.status === 429) rateLimited.add(1, { name: "ai_match" });
    if (r.status >= 500) serverErrors.add(1, { name: "ai_match" });
  }

  sleep(1 + Math.random() * 2); // a person reads the page before the next click
}
