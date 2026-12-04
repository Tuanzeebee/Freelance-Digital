"""PE-1 Part B E2E: evidence receipts (ADR-064) on the p3e2e stack with Anvil + blockchain-service.

Needs the stack of README.md with EVIDENCE_ENABLED=true exported, an evidence key in the repo-root .env
(scripts/gen-receipt-key.sh --evidence) and asset-service, asset-worker, blockchain-service, api-gateway up.
compose.e2e.yml anchors every 15 s. Run from this directory: python e2e_evidence.py [--big]

  --big   also uploads a ~480 MB bundle and reports the evidence job time and asset-worker peak memory.
"""
import hashlib
import io
import os
import struct
import sys
import tempfile
import threading
import zipfile

exec(open("e2e_p4.py").read().split("owner = str(uuid.uuid4())\naid = passed_asset")[0])

GATEWAY = "http://localhost:28080/api/v1/assets"
ROOT = API.replace("/assets", "")
RPC = "http://localhost:8545"
ANCHOR = "0x23618e81E3f5cdF7f54C3d65f7FBc0aBf5B21E8f"  # Anvil #8, compose.e2e.yml
SCRIPT = os.path.join("..", "..", "..", "..", "scripts", "verify_asset.mjs")


def psql(sql):
    return subprocess.run(["docker", "exec", "p3e2e-postgres-1", "psql", "-U", "freelance", "-tAc", sql],
                          capture_output=True, text=True).stdout.strip()


def publish(key, payload, exchange="asset.events"):
    mq("POST", f"/exchanges/%2F/{exchange}/publish", {"properties": {}, "routing_key": key,
       "payload": json.dumps(payload), "payload_encoding": "string"})


def file_root(data):
    """Third implementation of the scheme (Go, TS, Node are the others): raw names, sorted by bytes."""
    z = zipfile.ZipFile(io.BytesIO(data))
    files = sorted(((i.orig_filename.encode("cp437") if not i.flag_bits & 0x800 else i.orig_filename.encode()), z.read(i))
                   for i in z.infolist() if not i.is_dir() and not (i.create_system == 0 and i.external_attr & 0x10))
    leaves = [hashlib.sha256(b"prova-file-v1\x00" + n + b"\x00" + struct.pack(">Q", len(c)) + hashlib.sha256(c).digest()).digest() for n, c in files]
    level = [hashlib.sha256(b"\x00" + h).digest() for h in leaves]
    while len(level) > 1:
        level = [hashlib.sha256(b"\x01" + level[i] + level[i + 1]).digest() if i + 1 < len(level) else level[i] for i in range(0, len(level), 2)]
    return level[0].hex()


def windows_zip():
    """What Explorer / Compress-Archive make: backslash names, mixed case, directory entries by MS-DOS attribute."""
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        d = zipfile.ZipInfo("Kit\\src")
        d.create_system, d.external_attr = 0, 0x10
        z.writestr(d, b"")
        for name, content in [("Kit\\README.md", "# Landing kit\r\nWindows build"), ("Kit\\src\\App.tsx", "export default function App() { return null }\r\n"),
                              ("Kit\\Public\\Logo.PNG", b"\x89PNG\r\n\x1a\n" + os.urandom(4096)), ("kit\\src\\app.tsx", "lower-case twin\r\n")]:
            i = zipfile.ZipInfo(name, (2026, 12, 2, 10, 0, 0))
            i.create_system, i.external_attr, i.compress_type = 0, 0x20, zipfile.ZIP_DEFLATED
            z.writestr(i, content)
    return buf.getvalue()


def sealed(owner, wallet, data, title):
    """data: the zip bytes, or a path (the --big bundle is never held in memory)."""
    size = os.path.getsize(data) if isinstance(data, str) else len(data)
    body = {"title": title, "category": "landing-page", "asset_type": "template_web", "file_name": "kit.zip", "file_size": size}
    st, b, _ = req("POST", API, body, hdr(owner, wallet))
    assert st == 201, b
    d = json.loads(b)["data"]
    aid, plan, ps, parts = d["asset"]["id"], d["upload"], d["upload"]["part_size"], []
    for p in plan["parts"]:
        if isinstance(data, str):
            with open(data, "rb") as f:
                f.seek((p["n"] - 1) * ps)
                chunk = f.read(ps)
        else:
            chunk = data[(p["n"] - 1) * ps: p["n"] * ps]
        st, _, h = req("PUT", p["url"], chunk, {}, raw=True)
        parts.append({"n": p["n"], "etag": h["ETag"].strip('"')})
    st, b, _ = req("POST", f"{API}/{aid}/upload-complete", {"parts": parts}, hdr(owner, wallet))
    assert st == 202, b
    a = wait(owner, aid, {"DETECTING", "UPLOAD_FAILED", "REJECTED"}, timeout=900)
    assert a and a["status"] == "DETECTING", a and (a["status"], a.get("status_reason"))
    publish("detection.completed", {"asset_id": aid, "verdict": "PASS"})
    assert wait(owner, aid, {"PASSED"})["status"] == "PASSED"
    return aid


def receipts(owner, wallet, aid, base=API):
    st, b, _ = req("GET", f"{base}/{aid}/receipts", None, hdr(owner, wallet) if owner else {})
    return st, (json.loads(b)["data"]["receipts"] if st == 200 else None)


def wait_receipts(owner, wallet, aid, n, anchored=False, timeout=120):
    end, rs = time.time() + timeout, None
    while time.time() < end:
        _, rs = receipts(owner, wallet, aid)
        if rs and len(rs) >= n and (not anchored or all(r["anchor"] and r["anchor"]["status"] == "anchored" for r in rs)):
            return rs
        time.sleep(2)
    return rs


def report(owner, wallet, aid):
    st, b, _ = req("GET", f"{API}/{aid}/verification", None, hdr(owner, wallet))
    return json.loads(b)["data"] if st == 200 else None


def script(aid, path=None):
    args = ["node", SCRIPT, aid, "--api", "http://localhost:28080", "--rpc", RPC, "--anchor", ANCHOR] + (["--file", path] if path else [])
    r = subprocess.run(args, capture_output=True, text=True)
    return r.returncode, r.stdout


def download(owner, wallet, aid):
    st, b, _ = req("POST", f"{API}/{aid}/download", None, hdr(owner, wallet))
    st, body, _ = req("GET", ROOT.replace("/api/v1", "") + json.loads(b)["data"]["url"], None, {})
    return body


def save(data):
    f = tempfile.NamedTemporaryFile(suffix=".zip", delete=False)
    f.write(data)
    f.close()
    return f.name


# ---------------------------------------------------------------- A: Windows-zipped bundle, registered + listed
owner_a = str(uuid.uuid4())
zip_a = windows_zip()
aid = sealed(owner_a, SELLER[0], zip_a, "Evidence kit " + owner_a[:6])
rs = wait_receipts(owner_a, SELLER[0], aid, 2)
check("A: L1 + L2 receipts after seal", rs and [r["level"] for r in rs] == ["L1_INTEGRITY", "L2_CHECKS"], rs and [r["level"] for r in rs])
v = report(owner_a, SELLER[0], aid)
check("A: report available, file_root = Python's", v and v["evidence_status"] == "available" and v["file_root"] == file_root(zip_a),
      v and (v["evidence_status"], v.get("file_root"), file_root(zip_a)))
check("A: Windows zip: 4 files (directory entry skipped)", v and v["file_count"] == 4, v and v["file_count"])
by = {c["id"]: c for c in (v or {}).get("checks", [])}
check("A: integrity passed/full from a receipt", by.get("integrity", {}).get("status") == "passed" and by["integrity"].get("receipt_id")
      and by["integrity"]["coverage"] == "full", by.get("integrity"))
check("A: malware full with the ClamAV version (B-3)", by.get("malware", {}).get("coverage") == "full" and by["malware"].get("tool", {}).get("version"), by.get("malware"))
check("A: every check without full coverage names what was not checked",
      all(c["coverage"] == "full" or c["not_checked"] or c["skipped"] for c in by.values()), [(c["id"], c["coverage"], c["not_checked"]) for c in by.values()])
check("A: similarity stays partial or less", by.get("similarity_reference", {}).get("coverage") != "full", by.get("similarity_reference"))

# redelivery: same event twice, no new receipt
publish("asset.evidence", {"event_id": str(uuid.uuid4()), "asset_id": aid})
publish("asset.evidence", {"event_id": str(uuid.uuid4()), "asset_id": aid})
time.sleep(5)
check("A: redelivered asset.evidence makes no new receipt", len(receipts(owner_a, SELLER[0], aid)[1]) == 2)

# register on Anvil -> registry.confirmed -> a new L1 naming the on-chain id
p, _ = params(owner_a, SELLER[0], aid)
tx, s = send_register(SELLER[1], p["args"])
submit(owner_a, SELLER[0], aid, tx)
a = status_of(owner_a, SELLER[0], aid, {"REGISTERED"})
check("A: registered on Anvil", a["status"] == "REGISTERED", a["status"])
rs = wait_receipts(owner_a, SELLER[0], aid, 3, anchored=True, timeout=180)
check("A: third receipt (L1 with on-chain id), all three anchored", rs and len(rs) == 3 and rs[2]["level"] == "L1_INTEGRITY"
      and all(r["anchor"]["status"] == "anchored" for r in rs), rs and [(r["level"], r["anchor"] and r["anchor"]["status"]) for r in rs])
if rs and rs[0]["anchor"] and rs[0]["anchor"].get("tx_hash"):
    out, _ = cast("tx", "--rpc-url", "http://anvil:8545", rs[0]["anchor"]["tx_hash"], "from")
    check("A: anchor tx sent by the anchor key", out.lower() == ANCHOR.lower(), out)
    claims = json.loads(base64.urlsafe_b64decode(rs[2]["jws"].split(".")[1] + "=="))
    check("A: signed payload has no account id or per-file hash", owner_a not in json.dumps(claims) and claims["subject"]["onchain"]
          and claims["subject"]["onchain"]["asset_id"].lower() == p["args"]["assetId"].lower(), claims["subject"])

# guests see receipts only once listed
st, _ = receipts(None, None, aid, GATEWAY)
check("A: guest receipts before listing -> 404", st == 404, st)
st, b, h = req("GET", f"{API}/{aid}", None, hdr(owner_a, SELLER[0]))
st, b, h = req("PATCH", f"{API}/{aid}", {"price_vnd": 199000, "price_avax_wei": "25000000000000000"}, {**hdr(owner_a, SELLER[0]), "If-Match": h["ETag"]})
st, b, _ = req("POST", f"{API}/{aid}/list", None, hdr(owner_a, SELLER[0]))
check("A: listed", st == 200, b)
st, rs_guest = receipts(None, None, aid, GATEWAY)
check("A: guest receipts through the gateway -> 200, three", st == 200 and len(rs_guest) == 3, st)
st, b, _ = req("GET", f"{GATEWAY}/receipt-keys", None, {})
check("A: receipt-keys through the gateway (one Ed25519 JWK, no private part)",
      st == 200 and [k["crv"] for k in json.loads(b)["data"]["keys"]] == ["Ed25519"] and b'"d"' not in b, b)

code, out = script(aid)
check("A: verify_asset.mjs VERIFIED (exit 0)", code == 0 and "VERIFIED" in out, out)
path_a = save(download(owner_a, SELLER[0], aid))
code, out = script(aid, path_a)
check("A: the downloaded zip matches the signed receipt (exit 0)", code == 0 and "bundle: matches" in out, out)
z = zipfile.ZipFile(io.BytesIO(open(path_a, "rb").read()))
changed = io.BytesIO()
with zipfile.ZipFile(changed, "w", zipfile.ZIP_DEFLATED) as w:
    for i in z.infolist():
        w.writestr(i, z.read(i) + (b" " if i.filename.endswith("README.md") else b""))
code, out = script(aid, save(changed.getvalue()))
check("tamper: one file changed in the zip -> exit 1", code == 1 and "DOES NOT MATCH" in out, out)

# tamper: edit a stored receipt (append-only refuses; an attacker who disables the trigger is caught)
rid = rs_guest[1]["id"]  # the only L2: the report has no other receipt for these lines
orig = psql(f"select jws from evidence_receipts where id='{rid}'")
r = subprocess.run(["docker", "exec", "p3e2e-postgres-1", "psql", "-U", "freelance", "-tAc", f"update evidence_receipts set jws = jws where id='{rid}'"],
                   capture_output=True, text=True)
check("tamper: UPDATE of a receipt is refused by the trigger", r.returncode != 0 and "append-only" in (r.stderr + r.stdout).lower(), r.stderr)
h0, p0, s0 = orig.split(".")
cl = json.loads(base64.urlsafe_b64decode(p0 + "=="))
cl["checks"][0]["status"] = "passed" if cl["checks"][0]["status"] != "passed" else "attention"
forged = h0 + "." + base64.urlsafe_b64encode(json.dumps(cl, separators=(",", ":")).encode()).rstrip(b"=").decode() + "." + s0
psql(f"alter table evidence_receipts disable trigger user; update evidence_receipts set jws='{forged}' where id='{rid}'; alter table evidence_receipts enable trigger user")
code, out = script(aid)
check("tamper: edited receipt row -> verify_asset.mjs exit 1", code == 1 and "FAILED" in out, out)
v = report(owner_a, SELLER[0], aid)
arch = {c["id"]: c for c in (v or {}).get("checks", [])}.get("archive", {})
check("tamper: the report ignores the edited receipt (archive line no longer cites it)", v and arch.get("receipt_id") != rid, arch)
psql(f"alter table evidence_receipts disable trigger user; update evidence_receipts set jws='{orig}' where id='{rid}'; alter table evidence_receipts enable trigger user")
code, out = script(aid)
check("tamper: row restored -> VERIFIED again", code == 0, out)

# ---------------------------------------------------------------- B: Python bundle, not listed
owner_b = str(uuid.uuid4())
zip_b = make_zip({"pyproject.toml": "[project]\nname='kit'\n", "kit/__init__.py": "", "kit/main.py": "print('hello ' * 20)\n" * 5,
                  "tests/test_main.py": "def test(): assert True\n" * 3, "README.md": "# Py kit " + owner_b})
bid = sealed(owner_b, OTHER[0], zip_b, "Py kit " + owner_b[:6])
rs = wait_receipts(owner_b, OTHER[0], bid, 2, anchored=True, timeout=180)
check("B: L1 + L2 anchored", rs and len(rs) == 2 and all(r["anchor"]["status"] == "anchored" for r in rs), rs and [(r["level"], r["anchor"]) for r in rs])
v = report(owner_b, OTHER[0], bid)
check("B: file_root = Python's", v and v["file_root"] == file_root(zip_b), v and v.get("file_root"))
check("B: unlisted receipts hidden from guests", receipts(None, None, bid, GATEWAY)[0] == 404)
check("B: moderators read them", receipts(str(uuid.uuid4()), OTHER[0], bid)[0] == 404
      and req("GET", f"{API}/{bid}/receipts", None, headers(str(uuid.uuid4()), roles="MODERATOR"))[0] == 200)

# ---------------------------------------------------------------- C: ciphertext flipped in MinIO before its receipts
owner_c = str(uuid.uuid4())
mq("DELETE", "/bindings/%2F/e/asset.events/q/asset-worker.evidence/asset.evidence")  # hold the seal's evidence event
zip_c = make_zip({"README.md": "# C " + owner_c, "index.js": "module.exports = 1\n"})
cid = sealed(owner_c, OTHER[0], zip_c, "C kit " + owner_c[:6])
time.sleep(4)
mq("POST", "/bindings/%2F/e/asset.events/q/asset-worker.evidence", {"routing_key": "asset.evidence"})
check("C: no receipt while the event was held", len(receipts(owner_c, OTHER[0], cid)[1]) == 0)
key = mc("ls", "--recursive", f"e/asset-originals/{cid}/").split()[-1]
blob = bytearray(subprocess.run(["docker", "exec", "p3e2e-minio-1", "mc", "cat", f"e/asset-originals/{cid}/{key}"], capture_output=True).stdout)
blob[len(blob) // 2] ^= 0x01
subprocess.run(["docker", "exec", "-i", "p3e2e-minio-1", "mc", "pipe", f"e/asset-originals/{cid}/{key}"], input=bytes(blob), capture_output=True)
before = req("GET", "http://localhost:29090/metrics", None, {})[1].decode()
publish("asset.evidence", {"event_id": str(uuid.uuid4()), "asset_id": cid})
rs = wait_receipts(owner_c, OTHER[0], cid, 1)
v = report(owner_c, OTHER[0], cid)
ci = {c["id"]: c for c in (v or {}).get("checks", [])}.get("integrity", {})
check("tamper: flipped ciphertext byte -> signed L1 integrity: failed", rs and len(rs) == 1 and ci.get("status") == "failed" and ci.get("receipt_id"), (rs and len(rs), ci))
check("tamper: no L2 after a failed L1; status unchanged (PASSED)", len(receipts(owner_c, OTHER[0], cid)[1]) == 1 and get(owner_c, cid)["status"] == "PASSED")
after = req("GET", "http://localhost:29090/metrics", None, {})[1].decode()
metric = lambda t: next((float(l.split()[-1]) for l in t.splitlines() if l.startswith("asset_evidence_integrity_failed_total")), 0.0)
check("tamper: asset_evidence_integrity_failed_total +1", metric(after) == metric(before) + 1, (metric(before), metric(after)))
logs = subprocess.run(["docker", "logs", "--since", "2m", "p3e2e-asset-worker-1"], capture_output=True, text=True)
check("tamper: SECURITY log line names the asset", f"SECURITY: sealed original of asset {cid}" in logs.stdout + logs.stderr)

# ---------------------------------------------------------------- 500 MB bundle (--big)
if "--big" in sys.argv:
    owner_d = str(uuid.uuid4())
    zip_d = tempfile.NamedTemporaryFile(suffix=".zip", delete=False).name
    with zipfile.ZipFile(zip_d, "w", zipfile.ZIP_STORED) as z:  # 472 MiB incompressible, under MAX_DECLARED_BYTES, written chunk by chunk
        z.writestr("README.md", "# big " + owner_d)
        for i in range(118):
            z.writestr(f"data/chunk{i:03d}.bin", os.urandom(4 << 20))
    peak, stop = [0.0], threading.Event()

    def sample():
        while not stop.is_set():
            out = subprocess.run(["docker", "stats", "--no-stream", "--format", "{{.MemUsage}}", "p3e2e-asset-worker-1"], capture_output=True, text=True).stdout
            num = out.split("/")[0].strip()
            mib = float(num[:-3]) * (1024 if num.endswith("GiB") else 1 if num.endswith("MiB") else 1 / 1024) if num[-3:] in ("GiB", "MiB", "KiB") else 0
            peak[0] = max(peak[0], mib)

    did = sealed(owner_d, OTHER[0], zip_d, "Big kit " + owner_d[:6])
    t0 = time.time()
    th = threading.Thread(target=sample, daemon=True)
    th.start()
    rs = wait_receipts(owner_d, OTHER[0], did, 2, timeout=900)
    stop.set()
    took = psql(f"select extract(epoch from max(r.created_at) - min(h.created_at)) from evidence_receipts r, asset_status_history h "
                f"where r.asset_id='{did}' and h.asset_id='{did}' and h.to_status='PASSED'")
    print(f"BIG: {os.path.getsize(zip_d) / 2**20:.0f} MiB zip, receipts {rs and len(rs)}, PASSED->L2 {took}s (wall {time.time() - t0:.0f}s), asset-worker peak {peak[0]:.0f} MiB")
    check("big: L1 + L2 issued for a ~470 MB bundle", rs and len(rs) == 2, rs and len(rs))
    os.remove(zip_d)

passed = sum(1 for _, ok in results if ok)
print(f"\n{passed}/{len(results)} passed")
sys.exit(0 if passed == len(results) else 1)
