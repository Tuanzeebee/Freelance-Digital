"""Smoke test a RUNNING ai-service over HTTP: matching, similarity, pricing.

    python scripts/smoke_test.py                       # http://127.0.0.1:8084
    python scripts/smoke_test.py --base http://host:8084 --write

Stdlib only, so it runs from any Python against a local uvicorn or a container.
--write also registers a probe freelancer; it is off by default because it
rewrites the live BM25 index file. Exit code 1 when any check fails.
"""
from __future__ import annotations

import argparse
import json
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

CORPUS_FILE = (
    Path(__file__).resolve().parent.parent
    / "app/similarity/module3_code/data/IR-Plag/IR-Plag-Dataset/IR-Plag-Dataset/case-01/original/T1.java"
)
FRESH_JAVA = """public class Ledger {
  private final java.util.Map<String, Long> bal = new java.util.HashMap<>();
  public void credit(String acct, long cents) {
    if (cents <= 0) throw new IllegalArgumentException("amount");
    bal.merge(acct, cents, Long::sum);
  }
  public long settle(String a, String b) {
    long x = bal.getOrDefault(a, 0L), y = bal.getOrDefault(b, 0L);
    long d = Math.min(x, y);
    bal.put(a, x - d); bal.put(b, y - d);
    return d;
  }
}
"""

failures: list[str] = []


def call(base: str, method: str, path: str, body: dict | None = None, timeout: float = 180):
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(base + path, data=data, method=method,
                                 headers={"Content-Type": "application/json"})
    t = time.perf_counter()
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            status, raw = r.status, r.read()
    except urllib.error.HTTPError as e:
        status, raw = e.code, e.read()
    ms = (time.perf_counter() - t) * 1000
    try:
        payload = json.loads(raw)
    except ValueError:
        payload = raw.decode(errors="replace")
    return status, payload, ms


def check(name: str, ok: bool, detail: str = "") -> None:
    print(f"[{'PASS' if ok else 'FAIL'}] {name}" + (f" — {detail}" if detail else ""))
    if not ok:
        failures.append(name)


def matching(base: str, write: bool) -> None:
    s, h, _ = call(base, "GET", "/api/v1/matching/health")
    check("matching health", s == 200 and h.get("bm25_index_size", 0) > 0, f"{s} {h}")

    en = {"title": "React developer for e-commerce dashboard",
          "description": "Build an admin dashboard with charts and REST API integration",
          "required_skills": ["react", "typescript"], "top_k": 5}
    s, r, ms = call(base, "POST", "/api/v1/matching/match", en)
    m = r.get("matches", []) if s == 200 else []
    scores = [x["final_score"] for x in m]
    check("matching EN query", s == 200 and r.get("retrieval_method") == "bm25" and len(m) > 0,
          f"{s} method={r.get('retrieval_method') if s == 200 else r} n={len(m)} {ms:.0f} ms")
    check("matching EN ranked by final_score", scores == sorted(scores, reverse=True), str(scores))
    check("matching EN top match shares a required skill",
          bool(m) and m[0]["skill_match_score"] > 0, m[0]["skills"][:6] if m else "no match")

    vi = {"title": "Cần lập trình viên React làm dashboard thương mại điện tử",
          "description": "Xây dựng trang quản trị có biểu đồ doanh thu",
          "required_skills": ["react"], "top_k": 5}
    call(base, "POST", "/api/v1/matching/match", vi)  # first VI call may load the MT model
    lat = []
    for _ in range(5):
        s, r, ms = call(base, "POST", "/api/v1/matching/match", vi)
        lat.append(ms)
    method = r.get("retrieval_method") if s == 200 else r
    check("matching VI query", s == 200 and method in ("bm25_translated", "sbert_fallback")
          and len(r.get("matches", [])) > 0, f"{s} method={method}")
    worst = max(lat)
    print(f"       VI latency over 5 warm calls: median {sorted(lat)[2]:.0f} ms, max {worst:.0f} ms"
          f" (target < 500 ms{'' if worst < 500 else ' — NOT met'})")

    s, _, _ = call(base, "POST", "/api/v1/matching/match", {"title": "x" * 121})
    check("matching rejects a 121-char title", s == 422, str(s))

    if write:
        probe = {"id": "smoke-zk-001", "title": "Zero-knowledge circuit engineer",
                 "skills": ["circom", "zksnark", "solidity"], "rating": 4.9, "completion_rate": 0.98}
        s, r, _ = call(base, "POST", "/api/v1/matching/freelancer/register", probe)
        check("matching register freelancer", s == 201, f"{s} {r}")
        s, r, _ = call(base, "POST", "/api/v1/matching/match",
                       {"title": "Circom zkSNARK circuit audit", "required_skills": ["circom", "zksnark"], "top_k": 5})
        ids = [x["id"] for x in r.get("matches", [])] if s == 200 else []
        check("matching finds the newly registered freelancer", "smoke-zk-001" in ids, str(ids))


def similarity(base: str) -> None:
    s, st, _ = call(base, "GET", "/api/v1/similarity/status")
    check("similarity status (index loaded)", s == 200 and st.get("indexed_docs", 0) > 0, f"{s} {st}")
    if s != 200:
        return

    s, r, ms = call(base, "POST", "/api/v1/similarity/check", {"text": FRESH_JAVA, "lang": "java"})
    check("similarity fresh code is not suspect", s == 200 and r.get("is_suspect") is False,
          f"score={r.get('score')} level={r.get('level')} {ms:.0f} ms" if s == 200 else f"{s} {r}")
    check("similarity response never carries is_violation", s == 200 and "is_violation" not in r)

    if CORPUS_FILE.exists():
        s, r, ms = call(base, "POST", "/api/v1/similarity/check",
                        {"text": CORPUS_FILE.read_text(encoding="utf-8", errors="replace"), "lang": "java"})
        check("similarity flags an exact copy of an indexed file",
              s == 200 and r.get("is_suspect") is True and r.get("level") in ("high", "very_high"),
              f"score={r.get('score')} level={r.get('level')} tier={r.get('tier')} {ms:.0f} ms"
              if s == 200 else f"{s} {r}")
    else:
        print(f"[SKIP] exact-copy check: {CORPUS_FILE} not found")

    s, _, _ = call(base, "POST", "/api/v1/similarity/check", {"text": "x = 1", "lang": "brainfuck"})
    check("similarity rejects an unsupported lang", s == 400, str(s))


def pricing(base: str) -> None:
    s, h, _ = call(base, "GET", "/api/v1/pricing/health")
    check("pricing health", s == 200, f"{s} {h}")

    body = {"asset_type": "SOURCE_CODE",
            "description": "Next.js e-commerce template with admin dashboard, auth and Stripe checkout"}
    s, r, ms = call(base, "POST", "/api/v1/pricing/suggest-price", body)
    pr = r.get("price_range", {}) if s == 200 else {}
    check("pricing suggest-price range is ordered",
          s == 200 and 0 < pr.get("p25", 0) <= pr.get("p50", 0) <= pr.get("p75", 0)
          and pr["p25"] <= r["suggested_price"] <= pr["p75"],
          f"{pr} suggested={r.get('suggested_price')} source={r.get('pricing_source')} {ms:.0f} ms"
          if s == 200 else f"{s} {r}")

    _, personal, _ = call(base, "POST", "/api/v1/pricing/suggest-price", {**body, "license_type": "PERSONAL"})
    _, exclusive, _ = call(base, "POST", "/api/v1/pricing/suggest-price", {**body, "license_type": "EXCLUSIVE"})
    check("pricing EXCLUSIVE license costs more than PERSONAL",
          exclusive.get("suggested_price", 0) > personal.get("suggested_price", 0),
          f"{personal.get('suggested_price')} -> {exclusive.get('suggested_price')}")

    s, _, _ = call(base, "POST", "/api/v1/pricing/suggest-price", {"asset_type": "NFT"})
    check("pricing rejects an unknown asset_type", s == 422, str(s))

    s, r, ms = call(base, "POST", "/api/v1/pricing/job-budget",
                    {"category": "programming", "level": "expert", "title": "Landing page", "effort_days": 5})
    check("pricing job-budget range is ordered",
          s == 200 and 0 < r["p25"] <= r["p50"] <= r["p75"] and r["used_effort_days"] == 5 and r["effort_sample_size"] > 0,
          f"{r.get('p25')}/{r.get('p50')}/{r.get('p75')} effort={r.get('used_effort_days')} basis={r.get('effort_basis')}"
          if s == 200 else f"{s} {r}")

    lat = sorted(call(base, "POST", "/api/v1/pricing/suggest-price", body)[2] for _ in range(50))
    print(f"       suggest-price over 50 HTTP calls: p50 {lat[24]:.1f} ms, p99 {lat[48]:.1f} ms")


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--base", default="http://127.0.0.1:8084")
    ap.add_argument("--write", action="store_true", help="also register a probe freelancer")
    args = ap.parse_args()
    for section in (lambda: matching(args.base, args.write), lambda: similarity(args.base),
                    lambda: pricing(args.base)):
        section()
    print(f"\n{'ALL PASS' if not failures else f'{len(failures)} FAILED: ' + ', '.join(failures)}")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
