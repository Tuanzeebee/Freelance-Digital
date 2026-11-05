"""Module 05 Phase 2 E2E — dual-rail checkout (ADR-004) against the p3e2e stack:
asset listed → escrow offer projection → QR order (signed sandbox webhook) and
wallet order (real tx on Anvil verified by blockchain-service) → CLAIM_WINDOW →
payment.completed → asset-service entitlement → download of the original bytes.
Run from this directory (see README.md)."""
import atexit, hashlib, hmac, json, time, uuid

# listed asset `aid` of `owner`; unique content per run (duplicate uploads are rejected by design)
exec(open("e2e_p6.py").read().split("# --- ownership projection")[0]
     .replace("export const six = 6", f"export const six = '{uuid.uuid4()}'"))


def cast(*args):
    r = subprocess.run(["docker", "run", "--rm", "--network", "p3e2e_default", "--entrypoint", "cast",
                        "ghcr.io/foundry-rs/foundry:latest", *args], capture_output=True, text=True,
                       env={**os.environ, "MSYS_NO_PATHCONV": "1"})
    return r.stdout.strip(), r.stderr.strip()


ESCROW = "http://localhost:28086/api/v1"
SANDBOX_SECRET = b"dev-sandbox-webhook-secret"
TREASURY = "0xa0Ee7A142d267C1f36714E4a8F75612F20a79720"
BUYER_W = ("0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC", "0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a")
OTHER_W = ("0x90F79bf6EB2c4f870365E785982E1f101E93b906", "0x7c852118294e51e653712a81e05800f419141751be58f605c371e15141b007a6")
PRICE_VND, PRICE_WEI = 300000, "1000000000000000"


def escrow(method, path, body, account, wallet=""):
    st, b, _ = req(method, ESCROW + path, body, headers(account, roles="CLIENT", wallet=wallet))
    try:
        return st, json.loads(b)
    except ValueError:
        return st, {}


def webhook(txn, amount, content, secret=SANDBOX_SECRET):
    body = json.dumps({"txn_id": txn, "amount": amount, "content": content, "account_no": "0123456789",
                       "account_name": "NGUYEN VAN A", "received_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())}).encode()
    sig = hmac.new(secret, body, hashlib.sha256).hexdigest()
    st, b, _ = req("POST", ESCROW + "/payments/webhook/sandbox", body,
                   {"Content-Type": "application/json", "X-Sandbox-Signature": sig}, raw=True)
    return st, json.loads(b) if b else {}


SEPAY_SECRET = b"dev-sepay-webhook-secret"


def sepay_webhook(txn_id, amount, content, transfer_type="in", account="0000000000", sign=True, at=None):
    # SePay shape: integer id/transferAmount, transactionDate in Vietnam time (UTC+7), signature over "<ts>.<raw body>"
    at = at or time.strftime("%Y-%m-%d %H:%M:%S", time.gmtime(time.time() + 7 * 3600))
    body = json.dumps({"id": txn_id, "gateway": "MBBank", "transactionDate": at, "accountNumber": account,
                       "content": content, "transferType": transfer_type, "transferAmount": amount,
                       "referenceCode": f"FT{txn_id}"}).encode()
    ts = str(int(time.time()))
    hdrs = {"Content-Type": "application/json", "X-SePay-Timestamp": ts}
    if sign:
        hdrs["X-SePay-Signature"] = "sha256=" + hmac.new(SEPAY_SECRET, ts.encode() + b"." + body, hashlib.sha256).hexdigest()
    st, b, _ = req("POST", ESCROW + "/payments/webhook/sepay", body, hdrs, raw=True)
    return st, json.loads(b) if b else {}


def until(fn, timeout=40, step=1):
    end = time.time() + timeout
    while time.time() < end:
        v = fn()
        if v:
            return v
        time.sleep(step)
    return fn()


def order_status(account, oid, wallet=""):
    return escrow("GET", f"/orders/{oid}", None, account, wallet)[1].get("data", {})


def download(account):
    st, b, _ = req("POST", f"{API}/{aid}/download", None, headers(account, roles="CLIENT", wallet=""))
    if st != 200:
        return st, b""
    link = json.loads(b)["data"]
    st, body, _ = req("GET", ROOT.replace("/api/v1", "") + link["url"], None, {})
    return st, body


check("offer projection: asset.listed reached escrow-service",
      until(lambda: psql(f"SELECT listed FROM escrow.offers WHERE asset_id='{aid}'") == "t") is True)

# ---------------- FIAT_QR: no wallet anywhere ----------------
buyer = str(uuid.uuid4())
st, b = escrow("POST", "/orders", {"asset_id": aid, "payment_method": "vietqr"}, buyer)
o = b.get("data", {})
qr = o.get("payment", {})
check("QR: order created without any wallet (201)", st == 201 and o["status"] == "AWAITING_PAYMENT"
      and o["payment_rail"] == "FIAT_QR" and o["amount_vnd"] == PRICE_VND, b)
check("QR: payment = VietQR image with fixed amount + order code", qr.get("qr_url", "").startswith("https://img.vietqr.io/image/")
      and f"amount={PRICE_VND}" in qr["qr_url"] and qr["content"] == o["order_code"] and qr["amount_vnd"] == PRICE_VND, qr)
oid = o["order_id"]
st, b = escrow("POST", "/orders", {"asset_id": aid, "payment_method": "vietqr"}, buyer)
check("QR: same request again returns the same open order (200)", st == 200 and b["data"]["order_id"] == oid, b)
st, b = escrow("POST", "/orders", {"asset_id": aid, "payment_method": "avalanche_fuji_native"}, buyer)
check("wallet rail without a linked wallet -> 403 WALLET_REQUIRED", st == 403 and b["error"]["code"] == "WALLET_REQUIRED", b)
st, b = escrow("POST", "/orders", {"asset_id": aid, "payment_method": "vietqr"}, owner)
check("seller buying own asset -> 400 SELF_PURCHASE", st == 400 and b["error"]["code"] == "SELF_PURCHASE", b)
st, _ = escrow("GET", f"/orders/{oid}", None, str(uuid.uuid4()))
check("stranger reading the order -> 404", st == 404, st)
check("download before paying -> 403", download(buyer)[0] == 403)

st, b = webhook("E2E" + uuid.uuid4().hex[:8], PRICE_VND, o["order_code"], secret=b"forged")
check("webhook with a forged signature -> 401", st == 401 and b["error"]["code"] == "BAD_SIGNATURE", b)
st, b = webhook("E2E" + uuid.uuid4().hex[:8], PRICE_VND - 1000, o["order_code"])
check("underpaid transfer -> amount_mismatch, not funded, refund queued", st == 200
      and b["data"]["match_status"] == "amount_mismatch" and order_status(buyer, oid)["status"] == "AWAITING_PAYMENT"
      and psql(f"SELECT count(*) FROM escrow.refunds WHERE order_id='{oid}' AND reason='amount_mismatch'") == "1", b)
txn = "E2E" + uuid.uuid4().hex[:8]
st, b = webhook(txn, PRICE_VND, "MBVCB.8841 " + o["order_code"].lower() + " CT tu NGUYEN VAN A")
check("bank transfer (mangled content) -> matched", st == 200 and b["data"]["match_status"] == "matched", b)
st, b = webhook(txn, PRICE_VND, o["order_code"])
check("same webhook redelivered -> duplicate, no second effect", st == 200 and b["data"]["duplicate"] is True, b)
d = order_status(buyer, oid)
check("order now CLAIM_WINDOW with a 7-day window", d["status"] == "CLAIM_WINDOW" and bool(d["claim_window_ends_at"])
      and "payment" not in d, d)
st, body = until(lambda: (lambda r: r if r[0] == 200 else None)(download(buyer)), 30) or (0, b"")
check("payment.completed -> asset-service entitlement -> buyer downloads the original", st == 200 and body == original,
      (st, len(body)))
check("exactly one entitlement for the order", psql(f"SELECT count(*) FROM entitlements WHERE order_id='{oid}'") == "1")
st, b = escrow("POST", "/orders", {"asset_id": aid, "payment_method": "vietqr"}, buyer)
check("buying again -> 409 ALREADY_PURCHASED", st == 409 and b["error"]["code"] == "ALREADY_PURCHASED", b)

nocode = "E2E" + uuid.uuid4().hex[:8]
st, b = webhook(nocode, 50000, "chuyen tien khong ghi ma don")
admin = str(uuid.uuid4())
st2, b2, _ = req("GET", ESCROW + "/admin/payments/unmatched", None, headers(admin, roles="ADMIN", wallet=""))
st3, _ = escrow("GET", "/admin/payments/unmatched", None, buyer)
check("transfer without order code -> unmatched, listed for admins only", b["data"]["match_status"] == "unmatched"
      and st2 == 200 and any(p["provider_txn_id"] == nocode and p["amount"] == "50000" for p in json.loads(b2)["data"])
      and st3 == 403, (b, st2, st3))

# ---------------- ONCHAIN_WALLET: real tx on Anvil ----------------
wbuyer = str(uuid.uuid4())
st, b = escrow("POST", "/orders", {"asset_id": aid, "payment_method": "avalanche_fuji_native"}, wbuyer, BUYER_W[0])
wo = b.get("data", {})
pay = wo.get("payment", {})
check("wallet: order returns exact sendTransaction params", st == 201 and pay.get("to") == TREASURY.lower()
      and pay["amount_wei"] == PRICE_WEI and pay["chain_id"] == 43113 and len(pay["data"]) == 66
      and pay["from"] == BUYER_W[0].lower(), b)
woid = wo["order_id"]
out, err = cast("send", "--json", "--rpc-url", "http://anvil:8545", "--private-key", BUYER_W[1],
                "--value", pay["amount_wei"], pay["to"], pay["data"])
tx = json.loads(out)["transactionHash"] if out else ""
check("buyer wallet sent AVAX + order reference to the treasury", tx.startswith("0x"), err)
st, b = escrow("POST", f"/orders/{woid}/chain-submission", {"chain_id": 43113, "tx_hash": tx}, wbuyer, BUYER_W[0])
check("chain-submission -> 202 (hash is only a hint)", st == 202, b)
time.sleep(4)
d = order_status(wbuyer, woid, BUYER_W[0])
check("1 confirmation (< 3) -> still AWAITING_PAYMENT", d["status"] == "AWAITING_PAYMENT"
      and d["chain_submission"]["status"] == "PENDING", d)
cast("rpc", "--rpc-url", "http://anvil:8545", "anvil_mine", "0x2")
d = until(lambda: (lambda x: x if x["status"] == "CLAIM_WINDOW" else None)(order_status(wbuyer, woid, BUYER_W[0])), 40) or {}
check("3 confirmations -> blockchain-service confirmed -> CLAIM_WINDOW", d.get("status") == "CLAIM_WINDOW"
      and d["chain_submission"]["status"] == "CONFIRMED", d)
st, body = until(lambda: (lambda r: r if r[0] == 200 else None)(download(wbuyer)), 30) or (0, b"")
check("wallet buyer downloads the original", st == 200 and body == original, st)
check("payments row records the real sender and value",
      psql(f"SELECT payer_wallet || '|' || amount FROM escrow.payments WHERE provider_txn_id='{tx.lower()}'")
      == f"{BUYER_W[0].lower()}|{PRICE_WEI}")

wrong = str(uuid.uuid4())
st, b = escrow("POST", "/orders", {"asset_id": aid, "payment_method": "avalanche_fuji_native"}, wrong, OTHER_W[0])
wro = b["data"]
st, b = escrow("POST", f"/orders/{wro['order_id']}/chain-submission", {"chain_id": 43113, "tx_hash": tx}, wrong, OTHER_W[0])
check("someone else's tx hash for my order -> 409 TX_ALREADY_USED", st == 409 and b["error"]["code"] == "TX_ALREADY_USED", b)
out, _ = cast("send", "--json", "--rpc-url", "http://anvil:8545", "--private-key", OTHER_W[1],
              "--value", PRICE_WEI, TREASURY, "0x" + uuid.uuid4().hex * 2)  # random: a reset Anvil must not replay an old tx hash
badtx = json.loads(out)["transactionHash"]
st, b = escrow("POST", f"/orders/{wro['order_id']}/chain-submission", {"chain_id": 43113, "tx_hash": badtx}, wrong, OTHER_W[0])
check("tx with a wrong order reference is accepted for verification (202)", st == 202, (st, b))
cast("rpc", "--rpc-url", "http://anvil:8545", "anvil_mine", "0x2")
d = until(lambda: (lambda x: x if x.get("chain_submission", {}).get("status", "PENDING") != "PENDING" else None)(
    order_status(wrong, wro["order_id"], OTHER_W[0])), 40) or {}
check("tx with a wrong order reference -> REJECTED WRONG_REFERENCE, order unpaid",
      d.get("chain_submission", {}).get("status") == "REJECTED" and d["chain_submission"]["reason"] == "WRONG_REFERENCE"
      and d["status"] == "AWAITING_PAYMENT", d)
st, b = escrow("POST", f"/orders/{wro['order_id']}/chain-submission", {"chain_id": 1, "tx_hash": badtx}, wrong, OTHER_W[0])
check("chain-submission on another chain -> 400 WRONG_CHAIN", st == 400 and b["error"]["code"] == "WRONG_CHAIN", b)

# ---------------- Phase 3: settle (confirm / dispute / auto-complete) ----------------
USER = "http://localhost:28081/api/v1"


def account(uid):  # user-service FK targets (review_eligibility → accounts, portfolio → profiles)
    psql(f"INSERT INTO accounts (id) VALUES ('{uid}') ON CONFLICT DO NOTHING")
    psql(f"INSERT INTO profiles (id, username) VALUES ('{uid}', 'u{uid[:8]}') ON CONFLICT DO NOTHING")


def eligible(uid, escrow_id):
    st, b, _ = req("GET", USER + "/profiles/me/review-eligibility", None, headers(uid, roles="CLIENT", wallet=""))
    return st == 200 and any(x.get("escrow_id") == escrow_id for x in json.loads(b)["data"]["eligible"])


for uid in (buyer, owner, wbuyer):
    account(uid)
check("review gate closed while the escrow is open", not eligible(buyer, oid))
st, b = escrow("POST", f"/orders/{oid}/confirm", None, str(uuid.uuid4()))
check("stranger confirming -> 404", st == 404, b)
st, b = escrow("POST", f"/orders/{oid}/confirm", None, buyer)
check("buyer confirms receipt -> COMPLETED", st == 200 and b["data"]["status"] == "COMPLETED" and bool(b["data"]["completed_at"]), b)
st, b = escrow("POST", f"/orders/{oid}/confirm", None, buyer)
check("confirming twice -> 409 INVALID_STATE", st == 409 and b["error"]["code"] == "INVALID_STATE", b)
check("escrow.completed -> user-service opens the review gate for the buyer", until(lambda: eligible(buyer, oid), 30))
check("completion ledger: seller payable + holdback + fee + reserve",
      psql(f"SELECT string_agg(account || '=' || amount, ',' ORDER BY account) FROM escrow.ledger_entries "
           f"WHERE order_id='{oid}' AND account IN ('seller_payable','holdback_liability','reserve_fund')")
      == "holdback_liability=-27600,reserve_fund=-240,seller_payable=-248400")  # 300k: fee 24k, net 276k
check("buyer can still download after completion", download(buyer)[0] == 200)

st, b = escrow("POST", f"/orders/{woid}/dispute", {"reason": "The template does not match the preview at all"}, wbuyer, BUYER_W[0])
check("wallet buyer disputes inside the claim window -> DISPUTED", st == 200 and b["data"]["status"] == "DISPUTED", b)
st, b = escrow("POST", f"/admin/orders/{woid}/resolve", {"outcome": "favor_buyer"}, wbuyer, BUYER_W[0])
check("non-admin resolving -> 403", st == 403, b)
st2, b2, _ = req("POST", ESCROW + f"/admin/orders/{woid}/resolve", {"outcome": "favor_buyer"}, headers(admin, roles="ADMIN", wallet=""))
d = json.loads(b2).get("data", {})
check("admin favor_buyer -> REFUND_PENDING, refund back to the sending wallet", st2 == 200 and d.get("status") == "REFUND_PENDING"
      and psql(f"SELECT p.payer_wallet || '|' || r.amount FROM escrow.refunds r JOIN escrow.payments p ON p.id = r.payment_id "
               f"WHERE r.order_id='{woid}' AND r.reason='dispute_buyer'") == f"{BUYER_W[0].lower()}|{PRICE_WEI}", b2)
time.sleep(3)
check("refunded escrow never opens the review gate", not eligible(wbuyer, woid))

abuyer = str(uuid.uuid4())
account(abuyer)
st, b = escrow("POST", "/orders", {"asset_id": aid, "payment_method": "vietqr"}, abuyer)
ao = b["data"]
webhook("E2E" + uuid.uuid4().hex[:8], PRICE_VND, ao["order_code"])
psql(f"UPDATE escrow.orders SET claim_window_ends_at = now() - interval '1 minute' WHERE id='{ao['order_id']}'")
st, b = escrow("POST", f"/orders/{ao['order_id']}/dispute", {"reason": "Too late to complain about this"}, abuyer)
check("dispute after the claim window -> 409 CLAIM_WINDOW_CLOSED", st == 409 and b["error"]["code"] == "CLAIM_WINDOW_CLOSED", b)
d = until(lambda: (lambda x: x if x["status"] == "COMPLETED" else None)(order_status(abuyer, ao["order_id"])), 90) or {}
check("worker auto-completes when the claim window ends", d.get("status") == "COMPLETED", d)
check("auto-completed escrow opens the review gate", until(lambda: eligible(abuyer, ao["order_id"]), 30))

# ---------------- Phase 5: money out (payout accounts, payouts, refunds, holdback, clawback) ----------------
# Anvil #9 = the treasury: a public, value-less test key standing in for the ADMIN's MetaMask — no service holds it.
TREASURY_KEY = "0x2a871d0798f97d79848a013d4936a73bf4cc922c825d33c1cf7073dff6d409c6"


def admin_req(method, path, body=None):
    st, b, _ = req(method, ESCROW + path, body, headers(admin, roles="ADMIN", wallet=""))
    return st, json.loads(b) if b else {}


def seller_hdrs(amr=None, forge=False):  # gateway forwards amr under its own HMAC (go-auth X-User-AMR)
    h = headers(owner)
    if amr:
        mac = hmac.new(b"forged" if forge else SECRET, f"amr\n{owner}\n{amr}\n{h['X-Internal-Timestamp']}".encode(),
                       hashlib.sha256).digest()
        h["X-User-AMR"], h["X-User-AMR-Signature"] = amr, base64.urlsafe_b64encode(mac).rstrip(b"=").decode()
    return h


pid = psql(f"SELECT id FROM escrow.payouts WHERE order_id='{oid}' AND kind='main'")
st, b = admin_req("GET", "/admin/payouts")
item = next((x for x in b.get("data", {}).get("items", []) if x["payout_id"] == pid), {})
check("completion scheduled the seller payout (net − holdback), waiting for an account",
      item.get("amount") == "248400" and item.get("status") == "SCHEDULED" and item.get("account") is None, item)
st, b = admin_req("POST", f"/admin/payouts/{pid}/mark-executed", {"executed_ref": "FT-E2E-1"})
check("paying without a seller account -> 409 PAYOUT_ACCOUNT_MISSING", st == 409 and b["error"]["code"] == "PAYOUT_ACCOUNT_MISSING", b)
acct = {"kind": "BANK", "bank_bin": "970422", "account_number": "0987654321", "account_name": "Nguyen Van Seller"}
st, b, _ = req("POST", ESCROW + "/me/payout-accounts", acct, seller_hdrs())
check("adding a payout account without fresh 2FA -> 403 STEP_UP_REQUIRED",
      st == 403 and json.loads(b)["error"]["code"] == "STEP_UP_REQUIRED", b)
st, b, _ = req("POST", ESCROW + "/me/payout-accounts", acct, seller_hdrs("pwd,otp", forge=True))
check("forged amr header -> 401", st == 401, b)
st, b, _ = req("POST", ESCROW + "/me/payout-accounts", acct, seller_hdrs("pwd,otp"))
check("with a password+TOTP token -> 201, only the last 4 digits come back",
      st == 201 and json.loads(b)["data"]["account_number_last4"] == "4321" and b"0987654321" not in b, b)
check("account number stored sealed",
      psql(f"SELECT count(*) FROM escrow.payout_accounts WHERE seller_id='{owner}' AND deleted_at IS NULL "
           "AND position(convert_to('0987654321','UTF8') in account_number_enc) = 0") == "1")
st, b = admin_req("GET", f"/admin/payouts/{pid}/instructions")
check("admin instructions decrypt the destination, and the read is audited",
      st == 200 and b["data"]["destination"]["account_number"] == "0987654321"
      and psql(f"SELECT count(*) FROM escrow.pii_access_log WHERE subject='payout' AND subject_id='{pid}'") == "1", b)
st, b = admin_req("POST", f"/admin/payouts/{pid}/mark-executed", {"executed_ref": "FT-E2E-1"})
st2, b2 = admin_req("POST", f"/admin/payouts/{pid}/mark-executed", {"executed_ref": "FT-E2E-1"})
check("admin marks the payout executed once -> PAID; twice -> 409",
      st == 200 and b["data"]["status"] == "PAID" and st2 == 409, (b, b2))

rid = psql(f"SELECT id FROM escrow.refunds WHERE order_id='{woid}' AND reason='dispute_buyer'")
st, b = admin_req("GET", f"/admin/refunds/{rid}/instructions")
check("refund instructions point at the wallet that paid",
      st == 200 and b["data"]["destination"]["payer_wallet"] == BUYER_W[0].lower(), b)
out, err = cast("send", "--json", "--rpc-url", "http://anvil:8545", "--private-key", TREASURY_KEY, "--value", PRICE_WEI, BUYER_W[0])
rtx = json.loads(out)["transactionHash"] if out else ""
st, b = admin_req("POST", f"/admin/refunds/{rid}/mark-executed", {"executed_ref": rtx})
check("admin sends the AVAX back from the treasury wallet and records the tx -> order REFUNDED",
      rtx.startswith("0x") and st == 200 and order_status(wbuyer, woid, BUYER_W[0]).get("status") == "REFUNDED", (err, b))
st, _ = until(lambda: (lambda r: r if r[0] == 403 else None)(download(wbuyer)), 30) or (0, b"")
check("escrow.refunded -> asset-service revokes the wallet buyer's download (403)", st == 403, st)
check("entitlement kept for audit, marked revoked",
      psql(f"SELECT count(*) FROM entitlements WHERE order_id='{woid}' AND revoked_at IS NOT NULL") == "1")
check("buyer of a completed order keeps the download", download(buyer)[0] == 200)

st, b = admin_req("POST", f"/admin/orders/{ao['order_id']}/clawback", {"amount": "30000"})
check("clawback takes the holdback first, then the reserve",
      st == 200 and b["data"]["from_holdback"] == "27600" and b["data"]["from_reserve"] == "2400", b)
st, b = admin_req("POST", f"/admin/orders/{ao['order_id']}/clawback", {"amount": str(PRICE_VND - 30000 + 1)})
check("clawing back more than the buyer paid -> 409 REFUND_EXCEEDS_PAYMENT",
      st == 409 and b["error"]["code"] == "REFUND_EXCEEDS_PAYMENT", b)

psql(f"UPDATE escrow.holdbacks SET release_at = now() - interval '1 minute' WHERE order_id='{oid}'")
subprocess.run(["docker", "restart", "p3e2e-escrow-worker-1"], capture_output=True)  # release job runs at start, then every 5'
check("worker releases the due holdback into a second payout",
      until(lambda: psql(f"SELECT amount FROM escrow.payouts WHERE order_id='{oid}' AND kind='holdback'") == "27600", 60) is True)

# ---------------- expiry + ledger ----------------
psql(f"UPDATE escrow.orders SET payment_expires_at = now() - interval '1 minute' WHERE id='{wro['order_id']}'")
d = until(lambda: (lambda x: x if x["status"] == "EXPIRED" else None)(order_status(wrong, wro["order_id"], OTHER_W[0])), 40) or {}
check("worker expires an unpaid order past its window", d.get("status") == "EXPIRED", d)
check("ledger: every transaction balances per currency",
      psql("SELECT count(*) FROM (SELECT 1 FROM escrow.ledger_entries GROUP BY txn_group, currency HAVING sum(amount) <> 0) x") == "0")
check("outbox drained to RabbitMQ", until(lambda: psql("SELECT count(*) FROM escrow.outbox WHERE published_at IS NULL") == "0", 20))

# ---------------- Phase 6: anchoring (spec §8, test 24) ----------------
ANCHOR_ADDR = "0x23618e81E3f5cdF7f54C3d65f7FBc0aBf5B21E8f"  # Anvil #8, blockchain-service ANCHOR_PRIVATE_KEY
SCRIPTS = os.path.abspath(os.path.join("..", "..", "..", "escrow-service", "scripts"))


def verify(order_id):
    # The independent script (stdlib only), via the public gateway route and the chain's own RPC. It runs
    # inside the stack network: Docker Desktop drops anvil's host port once the RPC-down step reconnects it.
    r = subprocess.run(["docker", "run", "--rm", "--network", "p3e2e_default", "-v", f"{SCRIPTS}:/s:ro",
                        "python:3.11-alpine", "python", "/s/verify_proof.py", "--api", "http://api-gateway:8080",
                        order_id, "--rpc", "http://anvil:8545", "--anchor-address", ANCHOR_ADDR],
                       capture_output=True, text=True, env={**os.environ, "MSYS_NO_PATHCONV": "1"})
    return r.returncode, r.stdout + r.stderr


def anchor_round():  # ANCHOR_INTERVAL is 1h in this stack; every worker job runs once at start
    subprocess.run(["docker", "restart", "p3e2e-escrow-worker-1"], capture_output=True)


def batch_status(order_id):
    return psql(f"""SELECT string_agg(DISTINCT b.status, ',') FROM escrow.anchor_batches b
        JOIN escrow.anchor_leaves l ON l.batch_id = b.id JOIN escrow.order_events e ON e.id = l.event_id
        WHERE e.order_id = '{order_id}'""")


st, b, _ = req("GET", f"http://localhost:28080/api/v1/orders/{oid}/proof", None, {})
pj = json.loads(b).get("data", {}) if st == 200 else {}
check("GET /orders/:id/proof is public and carries hashes only (no buyer/seller/amount)",
      st == 200 and len(pj.get("events", [])) >= 3 and not any(k in b.decode() for k in (buyer, owner, str(PRICE_VND))), b[:300])
anchor_round()
check("worker batches event hashes into a Merkle root; blockchain-service anchors it on chain",
      until(lambda: batch_status(oid) == "ANCHORED", 60, 2) is True, batch_status(oid))
rc, out = verify(oid)
check("independent script: hash chain + Merkle path + anchor tx (data = root, from = anchor key) -> VERIFIED",
      rc == 0 and "VERIFIED" in out, out)

ev = psql(f"SELECT id FROM escrow.order_events WHERE order_id='{oid}' AND seq=2")
tamper = "ALTER TABLE escrow.order_events DISABLE TRIGGER order_events_append_only; UPDATE escrow.order_events SET actor = '{}' WHERE id = '" + ev + "'; ALTER TABLE escrow.order_events ENABLE TRIGGER order_events_append_only"
original_actor = psql(f"SELECT actor FROM escrow.order_events WHERE id='{ev}'")
psql(tamper.format("admin"))
rc, out = verify(oid)
check("event edited by hand in the DB -> proof verification FAILS", rc == 1 and "FAIL event 2" in out, out)
psql(tamper.format(original_actor))
check("restoring the original row verifies again", verify(oid)[0] == 0)

def reconnect_anvil():  # idempotent: "already exists in network" is fine
    subprocess.run(["docker", "network", "connect", "p3e2e_default", "anvil"], capture_output=True)


atexit.register(reconnect_anvil)  # also when a later step raises or the script is interrupted
subprocess.run(["docker", "network", "disconnect", "p3e2e_default", "anvil"], capture_output=True)
try:
    rpcdown = str(uuid.uuid4())
    st, b = escrow("POST", "/orders", {"asset_id": aid, "payment_method": "vietqr"}, rpcdown)
    no = b.get("data", {})
    st2, _ = webhook("E2E" + uuid.uuid4().hex[:8], PRICE_VND, no.get("order_code", ""))
    check("RPC down: orders are created and paid as usual (anchoring never blocks money)",
          st == 201 and st2 == 200 and order_status(rpcdown, no["order_id"]).get("status") == "CLAIM_WINDOW", b)
    anchor_round()
    check("RPC down: the new batch is marked FAILED (not lost)",
          until(lambda: batch_status(no["order_id"]) == "FAILED", 60, 2) is True, batch_status(no["order_id"]))
finally:
    reconnect_anvil()
time.sleep(16)  # ANCHOR_RETRY_AFTER = 15s
anchor_round()
check("RPC back: the failed batch is retried and anchored",
      until(lambda: batch_status(no["order_id"]) == "ANCHORED", 60, 2) is True, batch_status(no["order_id"]))
check("retried batch verifies end to end", verify(no["order_id"])[0] == 0, verify(no["order_id"])[1])
try:  # later scripts verify from the host (e2e_dispute, e2e_job): the RPC-down step must not break that
    st, b, _ = req("POST", "http://localhost:8545", {"jsonrpc": "2.0", "id": 1, "method": "eth_blockNumber", "params": []},
                   {"Content-Type": "application/json"})
    host_rpc = st == 200 and b"result" in b
except Exception as exc:  # noqa: BLE001 — any failure means the port is gone
    host_rpc, b = False, str(exc)
check("after the RPC-down step anvil still answers on host port 8545 (anvil on the bridge network, see README)", host_rpc, b)
check("attempts recorded on the retried batch", psql(f"""SELECT max(b.attempts) FROM escrow.anchor_batches b
    JOIN escrow.anchor_leaves l ON l.batch_id = b.id JOIN escrow.order_events e ON e.id = l.event_id
    WHERE e.order_id = '{no["order_id"]}'""") not in ("", "1"))

# ---------------- Phase 7: read APIs, research dataset, metrics ----------------
st, b = escrow("GET", f"/orders/{oid}/timeline", None, buyer)
tl = b.get("data", {})
kinds = {m["kind"]: m for m in tl.get("money", [])}
check("timeline: state changes (with anchor tx) + money movements for the buyer",
      st == 200 and [e["to_status"] for e in tl["events"]][:3] == ["AWAITING_PAYMENT", "CLAIM_WINDOW", "COMPLETED"]
      and all(e.get("anchor_tx", "").startswith("0x") for e in tl["events"][:3])
      and kinds.get("payment", {}).get("detail") == "matched" and kinds.get("payout_main", {}).get("status") == "PAID", tl)
check("timeline: stranger -> 404", escrow("GET", f"/orders/{oid}/timeline", None, str(uuid.uuid4()))[0] == 404)
st, b = escrow("GET", "/me/escrow-summary", None, owner)
sell = {x["currency"]: x for x in b.get("data", {}).get("as_seller", [])}
check("escrow-summary: seller sees completed sales, paid out and holdbacks per currency",
      st == 200 and sell.get("VND", {}).get("completed", 0) >= 1 and int(sell["VND"]["paid_out"]) >= 248400, b)
st, b = escrow("GET", "/me/orders?status=COMPLETED", None, buyer)
st2, b2 = escrow("GET", "/me/orders?status=PAID", None, buyer)
check("/me/orders?status= filters; unknown status -> 400",
      st == 200 and [i["order"]["order_id"] for i in b["data"]["items"]] == [oid] and st2 == 400, (b, b2))

ref = hashlib.sha256(oid.encode()).hexdigest()
check("research_dataset: the completed order with its experiment variables",
      psql(f"SELECT verification_level||'|'||claim_window_days||'|'||amount_bucket||'|'||completed_by||'|'||disputed "
           f"FROM escrow.research_dataset WHERE order_ref='{ref}'") == "none|7|vnd_100k_500k|buyer|false")
dump = psql("SELECT string_agg(row_to_json(r)::text, E'\n') FROM escrow.research_dataset r")
check("research_dataset holds no account, asset or order identifier (spec test 26)",
      dump != "" and not any(x in dump for x in (buyer, wbuyer, owner, aid, oid, woid, o["order_code"])))

st, body, _ = req("GET", "http://localhost:28086/metrics", None, {})
check("escrow-service /metrics: HTTP by route template + queue outcomes",
      st == 200 and b'route="/api/v1/orders/:id"' in body and b'escrow_queue_messages_total{routing_key="payment.chain_confirmed",result="ok"}' in body)
st, body, _ = req("GET", "http://localhost:29091/metrics", None, {})
gauges = dict(l.split(" ", 1) for l in body.decode().splitlines() if l.startswith("escrow_") and " " in l and "{" not in l)
check("escrow-worker /metrics: DB ops gauges (unmatched, anchor lag, money-out queues, outbox)",
      st == 200 and float(gauges.get("escrow_unmatched_payments", 0)) >= 1 and "escrow_anchor_lag_seconds" in gauges
      and "escrow_refunds_requested" in gauges and "escrow_outbox_backlog" in gauges, gauges)

# ---------------- SePay bank-transfer webhook (ADR-037) ----------------
sbuyer = str(uuid.uuid4())
st, b = escrow("POST", "/orders", {"asset_id": aid, "payment_method": "vietqr"}, sbuyer)
so = b.get("data", {})
soid = so["order_id"]
sid = uuid.uuid4().int % 10**12 + 10**9  # SePay transaction ids are integers
sat = time.strftime("%Y-%m-%d %H:%M:%S", time.gmtime(time.time() + 7 * 3600))
st, b = sepay_webhook(sid, PRICE_VND, so["order_code"], sign=False)
check("s1 SePay webhook without a signature -> 401", st == 401 and b["error"]["code"] == "BAD_SIGNATURE", (st, b))
st, b = sepay_webhook(sid + 1, PRICE_VND, so["order_code"], transfer_type="out")
check("s2 outgoing transfer -> 200 ignored, order still AWAITING_PAYMENT, nothing recorded", st == 200
      and b["data"]["ignored"] is True and order_status(sbuyer, soid)["status"] == "AWAITING_PAYMENT"
      and psql(f"SELECT count(*) FROM escrow.payments WHERE provider_txn_id='{sid + 1}'") == "0", (st, b))
st, b = sepay_webhook(sid, PRICE_VND, "CT tu NGUYEN VAN A " + so["order_code"], at=sat)
check("s3 incoming transfer with the order code -> matched, CLAIM_WINDOW, no payer account stored", st == 200
      and b["data"]["match_status"] == "matched" and order_status(sbuyer, soid)["status"] == "CLAIM_WINDOW"
      and psql(f"SELECT payer_account_enc IS NULL FROM escrow.payments WHERE provider_txn_id='{sid}'") == "t", (st, b))
st, b = sepay_webhook(sid, PRICE_VND, "CT tu NGUYEN VAN A " + so["order_code"], at=sat)  # SePay retry: same id, fresh signature
check("s4 SePay retry (same id, re-signed) -> duplicate, one payment row", st == 200 and b["data"]["duplicate"] is True
      and psql(f"SELECT count(*) FROM escrow.payments WHERE provider_txn_id='{sid}'") == "1", (st, b))
st, body = until(lambda: (lambda r: r if r[0] == 200 else None)(download(sbuyer)), 30) or (0, b"")
check("s5 SePay-funded order -> entitlement -> buyer downloads the original", st == 200 and body == original, (st, len(body)))

passed = sum(bool(ok) for _, ok in results)
print(f"\n{passed}/{len(results)} passed")
raise SystemExit(0 if passed == len(results) else 1)
