"""License tiers E2E (ADR-050) against the p3e2e stack: asset-service :28082,
escrow-service :28086, api-gateway :28080. A registered asset is seeded by SQL;
everything after is real: PATCH licenses -> list -> asset.listed carries them ->
escrow projects the offer -> one order per license (terms, project name) ->
signed sandbox transfer -> payment.completed -> asset-service issues the license
code -> public verify (no buyer data). The exclusive asset shows the stop rule:
the sale pauses the asset, cancels the other waiting order and blocks relisting.
Needs postgres rabbitmq redis minio minio-init meilisearch + asset-service,
asset-worker, escrow-service, escrow-worker, api-gateway. Run from this directory."""
import base64, hashlib, hmac, json, subprocess, sys, time, urllib.error, urllib.request, uuid

ASSET = "http://localhost:28082/api/v1"
ESCROW = "http://localhost:28086/api/v1"
GATEWAY = "http://localhost:28080/api/v1"
SECRET = b"dev-internal-secret"
SANDBOX_SECRET = b"dev-sandbox-webhook-secret"
AVAX = "1000000000000000"
results = []


def check(name, ok, info=""):
    results.append((name, bool(ok)))
    print(("PASS " if ok else "FAIL ") + name + ("" if ok else f"  -> {info}"))


def headers(account, roles="CLIENT,FREELANCER", wallet=""):
    ts = str(int(time.time()))
    mac = hmac.new(SECRET, f"{account}\n\n{roles}\n{wallet}\n{ts}".encode(), hashlib.sha256).digest()
    return {"X-User-ID": account, "X-User-Roles": roles, "X-User-Wallet": wallet,
            "X-Internal-Timestamp": ts, "X-Internal-Signature": base64.urlsafe_b64encode(mac).rstrip(b"=").decode(),
            "Content-Type": "application/json"}


def req(method, url, body=None, hdrs=None, raw=False):
    data = body if raw else (json.dumps(body).encode() if body is not None else None)
    r = urllib.request.Request(url, data=data, method=method, headers=hdrs or {})
    try:
        with urllib.request.urlopen(r) as resp:
            out = resp.status, resp.read(), resp.headers
    except urllib.error.HTTPError as e:
        out = e.code, e.read(), e.headers
    try:
        return out[0], json.loads(out[1]), out[2]
    except ValueError:
        return out[0], {}, out[2]


def psql(sql):
    return subprocess.run(["docker", "exec", "p3e2e-postgres-1", "psql", "-U", "freelance", "-tAc", sql],
                          capture_output=True, text=True).stdout.strip()


def until(fn, timeout=30, step=1):
    end = time.time() + timeout
    while time.time() < end:
        v = fn()
        if v:
            return v
        time.sleep(step)
    return None


def seed_registered(seller, title):
    aid = str(uuid.uuid4())
    psql(f"""INSERT INTO assets (id, owner_id, content_hash, title, status, version, size_bytes, file_count,
      seller_wallet, category, asset_type, tags, license, price_vnd, price_avax_wei, sale_status,
      registered_at, onchain_asset_id) VALUES ('{aid}', '{seller}', encode(sha256('{aid}'::bytea), 'hex'), '{title}',
      'REGISTERED', 1, 1000, 3, '0x{"ab" * 20}', 'ui-kit', 'template_web', ARRAY['licenses'], 'personal', 100000,
      {AVAX}, 'DRAFT', NOW(), '0x' || encode(sha256('oc{aid}'::bytea), 'hex'))""")
    return aid


def set_licenses(seller, aid, licenses):
    st, b, h = req("GET", f"{ASSET}/assets/{aid}", hdrs=headers(seller))
    hd = headers(seller)
    hd["If-Match"] = h.get("ETag", "")
    return req("PATCH", f"{ASSET}/assets/{aid}", {"licenses": licenses, "rights_warranty": True}, hd)


def order(buyer, aid, **kw):
    return req("POST", ESCROW + "/orders", {"asset_id": aid, "payment_method": "vietqr", **kw}, headers(buyer))


def pay(o):
    body = json.dumps({"txn_id": "LIC" + uuid.uuid4().hex[:8], "amount": int(o["amount_vnd"]), "content": o["order_code"],
                       "account_no": "0123456789", "account_name": "NGUYEN VAN A",
                       "received_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())}).encode()
    sig = hmac.new(SANDBOX_SECRET, body, hashlib.sha256).hexdigest()
    return req("POST", ESCROW + "/payments/webhook/sandbox", body,
               {"Content-Type": "application/json", "X-Sandbox-Signature": sig}, raw=True)


def my_license(buyer, order_id):
    st, b, _ = req("GET", ASSET + "/me/licenses?role=buyer", hdrs=headers(buyer))
    return next((l for l in (b.get("data") or {}).get("items") or [] if l["order_id"] == order_id), None)


seller, buyer, buyer2 = str(uuid.uuid4()), str(uuid.uuid4()), str(uuid.uuid4())

# ---------------- seller: three licenses, then list ----------------
a1 = seed_registered(seller, "License kit")
_, _, h = req("GET", f"{ASSET}/assets/{a1}", hdrs=headers(seller))
hd = {**headers(seller), "If-Match": h.get("ETag", "")}
st, b, _ = req("PATCH", f"{ASSET}/assets/{a1}", {"licenses": [{"tier": "personal", "price_vnd": 100000, "price_avax_wei": AVAX}]}, hd)
check("PATCH licenses without the rights warranty -> 400", st == 400, b)
lic = [
    {"tier": "personal", "price_vnd": 100000, "price_avax_wei": AVAX},
    {"tier": "commercial", "price_vnd": 250000, "price_avax_wei": AVAX, "attribution_required": True},
    {"tier": "extended", "price_vnd": 900000, "price_avax_wei": AVAX, "slots": 2},
]
st, b, _ = set_licenses(seller, a1, lic)
check("PATCH three licenses -> 200, price_vnd = cheapest", st == 200 and b["data"]["price_vnd"] == 100000
      and [l["tier"] for l in b["data"]["licenses"]] == ["personal", "commercial", "extended"], b)
st, b, _ = req("POST", f"{ASSET}/assets/{a1}/list", hdrs=headers(seller))
check("list -> 200", st == 200, b)
proj = until(lambda: psql(f"SELECT jsonb_array_length(licenses) FROM escrow.offers WHERE asset_id='{a1}' AND listed") == "3")
check("asset.listed -> escrow offer projects 3 licenses", proj is not None,
      psql(f"SELECT licenses FROM escrow.offers WHERE asset_id='{a1}'"))
st, b, _ = req("GET", f"{GATEWAY}/offers/{a1}/licenses")
av = {l["tier"]: l for l in (b.get("data") or {}).get("licenses", [])}
check("gateway: public availability, Extended 2 of 2 left", st == 200 and av.get("extended", {}).get("remaining") == 2
      and av["personal"]["available"] and not b["data"]["exclusive_sold"], b)

# ---------------- buyer: one license per order ----------------
st, b, _ = order(buyer, a1, license="commercial", accept_terms=True)
check("Commercial without a project name -> 400", st == 400, b)
st, b, _ = order(buyer, a1, license="commercial", project_name="Shop A")
check("license without accepting the terms -> 400", st == 400, b)
st, b, _ = order(buyer, a1, license="free", accept_terms=True)
check("unknown tier -> 400", st == 400, b)
st, b, _ = order(buyer, a1, license="commercial", project_name="Shop A storefront", accept_terms=True)
o = b.get("data") or {}
check("Commercial order -> 201 at its own price with the terms version", st == 201 and o.get("license_tier") == "commercial"
      and o.get("amount_vnd") == 250000 and o.get("project_name") == "Shop A storefront" and o.get("terms_version"), b)
st, b, _ = pay(o)
check("sandbox transfer matched", st == 200 and b["data"]["match_status"] == "matched", b)
l1 = until(lambda: my_license(buyer, o["order_id"]))
check("payment.completed -> license issued to the buyer", l1 is not None and l1["tier"] == "commercial"
      and l1["attribution_required"] and l1["project_name"] == "Shop A storefront", l1)
code = (l1 or {}).get("code", "")
check("code format PRV-XXXX-XXXX-C", len(code) == 15 and code.startswith("PRV-"), code)

# ---------------- public verify ----------------
st, b, _ = req("GET", f"{GATEWAY}/licenses/{code}")
v = b.get("data") or {}
check("gateway: verify without a token -> ACTIVE, project shown", st == 200 and v.get("status") == "ACTIVE"
      and v.get("project_name") == "Shop A storefront" and v.get("tier") == "commercial", b)
check("verify carries no buyer or seller data", not any(k in json.dumps(v) for k in (buyer, seller, "buyer_id", "seller_id")), v)
st, b, _ = req("GET", f"{GATEWAY}/licenses/{code.lower()}")
check("verify accepts a lowercase code", st == 200 and b["data"]["code"] == code, b)
bad = code[:-1] + ("A" if code[-1] != "A" else "B")
st, b, _ = req("GET", f"{GATEWAY}/licenses/{bad}")
check("a wrong check symbol -> 404 or 400", st in (400, 404), (st, b))
st, b, _ = req("GET", ASSET + "/me/licenses?role=seller", hdrs=headers(seller))
check("the seller sees the license it granted", any(l["code"] == code for l in b["data"]["items"]), b)

# ---------------- Extended slots ----------------
st, b, _ = order(buyer2, a1, license="extended", accept_terms=True)
o2 = b.get("data") or {}
pay(o2)
until(lambda: my_license(buyer2, o2.get("order_id")))
st, b, _ = req("GET", f"{ESCROW}/offers/{a1}/licenses")
av = {l["tier"]: l for l in b["data"]["licenses"]}
check("one Extended sold -> 1 left, other tiers still on sale", av["extended"]["remaining"] == 1 and av["personal"]["available"], b)
st, b, _ = set_licenses(seller, a1, [*lic[:2], {**lic[2], "slots": 3}])
check("raising slots after a sale -> refused", st in (400, 409), b)

# ---------------- exclusive stops every license ----------------
a2 = seed_registered(seller, "Exclusive kit")
st, b, _ = set_licenses(seller, a2, [lic[0], {"tier": "extended", "price_vnd": 5000000, "price_avax_wei": AVAX, "slots": 1}])
check("exclusive without the prior-license declaration -> 400", st == 400, b)
st, b, _ = set_licenses(seller, a2, [lic[0], {"tier": "extended", "price_vnd": 5000000, "price_avax_wei": AVAX, "slots": 1,
                                               "prior_licenses": "some", "prior_licenses_note": "2 Personal licenses on another site"}])
check("exclusive with the declaration -> 200", st == 200, b)
req("POST", f"{ASSET}/assets/{a2}/list", hdrs=headers(seller))
until(lambda: psql(f"SELECT jsonb_array_length(licenses) FROM escrow.offers WHERE asset_id='{a2}' AND listed") == "2")
st, b, _ = order(buyer, a2, license="personal", accept_terms=True)
waiting = b.get("data") or {}
check("a Personal order waits for payment", st == 201 and waiting.get("status") == "AWAITING_PAYMENT", b)
st, b, _ = order(buyer2, a2, license="extended", project_name="Studio B", accept_terms=True)
ex = b.get("data") or {}
pay(ex)
lx = until(lambda: my_license(buyer2, ex.get("order_id")))
check("exclusive license issued with the seller's declaration", lx is not None and lx["exclusive"]
      and lx["prior_declared"] == "some" and "another site" in (lx["prior_note"] or ""), lx)
st, b, _ = req("GET", f"{ESCROW}/orders/{waiting.get('order_id')}", hdrs=headers(buyer))
check("the waiting Personal order is cancelled", b.get("data", {}).get("status") == "CANCELLED", b)
paused = until(lambda: psql(f"SELECT sale_status FROM assets WHERE id='{a2}'") == "PAUSED")
check("asset paused by the exclusive sale", paused is not None, psql(f"SELECT sale_status FROM assets WHERE id='{a2}'"))
st, b, _ = req("GET", f"{ESCROW}/offers/{a2}/licenses")
check("availability: exclusive_sold, nothing for sale", b["data"]["exclusive_sold"]
      and not any(l["available"] for l in b["data"]["licenses"]), b)
st, b, _ = req("POST", f"{ASSET}/assets/{a2}/list", hdrs=headers(seller))
check("relisting after the exclusive sale -> 409 EXCLUSIVE_SOLD", st == 409 and b["error"]["code"] == "EXCLUSIVE_SOLD", b)
st, b, _ = order(str(uuid.uuid4()), a2, license="personal", accept_terms=True)
check("a new order on the sold-out asset is refused", st in (400, 404, 409), b)
st, b, _ = req("GET", f"{GATEWAY}/licenses/{code}")
check("the Commercial license granted earlier on another asset stays ACTIVE", b["data"]["status"] == "ACTIVE", b)

passed = sum(ok for _, ok in results)
print(f"\n{passed}/{len(results)} passed")
sys.exit(0 if passed == len(results) else 1)
