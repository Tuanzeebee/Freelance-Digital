"""Testnet top-up E2E (ADR-054) on the p3e2e stack with Anvil: one-time link ->
Sandbox Bank confirm -> faucet transaction -> notification. Needs postgres rabbitmq
redis + escrow-service, escrow-worker, blockchain-service, notification-service,
api-gateway. Run from this directory (see README.md)."""
from e2e_wallet_lib import *

SMALL, LARGE = 5 * 10 ** 16, 10 ** 17
ensure_contract()
start_miner()


def account():
    a, w = str(uuid.uuid4()), new_wallet()
    return a, w, set_sandbox(a, True)


def split(url):
    return url.split("#", 1)


def bank(action, tid, token):
    return req("POST", f"{GATEWAY}/sandbox/topups/{tid}/{action}", {"token": token})


def confirmed(a, w, pack="small"):
    clear_rate_limits()
    st, b = create_topup(a, w, pack)
    tid = b["data"]["topup"]["id"]
    st2, _ = bank("confirm", tid, split(b["data"]["url"])[1])
    return tid, st2, topup_done(a, w, tid)


# ---------------- who may top up ----------------
st, b = req("POST", f"{GATEWAY}/wallet/topups", {"chain_id": CHAIN_ID, "pack": "small"})
check("gateway: no session -> 401", st == 401, (st, b))
st, b = req("POST", f"{ESCROW}/wallet/topups", {"chain_id": CHAIN_ID, "pack": "small"},
            headers(str(uuid.uuid4()), roles="CLIENT", wallet=new_wallet()))
check("account without SANDBOX -> 403", st == 403 and code(b) == "SANDBOX_REQUIRED", (st, b))
st, b = req("GET", f"{ESCROW}/me/wallet/activity", None, headers(str(uuid.uuid4()), roles="CLIENT"))
check("activity without SANDBOX -> 403", st == 403 and code(b) == "SANDBOX_REQUIRED", (st, b))

a, w, ok = account()
check("account.sandbox_changed reached escrow-service", ok)
st, b = req("POST", f"{ESCROW}/wallet/topups", {"chain_id": CHAIN_ID, "pack": "huge"}, headers(a, wallet=w))
check("unknown pack -> 400", st == 400, (st, b))
st, b = req("POST", f"{ESCROW}/wallet/topups", {"chain_id": 43114, "pack": "small"}, headers(a, wallet=w))
check("mainnet chain id -> 400", st == 400, (st, b))

# ---------------- happy path ----------------
before = balance(w)
clear_rate_limits()
st, b = create_topup(a, w)
d = b.get("data", {})
t, url = d.get("topup", {}), d.get("url", "")
base, token = split(url) if "#" in url else (url, "")
tid = t.get("id")
check("create -> 201 with a link carrying the token in the fragment", st == 201 and base.endswith(f"/sandbox/topup/{tid}") and len(token) >= 20, b)
check("the QR is not a VietQR payload", url.startswith("http") and "vietqr" not in url.lower() and "000201" not in url)
check("the database keeps only a hash of the token",
      psql(f"SELECT encode(token_hash,'hex') FROM escrow.wallet_topups WHERE id='{tid}'") == hashlib.sha256(token.encode()).hexdigest())
st, b = bank("preview", tid, token)
check("preview shows the amount and a shortened address", st == 200 and b["data"]["amount_wei"] == str(SMALL)
      and "…" in b["data"]["address"] and w not in json.dumps(b), b)
st, b = bank("confirm", tid, "wrong-token")
check("wrong token -> 400 TOPUP_INVALID", st == 400 and code(b) == "TOPUP_INVALID", b)
st, b = bank("confirm", str(uuid.uuid4()), token)
check("unknown id -> the same 400", st == 400 and code(b) == "TOPUP_INVALID", b)
st, b = bank("confirm", tid, token)
check("confirm through the gateway, without a session -> 200", st == 200 and b["data"]["status"] == "CONFIRMED", b)
st, b = bank("confirm", tid, token)
check("confirming twice -> 400", st == 400 and code(b) == "TOPUP_INVALID", b)
done = topup_done(a, w, tid) or {}
check("faucet sent it -> SENT", done.get("status") == "SENT" and done.get("tx_hash", "").startswith("0x"), done)
check("the wallet received exactly the pack", balance(w) - before == SMALL, balance(w) - before)
r = rpc("eth_getTransactionReceipt", done.get("tx_hash"))
check("the transaction is on chain, from the faucet", r and r["status"] == "0x1" and r["from"].lower() == FAUCET.lower(), r)
check("the account is notified once", until(lambda: psql(
    f"SELECT count(*) FROM notification.notifications WHERE recipient_id='{a}' AND kind='wallet.topup.sent'") == "1", 30))
st, b = req("GET", f"{ESCROW}/wallet/topups/{tid}", None, headers(str(uuid.uuid4()), wallet=new_wallet()))
check("another account cannot read it -> 404", st == 404, (st, b))
st, b = req("GET", f"{ESCROW}/me/wallet/activity", None, headers(a, wallet=w))
items = b.get("data", {}).get("items", [])
check("it appears in the wallet activity", st == 200 and items and items[0]["kind"] == "topup" and items[0]["tx_hash"] == done.get("tx_hash"), b)

# ---------------- limits ----------------
a2, w2, _ = account()
codes = [create_topup(a2, w2)[0] for _ in range(4)]
check("three top-ups a day, the fourth -> 429", codes == [201, 201, 201, 429], codes)
st, b = create_topup(a2, w2)
check("the limit answers TOPUP_QUOTA", code(b) == "TOPUP_QUOTA", b)

a3, w3, _ = account()
clear_rate_limits()
st, b = create_topup(a3, w3)
tid3, token3 = b["data"]["topup"]["id"], split(b["data"]["url"])[1]
psql(f"UPDATE escrow.wallet_topups SET expires_at = now() - interval '1 second' WHERE id='{tid3}'")
st, b = bank("confirm", tid3, token3)
check("expired link -> 400", st == 400 and code(b) == "TOPUP_INVALID", b)

a4, w4, _ = account()
clear_rate_limits()
st, b = create_topup(a4, w4)
tid4, token4 = b["data"]["topup"]["id"], split(b["data"]["url"])[1]
check("revoking the role is applied", set_sandbox(a4, False))
st, b = bank("confirm", tid4, token4)
check("link of a revoked account -> 400, nothing sent", st == 400 and code(b) == "TOPUP_INVALID" and balance(w4) == 0, b)

# ---------------- faucet rules ----------------
a5, w5, _ = account()
set_balance(w5, ONE)
_, st, d5 = confirmed(a5, w5)
check("recipient above the cap -> FAILED BALANCE_ENOUGH, nothing sent", st == 200 and (d5 or {}).get("status") == "FAILED"
      and d5.get("reason") == "BALANCE_ENOUGH" and balance(w5) == ONE, d5)
check("the failure is notified", until(lambda: psql(
    f"SELECT count(*) FROM notification.notifications WHERE recipient_id='{a5}' AND kind='wallet.topup.failed'") == "1", 30))

a6, w6, _ = account()
set_balance(FAUCET, ONE // 10)
_, st, d6 = confirmed(a6, w6, "large")
set_balance(FAUCET, 100 * ONE)
check("faucet below its floor -> FAILED FAUCET_LOW", (d6 or {}).get("status") == "FAILED" and d6.get("reason") == "FAUCET_LOW" and balance(w6) == 0, d6)
st, b = create_topup(a6, w6)
check("a failed top-up does not use the daily quota", st == 201, (st, b))

_, st, d7 = confirmed(a6, w6, "large")
check("the large pack sends 0.1", (d7 or {}).get("status") == "SENT" and balance(w6) == LARGE, d7)

# ---------------- public route limit ----------------
clear_rate_limits()
codes = [bank("preview", str(uuid.uuid4()), "x")[0] for _ in range(14)]
check("public route is rate limited -> 429", 429 in codes and codes[0] == 400, codes)
clear_rate_limits()
finish()
