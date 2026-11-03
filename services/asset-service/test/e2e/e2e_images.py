"""Asset preview images E2E (ADR-035) against the p3e2e stack: asset-service :28082 with its
asset-worker (outbox relay + search sync), MinIO, Meilisearch, Redis, RabbitMQ mgmt :25673 and a
real ai-service running the NSFW model. Stdlib only; run from this directory (see README.md).

The script stops and starts p3e2e-ai-service-1 (moderation down -> images stay pending)."""
import base64, hashlib, hmac, json, struct, subprocess, time, urllib.error, urllib.request, uuid, zlib

API = "http://localhost:28082/api/v1/assets"
MQ = "http://localhost:25673/api"
SECRET = b"dev-internal-secret"
WALLET = "0x" + "cd" * 20
AUTH = "Basic " + base64.b64encode(b"guest:guest").decode()
AI = "p3e2e-ai-service-1"
results = []

# 64x48 WebP (lossy), made with Pillow once; the run itself needs no image library.
WEBP = base64.b64decode("UklGRlAAAABXRUJQVlA4IEQAAADQAwCdASpAADAAPm02mEkkIyKhIqgAgA2JZwB2APwAACqzPg/CEWAA/us2///ziWOp3d2f//zYEDND56RWuJj1HAAAAA==")


def check(name, ok, info=""):
    results.append((name, ok))
    print(("PASS " if ok else "FAIL ") + name + ("" if ok else f"  -> {info}"))


def headers(account, roles="FREELANCER"):
    ts = str(int(time.time()))
    mac = hmac.new(SECRET, f"{account}\n\n{roles}\n{WALLET}\n{ts}".encode(), hashlib.sha256).digest()
    return {"X-User-ID": account, "X-User-Roles": roles, "X-User-Wallet": WALLET, "X-Internal-Timestamp": ts,
            "X-Internal-Signature": base64.urlsafe_b64encode(mac).rstrip(b"=").decode(), "Content-Type": "application/json"}


def req(method, url, body=None, hdrs=None, raw=False):
    data = body if raw else (json.dumps(body).encode() if body is not None else None)
    r = urllib.request.Request(url, data=data, method=method, headers=hdrs or {})
    try:
        with urllib.request.urlopen(r) as resp:
            return resp.status, resp.read(), resp.headers
    except urllib.error.HTTPError as e:
        return e.code, e.read(), e.headers


def data(b):
    return json.loads(b)["data"]


def psql(sql):
    return subprocess.run(["docker", "exec", "p3e2e-postgres-1", "psql", "-U", "freelance", "-d", "freelance", "-tAc", sql],
                          capture_output=True, text=True).stdout.strip()


def png(w, h, rgb=(200, 60, 40), exif=None):
    """Minimal RGB PNG; exif adds an eXIf chunk (camera metadata the server must drop)."""
    def chunk(kind, payload):
        return struct.pack(">I", len(payload)) + kind + payload + struct.pack(">I", zlib.crc32(kind + payload) & 0xFFFFFFFF)
    rows = b"".join(b"\x00" + bytes(rgb) * w for _ in range(h))
    out = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0))
    if exif:
        out += chunk(b"eXIf", exif)
    return out + chunk(b"IDAT", zlib.compress(rows)) + chunk(b"IEND", b"")


def new_asset(owner, title):
    st, b, _ = req("POST", API, {"title": title, "category": "landing-page", "asset_type": "template_web",
                                 "file_name": "kit.zip", "file_size": 1024, "tags": ["react"]}, headers(owner))
    assert st == 201, (st, b)
    return data(b)["asset"]["id"]


def add_image(owner, aid, payload):
    """Start + PUT + complete; returns (status, body, image_id)."""
    st, b, _ = req("POST", f"{API}/{aid}/images", None, headers(owner))
    if st != 201:
        return st, b, None
    up = data(b)
    st, _, _ = req("PUT", up["upload_url"], payload, {}, raw=True)
    assert st == 200, st
    for _ in range(5):
        st, b, _ = req("POST", f"{API}/{aid}/images/{up['image_id']}/complete", None, headers(owner))
        if st != 503:
            break
        time.sleep(1)
    return st, b, up["image_id"]


def owner_view(owner, aid):
    st, b, _ = req("GET", f"{API}/{aid}", None, headers(owner))
    return data(b) if st == 200 else None


def image_status(owner, aid, img):
    a = owner_view(owner, aid)
    return next((i["status"] for i in (a or {}).get("images", []) if i["id"] == img), None)


def wait_status(owner, aid, img, want, timeout=60):
    end, st = time.time() + timeout, None
    while time.time() < end:
        st = image_status(owner, aid, img)
        if st == want:
            return st
        time.sleep(1)
    return st


def image_bytes(aid, img, size="thumb"):
    return req("GET", f"{API}/{aid}/images/{img}/{size}")


def wait_until(fn, timeout=10):
    end = time.time() + timeout
    while time.time() < end:
        v = fn()
        if v:
            return v
        time.sleep(0.5)
    return fn()


def ai(action):
    subprocess.run(["docker", action, AI], capture_output=True)


def ai_consuming():
    st, b, _ = req("GET", MQ + "/queues/%2F/ai-service.moderation", None, {"Authorization": AUTH})
    return st == 200 and json.loads(b).get("consumers", 0) > 0


run = uuid.uuid4().hex[:8]
owner = str(uuid.uuid4())
ai("start")
check("ai-service consumes image.moderate", wait_until(ai_consuming, 240), "no consumer on ai-service.moderation")

# --- a draft: PNG + WebP are re-encoded, moderated and approved by the real model
draft = new_asset(owner, f"Images draft {run}")
st, b, first = add_image(owner, draft, png(800, 600, exif=b"Exif\x00\x00MM\x00*GPS-SECRET-" + b"x" * 40))
check("PNG with EXIF -> 200 pending", st == 200 and image_status(owner, draft, first) == "pending", b[:200])
st, b, webp = add_image(owner, draft, WEBP)
imgs = data(b)["images"] if st == 200 else []
check("WebP -> 200, two images", st == 200 and len(imgs) == 2 and imgs[1]["w"] == 64 and imgs[1]["h"] == 48, b[:200])
check("pending image not served", image_bytes(draft, first)[0] == 404)
check("PNG approved by ai-service", wait_status(owner, draft, first, "approved") == "approved", image_status(owner, draft, first))
check("WebP approved by ai-service", wait_status(owner, draft, webp, "approved") == "approved")
st, body, h = image_bytes(draft, first, "lg")
check("lg is JPEG with public cache + nosniff", st == 200 and body[:3] == b"\xff\xd8\xff" and h.get("Cache-Control") == "public, max-age=3600"
      and h.get("X-Content-Type-Options") == "nosniff", (st, dict(h or {})))
check("EXIF dropped from the variant", b"Exif" not in body and b"GPS-SECRET" not in body)
st, b, _ = add_image(owner, draft, b"MZ\x90\x00" + b"\x00" * 200)
check(".exe renamed -> 400 VALIDATION_ERROR", st == 400 and b"VALIDATION_ERROR" in b, b[:200])
st, b, _ = req("POST", f"{API}/{draft}/images", None, headers(str(uuid.uuid4())))
check("another seller -> 404", st == 404, st)
row = psql(f"SELECT count(*) FROM asset_outbox WHERE routing_key = 'image.moderate' AND payload->>'parent_id' = '{draft}'")
check("one image.moderate per upload", row == "2", row)

# --- a listed asset: cover changes reach browse and search
listed = new_asset(owner, f"Images listed {run}")
psql(f"UPDATE assets SET status = 'REGISTERED', sale_status = 'LISTED', listed_at = NOW(), price_vnd = 150000, "
     f"price_avax_wei = 1000000000000000 WHERE id = '{listed}'")
_, _, one = add_image(owner, listed, png(400, 300, (10, 160, 90)))
_, _, two = add_image(owner, listed, png(400, 300, (90, 10, 160)))
check("listed asset images approved", wait_status(owner, listed, one, "approved") == "approved"
      and wait_status(owner, listed, two, "approved") == "approved")


def public_images():
    st, b, _ = req("GET", f"{API}/{listed}")
    return [i["id"] for i in data(b).get("images", [])] if st == 200 else None


def search_images():
    st, b, _ = req("GET", f"{API}/search?q=" + urllib.request.quote(f"Images listed {run}"))
    hits = data(b).get("hits", []) if st == 200 else []
    return next(([i["id"] for i in h.get("images", [])] for h in hits if h.get("id") == listed), None)


def browse_images():
    st, b, _ = req("GET", f"{API}?sort=newest&limit=48")
    items = data(b).get("items", []) if st == 200 else []
    return next(([i["id"] for i in a.get("images", [])] for a in items if a["id"] == listed), None)


check("public detail shows both, first is cover", public_images() == [one, two], public_images())
st, b, _ = req("POST", f"{API}/{listed}/images/{two}/cover", None, headers(owner))
check("set cover -> 200, image 2 first", st == 200 and data(b)["images"][0]["id"] == two, b[:200])
check("browse shows the new cover within 5 s", wait_until(lambda: (browse_images() or [None])[0] == two, 5), browse_images())
check("search shows the new cover within 5 s", wait_until(lambda: (search_images() or [None])[0] == two, 5), search_images())
public = req("GET", f"{API}/{listed}")[1]
check("public JSON has no moderation fields", b"pending" not in public and b"requested_at" not in public)

# --- moderation down: pending stays private; an nsfw verdict rejects; ai-service back -> approved
ai("stop")
_, _, held = add_image(owner, listed, png(300, 200, (240, 200, 10)))
time.sleep(2)
check("ai-service down -> image stays pending", image_status(owner, listed, held) == "pending")
check("pending image not public (bytes 404, not in detail)", image_bytes(listed, held)[0] == 404 and held not in (public_images() or []))
_, _, bad = add_image(owner, listed, png(300, 200, (250, 180, 170)))
st, b, _ = req("POST", MQ + "/exchanges/%2F/fdasmart.events/publish", {
    "properties": {"content_type": "application/json"}, "routing_key": "image.moderated.asset", "payload_encoding": "string",
    "payload": json.dumps({"ref_id": bad, "parent_id": listed, "kind": "asset", "verdict": "nsfw", "score": 0.97, "model": "e2e"})},
    {"Authorization": AUTH, "Content-Type": "application/json"})
check("nsfw verdict routed", st == 200 and json.loads(b).get("routed") is True, b)
check("nsfw verdict -> rejected", wait_status(owner, listed, bad, "rejected", 15) == "rejected", image_status(owner, listed, bad))
check("rejected image bytes gone", image_bytes(listed, bad)[0] == 404)
check("rejected image not in search", bad not in (search_images() or []))
ai("start")
check("ai-service back -> pending image approved", wait_status(owner, listed, held, "approved", 240) == "approved", image_status(owner, listed, held))
time.sleep(5)  # ai-service also answers the queued request for `bad` (safe): that must not undo the rejection
check("late verdict leaves the rejected image rejected", image_status(owner, listed, bad) == "rejected")

# --- removal
st, b, _ = req("DELETE", f"{API}/{listed}/images/{one}", None, headers(owner))
check("delete image -> 200", st == 200 and one not in [i["id"] for i in data(b)["images"]], b[:200])
check("deleted image -> 404", image_bytes(listed, one)[0] == 404)
psql(f"UPDATE assets SET deleted_at = NOW() WHERE id = '{listed}'")  # what violation.enforced does
check("asset removed for a violation -> its images 404", image_bytes(listed, two)[0] == 404)
st, _, _ = req("DELETE", f"{API}/{draft}", None, headers(owner))
check("owner deletes the draft -> its images 404", st == 204 and image_bytes(draft, webp)[0] == 404, st)

passed = sum(ok for _, ok in results)
print(f"\n{passed}/{len(results)} passed")
raise SystemExit(0 if passed == len(results) else 1)
