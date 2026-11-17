"""Marketplace cart E2E (ADR-047) against the p3e2e stack: asset-service :28082,
escrow-service :28086, api-gateway :28080. Two listed assets are seeded by SQL
(asset row + the escrow offer asset.listed would project), so no upload pipeline,
ClamAV or chain is needed. The paid path is real: QR order -> signed sandbox
webhook -> payment.completed -> asset-service entitlement -> the asset leaves
the cart. Needs postgres rabbitmq redis minio minio-init meilisearch +
asset-service, escrow-service, escrow-worker (its outbox relay publishes
payment.completed), api-gateway. Run from this directory."""
import base64, hashlib, hmac, json, subprocess, sys, time, urllib.error, urllib.request, uuid

ASSET = "http://localhost:28082/api/v1"
ESCROW = "http://localhost:28086/api/v1"
GATEWAY = "http://localhost:28080/api/v1"
SECRET = b"dev-internal-secret"
SANDBOX_SECRET = b"dev-sandbox-webhook-secret"
PRICE_VND = 150000
results = []


def check(name, ok, info=""):
    results.append((name, ok))
    print(("PASS " if ok else "FAIL ") + name + ("" if ok else f"  -> {info}"))


def headers(account, roles="CLIENT", wallet=""):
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
            out = resp.status, resp.read()
    except urllib.error.HTTPError as e:
        out = e.code, e.read()
    try:
        return out[0], json.loads(out[1])
    except ValueError:
        return out[0], {}


def psql(sql):
    return subprocess.run(["docker", "exec", "p3e2e-postgres-1", "psql", "-U", "freelance", "-tAc", sql],
                          capture_output=True, text=True).stdout.strip()


def cart(method, path="", body=None, who=None):
    return req(method, ASSET + "/me/cart" + path, body, headers(who))


def until(fn, timeout=30, step=1):
    end = time.time() + timeout
    while time.time() < end:
        v = fn()
        if v:
            return v
        time.sleep(step)
    return None


def seed_listed(seller, title):
    aid = str(uuid.uuid4())
    psql(f"""INSERT INTO assets (id, owner_id, content_hash, title, status, version, size_bytes, file_count,
      seller_wallet, category, asset_type, tags, license, price_vnd, price_avax_wei, sale_status, listed_at,
      registered_at, onchain_asset_id) VALUES ('{aid}', '{seller}', encode(sha256('{aid}'::bytea), 'hex'), '{title}',
      'REGISTERED', 1, 1000, 3, '0x{"ab" * 20}', 'ui-kit', 'template_web', ARRAY['cart'], 'personal', {PRICE_VND},
      1000000000000000, 'LISTED', NOW(), NOW(), '0x' || encode(sha256('oc{aid}'::bytea), 'hex'));
      INSERT INTO escrow.offers (asset_id, seller_id, asset_version, title, price_vnd, price_avax_wei, listed, occurred_at)
      VALUES ('{aid}', '{seller}', 1, '{title}', {PRICE_VND}, 1000000000000000, true, NOW());""")
    return aid


def webhook(amount, content):
    body = json.dumps({"txn_id": "CART" + uuid.uuid4().hex[:8], "amount": amount, "content": content,
                       "account_no": "0123456789", "account_name": "NGUYEN VAN A",
                       "received_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())}).encode()
    sig = hmac.new(SANDBOX_SECRET, body, hashlib.sha256).hexdigest()
    return req("POST", ESCROW + "/payments/webhook/sandbox", body,
               {"Content-Type": "application/json", "X-Sandbox-Signature": sig}, raw=True)


seller, buyer = str(uuid.uuid4()), str(uuid.uuid4())
a1, a2 = seed_listed(seller, "Cart kit one"), seed_listed(seller, "Cart kit two")
check("seed: two listed assets with escrow offers", psql(
    f"SELECT count(*) FROM escrow.offers WHERE asset_id IN ('{a1}','{a2}') AND listed") == "2")

# ---------------- gateway ----------------
st, b = req("GET", GATEWAY + "/me/cart")
check("gateway: /me/cart without a token -> 401", st == 401, (st, b))

# ---------------- add / list ----------------
st, b = cart("GET", who=buyer)
check("empty cart -> 200 items []", st == 200 and b["data"] == {"items": []}, b)
st, b = cart("POST", body={"asset_id": a1}, who=buyer)
check("add -> 201 item_count 1", st == 201 and b["data"]["item_count"] == 1, b)
st, b = cart("POST", body={"asset_id": a1}, who=buyer)
check("add again -> 200, still 1 row", st == 200 and b["data"]["item_count"] == 1
      and psql(f"SELECT count(*) FROM cart_items WHERE buyer_id='{buyer}'") == "1", b)
time.sleep(0.01)
st, b = cart("POST", body={"asset_id": a2}, who=buyer)
check("second asset -> 201 item_count 2", st == 201 and b["data"]["item_count"] == 2, b)
st, b = cart("GET", who=buyer)
items = b.get("data", {}).get("items", [])
check("list: newest first, current VND price, available", [i["asset_id"] for i in items] == [a2, a1]
      and all(i["price_vnd"] == PRICE_VND and i["available"] and i["unavailable_reason"] is None for i in items), items)

st, b = cart("POST", body={"asset_id": a1}, who=seller)
check("seller adding own asset -> 400 OWN_ASSET", st == 400 and b["error"]["code"] == "OWN_ASSET", b)
st, b = cart("POST", body={"asset_id": str(uuid.uuid4())}, who=buyer)
check("unknown asset -> 404 NOT_FOUND", st == 404 and b["error"]["code"] == "NOT_FOUND", b)
st, b = cart("POST", body={"asset_id": "x"}, who=buyer)
check("bad id -> 400 VALIDATION_ERROR", st == 400 and b["error"]["code"] == "VALIDATION_ERROR", b)
st, _ = req("GET", ASSET + "/me/cart")
check("asset-service unsigned -> 401", st == 401, st)

# ---------------- price change and unlisting show up live ----------------
psql(f"UPDATE assets SET price_vnd = {PRICE_VND + 50000} WHERE id = '{a2}'")
st, b = cart("GET", who=buyer)
check("a new seller price shows in the cart", b["data"]["items"][0]["price_vnd"] == PRICE_VND + 50000, b)
psql(f"UPDATE assets SET sale_status = 'PAUSED' WHERE id = '{a2}'")
st, b = cart("GET", who=buyer)
it = b["data"]["items"][0]
check("unlisted item stays, unavailable UNLISTED", it["asset_id"] == a2 and not it["available"]
      and it["unavailable_reason"] == "UNLISTED", it)
st, b = cart("POST", body={"asset_id": a2}, who=str(uuid.uuid4()))
check("adding an unlisted asset -> 400 ASSET_NOT_FOR_SALE", st == 400 and b["error"]["code"] == "ASSET_NOT_FOR_SALE", b)
psql(f"UPDATE assets SET sale_status = 'LISTED', price_vnd = {PRICE_VND} WHERE id = '{a2}'")

# ---------------- pay one item: it leaves the cart ----------------
st, b = req("POST", ESCROW + "/orders", {"asset_id": a1, "payment_method": "vietqr"}, headers(buyer))
order = b.get("data", {})
check("QR order for the first item (201)", st == 201 and order.get("status") == "AWAITING_PAYMENT", b)
st, b = cart("GET", who=buyer)
check("an unpaid order keeps the item in the cart", len(b["data"]["items"]) == 2, b)
st, b = webhook(PRICE_VND, order.get("order_code", ""))
check("sandbox transfer matched", st == 200 and b["data"]["match_status"] == "matched", b)
left = until(lambda: (lambda r: r if [i["asset_id"] for i in r] == [a2] else None)(cart("GET", who=buyer)[1]["data"]["items"]))
check("payment.completed -> entitlement -> paid item left the cart, the other stays", left is not None,
      cart("GET", who=buyer)[1])
st, b = cart("POST", body={"asset_id": a1}, who=buyer)
check("adding a bought asset -> 400 ALREADY_OWNED", st == 400 and b["error"]["code"] == "ALREADY_OWNED", b)

# ---------------- remove / clear ----------------
st, _ = cart("DELETE", "/" + a2, who=buyer)
st2, b = cart("GET", who=buyer)
check("remove -> 200, cart empty", st == 200 and b["data"]["items"] == [], b)
cart("POST", body={"asset_id": a2}, who=buyer)
st, _ = cart("DELETE", who=buyer)
check("clear -> 200, no rows left", st == 200 and psql(f"SELECT count(*) FROM cart_items WHERE buyer_id='{buyer}'") == "0")

# ---------------- limit ----------------
heavy, tag = str(uuid.uuid4()), uuid.uuid4().hex[:8]
psql(f"""WITH a AS (INSERT INTO assets (id, owner_id, content_hash, title, status, version, size_bytes, file_count,
      seller_wallet, category, asset_type, tags, license, price_vnd, price_avax_wei, sale_status, listed_at, registered_at)
    SELECT gen_random_uuid(), '{seller}', encode(sha256(('{tag}' || i)::bytea), 'hex'), 'Filler ' || i, 'REGISTERED', 1,
      1000, 3, '0x{"ab" * 20}', 'ui-kit', 'template_web', ARRAY['cart'], 'personal', {PRICE_VND}, 1, 'LISTED', NOW(), NOW()
    FROM generate_series(1, 50) i RETURNING id)
  INSERT INTO cart_items (buyer_id, asset_id, license) SELECT '{heavy}', id, 'personal' FROM a""")
check("seed: a cart holding 50 items", psql(f"SELECT count(*) FROM cart_items WHERE buyer_id='{heavy}'") == "50")
st, b = cart("POST", body={"asset_id": a2}, who=heavy)
check("51st item -> 400 CART_FULL", st == 400 and b["error"]["code"] == "CART_FULL", b)

passed = sum(ok for _, ok in results)
print(f"\n{passed}/{len(results)} passed")
sys.exit(0 if passed == len(results) else 1)
