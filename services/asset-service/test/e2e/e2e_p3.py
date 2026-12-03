"""Phase 3 E2E against the p3e2e compose stack (asset-service :8082, MinIO :9000,
RabbitMQ mgmt :15672, real ClamAV/Postgres). Run from this directory against the isolated p3e2e stack (see README.md)."""
import base64, hashlib, hmac, io, json, os, struct, subprocess, time, urllib.request, urllib.error, uuid, zipfile

API = "http://localhost:28082/api/v1/assets"
MQ = "http://localhost:25673/api"
SECRET = b"dev-internal-secret"
WALLET = "0x" + "ab" * 20
AUTH = "Basic " + base64.b64encode(b"guest:guest").decode()
results = []


def check(name, ok, info=""):
    results.append((name, ok))
    print(("PASS " if ok else "FAIL ") + name + ("" if ok else f"  -> {info}"))


def headers(account, roles="FREELANCER", wallet=WALLET):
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
            return resp.status, resp.read(), resp.headers
    except urllib.error.HTTPError as e:
        return e.code, e.read(), e.headers


def mq(method, path, body=None):
    return req(method, MQ + path, body, {"Authorization": AUTH, "Content-Type": "application/json"})


def make_zip(files):
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        for name, content in files.items():
            z.writestr(name, content)
    return buf.getvalue()


def upload(owner, data, sha=None, title="Landing page kit"):
    body = {"title": title, "category": "landing-page", "asset_type": "template_web",
            "file_name": "kit.zip", "file_size": len(data), "tags": ["react"]}
    if sha:
        body["sha256"] = sha
    st, b, _ = req("POST", API, body, headers(owner))
    assert st == 201, (st, b)
    d = json.loads(b)["data"]
    aid, plan = d["asset"]["id"], d["upload"]
    parts, ps = [], plan["part_size"]
    for p in plan["parts"]:
        chunk = data[(p["n"] - 1) * ps: p["n"] * ps]
        st, _, h = req("PUT", p["url"], chunk, {}, raw=True)
        assert st == 200, st
        parts.append({"n": p["n"], "etag": h["ETag"].strip('"')})
    return aid, parts


def complete(owner, aid, parts):
    return req("POST", f"{API}/{aid}/upload-complete", {"parts": parts}, headers(owner))


def get(owner, aid):
    st, b, _ = req("GET", f"{API}/{aid}", None, headers(owner))
    return json.loads(b)["data"] if st == 200 else None


def wait(owner, aid, statuses, timeout=90):
    end = time.time() + timeout
    a = None
    while time.time() < end:
        a = get(owner, aid)
        if a and a["status"] in statuses:
            return a
        time.sleep(1)
    return a


def mc(*args):
    return subprocess.run(["docker", "exec", "p3e2e-minio-1", "mc", *args], capture_output=True, text=True).stdout


# Tap asset.uploaded like ai-service would.
mq("PUT", "/queues/%2F/e2e.uploaded", {"durable": False, "auto_delete": False})
mq("POST", "/bindings/%2F/e/asset.events/q/e2e.uploaded", {"routing_key": "asset.uploaded"})
mq("DELETE", "/queues/%2F/e2e.uploaded/contents")

subprocess.run(["docker", "exec", "p3e2e-minio-1", "mc", "alias", "set", "e", "http://localhost:9000", "prova", "prova-dev-secret"], capture_output=True)

# --- auth / validation
st, b, _ = req("POST", API, {"title": "x"}, {"X-User-ID": str(uuid.uuid4()), "Content-Type": "application/json"})
check("unsigned identity -> 401", st == 401, st)
st, b, _ = req("POST", API, {"title": "x"}, headers(str(uuid.uuid4()), roles="CLIENT"))
check("CLIENT role -> 403", st == 403, st)
st, b, _ = req("POST", API, {"title": "x"}, headers(str(uuid.uuid4()), wallet=""))
check("no wallet -> 400 WALLET_REQUIRED", st == 400 and b"WALLET_REQUIRED" in b, b)
st, b, _ = req("POST", API, {"title": "Landing page kit", "category": "landing-page", "asset_type": "template_web",
                             "file_name": "kit.exe", "file_size": 10}, headers(str(uuid.uuid4())))
check("non-zip name -> 400 VALIDATION_ERROR", st == 400 and b"file_name" in b, b)

# --- happy path, multipart (>16MB so 2 parts), incompressible content
owner = str(uuid.uuid4())
data = make_zip({"README.md": "# Kit\nDemo template", "src/app.ts": "export const x = 1",
                 "assets/blob.bin": os.urandom(9 << 20), "assets/blob2.bin": os.urandom(9 << 20)})
sha = hashlib.sha256(data).hexdigest()
aid, parts = upload(owner, data, sha)
check("large bundle uses 2 parts", len(parts) == 2, len(parts))
st, b, _ = complete(owner, aid, parts[:1])
check("missing part -> 409 UPLOAD_INCOMPLETE", st == 409 and b"UPLOAD_INCOMPLETE" in b, b)
st, b, _ = complete(str(uuid.uuid4()), aid, parts)
check("other owner complete -> 404", st == 404, st)
st, b, _ = complete(owner, aid, parts)
check("upload-complete -> 202 PENDING", st == 202 and json.loads(b)["data"]["status"] == "PENDING", b)
a = wait(owner, aid, {"DETECTING", "UPLOAD_FAILED", "REJECTED"})
check("worker -> DETECTING", a and a["status"] == "DETECTING", a and (a["status"], a.get("status_reason")))
check("preview has README, no source", a and a["preview"]["readme"]["text"].startswith("# Kit")
      and "export const" not in json.dumps(a["preview"]), a and a.get("preview"))
check("content hash + file_count stored", a and len(a.get("content_hash", "")) == 64 and a["file_count"] == 4, a)
check("no storage keys leak in API", a and "staging_key" not in a and "original_key" not in a, a)

time.sleep(2)
st, b, _ = mq("POST", "/queues/%2F/e2e.uploaded/get", {"count": 10, "ackmode": "ack_requeue_false", "encoding": "auto"})
msgs = [json.loads(m["payload"]) for m in json.loads(b)]
evt = next((m for m in msgs if m["asset_id"] == aid), None)
check("asset.uploaded published with bundle_url", evt and evt["bundle_url"].startswith("http://minio:9000/asset-staging/"), msgs)
if evt:
    r = subprocess.run(["docker", "exec", "p3e2e-minio-1", "curl", "-s", "-o", "/dev/null", "-w", "%{http_code} %{size_download}", evt["bundle_url"]],
                       capture_output=True, text=True).stdout
    check("bundle_url downloadable in-network (ai-service view)", r == f"200 {len(data)}", r)
    r = subprocess.run(["docker", "exec", "p3e2e-minio-1", "curl", "-s", "-o", "/dev/null", "-w", "%{http_code}",
                        evt["bundle_url"].split("?")[0]], capture_output=True, text=True).stdout
    check("staging object is private without signature", r == "403", r)

# AI says PASS -> PASSED -> worker seals
mq("POST", "/exchanges/%2F/asset.events/publish", {"properties": {}, "routing_key": "detection.completed",
   "payload": json.dumps({"asset_id": aid, "verdict": "PASS", "level": "L0"}), "payload_encoding": "string"})
a = wait(owner, aid, {"PASSED"})
check("detection PASS -> PASSED", a and a["status"] == "PASSED", a and a["status"])
time.sleep(4)
staging = mc("ls", "--recursive", f"e/asset-staging/{aid}/")
originals = mc("ls", "--recursive", f"e/asset-originals/{aid}/")
check("staging deleted after seal", staging.strip() == "", staging)
check("one sealed original", originals.count(".bin") == 1, originals)
if originals.strip():
    key = originals.split()[-1]
    head = subprocess.run(["docker", "exec", "p3e2e-minio-1", "mc", "cat", f"e/asset-originals/{aid}/{key}"], capture_output=True).stdout
    check("original is ciphertext (PRV1 header, no PK/plain text)", head[:4] == b"PRV1" and b"PK\x03\x04" not in head[:64]
          and b"Demo template" not in head and len(head) > len(data), head[:8])
dek = subprocess.run(["docker", "exec", "p3e2e-postgres-1", "psql", "-U", "freelance", "-tAc",
                      f"select length(dek_encrypted), staging_key is null from assets where id='{aid}'"], capture_output=True, text=True).stdout.strip()
check("wrapped DEK stored, staging_key cleared", dek.startswith("6") and dek.endswith("|t"), dek)

# --- duplicate by another seller
other = str(uuid.uuid4())
dup_id, parts = upload(other, data)
complete(other, dup_id, parts)
a = wait(other, dup_id, {"REJECTED", "UPLOAD_FAILED", "DETECTING"})
check("same content, other seller -> REJECTED DUPLICATE_EXACT", a and a["status"] == "REJECTED"
      and a["status_reason"] == f"DUPLICATE_EXACT: {aid}", a and (a["status"], a.get("status_reason")))


def failed_case(name, data, reason, sha=None):
    o = str(uuid.uuid4())
    i, p = upload(o, data, sha)
    complete(o, i, p)
    a = wait(o, i, {"UPLOAD_FAILED", "REJECTED", "DETECTING"})
    ok = a and a["status"] == "UPLOAD_FAILED" and a.get("status_reason", "").startswith(reason)
    check(name, ok, a and (a["status"], a.get("status_reason")))
    time.sleep(1)
    left = mc("ls", "--recursive", f"e/asset-staging/{i}/")
    check(name + ": staging dropped", left.strip() == "", left)


eicar = r"X5O!P%@AP[4\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*"
failed_case("EICAR inside zip -> MALWARE", make_zip({"README.md": "hi", "tools/eicar.com": eicar}), "MALWARE")


def fake_encrypted(data):
    """Set bit 0 (encrypted) of the general-purpose flag in every local (offset 6)
    and central (offset 8) header. The members stay plain deflate: clamd cannot
    know that, so AlertEncrypted must flag it instead of answering OK."""
    b = bytearray(data)
    with zipfile.ZipFile(io.BytesIO(data)) as z:
        for zi in z.infolist():
            b[zi.header_offset + 6] |= 1
    eocd = data.rfind(b"PK\x05\x06")
    n, p = struct.unpack("<H4xI", data[eocd + 10:eocd + 20])
    for _ in range(n):
        assert b[p:p + 4] == b"PK\x01\x02"
        b[p + 8] |= 1
        nlen, xlen, clen = struct.unpack("<HHH", b[p + 28:p + 34])
        p += 46 + nlen + xlen + clen
    return bytes(b)


o = str(uuid.uuid4())
i, p = upload(o, fake_encrypted(make_zip({"README.md": "encrypted flag", "tools/eicar.com": eicar})))
complete(o, i, p)
a = wait(o, i, {"UPLOAD_FAILED", "REJECTED", "DETECTING"})
check("encrypted-flag zip -> UPLOAD_FAILED HEURISTIC", a and a["status"] == "UPLOAD_FAILED"
      and a.get("status_reason", "").startswith("HEURISTIC: "), a and (a["status"], a.get("status_reason")))
small = make_zip({"a.txt": "checksum case"})
failed_case("sha256 mismatch -> CHECKSUM_MISMATCH", small, "CHECKSUM_MISMATCH", sha="0" * 64)
failed_case("not a zip -> INVALID_BUNDLE", b"MZ\x90\x00 pretending to be a zip" * 10, "INVALID_BUNDLE")
buf = io.BytesIO()
with zipfile.ZipFile(buf, "w") as z:
    z.writestr("../../etc/passwd", "root")
failed_case("path traversal -> INVALID_BUNDLE", buf.getvalue(), "INVALID_BUNDLE")
buf = io.BytesIO()
with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
    z.writestr("bomb.txt", b"\0" * (50 << 20))  # 50MB member > 10MB limit, ~50KB compressed
failed_case("zip bomb member -> INVALID_BUNDLE", buf.getvalue(), "INVALID_BUNDLE")

# --- AI down / ERROR never reaches PASSED
o = str(uuid.uuid4())
i, p = upload(o, make_zip({"x.py": "print(1)", "README": "ai error case " + o}))  # per run: an earlier run's copy may have passed since
complete(o, i, p)
wait(o, i, {"DETECTING"})
mq("POST", "/exchanges/%2F/asset.events/publish", {"properties": {}, "routing_key": "detection.completed",
   "payload": json.dumps({"asset_id": i, "verdict": "ERROR", "error": "model unavailable"}), "payload_encoding": "string"})
a = wait(o, i, {"FAILED", "PASSED"})
check("AI ERROR -> FAILED, never PASSED", a and a["status"] == "FAILED", a and a["status"])
time.sleep(2)
check("FAILED keeps staging for retry", mc("ls", "--recursive", f"e/asset-staging/{i}/").strip() != "")

# --- delete draft
o = str(uuid.uuid4())
i, _ = upload(o, small)
st, _, _ = req("DELETE", f"{API}/{i}", None, headers(o))
check("delete draft -> 204 then 404", st == 204 and get(o, i) is None, st)

failed = [n for n, ok in results if not ok]
print(f"\n{len(results) - len(failed)}/{len(results)} passed")
