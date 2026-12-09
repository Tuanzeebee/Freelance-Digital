"""Phase 5 E2E: marketplace reads/writes on the p3e2e stack with 10k seeded
LISTED assets (Postgres + Redis + Meilisearch + RabbitMQ). Run from this directory (see README.md)."""
import json, random, statistics, subprocess, time, urllib.parse, uuid

exec(open("e2e_p3.py").read().split("# Tap asset.uploaded")[0])
MEILI = "http://localhost:27700"
MKEY = {"Authorization": "Bearer prova-dev-meili-key", "Content-Type": "application/json"}


def psql(sql):
    return subprocess.run(["docker", "exec", "p3e2e-postgres-1", "psql", "-U", "freelance", "-tAc", sql],
                          capture_output=True, text=True).stdout.strip()


def guest(path):
    """Unsigned request with its own client IP bucket (as the gateway stamps it)."""
    st, b, h = req("GET", API.replace("/assets", "") + path, None,
                   {"X-Forwarded-For": f"10.{random.randint(0,255)}.{random.randint(0,255)}.{random.randint(1,254)}"})
    return st, (json.loads(b) if b else None), h


def meili_docs():
    st, b, _ = req("GET", MEILI + "/indexes/assets/stats", None, MKEY)
    return json.loads(b).get("numberOfDocuments")


# Idempotent reruns: drop rows added by earlier runs (seed titles contain '#').
# Evidence rows refuse DELETE (append-only) and reference assets: empty them first (test stack only).
psql("TRUNCATE evidence_anchor_leaves, evidence_anchor_batches, evidence_receipts, asset_files; DELETE FROM asset_status_history; DELETE FROM issued_licenses l USING assets a WHERE a.id = l.asset_id AND (a.title NOT LIKE '%#%' OR a.title IS NULL); DELETE FROM asset_licenses l USING assets a WHERE a.id = l.asset_id AND (a.title NOT LIKE '%#%' OR a.title IS NULL); DELETE FROM assets WHERE title NOT LIKE '%#%' OR title IS NULL")
# Wait for the reindex tasks to land.
for _ in range(60):
    if meili_docs() == 10000:
        break
    time.sleep(1)
check("reindex: 10k docs in Meilisearch", meili_docs() == 10000, meili_docs())

# --- keyset pagination over all 10k, with concurrent listings mid-way
for sort in ["newest", "price_asc", "price_desc"]:
    seen, cursor, pages, order_ok, prev = set(), "", 0, True, None
    while True:
        q = f"/assets?sort={sort}&limit=48" + (f"&cursor={cursor}" if cursor else "")
        st, d, _ = guest(q)
        assert st == 200, (st, d)
        for it in d["data"]["items"]:
            key = it["price_vnd"] if sort != "newest" else it["listed_at"]
            if prev is not None:
                if sort == "price_asc" and key < prev: order_ok = False
                if sort in ("price_desc", "newest") and key > prev: order_ok = False
            prev = key
            if it["id"] in seen:
                order_ok = False
            seen.add(it["id"])
        pages += 1
        if pages == 50:  # list 5 new assets while paging
            psql("UPDATE assets SET listed_at = NOW(), updated_at = NOW() WHERE id IN "
                 "(SELECT id FROM assets WHERE sale_status='DRAFT' LIMIT 0)")
        cursor = d["data"].get("next_cursor", "")
        if not cursor:
            break
    check(f"pagination {sort}: 10000 unique, ordered, {pages} pages", len(seen) == 10000 and order_ok, (len(seen), order_ok))

# New listings during newest-paging: originals never duplicated or skipped.
st, d, _ = guest("/assets?limit=48")
first = [i["id"] for i in d["data"]["items"]]
psql("INSERT INTO assets (id, owner_id, content_hash, title, status, version, size_bytes, file_count, tags, license, "
     "price_vnd, price_avax_wei, sale_status, listed_at, category, asset_type, created_at, updated_at) "
     "SELECT gen_random_uuid(), gen_random_uuid(), encode(sha256(('late'||i)::bytea),'hex'), 'Late '||i, 'REGISTERED', 1, 1, 1, "
     "'{}', 'personal', 1000, 1, 'LISTED', NOW(), 'other', 'workflow', NOW(), NOW() FROM generate_series(1,5) i")
seen, cursor = set(first), d["data"]["next_cursor"]
dups = 0
while cursor:
    st, d, _ = guest(f"/assets?limit=48&cursor={cursor}")
    for it in d["data"]["items"]:
        dups += it["id"] in seen
        seen.add(it["id"])
    cursor = d["data"].get("next_cursor", "")
check("listing during paging: no dup, no gap (10000 originals, 5 late ones not injected mid-way)",
      dups == 0 and len(seen) == 10000, (dups, len(seen)))

# --- search filter + sort
st, d, _ = guest("/assets/search?q=vue&category=dashboard-admin&min_vnd=100000&max_vnd=2000000&sort=price_asc")
hits = d["data"]["hits"]
prices = [h["price_vnd"] for h in hits]
check("search filter category + price range + price_asc", st == 200 and hits and all(
    h["category"] == "dashboard-admin" and 100000 <= h["price_vnd"] <= 2000000 and "Vue" in h["title"] for h in hits)
      and prices == sorted(prices) and d["data"]["total_hits"] > 0, (st, len(hits)))
check("search hits carry no private fields", hits and all("status" not in h and "owner_id" not in h for h in hits), hits[:1])
st, d, _ = guest("/assets/search?category=x%22%20OR%201%3D1")
check("filter injection rejected -> 400", st == 400, st)

# --- p95 latency (warm-up excluded), distinct clients so rate limits don't interfere
def p95(paths, n=300):
    for p in paths[:20]:
        guest(p)
    lat = []
    for _ in range(n):
        p = random.choice(paths)
        t0 = time.perf_counter()
        st, _, _ = guest(p)
        lat.append((time.perf_counter() - t0) * 1000)
        assert st == 200, (st, p)
    lat.sort()
    return lat[int(n * 0.95)], statistics.median(lat)

cats = ["web-app", "dashboard-admin", "landing-page", "ecommerce", "mobile-app", "api-backend", "ui-kit", "other"]
list_paths = [f"/assets?sort={s}&limit=24" + (f"&category={c}" if c else "")
              for s in ["newest", "price_asc", "price_desc"] for c in cats + [""]]
# cold pages too: follow a cursor to page 2-5 (uncached keys)
for s in ["newest", "price_asc"]:
    cur = ""
    for _ in range(4):
        st, d, _ = guest(f"/assets?sort={s}&limit=24" + (f"&cursor={cur}" if cur else ""))
        cur = d["data"]["next_cursor"]
        list_paths.append(f"/assets?sort={s}&limit=24&cursor={cur}")
search_paths = [f"/assets/search?q={w}&sort={s}" + (f"&category={c}" if c else "")
                for w in ["react", "dashboard", "flutter%20shop", "api", "vue%20admin", ""] for s in ["relevance", "price_asc", "newest"]
                for c in ["", "ui-kit", "web-app"]]
lp95, lmed = p95(list_paths)
sp95, smed = p95(search_paths)
check(f"GET /assets p95 {lp95:.1f}ms (median {lmed:.1f}) < 150ms", lp95 < 150)
check(f"GET /assets/search p95 {sp95:.1f}ms (median {smed:.1f}) < 150ms", sp95 < 150)

# --- owner flow: PATCH (ETag) → list → visible → unlist → gone
owner = str(uuid.uuid4())
aid = str(uuid.uuid4())
psql(f"INSERT INTO assets (id, owner_id, content_hash, title, status, version, size_bytes, file_count, tags, license, "
     f"sale_status, category, asset_type, seller_wallet, created_at, updated_at) VALUES ('{aid}', '{owner}', "
     f"encode(sha256('flow'::bytea),'hex'), 'Zebra unique kit', 'REGISTERED', 1, 1, 1, '{{}}', 'personal', 'DRAFT', "
     f"'ui-kit', 'template_web', '{WALLET}', NOW(), NOW())")
H = headers(owner)
mq("PUT", "/queues/%2F/e2e.listed", {"durable": False})
for k in ["asset.listed", "asset.delisted", "asset.price_changed", "asset.updated"]:
    mq("POST", "/bindings/%2F/e/fdasmart.events/q/e2e.listed", {"routing_key": k})

st, b, _ = req("POST", f"{API}/{aid}/list", None, H)
check("list without prices -> 409 PRICE_REQUIRED", st == 409 and b"PRICE_REQUIRED" in b, b)
st, b, h = req("GET", f"{API}/{aid}", None, H)
etag = h["ETag"]
check("owner GET returns ETag", st == 200 and etag, etag)
patch = {"price_vnd": 199000, "price_avax_wei": "25000000000000000"}
st, b, _ = req("PATCH", f"{API}/{aid}", patch, H)
check("PATCH without If-Match -> 428", st == 428, st)
st, b, _ = req("PATCH", f"{API}/{aid}", {"content_hash": "00"}, {**H, "If-Match": etag})
check("PATCH content_hash -> 400", st == 400, st)
st, b, _ = req("PATCH", f"{API}/{aid}", {"price_avax_wei": 2.5e16}, {**H, "If-Match": etag})
check("PATCH wei as JSON number -> 400", st == 400, st)
st, b, h2 = req("PATCH", f"{API}/{aid}", patch, {**H, "If-Match": etag})
check("PATCH prices -> 200 + new ETag", st == 200 and h2["ETag"] != etag, b)
st, b, _ = req("PATCH", f"{API}/{aid}", {"title": "Zebra unique kit v2"}, {**H, "If-Match": etag})
check("PATCH with stale ETag -> 412", st == 412, st)
wei = psql(f"SELECT price_avax_wei FROM assets WHERE id='{aid}'")
check("wei stored exactly (numeric, no float)", wei == "25000000000000000", wei)

st, b, _ = req("POST", f"{API}/{aid}/list", None, H)
check("list -> 200 LISTED", st == 200 and json.loads(b)["data"]["sale_status"] == "LISTED", b)
t_list = time.time()
st, d, _ = guest("/assets?limit=5")
check("new listing is first on /assets immediately (cache invalidated)", d["data"]["items"][0]["id"] == aid, d["data"]["items"][0]["title"])
found = None
while time.time() - t_list < 10:
    st, d, _ = guest("/assets/search?q=zebra")
    if any(hh["id"] == aid for hh in d["data"]["hits"]):
        found = time.time() - t_list
        break
    time.sleep(0.25)
check(f"listed asset searchable in {found}s (< 5s)", found is not None and found < 5, found)
st, d, _ = guest(f"/assets/{aid}")
check("guest detail = public projection", st == 200 and "status" not in d["data"] and d["data"]["price_avax_wei"] == "25000000000000000", d)

time.sleep(1.5)
st, b, _ = mq("POST", "/queues/%2F/e2e.listed/get", {"count": 10, "ackmode": "ack_requeue_false", "encoding": "auto"})
evts = {m["routing_key"]: json.loads(m["payload"]) for m in json.loads(b)}
le = evts.get("asset.listed", {})
check("asset.listed on fdasmart.events matches user-service contract",
      le.get("asset_id") == aid and le.get("seller_id") == owner and le.get("title") == "Zebra unique kit"
      and le.get("price_avax_wei") == "25000000000000000" and le.get("at") and le.get("schema_version") == 1, evts)

st, b, _ = req("POST", f"{API}/{aid}/unlist", None, H)
t_un = time.time()
st2, d, _ = guest("/assets?limit=5")
check("unlist -> gone from /assets immediately", st == 200 and all(i["id"] != aid for i in d["data"]["items"]))
gone = None
while time.time() - t_un < 10:
    st, d, _ = guest("/assets/search?q=zebra")
    if all(hh["id"] != aid for hh in d["data"]["hits"]):
        gone = time.time() - t_un
        break
    time.sleep(0.25)
check(f"unlisted asset leaves search in {gone}s (< 5s)", gone is not None and gone < 5, gone)
st, d, _ = guest(f"/assets/{aid}")
check("guest detail after unlist -> 404", st == 404, st)
st, b, _ = req("GET", API.replace("/assets", "") + "/me/assets", None, H)
check("GET /me/assets shows own asset with status", st == 200 and json.loads(b)["data"]["items"][0]["id"] == aid, b[:200])
st, b, _ = req("GET", API.replace("/assets", "") + "/categories", None, {})
check("GET /categories", st == 200 and len(json.loads(b)["data"]) == 10, st)

# --- not registered -> 409
nid = str(uuid.uuid4())
psql(f"INSERT INTO assets (id, owner_id, title, status, version, size_bytes, file_count, tags, license, sale_status, "
     f"price_vnd, price_avax_wei, created_at, updated_at) VALUES ('{nid}', '{owner}', 'Passed only', 'PASSED', 1, 1, 1, "
     f"'{{}}', 'personal', 'DRAFT', 1, 1, NOW(), NOW())")
st, b, _ = req("POST", f"{API}/{nid}/list", None, H)
check("list PASSED (not on-chain) -> 409 ASSET_NOT_REGISTERED", st == 409 and b"ASSET_NOT_REGISTERED" in b, b)

# --- rate limit (per account)
codes = [req("GET", f"{API}/{aid}/register-params", None, H)[0] for _ in range(32)]
check("register-params limited at 30/min per account -> 429", 429 in codes and codes.index(429) >= 29, codes[-4:])

# --- Meilisearch down: search 503, browse unaffected
subprocess.run(["docker", "stop", "p3e2e-meilisearch-1"], capture_output=True)
st, d, _ = guest("/assets/search?q=react")
st2, _, _ = guest("/assets?limit=3")
check("Meilisearch down -> search 503 SEARCH_UNAVAILABLE, /assets still 200",
      st == 503 and d["error"]["code"] == "SEARCH_UNAVAILABLE" and st2 == 200, (st, st2))
subprocess.run(["docker", "start", "p3e2e-meilisearch-1"], capture_output=True)

failed = [n for n, ok in results if not ok]
print(f"\n{len(results) - len(failed)}/{len(results)} passed")
