"""Shared by e2e_wallet_escrow.py and e2e_wallet_topup.py (ADR-054): HTTP helpers,
Anvil JSON-RPC, and the ProvaEscrow deployment. Stdlib only. Every key and address
here is a public test value on a local chain. Run from this directory."""
import base64
import hashlib
import hmac
import json
import os
import re
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.request
import uuid

ASSET = "http://localhost:28082/api/v1"
ESCROW = "http://localhost:28086/api/v1"
GATEWAY = "http://localhost:28080/api/v1"
MAILHOG = "http://localhost:28025"
RPC = "http://localhost:8545"
RABBIT = "http://localhost:25673"
SECRET = b"dev-internal-secret"
CHAIN_ID = 43113

# Same values as compose.e2e.yml; addresses of the keys 0x…e2e51, e2e52, e2e53.
QUOTE_SIGNER = "0x15Af3662BD58529A6997c87f18249591fb2955B5"
RELAYER = "0xF0a8Ea5945a3959d855cf14096142A7d6aA60beB"
FAUCET = "0x9d8B5ecC80dB030bbffF97341a86B2d0A90a7180"
DEPLOYER = "0x00000000000000000000000000000000000E2E54"
FEE_RECIPIENT = "0x00000000000000000000000000000000000E2E55"
CONTRACT = "0xffca8c48160725Bb49418711F4FCbCff183013D2"  # first contract of DEPLOYER
DEPOSIT_SELECTOR = "728b8e04"  # deposit(bytes32,address,uint256,uint256,bytes)
ONE = 10 ** 18
results = []


def check(name, ok, info=""):
    results.append((name, bool(ok)))
    print(("PASS " if ok else "FAIL ") + name + ("" if ok else f"  -> {info}"), flush=True)


def finish():
    failed = [n for n, ok in results if not ok]
    print(f"\n{len(results) - len(failed)}/{len(results)} passed")
    sys.exit(1 if failed else 0)


def headers(account, roles="CLIENT,SANDBOX", wallet=""):
    ts = str(int(time.time()))
    mac = hmac.new(SECRET, f"{account}\n\n{roles}\n{wallet}\n{ts}".encode(), hashlib.sha256).digest()
    return {"X-User-ID": account, "X-User-Roles": roles, "X-User-Wallet": wallet, "X-Internal-Timestamp": ts,
            "X-Internal-Signature": base64.urlsafe_b64encode(mac).rstrip(b"=").decode(), "Content-Type": "application/json"}


def req(method, url, body=None, hdrs=None):
    data = json.dumps(body).encode() if body is not None else None
    r = urllib.request.Request(url, data=data, method=method, headers=hdrs or {"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(r, timeout=30) as resp:
            out = resp.status, resp.read()
    except urllib.error.HTTPError as e:
        out = e.code, e.read()
    try:
        return out[0], json.loads(out[1])
    except ValueError:
        return out[0], {}


def code(b):
    return ((b or {}).get("error") or {}).get("code")


def psql(sql):
    return subprocess.run(["docker", "exec", "p3e2e-postgres-1", "psql", "-U", "freelance", "-d", "freelance", "-tAc", sql],
                          capture_output=True, text=True).stdout.strip()


def until(fn, timeout=60, step=1):
    end = time.time() + timeout
    while time.time() < end:
        v = fn()
        if v:
            return v
        time.sleep(step)
    return fn()


def clear_rate_limits():
    subprocess.run(["docker", "exec", "p3e2e-redis-1", "redis-cli", "-n", "2", "EVAL",
                    "for _,k in ipairs(redis.call('keys','escrow:rl:*')) do redis.call('del',k) end", "0"], capture_output=True)


# ---------------- chain ----------------
def rpc(method, *params):
    body = json.dumps({"jsonrpc": "2.0", "id": 1, "method": method, "params": list(params)}).encode()
    r = urllib.request.Request(RPC, data=body, headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(r, timeout=30) as resp:
        out = json.loads(resp.read())
    if "error" in out:
        raise RuntimeError(out["error"].get("message", str(out["error"])))
    return out["result"]


def balance(addr):
    return int(rpc("eth_getBalance", addr, "latest"), 16)


def set_balance(addr, wei):
    rpc("anvil_setBalance", addr, hex(wei))


def send_as(sender, to, data="0x", value=0):
    """Sends from any address (Anvil impersonation) and returns the mined receipt."""
    rpc("anvil_impersonateAccount", sender)
    tx = {"from": sender, "data": data, "value": hex(value)}
    if to:
        tx["to"] = to
    h = rpc("eth_sendTransaction", tx)
    return until(lambda: rpc("eth_getTransactionReceipt", h), 20, 0.2)


def new_wallet():
    return "0x" + uuid.uuid4().hex + uuid.uuid4().hex[:8]


def word(v):
    return (v[2:] if isinstance(v, str) else format(v, "x")).lower().rjust(64, "0")


def start_miner():
    """The services wait for 3 confirmations; Anvil only mines on a transaction."""
    def loop():
        while True:
            try:
                rpc("evm_mine")
            except Exception:  # a restart of Anvil must not end the run
                pass
            time.sleep(1)
    threading.Thread(target=loop, daemon=True).start()


def ensure_contract():
    for a in (RELAYER, FAUCET, DEPLOYER):
        set_balance(a, 100 * ONE)
    if rpc("eth_getCode", CONTRACT, "latest") != "0x":
        return
    path = os.path.join("..", "..", "..", "blockchain-service", "internal", "contract", "testdata", "ProvaEscrow.bin")
    code_hex = re.sub(r"\s", "", open(path).read()).removeprefix("0x")
    args = word(DEPLOYER) + word(QUOTE_SIGNER) + word(RELAYER) + word(FEE_RECIPIENT) + word(30 * 86400)
    send_as(DEPLOYER, None, "0x" + code_hex + args)
    if rpc("eth_getCode", CONTRACT, "latest") == "0x":
        sys.exit("ProvaEscrow was not deployed at the address in compose.e2e.yml")


def deposit_data(p):
    sig = p["signature"][2:]
    head = word(p["order_ref"]) + word(p["seller"]) + word(int(p["amount_wei"])) + word(int(p["deadline"])) + word(5 * 32)
    padded = sig + "0" * ((64 - len(sig) % 64) % 64)
    return "0x" + DEPOSIT_SELECTOR + head + word(len(sig) // 2) + padded


# ---------------- platform events and fixtures ----------------
def publish(key, payload):
    body = {"properties": {"content_type": "application/json", "message_id": str(uuid.uuid4())}, "routing_key": key,
            "payload": json.dumps(payload), "payload_encoding": "string"}
    r = urllib.request.Request(f"{RABBIT}/api/exchanges/%2f/fdasmart.events/publish", data=json.dumps(body).encode(), headers={
        "Content-Type": "application/json", "Authorization": "Basic " + base64.b64encode(b"guest:guest").decode()})
    with urllib.request.urlopen(r, timeout=10) as resp:
        return json.loads(resp.read())["routed"]


def set_sandbox(account, on):
    """The event user-service publishes; the admin path itself is covered by e2e_wallet_escrow.py."""
    publish("account.sandbox_changed", {"event_id": str(uuid.uuid4()), "account_id": account, "sandbox": on,
                                        "at": time.strftime("%Y-%m-%dT%H:%M:%S", time.gmtime()) + f".{int(time.time() * 1000) % 1000:03d}Z"})
    want = "t" if on else "f"
    return until(lambda: psql(f"SELECT sandbox FROM escrow.sandbox_accounts WHERE account_id='{account}'") == want, 20, 0.3)


def seed_listing(seller, title, wei):
    aid = str(uuid.uuid4())
    psql(f"""INSERT INTO assets (id, owner_id, content_hash, title, status, version, size_bytes, file_count,
      seller_wallet, category, asset_type, tags, license, price_vnd, price_avax_wei, sale_status, listed_at,
      registered_at, onchain_asset_id) VALUES ('{aid}', '{seller}', encode(sha256('{aid}'::bytea), 'hex'), '{title}',
      'REGISTERED', 1, 1000, 3, '0x{"ab" * 20}', 'ui-kit', 'template_web', ARRAY['demo'], 'personal', 150000,
      {wei}, 'LISTED', NOW(), NOW(), '0x' || encode(sha256('oc{aid}'::bytea), 'hex'));
      INSERT INTO escrow.offers (asset_id, seller_id, asset_version, title, price_vnd, price_avax_wei, listed, occurred_at)
      VALUES ('{aid}', '{seller}', 1, '{title}', 150000, {wei}, true, NOW());""")
    return aid


def topup_done(account, wallet, tid):
    def done():
        st, b = req("GET", f"{ESCROW}/wallet/topups/{tid}", None, headers(account, wallet=wallet))
        s = b.get("data", {})
        return s if s.get("status") in ("SENT", "FAILED", "EXPIRED") else None
    return until(done, 60)


def create_topup(account, wallet, pack="small"):
    return req("POST", f"{ESCROW}/wallet/topups", {"chain_id": CHAIN_ID, "pack": pack}, headers(account, wallet=wallet))
