"""ProvaEscrow rail E2E (ADR-054) on the p3e2e stack with Anvil: an admin grants
SANDBOX, the buyer tops up, deposits into the contract and the order is funded from
contract state alone; confirming releases to the seller, a dispute refunds the buyer.
Needs the services of e2e_wallet_topup.py + user-service, mailhog, asset-service,
asset-worker. Run from this directory (see README.md)."""
from e2e_wallet_lib import *

PRICE = 10 ** 16  # 0.01 test AVAX
PW = "E2e-Wallet-Pass-1!"
MAIN_PAYOUT = "main"
RUN = uuid.uuid4().hex[:8]
ensure_contract()
start_miner()


def otp_for(email):
    for _ in range(30):
        try:
            with urllib.request.urlopen(f"{MAILHOG}/api/v2/search?kind=to&query={email}") as r:
                items = json.loads(r.read()).get("items", [])
        except OSError:
            items = []
        m = items and re.search(r":\s*(\d{6})\b", items[0]["Content"]["Body"])
        if m:
            return m.group(1)
        time.sleep(1)


def login(email):
    return req("POST", f"{GATEWAY}/auth/login", {"email": email, "password": PW})[1].get("data", {}).get("access_token", "")


def new_account(label):
    email = f"wallet-{label}-{RUN}@example.com"
    req("POST", f"{GATEWAY}/auth/register", {"email": email, "password": PW, "display_name": f"E2E {label}"})
    req("POST", f"{GATEWAY}/auth/verify-email", {"email": email, "otp": otp_for(email)})
    tok = login(email)
    if not tok:
        sys.exit(f"cannot set up account {label}")
    sub = json.loads(base64.urlsafe_b64decode(tok.split(".")[1] + "=="))["sub"]
    return sub, email


def api(method, path, body, account, wallet="", roles="CLIENT,SANDBOX"):
    return req(method, ESCROW + path, body, headers(account, roles=roles, wallet=wallet))


def order_of(account, wallet, oid):
    return api("GET", f"/orders/{oid}", None, account, wallet)[1].get("data", {})


def signed_order(account, wallet, oid):
    def ready():
        p = order_of(account, wallet, oid).get("payment", {})
        return p if p.get("signature") else None
    return until(ready, 30)


def status_is(account, wallet, oid, want):
    return until(lambda: order_of(account, wallet, oid).get("status") == want, 60)


def reverted(sender, to, data, value):
    try:
        return send_as(sender, to, data, value)["status"] == "0x0"
    except RuntimeError:  # refused while estimating gas
        return True


def dispatch(oid, kind):
    return psql(f"SELECT status FROM escrow.chain_dispatches WHERE order_id='{oid}' AND kind='{kind}' ORDER BY created_at LIMIT 1")


subprocess.run(["docker", "exec", "p3e2e-redis-1", "redis-cli", "-n", "0", "EVAL",
                "for _,k in ipairs(redis.call('keys','auth:rl:*')) do redis.call('del',k) end", "0"], capture_output=True)
clear_rate_limits()

# ---------------- the admin grants SANDBOX through user-service ----------------
buyer, _ = new_account("buyer")
seller, _ = new_account("seller")
admin, admin_email = new_account("admin")
psql(f"INSERT INTO account_roles(account_id, role_id) SELECT '{admin}', id FROM roles WHERE code='SUPER_ADMIN' ON CONFLICT DO NOTHING")
admin_token = login(admin_email)
auth = {"Authorization": f"Bearer {admin_token}", "Content-Type": "application/json", "X-Client-Type": "web"}
for who in (buyer, seller):
    st, b = req("POST", f"{GATEWAY}/admin/rbac/accounts/{who}/roles/SANDBOX", {}, auth)
    check("admin grants SANDBOX", st in (200, 201, 204), (st, b))
check("the grant reaches escrow-service", until(lambda: psql(
    f"SELECT count(*) FROM escrow.sandbox_accounts WHERE account_id IN ('{buyer}','{seller}') AND sandbox") == "2", 30))
check("the grant reaches asset-service", until(lambda: psql(
    f"SELECT count(*) FROM sandbox_accounts WHERE account_id IN ('{buyer}','{seller}') AND sandbox") == "2", 30))

buyer_w, seller_w = new_wallet(), new_wallet()
aid = seed_listing(seller, f"Demo kit {RUN}", PRICE)

# ---------------- gating ----------------
st, b = api("GET", f"/orders/payment-methods?asset_id={aid}", None, buyer, buyer_w)
check("sandbox buyer: a demo listing offers only the contract rail", st == 200 and b["data"]["methods"] == ["evm_escrow"], b)
stranger = str(uuid.uuid4())
st, b = api("GET", f"/orders/payment-methods?asset_id={aid}", None, stranger, roles="CLIENT")
check("regular account: a demo listing offers nothing", st == 200 and b["data"]["methods"] == [], b)
st, b = api("POST", "/orders", {"asset_id": aid, "payment_method": "vietqr"}, stranger, roles="CLIENT")
check("real money cannot buy a demo listing", code(b) == "RAIL_UNAVAILABLE", (st, b))
st, b = api("POST", "/orders", {"asset_id": aid, "payment_method": "evm_escrow"}, stranger, new_wallet(), roles="CLIENT")
check("non-sandbox buyer on the contract rail -> 403", st == 403 and code(b) == "SANDBOX_REQUIRED", (st, b))
st, b = req("GET", f"{ASSET}/assets?limit=100")
check("public listing hides the demo asset", st == 200 and aid not in json.dumps(b), st)
st, b = req("GET", f"{ASSET}/assets/sandbox", None, headers(buyer))
check("sandbox catalogue shows it", st == 200 and aid in json.dumps(b), (st, b))
st, b = req("GET", f"{ASSET}/assets/sandbox", None, headers(stranger, roles="CLIENT"))
check("catalogue is closed to regular accounts -> 403", st == 403, (st, b))
st, b = api("POST", "/orders", {"asset_id": aid, "payment_method": "evm_escrow"}, buyer, buyer_w)
check("seller without a payout wallet -> 409", st == 409 and code(b) == "SELLER_WALLET_MISSING", (st, b))

st, b = api("POST", "/me/payout-accounts", {"kind": "EVM", "wallet_address": new_wallet()}, seller, seller_w)
check("payout to a wallet the session did not prove needs step-up", st == 403, (st, b))
st, b = api("POST", "/me/payout-accounts", {"kind": "EVM", "wallet_address": seller_w}, seller, seller_w)
check("seller receives on the wallet of the session", st == 201, (st, b))

# ---------------- top up, order, deposit ----------------
st, b = create_topup(buyer, buyer_w, "large")
tid = b["data"]["topup"]["id"]
st, _ = req("POST", f"{GATEWAY}/sandbox/topups/{tid}/confirm", {"token": b["data"]["url"].split("#")[1]})
check("buyer tops up 0.1 through the faucet", st == 200 and (topup_done(buyer, buyer_w, tid) or {}).get("status") == "SENT"
      and balance(buyer_w) == 10 ** 17, balance(buyer_w))

st, b = api("POST", "/orders", {"asset_id": aid, "payment_method": "evm_escrow"}, buyer, buyer_w)
o = b.get("data", {})
oid = o.get("order_id")
check("contract order created", st == 201 and o["status"] == "AWAITING_PAYMENT" and o["payment"]["signature"] == "", b)
p = signed_order(buyer, buyer_w, oid) or {}
check("blockchain-service signed the quote", p.get("signature", "").startswith("0x") and len(p["signature"]) == 132, p)
check("the quote binds buyer, seller, price and contract", p.get("buyer") == buyer_w and p.get("seller") == seller_w
      and p.get("amount_wei") == str(PRICE) and p.get("contract", "").lower() == CONTRACT.lower(), p)

check("depositing a different amount reverts", reverted(buyer_w, CONTRACT, deposit_data(p), PRICE - 1))
stranger_w = new_wallet()
set_balance(stranger_w, ONE)
check("another wallet cannot use the buyer's quote", reverted(stranger_w, CONTRACT, deposit_data(p), PRICE))

in_contract = balance(CONTRACT)
r = send_as(buyer_w, CONTRACT, deposit_data(p), PRICE)
check("buyer deposits into ProvaEscrow", r and r["status"] == "0x1", r)
check("the contract holds the payment", balance(CONTRACT) - in_contract == PRICE)
# No chain-submission: the same as a browser closed right after signing.
check("order funded from contract state alone", status_is(buyer, buyer_w, oid, "CLAIM_WINDOW"), order_of(buyer, buyer_w, oid))
check("payment recorded with the contract provider", psql(
    f"SELECT provider || '|' || amount FROM escrow.payments WHERE order_id='{oid}'") == f"evm_escrow|{PRICE}")
check("asset-service granted the entitlement", until(lambda: psql(
    f"SELECT count(*) FROM entitlements WHERE order_id='{oid}'") == "1", 30))
st, b = api("POST", "/admin/payouts/none/mark-paid", {}, admin, roles="ADMIN")
check("(route guard sanity) malformed admin payout id is refused", st in (400, 404), (st, b))

# ---------------- release ----------------
seller_before, fee_before = balance(seller_w), balance(FEE_RECIPIENT)
st, b = api("POST", f"/orders/{oid}/confirm", {}, buyer, buyer_w)
check("buyer confirms -> COMPLETED", st == 200 and b["data"]["status"] == "COMPLETED", b)
check("the release is executed on chain", until(lambda: dispatch(oid, "release") == "SUCCEEDED", 90), dispatch(oid, "release"))
net, fee, held = [int(v) for v in (psql(
    f"SELECT seller_net || '|' || platform_fee || '|' || holdback_amount FROM escrow.orders WHERE id='{oid}'") or "0|0|0").split("|")]
check("seller share + fee = price", net + fee == PRICE, (net, fee))
check("the seller wallet received its share minus the holdback", balance(seller_w) - seller_before == net - held, (balance(seller_w) - seller_before, net, held))
check("the fee went to the configured recipient", balance(FEE_RECIPIENT) - fee_before == fee, (balance(FEE_RECIPIENT) - fee_before, fee))
check("the contract keeps exactly the holdback", balance(CONTRACT) - in_contract == held, balance(CONTRACT) - in_contract)
check("the payout is marked paid", until(lambda: psql(
    f"SELECT status FROM escrow.payouts WHERE order_id='{oid}' AND kind='{MAIN_PAYOUT}'") == "PAID", 30))
psql(f"UPDATE escrow.holdbacks SET release_at = now() - interval '1 minute' WHERE order_id='{oid}'")
subprocess.run(["docker", "restart", "p3e2e-escrow-worker-1"], capture_output=True)  # every worker job runs once at start
check("the holdback is released on chain", until(lambda: psql(
    f"SELECT count(*) FROM escrow.chain_dispatches WHERE order_id='{oid}' AND kind='release' AND status='SUCCEEDED'") == "2", 120))
check("the seller now has its whole share", balance(seller_w) - seller_before == net, (balance(seller_w) - seller_before, net))
check("the contract no longer holds this payment", balance(CONTRACT) == in_contract, balance(CONTRACT))
st, b = api("GET", "/me/wallet/activity", None, buyer, buyer_w)
kinds = [i["kind"] for i in b.get("data", {}).get("items", [])]
check("buyer activity: top-up, payment, release", st == 200 and {"topup", "payment", "release"} <= set(kinds), b)
st, b = api("GET", "/me/wallet/activity", None, seller, seller_w)
check("seller activity shows both releases", st == 200 and [i["kind"] for i in b["data"]["items"]] == ["release", "release"], b)

# ---------------- dispute -> refund ----------------
buyer2, buyer2_w = str(uuid.uuid4()), new_wallet()
check("second buyer joins the sandbox", set_sandbox(buyer2, True))
set_balance(buyer2_w, ONE // 10)
st, b = api("POST", "/orders", {"asset_id": aid, "payment_method": "evm_escrow"}, buyer2, buyer2_w)
oid2 = b.get("data", {}).get("order_id")
p2 = signed_order(buyer2, buyer2_w, oid2) or {}
r = send_as(buyer2_w, CONTRACT, deposit_data(p2), PRICE)
check("second order funded", r and r["status"] == "0x1" and status_is(buyer2, buyer2_w, oid2, "CLAIM_WINDOW"))
st, b = api("POST", f"/orders/{oid2}/dispute", {"reason": "The bundle does not match its description.", "category": "not_as_described"}, buyer2, buyer2_w)
check("buyer opens a dispute", st == 200 and b["data"]["status"] == "DISPUTED", b)
after_pay = balance(buyer2_w)
st, b = api("POST", f"/admin/orders/{oid2}/resolve", {"outcome": "favor_buyer"}, admin, roles="ADMIN")
check("admin decides for the buyer", st == 200, (st, b))
check("the refund is executed on chain", until(lambda: dispatch(oid2, "refund") == "SUCCEEDED", 90), dispatch(oid2, "refund"))
check("the buyer wallet got the whole payment back", balance(buyer2_w) - after_pay == PRICE, balance(buyer2_w) - after_pay)
check("the order ends REFUNDED", status_is(buyer2, buyer2_w, oid2, "REFUNDED"), order_of(buyer2, buyer2_w, oid2))
check("the contract no longer holds the refunded payment", balance(CONTRACT) == in_contract, balance(CONTRACT))
check("the entitlement was revoked", until(lambda: psql(
    f"SELECT count(*) FROM entitlements WHERE order_id='{oid2}' AND revoked_at IS NOT NULL") == "1", 30))
finish()
