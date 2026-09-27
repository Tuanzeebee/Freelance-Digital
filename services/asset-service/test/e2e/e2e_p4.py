"""Phase 4 E2E: non-custodial registration on Anvil (chain 43113) through the
real asset-service / asset-worker / blockchain-service. Run from this directory (see README.md)."""
import json, subprocess, time, uuid

exec(open("e2e_p3.py").read().split("# Tap asset.uploaded")[0])

REGISTRY = "0x5fbdb2315678afecb367f032d93f642f64180aa3"
# Public Anvil dev accounts (well-known test keys, no value anywhere).
SELLER = ("0x70997970C51812dc3A010C7d01b50e0d17dc79C8", "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d")
OTHER = ("0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC", "0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a")
SIG = "register(bytes32,address,bytes32,bytes32,string,bytes32,uint256,uint256,bytes)"


def cast(*args):
    r = subprocess.run(["docker", "run", "--rm", "--network", "p3e2e_default", "--entrypoint", "cast",
                        "ghcr.io/foundry-rs/foundry:latest", *args], capture_output=True, text=True,
                       env={**__import__("os").environ, "MSYS_NO_PATHCONV": "1"})
    return r.stdout.strip(), r.stderr.strip()


def send_register(key, a, owner=None, gas=True):
    """What the seller's wallet does with register-params (MetaMask/wagmi)."""
    args = [a["assetId"], owner or a["owner"], a["contentHash"], a["fingerprintRoot"], a["cid"],
            a["salt"], a["nonce"], a["deadline"], a["attestation"]]
    extra = ["--gas-limit", "500000"] if gas else []
    out, err = cast("send", "--json", "--rpc-url", "http://anvil:8545", "--private-key", key, *extra, REGISTRY, SIG, *args)
    r = json.loads(out)
    return r["transactionHash"], r["status"]


def hdr(owner, wallet):
    return headers(owner, wallet=wallet)


def passed_asset(owner, wallet, content):
    body = {"title": "Registry kit " + content[:6], "category": "landing-page", "asset_type": "template_web",
            "file_name": "kit.zip", "file_size": 0}
    data = make_zip({"README.md": "# " + content, "main.go": "package main // " + content})
    body["file_size"] = len(data)
    st, b, _ = req("POST", API, body, hdr(owner, wallet))
    assert st == 201, b
    d = json.loads(b)["data"]
    aid, plan = d["asset"]["id"], d["upload"]
    st, _, h = req("PUT", plan["parts"][0]["url"], data, {}, raw=True)
    st, b, _ = req("POST", f"{API}/{aid}/upload-complete", {"parts": [{"n": 1, "etag": h["ETag"].strip('"')}]}, hdr(owner, wallet))
    assert st == 202, b
    a = wait(owner, aid, {"DETECTING"})
    assert a and a["status"] == "DETECTING", a
    mq("POST", "/exchanges/%2F/asset.events/publish", {"properties": {}, "routing_key": "detection.completed",
       "payload": json.dumps({"asset_id": aid, "verdict": "PASS"}), "payload_encoding": "string"})
    assert wait(owner, aid, {"PASSED"})["status"] == "PASSED"
    return aid


def params(owner, wallet, aid, timeout=20):
    end = time.time() + timeout
    first = None
    while time.time() < end:
        st, b, _ = req("GET", f"{API}/{aid}/register-params", None, hdr(owner, wallet))
        first = first or st
        if st == 200:
            return json.loads(b)["data"], first
        time.sleep(1)
    return None, first


def submit(owner, wallet, aid, tx):
    return req("POST", f"{API}/{aid}/register-tx", {"tx_hash": tx}, hdr(owner, wallet))


def status_of(owner, wallet, aid, want, timeout=30):
    end = time.time() + timeout
    while time.time() < end:
        st, b, _ = req("GET", f"{API}/{aid}", None, hdr(owner, wallet))
        a = json.loads(b)["data"]
        if a["status"] in want:
            return a
        time.sleep(1)
    return a


owner = str(uuid.uuid4())
aid = passed_asset(owner, SELLER[0], "happy-" + owner)

# --- register-params: attestation requested on PASS, signed by blockchain-service
p, first = params(owner, SELLER[0], aid)
check("register-params 200 with attestation", p is not None, first)
check("params bind owner = seller wallet, chain 43113, our contract",
      p and p["args"]["owner"].lower() == SELLER[0].lower() and p["chain_id"] == 43113
      and p["contract"].lower() == REGISTRY and p["expected_signer"].lower() == SELLER[0].lower(), p)
st, b, _ = req("GET", f"{API}/{aid}/register-params", None, hdr(str(uuid.uuid4()), SELLER[0]))
check("register-params other owner -> 404", st == 404, st)

# --- stolen attestation: OTHER wallet claims ownership with seller's attestation -> reverts on-chain
tx_stolen, s = send_register(OTHER[1], p["args"], owner=OTHER[0])
check("contract rejects attestation replayed for another owner", s == "0x0", s)

# --- revert path: seller reports a reverted tx -> back to PASSED, then succeeds
st, b, _ = submit(owner, SELLER[0], aid, tx_stolen)
check("register-tx (reverted tx) -> 202 REGISTERING", st == 202 and json.loads(b)["data"]["status"] == "REGISTERING", b)
st, b, _ = submit(owner, SELLER[0], aid, tx_stolen)
check("same hash twice -> 202 idempotent", st == 202, st)
st, b, _ = submit(owner, SELLER[0], aid, "0x" + "ab" * 32)
check("different hash while REGISTERING -> 409", st == 409, b)
a = status_of(owner, SELLER[0], aid, {"PASSED", "REGISTERED"})
check("reverted tx -> back to PASSED with reason", a["status"] == "PASSED" and "TX_REVERTED" in a.get("status_reason", ""), a)

# --- happy path: seller sends register() from own wallet
p, _ = params(owner, SELLER[0], aid)
tx, s = send_register(SELLER[1], p["args"])
check("seller register() mined", s == "0x1", s)
st, b, _ = submit(owner, SELLER[0], aid, tx.upper().replace("0X", "0x"))
check("register-tx -> 202", st == 202, b)
a = status_of(owner, SELLER[0], aid, {"REGISTERED", "PASSED"})
check("verified receipt -> REGISTERED", a["status"] == "REGISTERED" and a["tx_hash"] == tx.lower()
      and a["onchain_asset_id"] == p["args"]["assetId"].lower() and a.get("registered_at"), a)
out, _ = cast("call", "--rpc-url", "http://anvil:8545", REGISTRY, "verifyOwnership(bytes32,bytes32)(address,uint64)",
              p["args"]["assetId"], p["args"]["contentHash"])
check("on-chain owner is the seller wallet (not the platform)", out.splitlines()[0].lower() == SELLER[0].lower(), out)
st, b, _ = req("GET", f"{API}/{aid}/register-params", None, hdr(owner, SELLER[0]))
check("register-params after REGISTERED -> 409", st == 409, st)
st, _, _ = req("DELETE", f"{API}/{aid}", None, hdr(owner, SELLER[0]))
check("delete REGISTERED -> 409", st == 409, st)

# --- tx of another asset: asset 2 reports asset 1's tx -> NOT_THIS_ASSET, stays unregistered
aid2 = passed_asset(owner, SELLER[0], "second-" + owner)
submit(owner, SELLER[0], aid2, tx)
a = status_of(owner, SELLER[0], aid2, {"PASSED", "REGISTERED"})
check("tx of another asset -> PASSED NOT_THIS_ASSET", a["status"] == "PASSED" and "NOT_THIS_ASSET" in a.get("status_reason", ""), a)

# --- relayer: OTHER pays gas for seller's attestation -> still seller's asset
p2, _ = params(owner, SELLER[0], aid2)
tx2, s = send_register(OTHER[1], p2["args"])
submit(owner, SELLER[0], aid2, tx2)
a = status_of(owner, SELLER[0], aid2, {"REGISTERED", "PASSED"})
check("relayed tx (other wallet paid gas) -> REGISTERED for seller", s == "0x1" and a["status"] == "REGISTERED", a)

failed = [n for n, ok in results if not ok]
print(f"\n{len(results) - len(failed)}/{len(results)} passed")
