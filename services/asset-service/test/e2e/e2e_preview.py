"""PE-1 Part C E2E: watermarked previews (D-17) on the p3e2e stack.

Needs the stack of README.md with PREVIEW_ENABLED=true and EVIDENCE_ENABLED=true exported, an evidence key in the
repo-root .env, COMPOSE_PROFILES=worker,chain,ai (ai-service with the NSFW model), anvil + blockchain-service, and
asset-service, asset-worker, api-gateway rebuilt from this branch. compose.e2e.yml sweeps previews every 10 s and
re-queues renders stuck for 30 s. Run from this directory: python e2e_preview.py

It runs a second asset-worker (p3e2e-asset-worker-2, removed after) for the stale-job section and stops/starts p3e2e-ai-service-1.
With PREVIEW_PDF_ENABLED=true it also runs section D (Part D): pdf-renderer up (profile worker), stops/starts
p3e2e-pdf-renderer-1, recreates asset-service + asset-worker with the PDF flag off and on, and runs
scripts/test-pdf-renderer-isolation.sh.
"""
import base64
import struct
import zlib

exec(open("e2e_evidence.py").read().split("# ---------------------------------------------------------------- A:")[0])
# e2e_p3 sets the mc alias after the preamble it shares: set it here too, a recreated MinIO has none
subprocess.run(["docker", "exec", "p3e2e-minio-1", "mc", "alias", "set", "e", "http://localhost:9000", "prova", "prova-dev-secret"], capture_output=True)

MOD = API.replace("/assets", "/moderation/assets")
RUN = uuid.uuid4().hex[:8]


# ---------------------------------------------------------------- fixtures
def png(w, h, seed, noise=False):
    """A real RGB PNG from the stdlib: a gradient with a seed-dependent band, or random noise (incompressible)."""
    if noise:
        raw = b"".join(b"\x00" + os.urandom(w * 3) for _ in range(h))
    else:
        rows = []
        for y in range(h):
            r = bytearray([0])
            for x in range(0, w):
                r += bytes(((x * 255 // w + seed * 40) & 255, (y * 255 // h) & 255, (seed * 70 + (x // 64) * 9) & 255))
            rows.append(bytes(r))
        raw = b"".join(rows)

    def chunk(t, d):
        return struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d) & 0xffffffff)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0)) + chunk(b"IDAT", zlib.compress(raw, 6)) + chunk(b"IEND", b"")


def bomb_png():
    """Valid signature and IHDR claiming 60000 x 60000, a few bytes of data: must be refused before decoding."""
    def chunk(t, d):
        return struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d) & 0xffffffff)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", 60000, 60000, 8, 2, 0, 0, 0)) + chunk(b"IDAT", zlib.compress(b"\x00" * 64)) + chunk(b"IEND", b"")


def windows_zip_of(files):
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        for name, content in files:
            i = zipfile.ZipInfo(name, (2026, 12, 2, 10, 0, 0))
            i.create_system, i.external_attr, i.compress_type = 0, 0x20, zipfile.ZIP_DEFLATED
            z.writestr(i, content)
    return buf.getvalue()


SHOTS = [(f"Shots\\{k:02d}.png", png(1800, 1200, k)) for k in range(13)]
IMAGE_PACK = windows_zip_of(SHOTS + [
    ("Shots\\logo.png", b'<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'),  # SVG renamed .png
    ("Shots\\bomb.png", bomb_png()),
    ("Shots\\huge.png", png(1500, 1400, 99, noise=True)),  # > 5 MB
    ("README.md", "# Screens " + RUN),
])
SOURCE = {n.replace("\\", "/"): c for n, c in SHOTS}

SECRETS = [f"PLANTED-SECRET-{i:02d}-{RUN}" for i in range(1, 13)]
FLOW = {
    "name": "Order sync", "meta": {"instanceId": SECRETS[0]}, "pinData": {"Webhook": [{"json": {"token": SECRETS[1]}}]},
    "staticData": {"lastId": SECRETS[2]}, "settings": {"errorWorkflow": SECRETS[3]}, "versionId": SECRETS[4],
    "nodes": [
        {"id": "orders-webhook-in", "name": "Webhook", "type": "n8n-nodes-base.webhook", "position": [0, 0], "webhookId": SECRETS[5],
         "parameters": {"path": SECRETS[6]}, "notes": SECRETS[7]},
        {"id": "fetch-orders-prod", "name": "Fetch orders", "type": "n8n-nodes-base.httpRequest", "position": [260, 0],
         "parameters": {"url": "https://api.example.com/?key=" + SECRETS[8],
                        "headerParameters": {"parameters": [{"name": "Authorization", "value": "Bearer " + SECRETS[9]}]}},
         "credentials": {"httpHeaderAuth": {"id": SECRETS[10], "name": "prod key"}}},
        {"id": "email-boss-daily", "name": "Email boss", "type": "n8n-nodes-base.emailSend", "position": [520, 40],
         "parameters": {"toEmail": "boss@example.com", "text": SECRETS[11]}, "extra": {"anything": "x"}},
    ],
    "connections": {"Webhook": {"main": [[{"node": "Fetch orders", "type": "main", "index": 0}]]},
                    "Fetch orders": {"main": [[{"node": "Email boss", "type": "main", "index": 0}]]}},
}
FLOW_PACK = windows_zip_of([("Flows\\orders.json", json.dumps(FLOW, indent=2)), ("README.md", "# Flow " + RUN)])


# ---------------------------------------------------------------- helpers
def sealed(owner, wallet, data, title):
    """e2e_evidence's helper, but ai-service runs here: its detection consumer may pass a small bundle before we look."""
    st, b, _ = req("POST", API, {"title": title, "category": "landing-page", "asset_type": "template_web", "file_name": "kit.zip",
                                 "file_size": len(data)}, hdr(owner, wallet))
    assert st == 201, b
    d = json.loads(b)["data"]
    aid, ps, parts = d["asset"]["id"], d["upload"]["part_size"], []
    for part in d["upload"]["parts"]:
        st, _, h = req("PUT", part["url"], data[(part["n"] - 1) * ps: part["n"] * ps], {}, raw=True)
        parts.append({"n": part["n"], "etag": h["ETag"].strip('"')})
    st, b, _ = req("POST", f"{API}/{aid}/upload-complete", {"parts": parts}, hdr(owner, wallet))
    assert st == 202, b
    a = wait(owner, aid, {"DETECTING", "PASSED", "HOLD", "UPLOAD_FAILED", "REJECTED"}, timeout=300)
    if a["status"] == "DETECTING":
        publish("detection.completed", {"asset_id": aid, "verdict": "PASS"})
        a = wait(owner, aid, {"PASSED"})
    assert a["status"] == "PASSED", (a["status"], a.get("status_reason"))
    return aid


def owner_h(owner, wallet=SELLER[0]):
    return hdr(owner, wallet)


def mod_h():
    return headers(str(uuid.uuid4()), roles="MODERATOR")


def body(b):
    try:
        return json.loads(b)
    except Exception:
        return {}


def previews(h, aid, base=API):
    for _ in range(4):  # polling shares asset-service's 120 reads/min per client: wait out a 429
        st, b, hd = req("GET", f"{base}/{aid}/previews", None, h)
        if st != 429:
            break
        time.sleep(int(hd.get("Retry-After") or 5))
    return st, (body(b).get("data") or {}).get("previews")


def one(h, aid, pid, base=API):
    _, ps = previews(h, aid, base)
    return next((p for p in ps or [] if p["id"] == pid), None)


def wait_status(h, aid, pid, want, timeout=180):
    end, p = time.time() + timeout, None
    while time.time() < end:
        p = one(h, aid, pid) or p
        if p and p.get("status") in want:
            return p
        time.sleep(2)
    return p


def session(h, aid, pid, base=API):
    st, b, _ = req("POST", f"{base}/{aid}/preview-sessions", {"preview_id": pid}, {**h, "Content-Type": "application/json"})
    return st, (body(b).get("data") or {}).get("token")


def page(aid, pid, n, size, key, base=API):
    return req("GET", f"{base}/{aid}/previews/{pid}/pages/{n}/{size}?s={key}", None, {})


def listed(owner, wallet, key, data, title):
    aid = sealed(owner, wallet, data, title)
    p, _ = params(owner, wallet, aid)
    tx, _ = send_register(key, p["args"])
    submit(owner, wallet, aid, tx)
    assert status_of(owner, wallet, aid, {"REGISTERED"}, timeout=60)["status"] == "REGISTERED"
    _, _, h = req("GET", f"{API}/{aid}", None, hdr(owner, wallet))
    req("PATCH", f"{API}/{aid}", {"price_vnd": 199000, "price_avax_wei": "25000000000000000"}, {**hdr(owner, wallet), "If-Match": h["ETag"]})
    st, b, _ = req("POST", f"{API}/{aid}/list", None, hdr(owner, wallet))
    assert st == 200, b
    return aid


def claims(jws):
    p = jws.split(".")[1]
    return json.loads(base64.urlsafe_b64decode(p + "=" * (-len(p) % 4)))


def p1(owner, wallet, aid, pid, timeout=150):
    end = time.time() + timeout
    while time.time() < end:
        _, rs = receipts(owner, wallet, aid)
        mine = [r for r in rs or [] if r["level"] == "P1_RENDER" and claims(r["jws"])["render"]["preview_id"] == pid]
        if mine and mine[-1]["anchor"] and mine[-1]["anchor"]["status"] == "anchored":
            return mine[-1]
        time.sleep(3)
    return None


def redis(*args):
    return subprocess.run(["docker", "exec", "p3e2e-redis-1", "redis-cli", "-n", "1", *args], capture_output=True, text=True).stdout.strip()


def sha(b):
    return hashlib.sha256(b).hexdigest()


def mib(v):
    """docker stats memory ("123.4MiB", "1.2GiB", "800KiB") in MiB."""
    for unit, f in (("GiB", 1024), ("MiB", 1), ("KiB", 1 / 1024), ("B", 1 / 2**20)):
        if v.endswith(unit):
            return float(v[: -len(unit)]) * f
    return 0.0


def peak_sampler(container, stop):
    peak = [0.0]

    def run():
        while not stop.is_set():
            out = subprocess.run(["docker", "stats", "--no-stream", "--format", "{{.MemUsage}}", container], capture_output=True, text=True).stdout
            peak[0] = max(peak[0], mib(out.split("/")[0].strip()))
    t = threading.Thread(target=run, daemon=True)
    t.start()
    return peak, t


def leaks(text):
    return [s for s in SECRETS if s in text]


# ================================================================ A: images, Windows-zipped pack
owner_a = str(uuid.uuid4())
aid = listed(owner_a, SELLER[0], SELLER[1], IMAGE_PACK, "Preview screens " + RUN)
def oh():
    return owner_h(owner_a)



st, b, _ = req("GET", f"{API}/{aid}/preview-options", None, oh())
opts = {o["strategy"]: o for o in (body(b).get("data") or {}).get("options", [])}
img = opts.get("images", {})
check("A: options list the 15 .png files under 5 MB (huge.png skipped too_large)", st == 200 and img.get("count") == 15
      and img.get("skipped", {}).get("too_large") == 1, (st, img))
check("A: guests and other sellers get no options", req("GET", f"{API}/{aid}/preview-options", None, owner_h(str(uuid.uuid4())))[0] == 404
      and req("GET", f"{GATEWAY}/{aid}/preview-options", None, {})[0] == 401)

st, b, _ = req("POST", f"{API}/{aid}/previews", {"strategy": "images"}, oh())
pid = (body(b).get("data") or {}).get("id")
check("A: create images -> 202 SCANNING", st == 202 and body(b)["data"]["status"] == "SCANNING", b)
check("A: a second images preview -> 409 PREVIEW_EXISTS", req("POST", f"{API}/{aid}/previews", {"strategy": "images"}, oh())[0] == 409)
p = wait_status(oh(), aid, pid, {"SELECTING", "FAILED"})
cand = [c["source_path"] for c in (p or {}).get("candidates", [])]
check("A: SELECTING with 13 candidates, nothing selected", p and p["status"] == "SELECTING" and len(cand) == 13 and not p.get("selection"),
      p and (p["status"], len(cand), p.get("selection")))
check("A: SVG renamed .png -> not_image; bomb header and the 6 MB file -> too_large, refused before decoding",
      p and p.get("skipped") == {"not_image": 1, "too_large": 2}, p and p.get("skipped"))
st, okey = session(oh(), aid, pid)
st2, b2, h2 = req("GET", f"{API}/{aid}/previews/{pid}/candidates/0?s={okey}", None, {})
check("A: owner sees candidate thumbnails by key (JPEG)", st == 201 and st2 == 200 and b2[:3] == b"\xff\xd8\xff", (st, st2))
check("A: guest cannot open a session on an unpublished preview", session({}, aid, pid, GATEWAY)[0] == 404)

st, b, _ = req("POST", f"{API}/{aid}/previews/{pid}/selection", {"source_paths": cand}, oh())
check("A: selecting 13 -> 422 SELECTION_INVALID", st == 422 and b"SELECTION_INVALID" in b, (st, b[:120]))
st, b, _ = req("POST", f"{API}/{aid}/previews/{pid}/selection", {"source_paths": ["Shots/logo.png"]}, oh())
check("A: selecting a skipped file -> 422", st == 422, st)

stop = threading.Event()
peak, sampler = peak_sampler("p3e2e-asset-worker-1", stop)
t0 = time.time()
chosen = cand[:12]
st, b, _ = req("POST", f"{API}/{aid}/previews/{pid}/selection", {"source_paths": chosen}, oh())
check("A: select 12 -> 202 QUEUED", st == 202 and body(b)["data"]["status"] == "QUEUED", b)
seen = set()
end = time.time() + 240
while time.time() < end:
    p = one(oh(), aid, pid) or p
    seen.add(p["status"])
    if p["status"] in ("READY", "FAILED"):
        break
    time.sleep(1)
took = time.time() - t0
stop.set()
sampler.join(5)
check("A: QUEUED -> RENDERING/MODERATING -> READY", p["status"] == "READY" and "MODERATING" in seen, (p["status"], seen, p.get("error_code")))
check("A: 12 pages, all approved by the NSFW model", len(p["pages"]) == 12 and all(g["status"] == "approved" for g in p["pages"]), p["pages"])
print(f"RENDER: 12 images 1800x1200, select -> READY {took:.1f}s, asset-worker peak {peak[0]:.0f} MiB")
check("A: guests still see nothing before publish", previews({}, aid, GATEWAY)[1] == [])

st, b, _ = req("POST", f"{API}/{aid}/previews/{pid}/publish", {"output_hash": "0" * 64}, oh())
check("A: publish with a hash the seller did not review -> 409 PREVIEW_CHANGED", st == 409 and b"PREVIEW_CHANGED" in b, (st, b[:120]))
st, b, _ = req("POST", f"{API}/{aid}/previews/{pid}/publish", {"output_hash": p["output_hash"]}, oh())
check("A: publish with the reviewed output_hash -> 200", st == 200 and body(b)["data"]["published"] is True, b)

# P1_RENDER receipt: signed, anchored, binds every required field
r = p1(owner_a, SELLER[0], aid, pid)
c = claims(r["jws"]) if r else {}
rend = c.get("render", {})
pub = one({}, aid, pid, GATEWAY)
asset = json.loads(req("GET", f"{API}/{aid}", None, oh())[1])["data"]
check("A: P1_RENDER receipt anchored on Anvil", r is not None and r["anchor"]["tx_hash"], r and r["anchor"])
check("A: P1 binds asset id, bundle version and input bundle hash", c.get("subject", {}).get("asset_id") == aid
      and c["subject"].get("version") == asset["version"] and c["subject"].get("content_hash") == asset["content_hash"], c.get("subject"))
check("A: P1 binds the published preview hash", rend.get("preview_hash") == (pub or {}).get("preview_hash") and len(rend.get("preview_hash", "")) == 64,
      (rend.get("preview_hash"), pub and pub.get("preview_hash")))
srcs = {s["path"]: s for s in rend.get("sources", [])}
check("A: P1 lists the 12 selected source files with their sha256 and size", sorted(srcs) == sorted(chosen)
      and all(srcs[k]["sha256"] == sha(SOURCE[k]) and srcs[k]["size"] == len(SOURCE[k]) for k in chosen), sorted(srcs))
check("A: P1 renderer version, watermark policy and render time", rend.get("renderer", {}).get("name") and rend.get("renderer", {}).get("build") is not None
      and rend.get("watermark", {}).get("policy") == "prova-wm-v1" and rend.get("rendered_at"), (rend.get("renderer"), rend.get("watermark"), rend.get("rendered_at")))
code, out = script(aid)
check("A: scripts/verify_asset.mjs VERIFIED with the P1 receipt", code == 0 and "VERIFIED" in out, out[-600:])

# guest viewing through the gateway
st, gkey = session({}, aid, pid, GATEWAY)
check("A: guest gets a 15-minute key", st == 201 and gkey, st)
st, lg, h = page(aid, pid, 1, "lg", gkey, GATEWAY)
outs = {o["n"]: o for o in rend.get("outputs", [])}
check("A: guest lg page is the JPEG the P1 receipt names", st == 200 and lg[:3] == b"\xff\xd8\xff" and sha(lg) == outs.get(1, {}).get("lg_sha256"), (st, sha(lg)))
check("A: headers: image/jpeg, private no-store, nosniff, CSP default-src 'none'", h.get("Content-Type") == "image/jpeg"
      and h.get("Cache-Control") == "private, no-store" and h.get("X-Content-Type-Options") == "nosniff"
      and h.get("Content-Security-Policy") == "default-src 'none'", dict(h))
st, th, _ = page(aid, pid, 12, "thumb", gkey, GATEWAY)
check("A: guest thumb of page 12", st == 200 and sha(th) == outs.get(12, {}).get("thumb_sha256"), st)
check("A: no key / junk key -> 403", page(aid, pid, 1, "lg", "", GATEWAY)[0] in (400, 403) and page(aid, pid, 1, "lg", "A" * 43, GATEWAY)[0] == 403)
check("A: a key of this preview cannot open another asset", page(str(uuid.uuid4()), pid, 1, "lg", gkey, GATEWAY)[0] in (403, 404))
cols = [c.split(":") for c in psql("select string_agg(column_name||':'||data_type, ',') from information_schema.columns where table_name='preview_views'").split(",")]
bad = [n for n, t in cols if t == "inet" or n in {"ip", "ip_address", "client_ip", "remote_addr"} or "agent" in n or "finger" in n or "device" in n]
views = psql(f"select count(*) filter (where guest_session is not null) from preview_views where preview_id='{pid}'")
check("A: view rows hold an account or guest session only: no IP, agent or fingerprint column", not bad and int(views or 0) >= 1, (cols, views))

# ================================================================ Redis revocation
set_key = f"asset:pv:set:{pid}"
check("A: the preview's key set holds the issued keys (hashes only)", int(redis("SCARD", set_key) or 0) >= 1 and gkey not in redis("SMEMBERS", set_key), redis("SCARD", set_key))
st, _, _ = req("POST", f"{API}/{aid}/previews/{pid}/unpublish", None, oh())
check("revoke: unpublish -> live guest key 403 at once, key set empty", st == 200 and page(aid, pid, 1, "lg", gkey, GATEWAY)[0] == 403
      and redis("EXISTS", set_key) == "0", (st, redis("EXISTS", set_key)))
check("revoke: unpublished -> guest list empty, session 404", previews({}, aid, GATEWAY)[1] == [] and session({}, aid, pid, GATEWAY)[0] == 404)
st, _, _ = req("POST", f"{API}/{aid}/previews/{pid}/publish", {"output_hash": p["output_hash"]}, oh())
st2, gkey2 = session({}, aid, pid, GATEWAY)
check("revoke: publish again -> new key works, the old key stays 403", st == 200 and page(aid, pid, 1, "thumb", gkey2, GATEWAY)[0] == 200
      and page(aid, pid, 1, "thumb", gkey, GATEWAY)[0] == 403, (st, st2))
check("revoke: a seller cannot disable (403), a short reason is refused (400)",
      req("POST", f"{MOD}/{aid}/previews/{pid}/disable", {"reason": "copyright claim"}, oh())[0] == 403
      and req("POST", f"{MOD}/{aid}/previews/{pid}/disable", {"reason": "abc"}, mod_h())[0] == 400)
modh = mod_h()
st, b, _ = req("POST", f"{MOD}/{aid}/previews/{pid}/disable", {"reason": "copyright claim " + RUN}, modh)
row = psql(f"select status, published, disabled_by, disabled_reason, disabled_at is not null from asset_previews where id='{pid}'")
check("revoke: moderator disable with a live key -> 403 at once, set empty", st == 200 and page(aid, pid, 2, "lg", gkey2, GATEWAY)[0] == 403
      and redis("EXISTS", set_key) == "0", (st, b[:120]))
check("revoke: disable records moderator, time and reason; preview hidden", row.startswith("DISABLED|f|" + modh["X-User-ID"] + "|copyright claim " + RUN + "|t")
      and previews({}, aid, GATEWAY)[1] == [], row)
check("revoke: a disabled preview cannot be published again", req("POST", f"{API}/{aid}/previews/{pid}/publish", {"output_hash": p["output_hash"]}, oh())[0] in (404, 409))

# ================================================================ NSFW service failure (fail-closed)
subprocess.run(["docker", "stop", "p3e2e-ai-service-1"], capture_output=True)
st, b, _ = req("POST", f"{API}/{aid}/previews", {"strategy": "images"}, oh())
npid = (body(b).get("data") or {}).get("id")
p = wait_status(oh(), aid, npid, {"SELECTING", "FAILED"})
st, _, _ = req("POST", f"{API}/{aid}/previews/{npid}/selection", {"source_paths": [c["source_path"] for c in p["candidates"][:2]]}, oh())
p = wait_status(oh(), aid, npid, {"MODERATING", "READY", "FAILED"}, timeout=120)
time.sleep(25)  # past MODERATION_RETRY_AFTER: the sweep asks again, nobody answers
p = one(oh(), aid, npid)
check("nsfw down: preview stays MODERATING, pages pending", p["status"] == "MODERATING" and all(g["status"] == "pending" for g in p["pages"]), (p["status"], p["pages"]))
check("nsfw down: private: guests see nothing, a pending page is not served to anyone else",
      previews({}, aid, GATEWAY)[1] == [] and session({}, aid, npid, GATEWAY)[0] == 404)
check("nsfw down: cannot publish while MODERATING", req("POST", f"{API}/{aid}/previews/{npid}/publish", {"output_hash": p.get("output_hash") or "x" * 64}, oh())[0] in (409, 422))
subprocess.run(["docker", "start", "p3e2e-ai-service-1"], capture_output=True)
p = wait_status(oh(), aid, npid, {"READY", "FAILED"}, timeout=300)
check("nsfw back: READY with no one acting (sweep re-asks)", p["status"] == "READY" and all(g["status"] == "approved" for g in p["pages"]), (p["status"], p.get("error_code")))

# ================================================================ B: n8n workflow with 12 planted secrets
owner_b = str(uuid.uuid4())
bid = listed(owner_b, OTHER[0], OTHER[1], FLOW_PACK, "Order flow " + RUN)
def bh():
    return owner_h(owner_b, OTHER[0])


st, b, _ = req("GET", f"{API}/{bid}/preview-options", None, bh())
wf = {o["strategy"]: o for o in body(b)["data"]["options"]}.get("workflow", {})
check("B: options offer Flows/orders.json", wf.get("source_paths") == ["Flows/orders.json"], wf)
st, b, _ = req("POST", f"{API}/{bid}/previews", {"strategy": "workflow", "source_path": "Flows/orders.json"}, bh())
wpid = (body(b).get("data") or {}).get("id")
check("B: create workflow -> 202 QUEUED", st == 202 and body(b)["data"]["status"] == "QUEUED", b)
p = wait_status(bh(), bid, wpid, {"READY", "FAILED"})
g = (p or {}).get("review_graph") or {}
check("B: READY; review graph has the 3 steps and 2 connections with names", p and p["status"] == "READY"
      and [n["name"] for n in g.get("nodes", [])] == ["Webhook", "Fetch orders", "Email boss"] and len(g.get("edges", [])) == 2, p and (p["status"], g))
check("B: projection keeps only id, name, type, x, y", all(set(n) == {"id", "name", "type", "x", "y"} for n in g.get("nodes", [])), g.get("nodes"))
st, b, _ = req("POST", f"{API}/{bid}/previews/{wpid}/publish", {"output_hash": p["output_hash"], "labels": "generic"}, bh())
check("B: publish with generic labels", st == 200, b[:200])
_, gl = previews({}, bid, GATEWAY)
gtxt = json.dumps(gl)
check("B: guests get the graph with Step 1..3 and no node name", gl and [n["name"] for n in gl[0]["graph"]["nodes"]] == ["Step 1", "Step 2", "Step 3"]
      and "Fetch orders" not in gtxt and "Webhook\"" not in gtxt, gtxt[:300])
check("B: generic labels number the node ids too (n8n ids are free text)", gl
      and [n["id"] for n in gl[0]["graph"]["nodes"]] == ["n1", "n2", "n3"]
      and sorted((e["from"], e["to"]) for e in gl[0]["graph"]["edges"]) == [("n1", "n2"), ("n2", "n3")]
      and not any(i in gtxt for i in ("orders-webhook-in", "fetch-orders-prod", "email-boss-daily")), gtxt[:300])
r = p1(owner_b, OTHER[0], bid, wpid)
rc = claims(r["jws"]) if r else {}
check("B: workflow P1 anchored: graph sha256 of the published graph, watermark none, labels generic",
      r and rc["render"].get("watermark", {}).get("policy") == "none" and rc["render"].get("labels") == "generic"
      and len(rc["render"].get("graph_sha256", "")) == 64 and rc["render"]["sources"][0]["path"] == "Flows/orders.json", rc.get("render"))
_, own = previews(bh(), bid)
db_row = psql(f"select row_to_json(p)::text from asset_previews p where id='{wpid}'")
_, rs = receipts(owner_b, OTHER[0], bid)
rtxt = json.dumps(rs) + "".join(json.dumps(claims(x["jws"])) for x in rs or [])
logs = subprocess.run(["docker", "logs", "p3e2e-asset-worker-1"], capture_output=True, text=True)
logs2 = subprocess.run(["docker", "logs", "p3e2e-asset-service-1"], capture_output=True, text=True)
for where, text in [("owner API", json.dumps(own)), ("guest API", gtxt), ("DB row", db_row), ("receipts", rtxt),
                    ("asset-worker logs", logs.stdout + logs.stderr), ("asset-service logs", logs2.stdout + logs2.stderr)]:
    check(f"B: none of the 12 planted secrets in {where}", not leaks(text), leaks(text))

# ================================================================ version change (C-4)
wst, wkey = session({}, bid, wpid, GATEWAY)
data2 = make_zip({"Flows/orders.json": json.dumps(FLOW), "README.md": "# Flow v2 " + RUN})
st, b, _ = req("POST", API, {"title": "Order flow v2", "category": "landing-page", "asset_type": "template_web", "file_name": "kit.zip",
                             "file_size": len(data2), "parent_asset_id": bid}, bh())
d = body(b)["data"]
child = d["asset"]["id"]
st, _, h = req("PUT", d["upload"]["parts"][0]["url"], data2, {}, raw=True)
req("POST", f"{API}/{child}/upload-complete", {"parts": [{"n": 1, "etag": h["ETag"].strip('"')}]}, bh())
if wait(owner_b, child, {"DETECTING", "PASSED"})["status"] == "DETECTING":  # ai-service may answer first
    publish("detection.completed", {"asset_id": child, "verdict": "NEW_VERSION"})  # sealed at PASSED
end, p = time.time() + 120, None
while time.time() < end:
    p = one(bh(), bid, wpid)
    if p and p["status"] == "FAILED":
        break
    time.sleep(1)
check("version: sealing v2 supersedes v1's preview (FAILED SUPERSEDED, unpublished)", p and p["status"] == "FAILED"
      and p.get("error_code") == "SUPERSEDED" and p.get("published") is False, p and (p["status"], p.get("error_code"), p.get("published")))
check("version: the guest's key 403, key set gone, no new session, nothing listed", wst == 201 and page(bid, wpid, 1, "thumb", wkey, GATEWAY)[0] == 403
      and session({}, bid, wpid, GATEWAY)[0] == 404 and redis("EXISTS", f"asset:pv:set:{wpid}") == "0" and previews({}, bid, GATEWAY)[1] == [],
      (wst, redis("EXISTS", f"asset:pv:set:{wpid}")))
time.sleep(12)
check("version: nothing re-rendered on its own", [x["id"] for x in previews(bh(), bid)[1] or []] == [wpid] and previews(bh(), child)[1] in ([], None))

# ================================================================ stale render job (two workers)
# a second asset-worker with the first one's config (no host port), so a duplicate render runs concurrently
env = json.loads(subprocess.run(["docker", "inspect", "-f", "{{json .Config.Env}}", "p3e2e-asset-worker-1"], capture_output=True, text=True).stdout)
envfile = tempfile.NamedTemporaryFile("w", suffix=".env", delete=False)
envfile.write("\n".join(env) + "\n")
envfile.close()
subprocess.run(["docker", "rm", "-f", "p3e2e-asset-worker-2"], capture_output=True)
subprocess.run(["docker", "run", "-d", "--name", "p3e2e-asset-worker-2", "--network", "p3e2e_default", "--env-file", envfile.name,
                "--entrypoint", "/asset-worker", "p3e2e-asset-worker:latest"], capture_output=True, text=True, env={**os.environ, "MSYS_NO_PATHCONV": "1"})
os.unlink(envfile.name)
time.sleep(8)
owner_c = str(uuid.uuid4())
cid = sealed(owner_c, SELLER[0], windows_zip_of(SHOTS + [("README.md", "# Stale screens " + RUN)]), "Stale screens " + RUN)
def chh():
    return owner_h(owner_c)


end = time.time() + 60  # PASSED comes before asset-worker seals the original: previewable once options answer
while req("GET", f"{API}/{cid}/preview-options", None, chh())[0] != 200 and time.time() < end:
    time.sleep(1)
st, b, _ = req("POST", f"{API}/{cid}/previews", {"strategy": "images"}, chh())
spid = body(b)["data"]["id"]
p = wait_status(chh(), cid, spid, {"SELECTING"})
req("POST", f"{API}/{cid}/previews/{spid}/selection", {"source_paths": [c["source_path"] for c in p["candidates"][:12]]}, chh())
end, first = time.time() + 60, None
while time.time() < end:
    first = psql(f"select status||'|'||attempt from asset_previews where id='{spid}'")
    if first.startswith("RENDERING"):
        break
    time.sleep(0.05)
publish("asset.preview", {"event_id": str(uuid.uuid4()), "action": "render", "preview_id": spid, "asset_id": cid})
p = wait_status(chh(), cid, spid, {"READY", "FAILED"}, timeout=240)
final = int(psql(f"select attempt from asset_previews where id='{spid}'") or 0)
page_attempts = psql(f"select string_agg(distinct attempt::text, ',') from preview_pages where preview_id='{spid}'")
check("stale: a second worker re-claimed the render while the first ran", first.startswith("RENDERING") and final > int(first.split("|")[1]), (first, final))
check("stale: READY with only the newest attempt's 12 pages", p["status"] == "READY" and len(p["pages"]) == 12 and page_attempts == str(final), (p["status"], page_attempts, final))
time.sleep(15)  # one sweep: objects of older attempts go
objs = mc("ls", "--recursive", f"e/asset-media/previews/{spid}/")
dirs = {line.split()[-1].split("/")[0] for line in objs.splitlines() if line.strip()}  # paths are relative: <attempt>/<file>
check("stale: only the newest attempt's objects stay in MinIO", dirs == {str(final)}, (dirs, final))
st, k = session(chh(), cid, spid)
st2, b2, _ = page(cid, spid, 12, "lg", k)
check("stale: the owner's review key serves the newest page", st == 201 and st2 == 200 and b2[:3] == b"\xff\xd8\xff", (st, st2))
subprocess.run(["docker", "rm", "-f", "p3e2e-asset-worker-2"], capture_output=True)

# ================================================================ D: PDF pages (Part D, D-18), PREVIEW_PDF_ENABLED=true only
REPO = os.path.abspath(os.path.join("..", "..", "..", ".."))


def pdfdoc(objs, extra=b""):
    """mkpdf.py's writer: numbered objects, xref, trailer."""
    out, off = b"%PDF-1.7\n", []
    for i, o in enumerate(objs, 1):
        off.append(len(out))
        out += b"%d 0 obj\n" % i + o + b"\nendobj\n"
    x = len(out)
    out += b"xref\n0 %d\n0000000000 65535 f \n" % (len(objs) + 1) + b"".join(b"%010d 00000 n \n" % o for o in off)
    return out + b"trailer\n<< /Size %d /Root 1 0 R %s>>\nstartxref\n%d\n%%%%EOF" % (len(objs) + 1, extra, x)


def recreate(pdf_flag):
    """asset-service + asset-worker again with PREVIEW_PDF_ENABLED set; waits until the API answers."""
    env = {**os.environ, "PREVIEW_PDF_ENABLED": pdf_flag}
    subprocess.run(["docker", "compose", "-p", "p3e2e", "-f", os.path.join(REPO, "docker-compose.yml"), "-f", "compose.e2e.yml",
                    "up", "-d", "--no-build", "--force-recreate", "asset-service", "asset-worker"], env=env, capture_output=True, check=True)
    # the gateway proxy keeps the old asset-service address (DNS cache): restart it as a deploy would recreate it
    subprocess.run(["docker", "restart", "p3e2e-api-gateway-1"], capture_output=True)
    end = time.time() + 120
    while time.time() < end:
        try:
            # the gateway too: its proxy keeps the old container address for a while (DNS cache)
            if req("GET", f"{API}/{did}/previews", None, dh())[0] == 200 and req("GET", f"{GATEWAY}/{did}/previews", None, {})[0] == 200:
                return
        except Exception:
            pass
        time.sleep(2)


if os.environ.get("PREVIEW_PDF_ENABLED") == "true":
    DECK = open(os.path.join(REPO, "docs", "presentations", "unihack-2026", "prova-unihack.pdf"), "rb").read()  # a real 13-page deck
    LOCKED = pdfdoc([b"<< /Type /Catalog /Pages 2 0 R >>", b"<< /Type /Pages /Kids [] /Count 0 >>"],
                    b"/Encrypt << /Filter /Standard /V 2 /R 3 /Length 128 /P -4 /O <" + b"41" * 32 + b"> /U <" + b"42" * 32 + b"> >> /ID [<00><00>] ")
    ONE = pdfdoc([b"<< /Type /Catalog /Pages 2 0 R >>", b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
                  b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] >>"])
    owner_d = str(uuid.uuid4())

    def dh():
        return owner_h(owner_d)

    # (a PDF over 10 MiB never reaches a bundle: InspectZip refuses members above 10 MiB)
    did = listed(owner_d, SELLER[0], SELLER[1], windows_zip_of([("Docs\\deck.pdf", DECK), ("README.md", "# Deck " + RUN)]), "Deck " + RUN)
    end = time.time() + 60
    while req("GET", f"{API}/{did}/preview-options", None, dh())[0] != 200 and time.time() < end:
        time.sleep(1)
    st, b, _ = req("GET", f"{API}/{did}/preview-options", None, dh())
    po = {o["strategy"]: o for o in (body(b).get("data") or {}).get("options", [])}.get("pdf", {})
    check("D: options list the bundled PDF (Windows backslash name normalised)", st == 200 and po.get("source_paths") == ["Docs/deck.pdf"], (st, po))
    stop = threading.Event()
    rpeak, rs = peak_sampler("p3e2e-pdf-renderer-1", stop)
    t0 = time.time()
    st, b, _ = req("POST", f"{API}/{did}/previews", {"strategy": "pdf", "source_path": "Docs\\deck.pdf"}, dh())
    dpid = (body(b).get("data") or {}).get("id")
    check("D: create pdf -> 202 QUEUED", st == 202 and body(b)["data"]["status"] == "QUEUED", b)
    p = wait_status(dh(), did, dpid, {"READY", "FAILED"}, timeout=240)
    took = time.time() - t0
    stop.set()
    rs.join(5)
    check("D: READY with 2 pages (20 % of 13), all approved by the NSFW model", p and p["status"] == "READY" and len(p["pages"]) == 2
          and all(g["status"] == "approved" for g in p["pages"]), p and (p["status"], p.get("error_code"), p["pages"]))
    logline = next((l for l in subprocess.run(["docker", "logs", "p3e2e-asset-worker-1"], capture_output=True, text=True).stderr.splitlines()
                    if f"preview {dpid}: pdf rendered" in l), "")
    check("D: asset-worker logs the renderer's metrics (D18-7), no content", "cpu_ms=" in logline and "peak_rss_kb=" in logline, logline)
    print(f"PDF: 13-page deck -> 2 pages READY in {took:.1f}s, pdf-renderer container peak {rpeak[0]:.0f} MiB; {logline.split(': pdf rendered ')[-1]}")
    check("D: publish with a hash not reviewed -> 409", req("POST", f"{API}/{did}/previews/{dpid}/publish", {"output_hash": "0" * 64}, dh())[0] == 409)
    st, b, _ = req("POST", f"{API}/{did}/previews/{dpid}/publish", {"output_hash": p["output_hash"]}, dh())
    check("D: publish with the reviewed hash -> 200", st == 200 and body(b)["data"]["published"] is True, b)
    r = p1(owner_d, SELLER[0], did, dpid)
    rend = claims(r["jws"]).get("render", {}) if r else {}
    check("D: P1_RENDER anchored, names pdf-renderer/pdfium-wasm and its go-pdfium build", r is not None and r["anchor"]["tx_hash"]
          and rend.get("renderer", {}).get("name") == "pdf-renderer/pdfium-wasm" and "go-pdfium v1.21.5" in rend.get("renderer", {}).get("build", ""),
          rend.get("renderer"))
    check("D: P1 source is the PDF itself (path, size, sha256); 2 outputs; watermark prova-wm-v1",
          rend.get("sources") == [{"path": "Docs/deck.pdf", "size": len(DECK), "sha256": sha(DECK)}] and len(rend.get("outputs", [])) == 2
          and rend.get("watermark", {}).get("policy") == "prova-wm-v1", (rend.get("sources"), rend.get("watermark")))
    code, out = script(did)
    check("D: scripts/verify_asset.mjs VERIFIED with the PDF's P1 receipt", code == 0 and "VERIFIED" in out, out[-600:])
    st, dkey = session({}, did, dpid, GATEWAY)
    st2, lg, h = page(did, dpid, 2, "lg", dkey, GATEWAY)
    outs = {o["n"]: o for o in rend.get("outputs", [])}
    check("D: guest page 2 through the gateway is the JPEG the receipt names, same headers as images", st == 201 and st2 == 200
          and sha(lg) == outs.get(2, {}).get("lg_sha256") and h.get("Cache-Control") == "private, no-store"
          and h.get("Content-Security-Policy") == "default-src 'none'", (st, st2))
    gl = previews({}, did, GATEWAY)[1] or []
    check("D: guests list it as a pdf preview with a watermark flag", [(v["strategy"], v["watermark"], len(v["pages"])) for v in gl] == [("pdf", True, 2)], gl)

    # an encrypted PDF never reaches a sealed bundle: ClamAV (AlertEncrypted yes) refuses the upload
    try:
        sealed(owner_d, SELLER[0], windows_zip_of([("Docs\\locked.pdf", LOCKED), ("README.md", "# Locked " + RUN)]), "Locked " + RUN)
        enc = "sealed"
    except AssertionError as e:
        enc = str(e)
    check("D: a bundle with an encrypted PDF is refused at upload (Heuristics.Encrypted.PDF), before any preview", "Encrypted.PDF" in enc, enc)

    # failures on a second bundle: not a PDF, renderer down (images unaffected)
    eid = sealed(owner_d, SELLER[0], windows_zip_of([("Docs\\fake.pdf", b"MZ" + os.urandom(900)), ("Docs\\one.pdf", ONE),
                                                     ("Shots\\a.png", png(600, 400, 1)), ("README.md", "# Fail " + RUN)]), "Fail " + RUN)
    end = time.time() + 60
    while req("GET", f"{API}/{eid}/preview-options", None, dh())[0] != 200 and time.time() < end:
        time.sleep(1)
    for path, want in (("Docs/fake.pdf", "PDF_CORRUPT"),):
        st, b, _ = req("POST", f"{API}/{eid}/previews", {"strategy": "pdf", "source_path": path}, dh())
        fp = wait_status(dh(), eid, (body(b).get("data") or {}).get("id"), {"FAILED", "READY"}, timeout=120)
        check(f"D: {path} -> FAILED {want}", st == 202 and fp and fp["status"] == "FAILED" and fp.get("error_code") == want, fp and (fp["status"], fp.get("error_code")))
    subprocess.run(["docker", "stop", "p3e2e-pdf-renderer-1"], capture_output=True)
    st, b, _ = req("POST", f"{API}/{eid}/previews", {"strategy": "pdf", "source_path": "Docs/one.pdf"}, dh())
    opid = (body(b).get("data") or {}).get("id")
    st, b, _ = req("POST", f"{API}/{eid}/previews", {"strategy": "images"}, dh())
    ipid = (body(b).get("data") or {}).get("id")
    ip = wait_status(dh(), eid, ipid, {"SELECTING", "FAILED"}, timeout=120)
    check("D: renderer down: an image preview still scans to SELECTING", ip and ip["status"] == "SELECTING", ip and ip["status"])
    op = wait_status(dh(), eid, opid, {"FAILED", "READY"}, timeout=300)
    check("D: renderer down: the PDF preview is retried, then FAILED RENDERER_OFF", op and op["status"] == "FAILED"
          and op.get("error_code") == "RENDERER_OFF" and int(psql(f"select attempt from asset_previews where id='{opid}'") or 0) >= 3,
          op and (op["status"], op.get("error_code")))
    subprocess.run(["docker", "start", "p3e2e-pdf-renderer-1"], capture_output=True)
    end = time.time() + 120  # it rebuilds its compilation cache first: /health is 503 until then
    while time.time() < end and "ready in" not in subprocess.run(["docker", "logs", "--since", "3m", "p3e2e-pdf-renderer-1"], capture_output=True, text=True).stderr:
        time.sleep(2)

    # isolation (spec §9.5)
    gitbash = r"C:\Program Files\Git\bin\bash.exe"  # on Windows plain "bash" is WSL's, which has no docker
    iso = subprocess.run([gitbash if os.path.exists(gitbash) else "bash", os.path.join(REPO, "scripts", "test-pdf-renderer-isolation.sh"), "p3e2e"], capture_output=True, text=True)
    print(iso.stdout)
    check("D: scripts/test-pdf-renderer-isolation.sh ISOLATED", iso.returncode == 0 and "ISOLATED" in iso.stdout, iso.stdout[-400:])

    # flag off: published PDF hidden at once, old key 403, image previews unchanged (D18-8)
    st, okey2 = session({}, did, dpid, GATEWAY)
    recreate("false")
    check("D: flag off: guests no longer list the PDF preview", previews({}, did, GATEWAY)[1] == [], previews({}, did, GATEWAY)[1])
    check("D: flag off: a key from before is 403, a new session 404", page(did, dpid, 1, "thumb", okey2, GATEWAY)[0] == 403
          and session({}, did, dpid, GATEWAY)[0] == 404)
    opts_off = {o["strategy"] for o in (body(req("GET", f"{API}/{eid}/preview-options", None, dh())[1]).get("data") or {}).get("options", [])}
    check("D: flag off: pdf not offered, create 422 NOT_PREVIEWABLE", "pdf" not in opts_off
          and req("POST", f"{API}/{eid}/previews", {"strategy": "pdf", "source_path": "Docs/one.pdf"}, dh())[0] == 422, opts_off)
    check("D: flag off: the image preview of the same bundle is still listed for its owner",
          any(v["id"] == ipid for v in previews(dh(), eid)[1] or []))
    recreate("true")
    st, k3 = session({}, did, dpid, GATEWAY)
    check("D: flag on again: the published PDF preview is back with a new key", st == 201 and page(did, dpid, 1, "thumb", k3, GATEWAY)[0] == 200, st)
else:
    print("D: skipped (PREVIEW_PDF_ENABLED is not true)")

# ================================================================ guest key rate limit (gateway, 30/min)
codes = [req("POST", f"{GATEWAY}/{aid}/preview-sessions", {"preview_id": npid}, {"Content-Type": "application/json"})[0] for _ in range(40)]
check("rate: guest preview-sessions hit 429 within 31 calls in a minute", 429 in codes and codes.index(429) <= 30, codes)

passed = sum(1 for _, ok in results if ok)
print(f"\n{passed}/{len(results)} passed")
sys.exit(0 if passed == len(results) else 1)
