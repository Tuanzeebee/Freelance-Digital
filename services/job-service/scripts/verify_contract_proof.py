#!/usr/bin/env python3
"""Independently verify a contract's history against the chain
(spec 2026-10-21-dot2 D13). Copied from dispute-service/scripts/verify_proof.py;
only the canonical event and the endpoint differ.

Uses only the Python standard library and trusts nothing from the platform
except the data it checks:

  1. hash chain   event_hash = sha256(prev_event_hash || canonical_json(event))
  2. Merkle path  leaf = sha256(0x00 || event_hash), node = sha256(0x01 || l || r)
  3. chain        the anchor tx (via your own RPC) is mined, succeeded, carries
                  exactly the Merkle root as its data, and was sent by the
                  platform's published anchor address.

  python verify_contract_proof.py --api http://localhost:8080 <contract-id> --anchor-address 0x...
  python verify_contract_proof.py --file proof.json --rpc https://api.avax-test.network/ext/bc/C/rpc

Exit 0: every event verified and anchored. 1: something does not match
(edited history, wrong root, bad tx). 2: intact so far, but some events are
not anchored on chain yet (try again after the next anchoring round).
"""
import argparse
import hashlib
import json
import sys
import urllib.request

FUJI_RPC = "https://api.avax-test.network/ext/bc/C/rpc"


def sha256(b):
    return hashlib.sha256(b).digest()


def go_json(obj):
    # Byte-for-byte what Go's encoding/json emits: compact, UTF-8 kept as is,
    # and <, >, &, U+2028, U+2029 escaped (Go's HTML-safe default).
    s = json.dumps(obj, separators=(",", ":"), ensure_ascii=False)
    for ch, esc in (("<", "\\u003c"), (">", "\\u003e"), ("&", "\\u0026"), (" ", "\\u2028"), (" ", "\\u2029")):
        s = s.replace(ch, esc)
    return s.encode()


def canonical(subject_type, subject_id, ev):
    # Same field order as the Go canonicalChainEvent (internal/usecase/chain.go).
    return go_json({
        "subject_type": subject_type,
        "subject_id": subject_id,
        "seq": ev["seq"],
        "kind": ev["kind"],
        "payload_hash": ev["payload_hash"],
        "created_at": ev["created_at"],
    })


def merkle_root(event_hash, proof):
    h = sha256(b"\x00" + event_hash)
    for step in proof:
        sib = bytes.fromhex(step["hash"])
        h = sha256(b"\x01" + sib + h) if step["side"] == "left" else sha256(b"\x01" + h + sib)
    return h


def get_json(url, body=None):
    req = urllib.request.Request(url, data=body, headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=20) as r:
        return json.load(r)


def rpc(url, method, *params):
    res = get_json(url, json.dumps({"jsonrpc": "2.0", "id": 1, "method": method, "params": list(params)}).encode())
    if res.get("error"):
        raise RuntimeError(f"{method}: {res['error']}")
    return res["result"]


def verify(proof, rpc_url, anchor_address):
    bad, pending, checked_tx = [], 0, {}
    subject_type, subject_id, prev = proof["subject_type"], proof["subject_id"], b""
    for ev in proof["events"]:
        seq, stored = ev["seq"], bytes.fromhex(ev["event_hash"])
        if sha256(prev + canonical(subject_type, subject_id, ev)) != stored:
            bad.append(f"event {seq}: content does not match its hash (history edited)")
        prev = stored

        a = ev.get("anchor")
        if not a or a.get("status") != "ANCHORED":
            pending += 1
            print(f"event {seq}: not anchored on chain yet")
            continue
        root = bytes.fromhex(a["merkle_root"])
        if merkle_root(stored, a["proof"]) != root:
            bad.append(f"event {seq}: Merkle path does not lead to the anchored root")
            continue
        tx = a["tx_hash"]
        if tx not in checked_tx:
            checked_tx[tx] = check_tx(rpc_url, a, anchor_address)
        if checked_tx[tx]:
            bad.append(f"event {seq}: {checked_tx[tx]}")
        else:
            print(f"event {seq}: OK  {ev['kind']}  root {a['merkle_root'][:16]}...  tx {tx}")
    return bad, pending


def check_tx(rpc_url, a, anchor_address):
    """Returns why the anchor tx does not prove the root, or '' when it does."""
    try:
        if int(rpc(rpc_url, "eth_chainId"), 16) != a["chain_id"]:
            return f"RPC is not chain {a['chain_id']}"
        tx = rpc(rpc_url, "eth_getTransactionByHash", a["tx_hash"])
        rcpt = rpc(rpc_url, "eth_getTransactionReceipt", a["tx_hash"])
    except Exception as e:  # noqa: BLE001 — any RPC failure means "not proven"
        return f"cannot read tx {a['tx_hash']}: {e}"
    if not tx or not rcpt:
        return f"tx {a['tx_hash']} not found on chain"
    if rcpt.get("status") != "0x1":
        return f"tx {a['tx_hash']} reverted"
    data = (tx.get("input") or tx.get("data") or "").lower()
    if data != "0x" + a["merkle_root"].lower():
        return f"tx {a['tx_hash']} carries {data[:20]}..., not the Merkle root"
    sender = tx["from"].lower()
    if sender != a["anchored_by"].lower():
        return f"tx sender {sender} is not the recorded anchor address"
    if anchor_address and sender != anchor_address.lower():
        return f"tx sender {sender} is not the published anchor address {anchor_address}"
    return ""


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("contract_id", nargs="?")
    ap.add_argument("--api", help="gateway base URL, e.g. http://localhost:8080")
    ap.add_argument("--file", help="proof JSON saved from GET /api/v1/contracts/:id/proof")
    ap.add_argument("--rpc", default=FUJI_RPC, help=f"your own EVM JSON-RPC (default {FUJI_RPC})")
    ap.add_argument("--anchor-address", help="the platform's published anchor address (strongly recommended)")
    args = ap.parse_args()

    if args.file:
        with open(args.file, encoding="utf-8") as f:
            doc = json.load(f)
    elif args.api and args.contract_id:
        doc = get_json(f"{args.api.rstrip('/')}/api/v1/contracts/{args.contract_id}/proof")
    else:
        ap.error("give --file, or --api and a contract id")
    proof = doc.get("data", doc)  # accept the API envelope or the bare proof

    bad, pending = verify(proof, args.rpc, args.anchor_address)
    for b in bad:
        print("FAIL", b)
    if bad:
        sys.exit(1)
    if pending:
        print(f"history intact; {pending} event(s) awaiting anchoring")
        sys.exit(2)
    print(f"VERIFIED: {len(proof['events'])} events of contract {proof['subject_id']} are anchored on chain")


if __name__ == "__main__":
    main()
