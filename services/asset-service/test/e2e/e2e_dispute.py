"""Module 06 E2E — disputes across real services (ADR-006) on the p3e2e stack.
Phase 2 (dispute-1):
escrow order paid by signed sandbox webhook → buyer disputes through escrow →
escrow.disputed over RabbitMQ → dispute-service opens the case → evidence via
presigned MinIO PUT, real ClamAV scan (EICAR), sealed storage, audited view →
seller accepts refund → dispute.resolved → escrow REFUND_PENDING (actor dispute_service);
withdraw → escrow back to CLAIM_WINDOW; fix offer accepted → escrow COMPLETED.
Phase 3 (dispute-3): contested case → analysis timeout → staff queue → claim →
moderator ruling (escrow untouched during the appeal window) → window ends →
escrow refunds; above the moderator limit: admin + second admin (four-eyes),
both parties accept → escrow completes; staff 60s evidence link, audited.
Phase 4 (dispute-2): real sealed original → dispute.analysis_requested → asset-worker
re-check (decrypt, zip, canonical hash, ClamAV) → intact: IN_REVIEW with the rules'
"insufficient"; AI 0.99 favor_seller never moves the case, the human's disagreement is
measured; original tampered in MinIO → R1 decides for the buyer → window → refund.
Phase 5 (dispute-4, 5, 7): violation reports on a real listed asset — a guest's report
waits for the Mailhog link, merges into the case; a third independent reporter freezes
it (asset-service pauses the sale, escrow stops selling, the seller cannot relist);
bad-faith rejection strikes the guest and relists; KYC'd rights holder + AI similarity
freezes, and an unhandled freeze lifts itself after FREEZE_MAX and escalates.
Phase 6 (dispute-6): a confirmed malware report → admin proposes enforcement, a second
admin approves (four-eyes) → violation.enforced: asset-service removes the asset (hash
kept), escrow disputes the order still in its window (R7 system dispute → window →
refund) and pins the completed order's held holdback; the seller is struck and their
holdback raised; a redelivered event changes nothing. Only when the violation's appeal
window ends (violation.closed) is the holdback clawed back and the seller suspended.
Phase 7 (dispute-8): a dispute-worker round batches case events into a Merkle root,
blockchain-service writes it on Anvil, the public proof (no sign-in, no account ids)
verifies with scripts/verify_proof.py against the chain; a case_event edited in the DB
makes that independent check fail (spec test 26). Needs anvil + blockchain-service.
Phase 8 (dispute-9): the losing seller appeals with new evidence (none -> 400, twice -> 409),
the window passes with escrow still DISPUTED, a moderator cannot take it, a fresh admin
overturns -> FINAL -> escrow completes; an enforced violation appealed and overturned ->
asset back (paused, relistable), strike revoked, tier reset, its R7 order back in the
claim window, nothing clawed back.
Verified escrow P5: a staff wallet registered with a cast-signed EIP-712 proof, approved by a
second admin; a signed ruling (wrong outcome 403, expired 400, another moderator 409) accepted,
re-verified and chained; revoked later and still valid; escrow's /dev/clock reaches dispute.
ADR-053: a completed order's problem report (POST /orders/:id/claims) opens a post_release case;
evidence after it opens; silent seller -> IN_REVIEW; moderator 403, admin sets 50% + second admin;
window ends -> post_release_claim refund from the holdback, order stays COMPLETED; 409s for a second
claim, /dispute on a completed order and a claim after 14 days.
Stdlib only. The offer is seeded straight into escrow's projection (the asset
pipeline is covered by e2e_p3..p7). Run from this directory (see README.md)."""
import base64
import hashlib
import hmac
import io
import json
import os
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
import uuid
import zipfile

ESCROW = "http://localhost:28086/api/v1"
DISPUTE = "http://localhost:28087/api/v1"
SECRET = b"dev-internal-secret"
SANDBOX_SECRET = b"dev-sandbox-webhook-secret"
PRICE_VND = 250000
results = []


def check(name, ok, info=""):
    results.append((name, ok))
    print(("PASS " if ok else "FAIL ") + name + ("" if ok else f"  -> {info}"))


def headers(account, roles="CLIENT", wallet=""):
    ts = str(int(time.time()))
    mac = hmac.new(SECRET, f"{account}\n\n{roles}\n{wallet}\n{ts}".encode(), hashlib.sha256).digest()
    return {"X-User-ID": account, "X-User-Roles": roles, "X-User-Wallet": wallet, "X-Internal-Timestamp": ts,
            "X-Internal-Signature": base64.urlsafe_b64encode(mac).rstrip(b"=").decode(),
            "Content-Type": "application/json"}


def req(method, url, body=None, hdrs=None, raw=False):
    data = body if raw else (json.dumps(body).encode() if body is not None else None)
    r = urllib.request.Request(url, data=data, method=method, headers=hdrs or {})
    try:
        with urllib.request.urlopen(r) as resp:
            return resp.status, resp.read(), resp.headers
    except urllib.error.HTTPError as e:
        return e.code, e.read(), e.headers


def call(base, method, path, body, account, roles="CLIENT"):
    st, b, _ = req(method, base + path, body, headers(account, roles))
    try:
        return st, json.loads(b)
    except ValueError:
        return st, {}


def psql(sql):
    return subprocess.run(["docker", "exec", "p3e2e-postgres-1", "psql", "-U", "freelance", "-tAc", sql],
                          capture_output=True, text=True).stdout.strip()


def until(fn, timeout=40, step=1):
    end = time.time() + timeout
    while time.time() < end:
        v = fn()
        if v:
            return v
        time.sleep(step)
    return fn()


def webhook(amount, content):
    body = json.dumps({"txn_id": "D" + uuid.uuid4().hex[:10], "amount": amount, "content": content,
                       "account_no": "0123456789", "account_name": "NGUYEN VAN A",
                       "received_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())}).encode()
    sig = hmac.new(SANDBOX_SECRET, body, hashlib.sha256).hexdigest()
    return req("POST", ESCROW + "/payments/webhook/sandbox", body,
               {"Content-Type": "application/json", "X-Sandbox-Signature": sig}, raw=True)[0]


seller = str(uuid.uuid4())
BIG_VND = 3000000  # above the 2.000.000 VND moderator limit


def offer(price, a=None, owner=None):
    a = a or str(uuid.uuid4())
    psql(f"""INSERT INTO escrow.offers (asset_id, seller_id, asset_version, title, price_vnd, price_avax_wei,
        verification_level, listed, occurred_at) VALUES ('{a}', '{owner or seller}', 1, 'E2E dispute', {price},
        1000000000000000, 'none', true, now())""")
    return a


asset, big_asset = offer(PRICE_VND), offer(BIG_VND)


def paid_order(a=None, price=PRICE_VND):
    """A fresh buyer's QR order, paid → CLAIM_WINDOW."""
    buyer = str(uuid.uuid4())
    st, b = call(ESCROW, "POST", "/orders", {"asset_id": a or asset, "payment_method": "vietqr"}, buyer)
    o = b["data"]
    webhook(price, o["order_code"])
    return buyer, o["order_id"]


def order_status(buyer, oid):
    return call(ESCROW, "GET", f"/orders/{oid}", None, buyer)[1].get("data", {}).get("status")


def case_of(buyer, oid):
    st, b = call(DISPUTE, "GET", f"/me/cases?order_id={oid}", None, buyer)
    cs = b.get("data", {}).get("cases", []) if st == 200 else []
    return cs[0] if cs else None


def dispute(buyer, oid, category="not_working"):
    st, b = call(ESCROW, "POST", f"/orders/{oid}/dispute",
                 {"reason": "The archive does not build: the src/ folder is missing", "category": category}, buyer)
    return st, b, until(lambda: case_of(buyer, oid), 30)


# ---------------- open through escrow ----------------
buyer, oid = paid_order()
check("order paid -> CLAIM_WINDOW", order_status(buyer, oid) == "CLAIM_WINDOW")
st, b = call(ESCROW, "POST", f"/orders/{oid}/dispute", {"reason": "broken", "category": "vibes"}, buyer)
check("escrow rejects an unknown category (400), nothing opened", st == 400 and case_of(buyer, oid) is None, b)
st, b = call(ESCROW, "POST", f"/orders/{oid}/dispute", {"reason": "not mine to dispute here"}, seller)
check("seller cannot dispute the order (404)", st == 404, b)
st, b, case = dispute(buyer, oid)
check("buyer disputes in the window -> escrow DISPUTED", st == 200 and b["data"]["status"] == "DISPUTED", b)
check("escrow.disputed -> dispute-service opened the case AWAITING_SELLER", case is not None
      and case["status"] == "AWAITING_SELLER" and case["category"] == "not_working"
      and case["amount"] == str(PRICE_VND) and case["currency"] == "VND" and bool(case.get("deadline_at")), case)
no = case["case_no"]
st, b = call(ESCROW, "POST", f"/orders/{oid}/dispute", {"reason": "second dispute on the same order"}, buyer)
check("second dispute on the order -> 409 at escrow", st == 409, b)
st, b = call(DISPUTE, "GET", f"/cases/{no}", None, seller)
check("seller sees the case with the buyer's reason", st == 200 and b["data"]["your_role"] == "seller"
      and "src/ folder is missing" in b["data"]["messages"][0]["body"], b)
st, _ = call(DISPUTE, "GET", f"/cases/{no}", None, str(uuid.uuid4()))
check("stranger -> 404", st == 404)

# ---------------- evidence: presigned PUT, real ClamAV, sealed, audited ----------------
log = b"npm ERR! Missing script: \"build\"\n" + uuid.uuid4().hex.encode()
st, b = call(DISPUTE, "POST", f"/cases/{no}/evidence", {"kind": "file", "filename": "build.log",
             "size": len(log), "sha256": hashlib.sha256(log).hexdigest()}, buyer)
ev = b.get("data", {})
check("evidence file -> 201 pending + presigned URL on MinIO", st == 201 and ev["evidence"]["scan_status"] == "pending"
      and ev["upload_url"].startswith("http://localhost:29000/dispute-staging/"), b)
put_st = req("PUT", ev["upload_url"], log, {"Content-Type": "application/octet-stream"}, raw=True)[0]
check("browser-style PUT to the presigned URL", put_st == 200, put_st)
eid = ev["evidence"]["id"]
st, b = until(lambda: (lambda r: r if r[0] != 503 else None)(call(DISPUTE, "POST", f"/cases/{no}/evidence/{eid}/complete",
              None, buyer)), 120, 5) or (0, {})
check("complete -> hash verified, ClamAV clean, sealed", st == 200 and b["data"]["scan_status"] == "clean"
      and b["data"]["mime_type"].startswith("text/plain"), b)
key = psql(f"SELECT storage_key FROM dispute.evidence WHERE id='{eid}'")
stored = subprocess.run(["docker", "exec", "p3e2e-minio-1", "sh", "-c",
                         f"cat /data/dispute-evidence/{key}/xl.meta 2>/dev/null || true"], capture_output=True).stdout
check("MinIO holds ciphertext only", key != "" and len(stored) > len(log) and log not in stored, len(stored))
st, body, h = req("GET", f"{DISPUTE}/cases/{no}/evidence/{eid}/content", None, headers(seller))
check("seller downloads the buyer's evidence (D5) as an attachment", st == 200 and body == log
      and "attachment" in h.get("Content-Disposition", "") and h.get("X-Content-Type-Options") == "nosniff", (st, h))
check("the view is audited", psql(f"SELECT count(*) FROM dispute.evidence_access WHERE evidence_id='{eid}' AND role='seller'") == "1")
eicar = b"X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*"
st, b = call(DISPUTE, "POST", f"/cases/{no}/evidence", {"kind": "file", "filename": "setup.com",
             "size": len(eicar), "sha256": hashlib.sha256(eicar).hexdigest()}, seller)
bad = b["data"]
req("PUT", bad["upload_url"], eicar, {"Content-Type": "application/octet-stream"}, raw=True)
st, b = call(DISPUTE, "POST", f"/cases/{no}/evidence/{bad['evidence']['id']}/complete", None, seller)
check("EICAR -> infected by real ClamAV, never served", st == 200 and b["data"]["scan_status"] == "infected"
      and req("GET", f"{DISPUTE}/cases/{no}/evidence/{bad['evidence']['id']}/content", None, headers(buyer))[0] == 404, b)

# ---------------- agreement: seller refunds -> escrow refunds ----------------
st, b = call(DISPUTE, "POST", f"/cases/{no}/seller-response", {"action": "accept_refund"}, seller)
check("seller accepts a refund -> case CLOSED", st == 200 and b["data"]["status"] == "CLOSED", b)
check("dispute.resolved -> escrow REFUND_PENDING", until(lambda: order_status(buyer, oid) == "REFUND_PENDING", 30) is True,
      order_status(buyer, oid))
check("escrow recorded the move as dispute_service, one refund",
      psql(f"SELECT count(*) FROM escrow.order_events WHERE order_id='{oid}' AND actor='dispute_service'") == "1"
      and psql(f"SELECT count(*) FROM escrow.refunds WHERE order_id='{oid}' AND reason='dispute_buyer'") == "1")

# ---------------- withdraw -> window reopens ----------------
buyer2, oid2 = paid_order()
_, _, case2 = dispute(buyer2, oid2, "other")
st, b = call(DISPUTE, "POST", f"/cases/{case2['case_no']}/withdraw", None, buyer2)
check("buyer withdraws -> case WITHDRAWN", st == 200 and b["data"]["status"] == "WITHDRAWN", b)
check("dispute.withdrawn -> escrow back to CLAIM_WINDOW", until(lambda: order_status(buyer2, oid2) == "CLAIM_WINDOW", 30) is True)

# ---------------- fix offer accepted -> escrow completes ----------------
buyer3, oid3 = paid_order()
_, _, case3 = dispute(buyer3, oid3)
due = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(time.time() + 3 * 86400))
st, b = call(DISPUTE, "POST", f"/cases/{case3['case_no']}/seller-response",
             {"action": "offer", "message": "I will ship the missing src/ folder", "fix_due_at": due}, seller)
check("seller offers a fix -> NEGOTIATING", st == 200 and b["data"]["status"] == "NEGOTIATING", b)
st, b = call(DISPUTE, "POST", f"/cases/{case3['case_no']}/offer-response", {"decision": "accept"}, seller)
check("seller cannot accept their own offer (403)", st == 403, b)
st, b = call(DISPUTE, "POST", f"/cases/{case3['case_no']}/offer-response", {"decision": "accept", "message": "OK"}, buyer3)
check("buyer accepts -> case CLOSED", st == 200 and b["data"]["status"] == "CLOSED", b)
check("dispute.resolved favor_seller -> escrow COMPLETED", until(lambda: order_status(buyer3, oid3) == "COMPLETED", 30) is True)

# ---------------- Phase 3: staff review -> appeal window -> money ----------------
RATIONALE = "The build log the buyer attached shows src/ is missing from the archive; the listing promises full source."
mod, mod2 = str(uuid.uuid4()), str(uuid.uuid4())


def staff(method, path, body, account, roles="MODERATOR"):
    return call(DISPUTE, method, path, body, account, roles)


def case_status(buyer, no):
    return call(DISPUTE, "GET", f"/cases/{no}", None, buyer)[1].get("data", {}).get("case", {}).get("status")


def contested(a=None, price=PRICE_VND):
    b, o = paid_order(a, price)
    _, _, c = dispute(b, o)
    call(DISPUTE, "POST", f"/cases/{c['case_no']}/seller-response",
         {"action": "contest", "message": "It builds with Node 20, as the page says"}, seller)
    return b, o, c["case_no"]


buyer4, oid4, no4 = contested()
check("asset-worker: no such asset -> nothing to check -> IN_REVIEW at once", until(lambda: case_status(buyer4, no4) == "IN_REVIEW", 40) is True,
      case_status(buyer4, no4))
st, b = staff("GET", "/staff/queue", None, mod)
check("moderator queue lists the case", st == 200 and any(c["case_no"] == no4 for c in b["data"]["cases"]), b)
st, _ = call(DISPUTE, "GET", "/staff/queue", None, buyer4)
check("non-staff queue -> 403", st == 403)
st, b = staff("POST", f"/staff/cases/{no4}/claim", None, seller)
check("spec 10: moderator who is the seller cannot claim (403)", st == 403, b)
st, b = staff("POST", f"/staff/cases/{no4}/decide", {"outcome": "favor_buyer", "rationale": RATIONALE}, mod)
check("deciding without a claim -> 409 NOT_CLAIMED", st == 409 and b["error"]["code"] == "NOT_CLAIMED", b)
st, b = staff("POST", f"/staff/cases/{no4}/claim", None, mod)
check("moderator claims", st == 200 and b["data"]["assigned_to"] == mod, b)
st, b = staff("POST", f"/staff/cases/{no4}/claim", None, mod2)
check("another moderator -> 409 CLAIMED", st == 409 and b["error"]["code"] == "CLAIMED", b)
st, b = staff("POST", f"/staff/cases/{no4}/decide", {"outcome": "favor_buyer", "rationale": "because"}, mod)
check("spec 12: rationale under 50 chars -> 400", st == 400, b)
st, b = staff("POST", f"/staff/cases/{no4}/decide", {"outcome": "favor_buyer", "rationale": RATIONALE}, mod)
check("moderator rules favor_buyer -> APPEAL_WINDOW", st == 200 and b["data"]["status"] == "APPEAL_WINDOW", b)
st, b = call(DISPUTE, "GET", f"/cases/{no4}", None, seller)
dv = b["data"]["decisions"]
check("parties read outcome + rationale, not who decided", len(dv) == 1 and dv[0]["rationale"] == RATIONALE
      and "decided_by" not in dv[0], dv)
time.sleep(3)
check("spec 14: escrow still DISPUTED during the appeal window (dispute.decided moves no money)",
      order_status(buyer4, oid4) == "DISPUTED" and psql(
          f"SELECT count(*) FROM dispute.outbox WHERE routing_key='dispute.decided' AND payload->>'case_no'='{no4}'") == "1")
check("spec 13: window ends -> CLOSED", until(lambda: case_status(buyer4, no4) == "CLOSED", 60) is True, case_status(buyer4, no4))
check("dispute.resolved -> escrow refunds the buyer", until(lambda: order_status(buyer4, oid4) == "REFUND_PENDING", 30) is True,
      order_status(buyer4, oid4))
check("dispute.resolved published exactly once",
      psql(f"SELECT count(*) FROM dispute.outbox WHERE routing_key='dispute.resolved' AND payload->>'case_no'='{no4}'") == "1")

# staff evidence link (60s, audited) on the Phase 2 case
st, b = staff("GET", f"/staff/cases/{no}/evidence/{eid}/url", None, mod)
link = b.get("data", {}).get("url", "")
st2, body, h = req("GET", "http://localhost:28087" + link, None, {})
check("staff 60s link opens the evidence without a session", st == 200 and st2 == 200 and body == log, (st, st2))
check("link use audited to the moderator", psql(
    f"SELECT count(*) FROM dispute.evidence_access WHERE evidence_id='{eid}' AND account_id='{mod}' AND role='moderator'") == "1")
st, _ = call(DISPUTE, "GET", f"/staff/cases/{no}/evidence/{eid}/url", None, buyer)
check("parties get no staff link (403)", st == 403)
st2, _, _ = req("GET", "http://localhost:28087" + link[:-4] + ("AAAA" if not link.endswith("AAAA") else "BBBB"), None, {})
check("edited link -> 404", st2 == 404)

# above the moderator limit: admin + second admin, then both parties accept
admin1, admin2 = str(uuid.uuid4()), str(uuid.uuid4())
buyer5, oid5, no5 = contested(big_asset, BIG_VND)
until(lambda: case_status(buyer5, no5) == "IN_REVIEW", 40)
staff("POST", f"/staff/cases/{no5}/claim", None, mod)
st, b = staff("POST", f"/staff/cases/{no5}/decide", {"outcome": "favor_seller", "rationale": RATIONALE}, mod)
check("spec 11: moderator above 2.000.000 VND -> 403", st == 403, b)
psql(f"UPDATE dispute.cases SET assigned_at = now() - interval '3 hours' WHERE case_no = '{no5}'")  # let the claim lapse
staff("POST", f"/staff/cases/{no5}/claim", None, admin1, "ADMIN")
st, b = staff("POST", f"/staff/cases/{no5}/decide", {"outcome": "favor_seller", "rationale": RATIONALE}, admin1, "ADMIN")
check("admin ruling waits for a second approver", st == 200 and b["data"]["status"] == "AWAITING_APPROVAL", b)
st, b = staff("POST", f"/staff/cases/{no5}/approve", {"decision": "approve"}, admin1, "ADMIN")
check("self-approval -> 403", st == 403, b)
st, b = staff("POST", f"/staff/cases/{no5}/approve", {"decision": "approve"}, admin2, "ADMIN")
check("second admin approves -> APPEAL_WINDOW", st == 200 and b["data"]["status"] == "APPEAL_WINDOW", b)
check("decision carries both admins", psql(f"""SELECT count(*) FROM dispute.decisions d JOIN dispute.cases c ON c.id = d.case_id
      WHERE c.case_no = '{no5}' AND d.decided_by = '{admin1}' AND d.second_approver = '{admin2}'""") == "1")
call(DISPUTE, "POST", f"/cases/{no5}/accept-decision", None, buyer5)
st, b = call(DISPUTE, "POST", f"/cases/{no5}/accept-decision", None, seller)
check("both parties accept -> CLOSED without waiting", st == 200 and b["data"]["status"] == "CLOSED", b)
check("favor_seller -> escrow COMPLETED", until(lambda: order_status(buyer5, oid5) == "COMPLETED", 30) is True,
      order_status(buyer5, oid5))

# ---------------- Phase 4: deterministic branch over the real sealed original ----------------
ASSETS = "http://localhost:28082/api/v1/assets"
MQ = "http://localhost:25673/api"
MQ_AUTH = {"Authorization": "Basic " + base64.b64encode(b"guest:guest").decode(), "Content-Type": "application/json"}
SELLER_WALLET = "0x" + "ab" * 20
TOPIC_ANALYSIS_REQUESTED = "dispute.analysis_requested"


def publish(exchange, key, payload):
    req("POST", f"{MQ}/exchanges/%2F/{exchange}/publish", {"properties": {}, "routing_key": key,
        "payload": json.dumps(payload), "payload_encoding": "string"}, MQ_AUTH)


def sealed_asset(owner):
    """Upload a real zip, let detection PASS, wait until asset-worker sealed the original."""
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        z.writestr("README.md", "# Dispute kit")
        z.writestr("src/app.ts", f"export const id = '{uuid.uuid4()}'")
    data = buf.getvalue()
    h = headers(owner, "FREELANCER", SELLER_WALLET)
    st, b, _ = req("POST", ASSETS, {"title": "Dispute kit", "category": "ui-kit", "asset_type": "template_web",
                                    "file_name": "kit.zip", "file_size": len(data)}, h)
    d = json.loads(b)["data"]
    aid = d["asset"]["id"]
    _, _, ph = req("PUT", d["upload"]["parts"][0]["url"], data, {}, raw=True)
    req("POST", f"{ASSETS}/{aid}/upload-complete", {"parts": [{"n": 1, "etag": ph["ETag"].strip('"')}]}, h)
    until(lambda: psql(f"SELECT status FROM assets WHERE id='{aid}'") == "DETECTING", 60)
    publish("asset.events", "detection.completed", {"asset_id": aid, "verdict": "PASS"})
    until(lambda: psql(f"SELECT original_key IS NOT NULL FROM assets WHERE id='{aid}'") == "t", 60)
    return aid


def analyses(no, account):
    return call(DISPUTE, "GET", f"/cases/{no}", None, account, "MODERATOR")[1].get("data", {}).get("analyses", [])


owner6 = str(uuid.uuid4())
a6 = sealed_asset(owner6)
check("setup: real bundle uploaded, PASS, sealed by asset-worker",
      psql(f"SELECT original_key IS NOT NULL FROM assets WHERE id='{a6}'") == "t")
offer(PRICE_VND, a6, owner6)
b6, o6 = paid_order(a6)
_, _, c6 = dispute(b6, o6)
no6 = c6["case_no"]
t0 = time.time()
call(DISPUTE, "POST", f"/cases/{no6}/seller-response", {"action": "contest", "message": "Builds fine with Node 20"}, owner6)
check("intact original: asset-worker re-check -> IN_REVIEW well before the 60s timeout",
      until(lambda: case_status(b6, no6) == "IN_REVIEW", 50) is True and time.time() - t0 < 50, case_status(b6, no6))
an = analyses(no6, mod)
f = an[0]["findings"] if an else {}
check("rules saw decrypt ok, archive ok, same canonical hash, clean scan -> insufficient",
      len(an) == 1 and an[0]["source"] == "deterministic_rules" and an[0]["recommendation"] == "insufficient"
      and f.get("decrypt_ok") and f.get("archive_ok") and f.get("hash_matches") and f.get("scan_ok") and not f.get("malware"), an)
case6_id = psql(f"SELECT id FROM dispute.cases WHERE case_no='{no6}'")
publish("fdasmart.events", "ai.dispute_analyzed", {"event_id": str(uuid.uuid4()), "case_id": case6_id,
        "model_version": "stub-0", "recommendation": "favor_seller", "confidence": 0.99, "findings": {"summary": "looks fine"}})
check("spec 9: AI 0.99 favor_seller is stored for staff", until(lambda: len(analyses(no6, mod)) == 2, 20) is True)
time.sleep(2)
check("spec 9: ... and never moves the case", case_status(b6, no6) == "IN_REVIEW")
staff("POST", f"/staff/cases/{no6}/claim", None, mod)
st, b = staff("POST", f"/staff/cases/{no6}/decide", {"outcome": "favor_buyer", "rationale": RATIONALE}, mod)
check("moderator overrules the AI; disagreement recorded (spec 28 metric input)", st == 200 and psql(
    f"SELECT ai_agreed FROM dispute.decisions WHERE case_id='{case6_id}'") == "f", b)

owner7 = str(uuid.uuid4())
a7 = sealed_asset(owner7)
key7 = psql(f"SELECT original_key FROM assets WHERE id='{a7}'")
subprocess.run(["docker", "exec", "p3e2e-minio-1", "mc", "alias", "set", "e", "http://localhost:9000", "prova", "prova-dev-secret"],
               capture_output=True)
tamper = subprocess.run(["docker", "exec", "-i", "p3e2e-minio-1", "mc", "pipe", f"e/asset-originals/{key7}"],
                        input=b"PRV1" + uuid.uuid4().bytes * 64, capture_output=True)
check("setup: sealed original overwritten in MinIO (simulated tampering)", tamper.returncode == 0, tamper.stderr[:200])
offer(PRICE_VND, a7, owner7)
b7, o7 = paid_order(a7)
_, _, c7 = dispute(b7, o7, "corrupted_file")
no7 = c7["case_no"]
call(DISPUTE, "POST", f"/cases/{no7}/seller-response", {"action": "contest", "message": "Works on my machine"}, owner7)
check("spec 8: tampered original -> R1 decides for the buyer -> APPEAL_WINDOW",
      until(lambda: case_status(b7, no7) == "APPEAL_WINDOW", 50) is True, case_status(b7, no7))
check("rule decision: no person, rule id + version", psql(f"""SELECT decided_via || '|' || rule_id || '|' || outcome
      FROM dispute.decisions d JOIN dispute.cases c ON c.id = d.case_id WHERE c.case_no = '{no7}' AND d.decided_by IS NULL""")
      == "deterministic_rule|R1_HASH_MISMATCH@v1|favor_buyer")
st, b = call(DISPUTE, "GET", f"/cases/{no7}", None, owner7)
check("the seller reads the automatic rationale", "R1_HASH_MISMATCH" in b["data"]["decisions"][0]["rationale"], b)
check("escrow waits out the appeal window, then refunds", order_status(b7, o7) == "DISPUTED"
      and until(lambda: order_status(b7, o7) == "REFUND_PENDING", 60) is True, order_status(b7, o7))

admin = str(uuid.uuid4())
st, b = staff("GET", "/staff/metrics", None, admin, "ADMIN")
m = b.get("data", {})
check("admin metrics: AI agreement measured, rule decisions counted", st == 200 and m["ai_comparable"] >= 1
      and m["decisions_by_via"].get("deterministic_rule", 0) >= 1 and isinstance(m.get("backlog"), dict), b)
st, _ = staff("GET", "/staff/metrics", None, mod)
check("moderators get no metrics (403)", st == 403)

# ---------------- Phase 5: violation reports (dispute-4, 5, 7) ----------------
MAILHOG = "http://localhost:28025/api/v2/messages"
GATEWAY = "http://localhost:28080/api/v1"
STATEMENT = "This UI kit copies my published Figma library screen by screen."


def rnd_ip():
    return "10.%d.%d.%d" % tuple(uuid.uuid4().bytes[:3])


def report(asset_id, account=None, email=None, rights=False, ip=None, base=DISPUTE, claim="copyright"):
    body = {"claim_type": claim, "is_rights_holder": rights, "original_url": "https://example.com/original",
            "statement": STATEMENT, "good_faith_ack": True}
    if email:
        body["email"] = email
    h = headers(account) if account else {"Content-Type": "application/json"}
    h["X-Forwarded-For"] = ip or rnd_ip()  # the gateway stamps this; direct calls set it
    st, b, _ = req("POST", f"{base}/assets/{asset_id}/reports", body, h)
    try:
        return st, json.loads(b)
    except ValueError:
        return st, {}


def mail_token(email):
    def find():
        st, b, _ = req("GET", MAILHOG + "?limit=100")
        for m in (json.loads(b).get("items", []) if st == 200 else []):
            if email in " ".join(m["Raw"]["To"]):
                body = m["Content"]["Body"]
                return body[body.find("token=") + 6:].split()[0]
    return until(find, 20)


def sale(aid):
    return psql(f"SELECT sale_status FROM assets WHERE id='{aid}'")


def on_offer(aid):
    return psql(f"SELECT listed FROM escrow.offers WHERE asset_id='{aid}'")


def listed_asset():
    """A real sealed asset put on sale through asset-service (on-chain registration stubbed)."""
    owner = str(uuid.uuid4())
    aid = sealed_asset(owner)
    psql(f"UPDATE assets SET status='REGISTERED', price_vnd=250000, price_avax_wei=1000000000000000 WHERE id='{aid}'")
    req("POST", f"{ASSETS}/{aid}/list", None, headers(owner, "FREELANCER", SELLER_WALLET))
    until(lambda: psql(f"SELECT count(*) FROM dispute.assets WHERE asset_id='{aid}'") == "1", 30)
    return aid, owner


def vio(no, col):
    return psql(f"SELECT {col} FROM dispute.cases WHERE case_no='{no}'")


a8, owner8 = listed_asset()
check("setup: listed asset projected into dispute-service and escrow",
      psql(f"SELECT count(*) FROM dispute.assets WHERE asset_id='{a8}'") == "1" and until(lambda: on_offer(a8) == "t", 30) is True)
guest_mail = f"guest-{uuid.uuid4().hex[:8]}@example.com"
st, b = report(a8, email=guest_mail)
check("spec 15: a guest's report waits for email confirmation (202)",
      st == 202 and b.get("data", {}).get("status") == "awaiting_email_confirmation", b)
check("spec 15: ... and reaches no case yet", psql(f"SELECT count(*) FROM dispute.cases WHERE asset_id='{a8}'") == "0")
r1 = str(uuid.uuid4())
st, b = report(a8, r1)
no8 = b.get("data", {}).get("case_no", "")
check("a signed-in report opens a violation case (201)", st == 201 and no8.startswith("VIO-"), b)
check("asset-worker re-checks the sealed original -> IN_REVIEW", until(lambda: case_status(r1, no8) == "IN_REVIEW", 50) is True,
      case_status(r1, no8))
token = mail_token(guest_mail)
st, b, _ = req("POST", f"{DISPUTE}/reports/verify-email", {"token": token}, {"Content-Type": "application/json"})
check("spec 16: the Mailhog link confirms the guest report into the same case",
      st == 200 and json.loads(b)["data"]["case_no"] == no8, b[:200])
st, _, _ = req("POST", f"{DISPUTE}/reports/verify-email", {"token": token}, {"Content-Type": "application/json"})
check("the link works once (404 after)", st == 404)
check("spec 16: one case, two reports", psql(f"SELECT count(*) FROM dispute.cases WHERE asset_id='{a8}'") == "1" and
      psql(f"SELECT count(*) FROM dispute.violation_reports r JOIN dispute.cases c ON c.id = r.case_id WHERE c.case_no='{no8}'") == "2")
check("spec 17: two independent reports leave the asset on sale", vio(no8, "frozen_until IS NULL") == "t" and sale(a8) == "LISTED")
report(a8, str(uuid.uuid4()))
check("spec 18: a third independent reporter freezes it -> asset-service pauses the sale",
      until(lambda: sale(a8) == "PAUSED", 30) is True, sale(a8))
check("... escrow stops selling it", until(lambda: on_offer(a8) == "f", 30) is True, on_offer(a8))
check("... the public page is gone", req("GET", f"{ASSETS}/{a8}")[0] == 404)
st, b, _ = req("POST", f"{ASSETS}/{a8}/list", None, headers(owner8, "FREELANCER", SELLER_WALLET))
check("... the seller cannot relist (409 ASSET_FROZEN)", st == 409 and b"ASSET_FROZEN" in b, b[:200])
mod5 = str(uuid.uuid4())
staff("POST", f"/staff/cases/{no8}/claim", None, mod5)
reps = staff("GET", f"/cases/{no8}", None, mod5)[1].get("data", {}).get("reports", [])
guest_ids = [x["id"] for x in reps if x.get("guest")]
st, b = staff("POST", f"/staff/cases/{no8}/decide", {"outcome": "reject_violation", "rationale": RATIONALE,
                                                      "bad_faith_reports": guest_ids}, mod5)
check("spec 20: moderator rejects, guest report marked bad faith", st == 200 and b["data"]["status"] == "REJECTED"
      and len(guest_ids) == 1, b)
check("spec 20: the guest is struck by email hash, not by any account", psql(f"""SELECT count(*) FROM dispute.strikes s
      JOIN dispute.cases c ON c.id = s.case_id WHERE c.case_no='{no8}' AND s.account_id IS NULL AND s.email_hash IS NOT NULL""") == "1")
check("spec 20: the freeze lifts -> back on sale, escrow sells again",
      until(lambda: sale(a8) == "LISTED" and on_offer(a8) == "t", 30) is True, (sale(a8), on_offer(a8)))
st, b = report(a8, owner8)
check("sellers cannot report their own asset (403)", st == 403, b)

a9, _ = listed_asset()
holder = str(uuid.uuid4())
publish("fdasmart.events", "profile.kyc_reviewed", {"account_id": holder, "kyc_status": "approved",
                                                    "at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())})
until(lambda: psql(f"SELECT verified FROM dispute.kyc_accounts WHERE account_id='{holder}'") == "t", 20)
st, b = report(a9, holder, rights=True)
no9 = b.get("data", {}).get("case_no", "")
publish("fdasmart.events", "ai.violation_checked", {"event_id": str(uuid.uuid4()), "case_id": vio(no9, "id"),
        "model_version": "sim-0", "similarity": 0.97, "matches": [{"path": "screens/login.fig", "score": 0.97}]})
check("spec 18: KYC'd rights holder + AI similarity 0.97 -> frozen", until(lambda: sale(a9) == "PAUSED", 30) is True
      and vio(no9, "freeze_reason") == "rights_holder_match", (sale(a9), vio(no9, "freeze_reason")))
check("... the AI score decided nothing", psql(f"""SELECT count(*) FROM dispute.decisions d JOIN dispute.cases c
      ON c.id = d.case_id WHERE c.case_no='{no9}'""") == "0")
check("spec 19: an unhandled freeze lifts itself after FREEZE_MAX (45s) and escalates",
      until(lambda: vio(no9, "escalated_at IS NOT NULL AND frozen_until IS NULL") == "t", 80) is True)
check("... the asset is back on sale", until(lambda: sale(a9) == "LISTED" and on_offer(a9) == "t", 30) is True)

a10 = str(uuid.uuid4())  # projection only: the freeze decision is dispute-service's
publish("fdasmart.events", "asset.listed", {"event_id": str(uuid.uuid4()), "asset_id": a10, "seller_id": str(uuid.uuid4())})
until(lambda: psql(f"SELECT count(*) FROM dispute.assets WHERE asset_id='{a10}'") == "1", 20)
st, b = report(a10, str(uuid.uuid4()))
no10 = b.get("data", {}).get("case_no", "")
publish("fdasmart.events", "ai.violation_checked", {"event_id": str(uuid.uuid4()), "case_id": vio(no10, "id"),
        "model_version": "sim-0", "similarity": 0.99})
until(lambda: psql(f"""SELECT count(*) FROM dispute.analyses a JOIN dispute.cases c ON c.id = a.case_id
      WHERE c.case_no='{no10}' AND a.source='ai'""") == "1", 20)
check("spec 17: similarity 0.99 without a KYC'd rights holder does not freeze", vio(no10, "frozen_at IS NULL") == "t")
st, b = report(a10)
check("a guest must give an email (400)", st == 400, b)
st, b = report(str(uuid.uuid4()), str(uuid.uuid4()))
check("unknown asset (404)", st == 404, b)
ip = rnd_ip()
codes = [report(a10, str(uuid.uuid4()), ip=ip)[0] for _ in range(4)]
check("3 reports per client IP per day, the 4th is 429", codes == [201, 201, 201, 429], codes)
st, b, _ = req("POST", f"{GATEWAY}/assets/{a10}/reports", {"claim_type": "copyright", "is_rights_holder": False,
               "statement": STATEMENT, "good_faith_ack": True, "email": f"gw-{uuid.uuid4().hex[:6]}@example.com"},
               {"Content-Type": "application/json"})
check("gateway routes a guest report to dispute-service", st == 202 or b"too many reports today" in b, b[:200])

# ---------------- Phase 6: enforcement (dispute-6) ----------------
a11, owner11 = listed_asset()
until(lambda: on_offer(a11) == "t", 30)
psql(f"""INSERT INTO accounts (id, email, status) VALUES ('{owner11}', 'seller-{owner11[:8]}@example.com', 'active')""")
bw, ow = paid_order(a11)  # still in its claim window
bc, oc = paid_order(a11)
st, _ = call(ESCROW, "POST", f"/orders/{oc}/confirm", None, bc)
check("setup: one order in its window, one completed with its holdback held", order_status(bw, ow) == "CLAIM_WINDOW"
      and st == 200 and psql(f"SELECT status FROM escrow.holdbacks WHERE order_id='{oc}'") == "HELD")
st, b = report(a11, str(uuid.uuid4()), claim="malware")
no11 = b.get("data", {}).get("case_no", "")
until(lambda: vio(no11, "status") == "IN_REVIEW", 50)
staff("POST", f"/staff/cases/{no11}/claim", None, mod)
st, b = staff("POST", f"/staff/cases/{no11}/decide", {"outcome": "confirm_violation", "rationale": RATIONALE}, mod)
check("moderator confirms the malware report -> CONFIRMED, nothing enforced yet", st == 200 and b["data"]["status"] == "CONFIRMED"
      and sale(a11) == "LISTED", b)
st, b = staff("POST", f"/staff/cases/{no11}/enforce", {"rationale": RATIONALE}, mod)
check("a moderator cannot propose enforcement (403)", st == 403, b)
st, b = staff("POST", f"/staff/cases/{no11}/enforce", {"rationale": RATIONALE}, admin1, "ADMIN")
check("admin proposes enforcement, still CONFIRMED", st == 200 and b["data"]["status"] == "CONFIRMED", b)
st, b = staff("POST", f"/staff/cases/{no11}/approve", {"decision": "approve"}, admin1, "ADMIN")
check("D9: the proposer cannot approve (403)", st == 403, b)
st, b = staff("POST", f"/staff/cases/{no11}/approve", {"decision": "approve"}, admin2, "ADMIN")
check("second admin approves -> enforced, appeal window open", st == 200 and b["data"]["status"] == "APPEAL_WINDOW", b)
check("spec 21: asset-service removed the asset (soft delete, hash kept against re-upload)",
      until(lambda: psql(f"SELECT deleted_at IS NOT NULL AND content_hash IS NOT NULL FROM assets WHERE id='{a11}'") == "t", 30) is True
      and req("GET", f"{ASSETS}/{a11}")[0] == 404)
check("... escrow stops selling it", until(lambda: on_offer(a11) == "f", 30) is True, on_offer(a11))
check("D6: the completed order's held holdback is only pinned during the appeal window",
      until(lambda: psql(f"SELECT action FROM escrow.violation_actions WHERE order_id='{oc}'") == "clawback_pending", 30) is True
      and psql(f"SELECT status FROM escrow.holdbacks WHERE order_id='{oc}'") == "HELD"
      and psql(f"SELECT count(*) FROM escrow.refunds WHERE order_id='{oc}'") == "0")
check("D6: the seller is not suspended before the appeal window ends",
      psql(f"SELECT status FROM accounts WHERE id='{owner11}'") == "active")
vid = vio(no11, "id")
sys_case = lambda: psql(f"SELECT case_no FROM dispute.cases WHERE parent_case_id='{vid}' AND kind='system_dispute'")
check("spec 21: the order in its window -> DISPUTED -> system dispute decided by R7 for the buyer",
      until(lambda: sys_case() != "", 30) is True and psql(f"""SELECT d.rule_id || '|' || d.outcome FROM dispute.decisions d
      JOIN dispute.cases c ON c.id = d.case_id WHERE c.case_no='{sys_case()}'""") == "R7_ASSET_REMOVED_FOR_VIOLATION@v1|favor_buyer",
      sys_case())
check("... the buyer is refunded after the window", until(lambda: order_status(bw, ow) == "REFUND_PENDING", 60) is True,
      order_status(bw, ow))
check("spec 21: the seller is struck", psql(f"""SELECT count(*) FROM dispute.strikes WHERE account_id='{owner11}'
      AND subject='seller_violation'""") == "1")
check("seller.risk_tier_raised -> escrow keeps a bigger holdback", until(lambda: psql(
      f"SELECT tier FROM escrow.seller_risk WHERE seller_id='{owner11}'") == "1", 30) is True)
bn, on = paid_order(offer(PRICE_VND, None, owner11))
check("... on the seller's next sale (30%)", psql(f"SELECT holdback_amount FROM escrow.orders WHERE id='{on}'")
      == str(PRICE_VND * 92 // 100 * 30 // 100), psql(f"SELECT holdback_amount FROM escrow.orders WHERE id='{on}'"))
enforced = psql(f"SELECT payload FROM dispute.outbox WHERE routing_key='violation.enforced' AND payload->>'case_no'='{no11}'")
publish("fdasmart.events", "violation.enforced", json.loads(enforced))
time.sleep(4)
check("spec 22: a redelivered violation.enforced changes nothing", psql(f"""SELECT count(*) FROM dispute.cases
      WHERE parent_case_id='{vid}'""") == "1" and psql(f"SELECT count(*) FROM escrow.violation_actions WHERE case_id='{vid}'") == "2"
      and psql(f"SELECT count(*) FROM dispute.strikes WHERE account_id='{owner11}'") == "1")
check("the violation case closes after its window, with no dispute.resolved of its own",
      until(lambda: vio(no11, "status") == "CLOSED", 60) is True and psql(
          f"SELECT count(*) FROM dispute.outbox WHERE routing_key='dispute.resolved' AND payload->>'case_no'='{no11}'") == "0")
check("spec 21: violation.closed -> the pinned holdback is clawed back (whole payment)",
      until(lambda: psql(f"SELECT count(*) FROM escrow.refunds WHERE order_id='{oc}' AND reason='clawback' AND amount={PRICE_VND}") == "1", 30) is True
      and psql(f"SELECT status FROM escrow.holdbacks WHERE order_id='{oc}'") == "CLAWED_BACK"
      and psql(f"SELECT action FROM escrow.violation_actions WHERE order_id='{oc}'") == "clawed_back")
check("spec 23: strikes at the threshold -> user-service suspends the seller once the window ended",
      until(lambda: psql(f"SELECT status FROM accounts WHERE id='{owner11}'") == "suspended", 30) is True)

# ---------------- Phase 7: timeline + anchoring (dispute-8) ----------------
VERIFY = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "..", "dispute-service", "scripts", "verify_proof.py")
ANVIL_RPC = "http://localhost:8545"
ANCHOR_ADDR = "0x23618e81E3f5cdF7f54C3d65f7FBc0aBf5B21E8f"  # Anvil dev account #8 (compose.e2e ANCHOR_PRIVATE_KEY)


def proof(no):
    st, b, _ = req("GET", f"{GATEWAY}/cases/{no}/proof")
    return st, (json.loads(b).get("data", {}) if st == 200 else {})


def anchored(no):
    evs = proof(no)[1].get("events", [])
    return bool(evs) and all((e.get("anchor") or {}).get("status") == "ANCHORED" for e in evs)


def verify(arg_list):
    r = subprocess.run([sys.executable, VERIFY, "--rpc", ANVIL_RPC, "--anchor-address", ANCHOR_ADDR] + arg_list,
                       capture_output=True, text=True)
    return r.returncode, r.stdout + r.stderr


subprocess.run(["docker", "restart", "p3e2e-dispute-worker-1"], capture_output=True)  # every job runs once at start
check("spec 8: dispute-worker batches the events, blockchain-service anchors the root on Anvil",
      until(lambda: anchored(no11) and anchored(no4), 90, 3) is True, proof(no11)[1].get("events", [{}])[-1].get("anchor"))
st, p11 = proof(no11)
raw11 = json.dumps(p11)
check("the proof is public (no sign-in) and carries no account ids", st == 200 and len(p11["events"]) >= 5
      and owner11 not in raw11 and admin1 not in raw11 and mod not in raw11, st)
code, out = verify(["--api", "http://localhost:28080", no11])
check("scripts/verify_proof.py: hash chain + Merkle path + anchor tx on Anvil -> VERIFIED (exit 0)",
      code == 0 and "VERIFIED" in out, out[-400:])
st, b = call(DISPUTE, "GET", f"/cases/{no4}/timeline", None, seller)
check("timeline for a party: actions, summaries, hashes, explorer link", st == 200 and b["data"]["events"][0]["anchor"]["explorer_url"]
      .endswith(b["data"]["events"][0]["anchor"]["tx_hash"]) and "public_summary" in b["data"]["events"][0], b)
st, _ = call(DISPUTE, "GET", f"/cases/{no4}/timeline", None, str(uuid.uuid4()))
check("timeline for a stranger -> 404", st == 404)
check("timeline through the gateway needs sign-in (401)", req("GET", f"{GATEWAY}/cases/{no4}/timeline")[0] == 401)

c4 = psql(f"SELECT id FROM dispute.cases WHERE case_no='{no4}'")
psql(f"""BEGIN; ALTER TABLE dispute.case_events DISABLE TRIGGER case_events_append_only;
     UPDATE dispute.case_events SET public_summary = 'Decision issued: favor_seller' WHERE case_id='{c4}'
       AND public_summary = 'Decision issued: favor_buyer';
     ALTER TABLE dispute.case_events ENABLE TRIGGER case_events_append_only; COMMIT;""")
with tempfile.NamedTemporaryFile("w", suffix=".json", delete=False, encoding="utf-8") as f:
    json.dump(proof(no4)[1], f)
code, out = verify(["--file", f.name])
os.unlink(f.name)
check("spec 26: a case_event edited in the DB -> the independent check fails (exit 1)",
      code == 1 and "history edited" in out, out[-400:])

# ---------------- Phase 8: appeals (dispute-9) ----------------
APPEAL = "I attached the full build log after the ruling: the archive builds with Node 20 exactly as the listing says, src/ is there."


def evidence_text(no, who, text="Build log after the ruling: " + uuid.uuid4().hex):
    st, b = call(DISPUTE, "POST", f"/cases/{no}/evidence", {"kind": "text", "text": text}, who)
    return b.get("data", {}).get("evidence", {}).get("id")


b13, o13, no13 = contested()
until(lambda: case_status(b13, no13) == "IN_REVIEW", 40)
staff("POST", f"/staff/cases/{no13}/claim", None, mod)
staff("POST", f"/staff/cases/{no13}/decide", {"outcome": "favor_buyer", "rationale": RATIONALE}, mod)
st, b = call(DISPUTE, "POST", f"/cases/{no13}/appeals", {"reason": APPEAL, "evidence_ids": []}, seller)
check("spec 24: an appeal without new evidence -> 400", st == 400, b)
ev13 = evidence_text(no13, seller)
st, b = call(DISPUTE, "POST", f"/cases/{no13}/appeals", {"reason": APPEAL, "evidence_ids": [ev13]}, b13)
check("the winning buyer cannot appeal (403)", st == 403, b)
st, b = call(DISPUTE, "POST", f"/cases/{no13}/appeals", {"reason": APPEAL, "evidence_ids": [ev13]}, seller)
check("the losing seller appeals with new evidence -> APPEALED", st == 200 and b["data"]["status"] == "APPEALED", b)
st, b = call(DISPUTE, "POST", f"/cases/{no13}/appeals", {"reason": APPEAL, "evidence_ids": [ev13]}, seller)
check("spec 24: a second appeal by the same party -> 409", st == 409 and b["error"]["code"] == "ALREADY_APPEALED", b)
time.sleep(25)  # APPEAL_WINDOW=20s
check("the old window passes: still APPEALED, escrow still DISPUTED, no dispute.resolved",
      case_status(b13, no13) == "APPEALED" and order_status(b13, o13) == "DISPUTED" and psql(
          f"SELECT count(*) FROM dispute.outbox WHERE routing_key='dispute.resolved' AND payload->>'case_no'='{no13}'") == "0")
st, b = staff("POST", f"/staff/cases/{no13}/claim", None, mod)
check("spec 24: the first decider (a moderator) cannot review the appeal (403)", st == 403, b)
admin4 = str(uuid.uuid4())
st, b = staff("POST", f"/staff/cases/{no13}/claim", None, admin4, "ADMIN")
check("a fresh admin takes the appeal -> IN_APPEAL_REVIEW", st == 200 and b["data"]["status"] == "IN_APPEAL_REVIEW", b)
st, b = staff("POST", f"/staff/cases/{no13}/decide", {"outcome": "favor_seller", "rationale": RATIONALE}, admin4, "ADMIN")
check("spec 25: appeal overturns -> FINAL", st == 200 and b["data"]["status"] == "FINAL", b)
check("spec 25: dispute.resolved follows the new decision -> escrow COMPLETED",
      until(lambda: order_status(b13, o13) == "COMPLETED", 30) is True, order_status(b13, o13))

a14, owner14 = listed_asset()
until(lambda: on_offer(a14) == "t", 30)
b14, o14 = paid_order(a14)
st, b = report(a14, str(uuid.uuid4()), claim="malware")
no14 = b.get("data", {}).get("case_no", "")
until(lambda: vio(no14, "status") == "IN_REVIEW", 50)
staff("POST", f"/staff/cases/{no14}/claim", None, mod)
staff("POST", f"/staff/cases/{no14}/decide", {"outcome": "confirm_violation", "rationale": RATIONALE}, mod)
staff("POST", f"/staff/cases/{no14}/enforce", {"rationale": RATIONALE}, admin1, "ADMIN")
staff("POST", f"/staff/cases/{no14}/approve", {"decision": "approve"}, admin2, "ADMIN")
vid14 = vio(no14, "id")
child14 = lambda: psql(f"SELECT case_no || '|' || status FROM dispute.cases WHERE parent_case_id='{vid14}'")
until(lambda: child14().endswith("APPEAL_WINDOW"), 30)
st, b = call(DISPUTE, "POST", f"/cases/{no14}/appeals", {"reason": APPEAL, "evidence_ids": [evidence_text(no14, owner14)]}, owner14)
check("the struck seller appeals the enforcement -> APPEALED", st == 200 and b["data"]["status"] == "APPEALED", b)
time.sleep(25)
check("the R7 order waits for the violation's appeal: child still in its window, escrow DISPUTED",
      child14().endswith("APPEAL_WINDOW") and order_status(b14, o14) == "DISPUTED", child14())
for who in (admin1, admin2):
    st, _ = staff("POST", f"/staff/cases/{no14}/claim", None, who, "ADMIN")
    check("spec 24: an enforcing admin cannot review the appeal (403)", st == 403)
staff("POST", f"/staff/cases/{no14}/claim", None, admin4, "ADMIN")
st, b = staff("POST", f"/staff/cases/{no14}/decide", {"outcome": "reject_violation", "rationale": RATIONALE}, admin4, "ADMIN")
check("spec 25: the appeal overturns the violation -> FINAL", st == 200 and b["data"]["status"] == "FINAL", b)
check("spec 25: the seller's strike is revoked", psql(f"""SELECT count(*) FROM dispute.strikes
      WHERE case_id='{vid14}' AND revoked_at IS NOT NULL""") == "1")
check("violation.restored -> asset-service brings the asset back, paused",
      until(lambda: psql(f"SELECT deleted_at IS NULL FROM assets WHERE id='{a14}'") == "t", 30) is True and sale(a14) == "PAUSED")
st, _, _ = req("POST", f"{ASSETS}/{a14}/list", None, headers(owner14, "FREELANCER", SELLER_WALLET))
check("... the seller relists it and escrow sells it again", st == 200 and until(lambda: on_offer(a14) == "t", 30) is True, st)
check("... escrow resets the seller's tier", until(lambda: psql(
      f"SELECT tier FROM escrow.seller_risk WHERE seller_id='{owner14}'") == "0", 30) is True)
check("the R7 order is withdrawn back to its claim window, nothing refunded",
      until(lambda: order_status(b14, o14) == "CLAIM_WINDOW", 30) is True and child14().endswith("WITHDRAWN")
      and psql(f"SELECT count(*) FROM escrow.refunds WHERE order_id='{o14}'") == "0", (order_status(b14, o14), child14()))

# ---------------- verified escrow P5: EIP-712 signed decisions, demo clock fan-out ----------------
# The stack keeps DISPUTE_DECISION_SIGNATURE off (the earlier phases decide unsigned); a signature that
# is sent is still verified. Signing is done by Foundry's cast, a third implementation next to
# dispute-service (Go) and the viem vectors in internal/eip712. The wallet key is fresh per run.
FOUNDRY = ["docker", "run", "--rm", "--entrypoint", "cast", "ghcr.io/foundry-rs/foundry:latest"]
# EIP712Domain as the server's typed data has it (P6: + the per-environment salt), in EIP-712 field order.
DOMAIN_FIELDS = [("name", "string"), ("version", "string"), ("chainId", "uint256"), ("verifyingContract", "address"),
                 ("salt", "bytes32")]


def cast(*args):
    return subprocess.run(FOUNDRY + list(args), capture_output=True, text=True).stdout.strip()


def sign_typed(td, key, **message):
    td = json.loads(json.dumps(td))
    td["types"]["EIP712Domain"] = [{"name": n, "type": t} for n, t in DOMAIN_FIELDS if n in td["domain"]]
    td["message"].update(message)
    return cast("wallet", "sign", "--data", json.dumps(td), "--private-key", key)


def nonce128():
    return str(int.from_bytes(os.urandom(16), "big"))


key15 = "0x" + os.urandom(32).hex()
addr15 = cast("wallet", "address", "--private-key", key15)
arb15, adm15a, adm15b = str(uuid.uuid4()), str(uuid.uuid4()), str(uuid.uuid4())
st, b = staff("GET", f"/staff/arbiter-wallets/typed-data?wallet={addr15}", None, arb15)
check("P5: registration typed data for staff (accountId from the gateway identity)", st == 200
      and b["data"]["primaryType"] == "ArbiterRegistration" and b["data"]["domain"]["name"] == "Prova arbiter-registration", b)
reg_td, n15, dl15 = b["data"], nonce128(), int(time.time()) + 600
reg15 = {"wallet": addr15, "nonce": n15, "deadline": dl15, "signature": sign_typed(reg_td, key15, nonce=n15, deadline=dl15)}
st, b = call(DISPUTE, "POST", "/staff/arbiter-wallets", reg15, str(uuid.uuid4()), "CLIENT")
check("P5: a non-staff account cannot register a wallet (403)", st == 403, b)
st, b = staff("POST", "/staff/arbiter-wallets", dict(reg15, wallet="0x" + "11" * 20), arb15)
check("P5: a proof signed for another wallet -> 403 SIGNER_NOT_ALLOWED", st == 403 and b["error"]["code"] == "SIGNER_NOT_ALLOWED", b)
st, b = staff("POST", "/staff/arbiter-wallets", reg15, arb15)
check("P5: staff registers a wallet with a cast-signed EIP-712 proof -> 201 pending",
      st == 201 and b.get("data", {}).get("state") == "pending" and b["data"]["address"] == addr15.lower(), b)
wid15 = b.get("data", {}).get("id")
st, b = staff("POST", "/staff/arbiter-wallets", reg15, arb15)
check("P5: the same registration again -> 409", st == 409, b)
st, b = staff("POST", f"/staff/arbiter-wallets/{wid15}/approve", None, arb15, "ADMIN")
check("P5: nobody approves their own wallet (403)", st == 403, b)
st, b = staff("POST", f"/staff/arbiter-wallets/{wid15}/approve", None, mod)
check("P5: a moderator cannot approve wallets (403)", st == 403, b)
st, b = staff("POST", f"/staff/arbiter-wallets/{wid15}/approve", None, adm15a, "ADMIN")
check("P5: a second admin approves -> active", st == 200 and b["data"]["state"] == "active" and b["data"]["approved_by"] == adm15a, b)

buyer15, oid15, no15 = contested()
check("P5: contested case reaches IN_REVIEW", until(lambda: case_status(buyer15, no15) == "IN_REVIEW", 40) is True)
staff("POST", f"/staff/cases/{no15}/claim", None, arb15)
st, b = staff("GET", f"/staff/cases/{no15}/typed-data?action=decide&outcome=favor_buyer", None, arb15)
msg15 = b.get("data", {}).get("message", {})
case_hex15 = psql(f"SELECT replace(id::text, '-', '') FROM dispute.cases WHERE case_no='{no15}'")
check("P5: decision typed data binds the case, the order amount and the evidence hash",
      st == 200 and msg15.get("amount") == str(PRICE_VND) and msg15.get("currency") == "VND"
      and msg15.get("caseId", "").endswith(case_hex15) and len(case_hex15) == 32, b)
st, _ = call(DISPUTE, "GET", f"/staff/cases/{no15}/typed-data?action=decide&outcome=favor_buyer", None, buyer15)
check("P5: a party cannot fetch the staff signing payload (403)", st == 403)
n, dl = nonce128(), int(time.time()) + 600
sig15 = {"nonce": n, "deadline": dl, "signature": sign_typed(b["data"], key15, nonce=n, deadline=dl),
         "evidence_hash": msg15.get("evidenceHash")}
st, b = staff("POST", f"/staff/cases/{no15}/decide", {"outcome": "favor_seller", "rationale": RATIONALE, "signature": sig15}, arb15)
check("P5: a buyer ruling's signature sent with favor_seller -> 403 SIGNER_NOT_ALLOWED",
      st == 403 and b["error"]["code"] == "SIGNER_NOT_ALLOWED", b)
st, b = staff("POST", f"/staff/cases/{no15}/decide", {"outcome": "favor_buyer", "rationale": RATIONALE,
              "signature": dict(sig15, deadline=int(time.time()) - 5)}, arb15)
check("P5: a deadline in the past -> 400 SIGNATURE_EXPIRED", st == 400 and b["error"]["code"] == "SIGNATURE_EXPIRED", b)
st, b = staff("POST", f"/staff/cases/{no15}/decide", {"outcome": "favor_buyer", "rationale": RATIONALE, "signature": sig15}, mod2)
check("P5: another moderator holding the signature cannot use it (409 NOT_CLAIMED: role and claim first)",
      st == 409 and b["error"]["code"] == "NOT_CLAIMED", b)
st, b = staff("POST", f"/staff/cases/{no15}/decide", {"outcome": "favor_buyer", "rationale": RATIONALE, "signature": sig15}, arb15)
check("P5: the signed ruling is accepted -> APPEAL_WINDOW", st == 200 and b["data"]["status"] == "APPEAL_WINDOW", b)
st, b = staff("GET", f"/staff/cases/{no15}/signatures", None, adm15b, "ADMIN")
sigs15 = b.get("data", {}).get("signatures", [])
check("P5: the stored signature re-verifies against the arbiter wallet",
      st == 200 and len(sigs15) == 1 and sigs15[0]["valid"] and sigs15[0]["signer_address"] == addr15.lower(), b)
th15 = sigs15[0]["typed_data_hash"][2:] if sigs15 else "x"
check("P5: its typed-data hash is chained (decision_signed event payload)", psql(
      f"""SELECT count(*) FROM dispute.case_events e JOIN dispute.cases c ON c.id = e.case_id
          WHERE c.case_no='{no15}' AND e.action='decision_signed' AND encode(e.payload_hash,'hex')='{th15}'""") == "1")
st, b = staff("POST", f"/staff/arbiter-wallets/{wid15}/revoke", None, adm15b, "ADMIN")
check("P5: an admin revokes the wallet (the row stays)", st == 200 and b["data"]["state"] == "revoked"
      and psql(f"SELECT count(*) FROM dispute.arbiter_wallets WHERE id='{wid15}'") == "1", b)
st, b = staff("GET", f"/staff/cases/{no15}/signatures", None, adm15b, "ADMIN")
check("P5: revoked after signing: the old decision still verifies", st == 200 and b["data"]["signatures"][0]["valid"], b)
st, _, _ = req("DELETE", DISPUTE + "/staff/arbiter-wallets/" + str(wid15), None, headers(adm15b, "ADMIN"))
out = subprocess.run(["docker", "exec", "p3e2e-postgres-1", "psql", "-U", "freelance", "-tAc",
                      f"DELETE FROM dispute.arbiter_wallets WHERE id='{wid15}'"], capture_output=True, text=True)
check("P5: no route deletes a wallet and the DB refuses DELETE", st in (404, 405) and "never deleted" in out.stderr, (st, out.stderr))

# escrow's POST /dev/clock reaches dispute-service through dev.clock_advanced (development/test only)
st, b, _ = req("POST", ESCROW + "/dev/clock", {"advance_seconds": 1}, headers(adm15a, "ADMIN"))
off15 = json.loads(b).get("data", {}).get("offset_seconds") if st == 200 else None
check("P5: escrow /dev/clock -> dispute.dev_clock follows the same offset",
      off15 is not None and until(lambda: psql("SELECT offset_seconds FROM dispute.dev_clock") == str(off15), 20) is True,
      (st, b[:200], psql("SELECT offset_seconds FROM dispute.dev_clock")))

# ---------------- ADR-053: problem reports after completion (post-release claims) ----------------
# The buyer confirmed, the seller was paid; within 14 days a problem is still reported from the order.
# Only the 10% holdback can come back, the staff set the amount, and two admins always sign off.
PNG = bytes.fromhex("89504e470d0a1a0a0000000d4948445200000001000000010806000000"
                    "1f15c4890000000d49444154789c6360000002000154a24f5d0000000049454e44ae426082")
CLAIM_REASON = "The export breaks on large files: the bundled script crashes with an out-of-memory error."


def completed_order():
    b, o = paid_order()
    until(lambda: order_status(b, o) == "CLAIM_WINDOW", 30)
    call(ESCROW, "POST", f"/orders/{o}/confirm", None, b)
    until(lambda: order_status(b, o) == "COMPLETED", 30)
    return b, o


buyer16, oid16 = completed_order()
st, b = call(ESCROW, "GET", f"/orders/{oid16}", None, buyer16)
pr16 = b.get("data", {}).get("post_release") or {}
held16 = pr16.get("max_amount")
check("053: a completed order offers after-purchase protection with the holdback as the ceiling",
      st == 200 and b["data"]["status"] == "COMPLETED" and pr16.get("available") is True and pr16.get("claim_days") == 14
      and held16 == psql(f"SELECT amount FROM escrow.holdbacks WHERE order_id='{oid16}'") and b["data"].get("post_release_claim_days") == 14, b)
st, b = call(ESCROW, "POST", f"/orders/{oid16}/claims", {"category": "not_working", "reason": CLAIM_REASON,
             "requested_amount": str(int(held16) + 1)}, buyer16)
check("053: asking for more than the holdback -> 400", st == 400, b)
st, b = call(ESCROW, "POST", f"/orders/{oid16}/claims", {"category": "not_working", "reason": CLAIM_REASON,
             "requested_amount": held16}, seller)
check("053: the seller cannot claim on the order (404)", st == 404, b)
st, b = call(ESCROW, "POST", f"/orders/{oid16}/claims", {"category": "not_working", "reason": CLAIM_REASON,
             "requested_amount": held16}, buyer16)
check("053: the buyer reports a problem after completion -> 201, the order stays COMPLETED",
      st == 201 and b["data"]["status"] == "COMPLETED", b)
case16 = until(lambda: case_of(buyer16, oid16), 30)
check("053: escrow.claim_opened -> a post_release case, awaiting the seller, ceiling = holdback",
      case16 is not None and case16["kind"] == "post_release" and case16["status"] == "AWAITING_SELLER"
      and case16["amount"] == held16 and case16.get("max_amount") == held16, case16)
no16 = (case16 or {}).get("case_no")
st, b = call(DISPUTE, "POST", f"/cases/{no16}/evidence", {"kind": "screenshot", "filename": "crash.png",
             "size": len(PNG), "sha256": hashlib.sha256(PNG).hexdigest()}, buyer16)
ev16 = b.get("data", {})
put16 = req("PUT", ev16.get("upload_url", "http://localhost:1/"), PNG, {"Content-Type": "application/octet-stream"}, raw=True)[0] if st == 201 else 0
st, b = until(lambda: (lambda r: r if r[0] != 503 else None)(call(DISPUTE, "POST",
              f"/cases/{no16}/evidence/{ev16['evidence']['id']}/complete", None, buyer16)), 120, 5) or (0, {})
check("053: the screenshot is uploaded once the case exists, scanned clean as image/png",
      put16 == 200 and st == 200 and b["data"]["scan_status"] == "clean" and b["data"]["mime_type"] == "image/png", b)
st, b = call(ESCROW, "POST", f"/orders/{oid16}/claims", {"category": "not_working", "reason": CLAIM_REASON,
             "requested_amount": "1"}, buyer16)
check("053: a second claim on the order -> 409 ALREADY_CLAIMED", st == 409 and b["error"]["code"] == "ALREADY_CLAIMED", b)

# Dates move in the DB, not through /dev/clock: the demo offset is shared and never goes back,
# so moving it here would break the real-time deadlines the earlier sections send on a rerun.
psql(f"UPDATE dispute.cases SET sla_due_at = sla_due_at - interval '73 hours' WHERE case_no='{no16}'")  # past RESPONSE_WINDOW
check("053: the seller stays silent past the response window -> IN_REVIEW, no analysis step",
      until(lambda: case_status(buyer16, no16) == "IN_REVIEW", 40) is True
      and psql(f"""SELECT count(*) FROM dispute.case_events e JOIN dispute.cases c ON c.id = e.case_id
               WHERE c.case_no='{no16}' AND e.to_status = 'ANALYZING'""") == "0", case_status(buyer16, no16))
half16 = str(int(held16) // 2)
mod16, adm16a, adm16b = str(uuid.uuid4()), str(uuid.uuid4()), str(uuid.uuid4())
staff("POST", f"/staff/cases/{no16}/claim", None, mod16)
st, b = staff("POST", f"/staff/cases/{no16}/decide", {"outcome": "favor_buyer", "rationale": RATIONALE, "amount": half16}, mod16)
check("053: a moderator cannot rule a post-release claim, whatever the amount (403)", st == 403, b)
psql(f"UPDATE dispute.cases SET assigned_at = now() - interval '3 hours' WHERE case_no = '{no16}'")  # let the claim lapse
staff("POST", f"/staff/cases/{no16}/claim", None, adm16a, "ADMIN")
st, b = staff("POST", f"/staff/cases/{no16}/decide", {"outcome": "favor_buyer", "rationale": RATIONALE,
              "amount": str(int(held16) + 1)}, adm16a, "ADMIN")
check("053: an amount above the holdback -> 400", st == 400, b)
st, b = staff("GET", f"/staff/cases/{no16}/typed-data?action=decide&outcome=favor_buyer&amount={half16}", None, adm16a, "ADMIN")
check("053: the signing payload carries the staff's amount", st == 200 and b["data"]["message"]["amount"] == half16, b)
st, b = staff("POST", f"/staff/cases/{no16}/decide", {"outcome": "favor_buyer", "rationale": RATIONALE, "amount": half16},
              adm16a, "ADMIN")
check("053: admin A rules 50% for the buyer -> AWAITING_APPROVAL (always four-eyes)",
      st == 200 and b["data"]["status"] == "AWAITING_APPROVAL", b)
st, b = staff("POST", f"/staff/cases/{no16}/approve", {"decision": "approve"}, adm16b, "ADMIN")
check("053: admin B approves -> APPEAL_WINDOW", st == 200 and b["data"]["status"] == "APPEAL_WINDOW", b)
check("053: the ruling records its amount and both admins", psql(f"""SELECT count(*) FROM dispute.decisions d
      JOIN dispute.cases c ON c.id = d.case_id WHERE c.case_no='{no16}' AND d.amount = {half16}
      AND d.decided_by='{adm16a}' AND d.second_approver='{adm16b}'""") == "1")
check("053: appeal window ends -> CLOSED", until(lambda: case_status(buyer16, no16) == "CLOSED", 60) is True, case_status(buyer16, no16))
check("053: escrow refunds 50% of the holdback as post_release_claim, order still COMPLETED",
      until(lambda: psql(f"SELECT amount FROM escrow.refunds WHERE order_id='{oid16}' AND reason='post_release_claim'") == half16, 30) is True
      and order_status(buyer16, oid16) == "COMPLETED"
      and psql(f"SELECT status || ':' || approved_amount FROM escrow.post_release_claims WHERE order_id='{oid16}'") == f"UPHELD:{half16}",
      psql(f"SELECT reason, amount FROM escrow.refunds WHERE order_id='{oid16}'"))
st, b = call(ESCROW, "GET", f"/orders/{oid16}", None, buyer16)
claim16 = (b.get("data", {}).get("post_release") or {}).get("claim") or {}
check("053: the buyer's order shows the claim upheld with its amount",
      claim16.get("status") == "UPHELD" and claim16.get("approved_amount") == half16, b)

buyer17, oid17 = completed_order()
st, b = call(ESCROW, "POST", f"/orders/{oid17}/dispute", {"reason": "It stopped working after a week", "category": "not_working"}, buyer17)
check("053: /dispute on a completed order -> 409 USE_POST_RELEASE_CLAIM",
      st == 409 and b["error"]["code"] == "USE_POST_RELEASE_CLAIM", b)
psql(f"UPDATE escrow.orders SET completed_at = completed_at - interval '15 days' WHERE id='{oid17}'")
st, b = call(ESCROW, "POST", f"/orders/{oid17}/claims", {"category": "not_working", "reason": CLAIM_REASON,
             "requested_amount": "1"}, buyer17)
check("053: 15 days after completion -> 409 CLAIM_WINDOW_OVER", st == 409 and b["error"]["code"] == "CLAIM_WINDOW_OVER", b)

# ---------------- plumbing ----------------
check("dispute outbox fully relayed", until(lambda: psql("SELECT count(*) FROM dispute.outbox WHERE published_at IS NULL") == "0", 20) is True)
st, b, _ = req("GET", "http://localhost:25673/api/queues/%2F/dispute-service.dlq", None,
               {"Authorization": "Basic " + base64.b64encode(b"guest:guest").decode()})
check("nothing dead-lettered in dispute-service", st == 404 or json.loads(b).get("messages", 0) == 0, b[:200])
st, b, _ = req("GET", "http://localhost:25673/api/queues/%2F/escrow-service.dlq", None,
               {"Authorization": "Basic " + base64.b64encode(b"guest:guest").decode()})
check("nothing dead-lettered in escrow-service", st == 404 or json.loads(b).get("messages", 0) == 0, b[:200])
# Only the integrity re-check counts: the Phase 2/3 fixtures sell asset ids asset-service
# never saw, so their payment.completed grants dead-letter there by design of the fixture.
st, b, _ = req("POST", f"{MQ}/queues/%2F/asset-service.dlq/get", {"count": 1000, "ackmode": "ack_requeue_true",
               "encoding": "auto", "truncate": 10}, MQ_AUTH)
dead = [m for m in (json.loads(b) if st == 200 else []) if m["properties"].get("headers", {})
        .get("x-original-routing-key") in (TOPIC_ANALYSIS_REQUESTED, "violation.frozen", "violation.unfrozen", "violation.enforced", "violation.closed", "violation.restored")]
check("no integrity re-check or freeze dead-lettered in asset-service", st in (200, 404) and not dead, dead[:1])

passed = sum(1 for _, ok in results if ok)
print(f"\n{passed}/{len(results)} passed")
raise SystemExit(0 if passed == len(results) else 1)
