"""Phase 6 E2E: ownership, entitlement + download, tracking/analytics,
moderation, new version, outbox across a RabbitMQ restart. Run from this directory (see README.md)."""
import json, subprocess, time, uuid

exec(open("e2e_p3.py").read().split("# Tap asset.uploaded")[0])
ROOT = API.replace("/assets", "")


def psql(sql):
    return subprocess.run(["docker", "exec", "p3e2e-postgres-1", "psql", "-U", "freelance", "-tAc", sql],
                          capture_output=True, text=True).stdout.strip()


def publish(key, payload, exchange="asset.events"):
    mq("POST", f"/exchanges/%2F/{exchange}/publish", {"properties": {}, "routing_key": key,
       "payload": json.dumps(payload), "payload_encoding": "string"})


def worker(cmd):
    return subprocess.run(["docker", "exec", "p3e2e-asset-worker-1", "/asset-worker", cmd], capture_output=True, text=True)


def detecting(owner, files, parent=None):
    data = make_zip(files)
    body = {"title": "Phase six kit", "category": "ui-kit", "asset_type": "template_web",
            "file_name": "kit.zip", "file_size": len(data)}
    if parent:
        body["parent_asset_id"] = parent
    st, b, _ = req("POST", API, body, headers(owner))
    if st != 201:
        return None, st, data
    d = json.loads(b)["data"]
    aid = d["asset"]["id"]
    st, _, h = req("PUT", d["upload"]["parts"][0]["url"], data, {}, raw=True)
    req("POST", f"{API}/{aid}/upload-complete", {"parts": [{"n": 1, "etag": h["ETag"].strip('"')}]}, headers(owner))
    assert wait(owner, aid, {"DETECTING"})["status"] == "DETECTING"
    return aid, 201, data


# --- a registered, listed, sealed asset
owner = str(uuid.uuid4())
RUN = uuid.uuid4().hex  # unique bundle per run: identical content would be rejected as DUPLICATE_EXACT
# per-run client IPs (198.18.0.0/15, benchmarking range): /track is limited to 60/min per IP, so a
# fixed IP makes a second run within the minute count nothing
NET = "198.%d.%d" % (18 + int(RUN[0], 16) % 2, int(RUN[1:3], 16))
aid, _, original = detecting(owner, {"README.md": "# Six", "src/a.ts": f"export const six = 6  // run {RUN}"})
publish("detection.completed", {"asset_id": aid, "verdict": "PASS"})
wait(owner, aid, {"PASSED"})
tx = "0x" + "c6" * 32
req("POST", f"{API}/{aid}/register-tx", {"tx_hash": tx}, headers(owner))
publish("registry.confirmed", {"asset_id": aid, "tx_hash": tx, "onchain_asset_id": "0x" + "0a" * 32})
wait(owner, aid, {"REGISTERED"})
time.sleep(2)  # finalize (seal) job
st, b, h = req("GET", f"{API}/{aid}", None, headers(owner))
req("PATCH", f"{API}/{aid}", {"price_vnd": 300000, "price_avax_wei": "1000000000000000"}, {**headers(owner), "If-Match": h["ETag"]})
st, b, _ = req("POST", f"{API}/{aid}/list", None, headers(owner))
check("setup: REGISTERED + sealed + LISTED", st == 200 and psql(f"SELECT original_key IS NOT NULL FROM assets WHERE id='{aid}'") == "t", b)

# --- ownership projection (public, no RPC)
st, b, _ = req("GET", f"{API}/{aid}/ownership", None, {})
o = json.loads(b)["data"]
check("ownership: registered projection with explorer links", st == 200 and o["registered"] and o["tx_hash"] == tx
      and o["owner_wallet"].lower() == WALLET.lower() and o["explorer_tx_url"].endswith("/tx/" + tx), o)

# --- 21. download rules
buyer = str(uuid.uuid4())
st, b, _ = req("POST", f"{API}/{aid}/download", None, headers(buyer, roles="CLIENT", wallet=""))
check("buyer without entitlement -> 403", st == 403, st)
st, b, _ = req("POST", f"{API}/{aid}/download", None, headers(owner))
link = json.loads(b)["data"]
st, body, hh = req("GET", ROOT.replace("/api/v1", "") + link["url"], None, {})
check("owner download = original bytes (decrypted stream)", st == 200 and body == original
      and "attachment" in hh.get("Content-Disposition", ""), (st, len(body), len(original)))

order = str(uuid.uuid4())
pay = {"event_id": str(uuid.uuid4()), "schema_version": 1, "order_id": order, "buyer_id": buyer, "seller_id": owner,
       "asset_id": aid, "asset_version": 1, "payment_rail": "FIAT_QR", "amount_vnd": 300000, "amount_wei": None,
       "paid_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())}
for _ in range(3):  # 22. redelivered payment
    publish("payment.completed", pay, "fdasmart.events")
time.sleep(2)
check("22. payment.completed x3 -> exactly 1 entitlement, 1 sale",
      psql(f"SELECT count(*) FROM entitlements WHERE order_id='{order}'") == "1"
      and psql(f"SELECT sales || '|' || revenue_vnd FROM asset_stats_daily WHERE asset_id='{aid}'") == "1|300000")
st, b, _ = req("POST", f"{API}/{aid}/download", None, headers(buyer, roles="CLIENT", wallet=""))
check("buyer after payment.completed -> link", st == 200, b)
url = ROOT.replace("/api/v1", "") + json.loads(b)["data"]["url"]
codes = [req("GET", url, None, {"X-Forwarded-For": "198.51.100.9"})[0] for _ in range(4)]
check("token: 3 uses then 410", codes == [200, 200, 200, 410], codes)
aud = psql(f"SELECT count(*) || '|' || string_agg(DISTINCT reason, ',') FROM asset_download_audit WHERE asset_id='{aid}'")
check("audit: 1 owner + 3 buyer downloads recorded with ip", aud in ("4|entitlement,owner", "4|owner,entitlement")
      and psql(f"SELECT count(*) FROM asset_download_audit WHERE asset_id='{aid}' AND ip='198.51.100.9'") == "3", aud)
st, _, _ = req("GET", ROOT + "/downloads/" + "x" * 43, None, {})
check("forged token -> 410", st == 410, st)
raw = subprocess.run(["docker", "exec", "p3e2e-minio-1", "curl", "-s", "-o", "/dev/null", "-w", "%{http_code}",
                      f"http://localhost:9000/asset-originals/"], capture_output=True, text=True).stdout
check("originals bucket not public", raw == "403", raw)

# --- 23. tracking + analytics + popular
for _ in range(100):
    req("POST", f"{API}/{aid}/track", {"event": "view"}, {"X-Forwarded-For": f"{NET}.50", "Content-Type": "application/json"})
req("POST", f"{API}/{aid}/track", {"event": "view"}, headers(owner))  # owner: not counted
req("POST", f"{API}/{aid}/track", {"event": "buy_click"}, {"X-Forwarded-For": f"{NET}.51", "Content-Type": "application/json"})
r = worker("rollup")
check("asset-worker rollup", r.returncode == 0, r.stderr[-300:])
st, b, _ = req("GET", ROOT + "/me/assets/analytics", None, headers(owner))
rows = json.loads(b)["data"]
check("23. 100 views same viewer -> views 1, unique 1; owner excluded; sale counted",
      st == 200 and len(rows) == 1 and rows[0]["views"] == 1 and rows[0]["unique_viewers"] == 1
      and rows[0]["buy_clicks"] == 1 and rows[0]["sales"] == 1, rows)
check("popularity = 1 view + 10 buy click + 50 sale = 61", psql(f"SELECT popularity FROM assets WHERE id='{aid}'") == "61")
# Other scripts (e2e_escrow, e2e_dispute) leave listed assets with their own popularity in the same DB,
# so "first" is not the claim: the list is ordered by popularity and ours sits where 61 belongs.
st, b, _ = req("GET", API + "?sort=popular&limit=50", None, {"X-Forwarded-For": f"{NET}.60"})
ids = [i["id"] for i in json.loads(b)["data"]["items"]]
pop = dict(line.split("|") for line in psql("SELECT id, popularity FROM assets WHERE id IN ('%s')" % "','".join(ids)).splitlines()) if ids else {}
pops = [int(pop.get(i, 0)) for i in ids]
check("/assets?sort=popular: ordered by popularity, ours among them where 61 belongs",
      aid in ids and pops == sorted(pops, reverse=True) and pops[ids.index(aid)] == 61, list(zip(ids, pops))[:5])
time.sleep(1.5)
st, b, _ = req("GET", API + "/search?sort=popular", None, {"X-Forwarded-For": f"{NET}.61"})
hits = json.loads(b)["data"]["hits"]
mine = [h for h in hits if h["id"] == aid]
check("search doc carries popularity (ordered, ours = 61)",
      mine and mine[0]["popularity"] == 61 and [h["popularity"] for h in hits] == sorted((h["popularity"] for h in hits), reverse=True),
      [(h["id"], h["popularity"]) for h in hits[:5]])
st, b, _ = req("GET", ROOT + "/me/assets/analytics", None, headers(str(uuid.uuid4())))
check("analytics only shows own assets", json.loads(b)["data"] == [], b[:200])

# --- 24. new version
other = str(uuid.uuid4())
_, st, _ = detecting(other, {"x.py": "1"}, parent=aid)
check("24. new version of someone else's asset -> 403", st == 403, st)
v2, st, _ = detecting(owner, {"README.md": "# Six v2", "src/a.ts": f"export const six = 66  // run {RUN}"}, parent=aid)
publish("detection.completed", {"asset_id": v2, "verdict": "NEW_VERSION"})
a = wait(owner, v2, {"PASSED", "HOLD"})
check("declared new version + NEW_VERSION verdict -> PASSED (version 2)", a["status"] == "PASSED" and a["version"] == 2
      and a["parent_asset_id"] == aid, (a["status"], a["version"]))

# --- moderation
held, _, _ = detecting(owner, {"README.md": "# held", "h.go": f"package h // run {RUN}"})
publish("detection.completed", {"asset_id": held, "verdict": "PENDING_REVIEW", "level": "L2"})
wait(owner, held, {"HOLD"})
st, _, _ = req("GET", ROOT + "/moderation/assets", None, headers(owner))
check("moderation queue: seller -> 403", st == 403, st)
mod = headers(str(uuid.uuid4()), roles="MODERATOR", wallet="")
st, b, _ = req("GET", ROOT + "/moderation/assets", None, mod)
q = json.loads(b)["data"]
check("moderator sees HOLD queue with detection report", st == 200 and any(i["asset"]["id"] == held and i["detection_report"] for i in q), b[:300])
st, b, _ = req("POST", f"{ROOT}/moderation/assets/{held}/decision", {"decision": "reject"}, mod)
check("reject without reason -> 400", st == 400, st)
st, b, _ = req("POST", f"{ROOT}/moderation/assets/{held}/decision", {"decision": "approve"}, mod)
check("approve -> PASSED", st == 200 and json.loads(b)["data"]["status"] == "PASSED", b[:200])
st, b, _ = req("POST", f"{ROOT}/moderation/assets/{held}/decision", {"decision": "approve"}, mod)
check("second decision -> 409", st == 409, st)
check("history records moderator", psql(f"SELECT cause FROM asset_status_history WHERE asset_id='{held}' ORDER BY created_at DESC LIMIT 1") == "moderator")

# --- 25. outbox across a RabbitMQ outage
mq("PUT", "/queues/%2F/e2e.p6", {"durable": True})
mq("POST", "/bindings/%2F/e/fdasmart.events/q/e2e.p6", {"routing_key": "asset.delisted"})
mq("DELETE", "/queues/%2F/e2e.p6/contents")  # the queue outlives runs: drop what other scripts' delists left
subprocess.run(["docker", "stop", "p3e2e-rabbitmq-1"], capture_output=True)
st, b, _ = req("POST", f"{API}/{aid}/unlist", None, headers(owner))
check("25. RabbitMQ down: unlist still commits (200, PAUSED)", st == 200 and json.loads(b)["data"]["sale_status"] == "PAUSED", b[:200])
pending = psql("SELECT count(*) FROM asset_outbox WHERE published_at IS NULL AND routing_key='asset.delisted'")
check("event waits in the outbox", pending == "1", pending)
subprocess.run(["docker", "start", "p3e2e-rabbitmq-1"], capture_output=True)
got = []
for _ in range(60):
    time.sleep(1)
    try:
        st, b, _ = mq("POST", "/queues/%2F/e2e.p6/get", {"count": 50, "ackmode": "ack_requeue_false", "encoding": "auto"})
        if st == 200:
            got += [json.loads(m["payload"]) for m in json.loads(b)]
        if any(m.get("asset_id") == aid for m in got):
            break
    except Exception:
        pass
check("asset.delisted delivered after RabbitMQ is back", any(m.get("asset_id") == aid for m in got), got[-3:])
st, _, _ = req("GET", f"{API}/{aid}", None, headers(owner))
check("services survived the outage (no crash, consumers reconnected)", st == 200 and
      "Up" in subprocess.run(["docker", "ps", "--filter", "name=p3e2e-asset", "--format", "{{.Status}}"], capture_output=True, text=True).stdout)

failed = [n for n, ok in results if not ok]
print(f"\n{len(results) - len(failed)}/{len(results)} passed")
