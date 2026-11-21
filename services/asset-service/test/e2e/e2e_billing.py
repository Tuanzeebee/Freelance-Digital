"""Plans, AI Credits and project limits E2E (ADR-048) against the p3e2e stack:
billing-service :28089, escrow-service :28086, job-service :28088, RabbitMQ
management :25673. The money path is real: plan invoice -> signed sandbox bank
webhook -> escrow routes the PVS code -> escrow-worker relays
billing.payment.received -> billing activates the plan -> billing.entitlement.changed
-> job-service limit. user-service and ai-service are played by hand-published
events (auth.account.registered, profile.kyc_reviewed, ai.generate.completed).
Over the limit after a plan ends, open jobs stay open and take applications; only a
new post is refused (D12). compose.e2e.yml sets BILLING_SWEEP_INTERVAL=2s.
Needs postgres rabbitmq redis minio + billing-service, escrow-service,
escrow-worker, job-service. Run from this directory."""
import base64
import datetime
import hashlib
import hmac
import json
import subprocess
import sys
import time
import urllib.error
import urllib.request
import uuid

BILLING = "http://localhost:28089/api/v1"
ESCROW = "http://localhost:28086/api/v1"
JOBS = "http://localhost:28088/api/v1"
RABBIT = "http://localhost:25673/api/exchanges/%2F/fdasmart.events/publish"
SECRET = b"dev-internal-secret"
SANDBOX_SECRET = b"dev-sandbox-webhook-secret"
RUN = uuid.uuid4().hex[:6]
results = []


def check(name, ok, info=""):
    results.append((name, ok))
    print(("PASS " if ok else "FAIL ") + name + ("" if ok else f"  -> {info}"))


def headers(account, roles="CLIENT"):
    ts = str(int(time.time()))
    mac = hmac.new(SECRET, f"{account}\n\n{roles}\n\n{ts}".encode(), hashlib.sha256).digest()
    return {"X-User-ID": account, "X-User-Roles": roles, "X-User-Wallet": "", "X-Internal-Timestamp": ts,
            "X-Internal-Signature": base64.urlsafe_b64encode(mac).rstrip(b"=").decode(), "Content-Type": "application/json"}


def req(method, url, body=None, hdrs=None, raw=False):
    data = body if raw else (json.dumps(body).encode() if body is not None else None)
    r = urllib.request.Request(url, data=data, method=method, headers=hdrs or {})
    try:
        with urllib.request.urlopen(r) as resp:
            st, b = resp.status, resp.read()
    except urllib.error.HTTPError as e:
        st, b = e.code, e.read()
    try:
        return st, json.loads(b) if b else {}
    except ValueError:
        return st, {}


def call(method, base, path, account, body=None, roles="CLIENT", extra=None):
    st, j = req(method, base + path, body, {**headers(account, roles), **(extra or {})})
    return st, (j.get("data") if j.get("success") else j.get("error")) or {}


def publish(key, payload):
    auth = base64.b64encode(b"guest:guest").decode()
    body = {"properties": {"delivery_mode": 2, "content_type": "application/json", "message_id": str(uuid.uuid4())},
            "routing_key": key, "payload": json.dumps(payload), "payload_encoding": "string"}
    st, j = req("POST", RABBIT, body, {"Authorization": "Basic " + auth, "Content-Type": "application/json"})
    assert st == 200 and j.get("routed"), (key, st, j)


def psql(sql):
    return subprocess.run(["docker", "exec", "-i", "p3e2e-postgres-1", "psql", "-U", "freelance", "-d", "freelance",
                           "-tAc", sql], capture_output=True, text=True, check=True).stdout.strip()


def webhook(txn, amount, content):
    body = json.dumps({"txn_id": txn, "amount": amount, "content": content, "account_no": "0123456789",
                       "account_name": "NGUYEN VAN A", "received_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())}).encode()
    sig = hmac.new(SANDBOX_SECRET, body, hashlib.sha256).hexdigest()
    st, _ = req("POST", ESCROW + "/payments/webhook/sandbox", body,
                {"Content-Type": "application/json", "X-Sandbox-Signature": sig}, raw=True)
    return st


def wait(fn, timeout=30, step=0.5):
    end = time.time() + timeout
    last = None
    while time.time() < end:
        last = fn()
        if last:
            return last
        time.sleep(step)
    return last


def me(acct):
    return call("GET", BILLING, "/billing/me", acct)[1]


def job_limit(acct):
    return call("GET", JOBS, "/me/jobs/limit", acct)[1]


def job_body(n):
    today = datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=7))).date()
    return {"title": f"Plan limit job {n} {RUN}", "category": "design", "project_type": "one_time", "level": "intermediate",
            "description": "Redesign the landing page of a small online shop: new hero, pricing table and a mobile "
            "layout. Deliver Figma files and an export of every screen.",
            "target_audience": "Online shoppers aged 18-35", "figma_url": "", "budget_type": "range",
            "skills": ["figma", "ui-design"], "deliverables": ["Figma file", "PNG exports"],
            "budget_min_vnd": 5000000, "budget_max_vnd": 8000000, "duration_days": 14,
            "deadline": (today + datetime.timedelta(days=30)).isoformat()}


def post_job(acct, n):
    st, j = call("POST", JOBS, "/jobs", acct, job_body(n))
    if st != 201:
        return st, j, None
    st2, j2 = call("POST", JOBS, f"/jobs/{j['job']['id'] if 'job' in j else j['id']}/publish", acct)
    return st2, j2, (j["job"]["id"] if "job" in j else j["id"])


def pay(acct, plan, kind, label):
    key = str(uuid.uuid4())
    st, co = call("POST", BILLING, "/billing/checkout", acct, {"plan": plan, "kind": kind, "rail": "vietqr"},
                  extra={"Idempotency-Key": key})
    inv = co.get("invoice", {})
    check(f"{label}: checkout opens an invoice", st == 201 and inv.get("status") == "open" and inv.get("payment_code", "").startswith("PVS"), (st, co))
    return key, inv


def generation(acct, gid):
    return call("GET", BILLING, f"/billing/ai/generations/{gid}", acct)[1]


client = str(uuid.uuid4())
freelancer = str(uuid.uuid4())
now = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())

# 1. a new account is on Free: 50 Credits, 3 projects of each kind
publish("auth.account.registered", {"account_id": client, "at": now})
m = wait(lambda: (lambda x: x if x.get("plan") == "free" else None)(me(client)))
check("1a registered account is on Free with 50 Credits", m and m["wallet"]["balance"] == 50 and m["project_limit"] == 3, m)
l = wait(lambda: (lambda x: x if x.get("limit") is not None else None)(job_limit(client)))
check("1b job-service counts 0 of 3 open jobs (no entitlement row = Free 3)", l == {"active": 0, "limit": 3}, l)

# 2. KYC adds 2 slots and job-service hears it
publish("profile.kyc_reviewed", {"account_id": client, "kyc_status": "verified", "at": now})
m = wait(lambda: (lambda x: x if x.get("project_limit") == 5 else None)(me(client)))
check("2a KYC verified -> limit 5", m and m["project_limit"] == 5, m)
l = wait(lambda: (lambda x: x if x.get("limit") == 5 else None)(job_limit(client)))
check("2b job-service limit follows to 5", l == {"active": 0, "limit": 5}, l)

# 3. Plus at the first-month price, paid by bank transfer through escrow
key, inv = pay(client, "plus", "new", "3a Plus")
check("3b first Plus costs the intro price 26.000", inv.get("amount_vnd") == 26000 and inv.get("is_intro") is True, inv)
st, again = call("POST", BILLING, "/billing/checkout", client, {"plan": "plus", "kind": "new", "rail": "vietqr"},
                 extra={"Idempotency-Key": key})
check("3c same Idempotency-Key returns the same invoice", st in (200, 201) and again.get("invoice", {}).get("id") == inv.get("id"), (st, again))
code = inv.get("payment_code", "")
check("3d a short transfer is not a payment: 200 from escrow", webhook(f"BIL-SHORT-{RUN}", 25000, f"CK {code} thanh toan") == 200)
time.sleep(4)
check("3e plan unchanged after the short transfer", me(client).get("plan") == "free")
mismatch = psql(f"SELECT count(*) FROM billing.subscription_transactions WHERE kind='payment_mismatch' AND provider_txn_id='BIL-SHORT-{RUN}'")
check("3f the short transfer is kept as a mismatch for the admin queue", mismatch == "1", mismatch)
check("3g the exact transfer is accepted by escrow", webhook(f"BIL-OK-{RUN}", 26000, f"CK {code} thanh toan") == 200)
m = wait(lambda: (lambda x: x if x.get("plan") == "plus" else None)(me(client)))
check("3h Plus active: 300 Credits, limit 10", m and m["wallet"]["balance"] == 300 and m["project_limit"] == 10
      and m["subscription"]["status"] == "active" and m["intro_available"] is False, m)
l = wait(lambda: (lambda x: x if x.get("limit") == 10 else None)(job_limit(client)))
check("3i job-service limit follows to 10", l and l["limit"] == 10, l)
check("3j the same bank transaction again changes nothing", webhook(f"BIL-OK-{RUN}", 26000, f"CK {code} thanh toan") == 200)
time.sleep(4)
paid = psql(f"SELECT count(*) FROM billing.invoices WHERE account_id='{client}' AND status='paid'")
recv = psql(f"SELECT count(*) FROM billing.subscription_transactions WHERE provider_txn_id='BIL-OK-{RUN}'")
check("3k still one paid invoice and one payment row", paid == "1" and recv == "1", (paid, recv))
check("3l Credits not granted twice", me(client)["wallet"]["balance"] == 300)

# 4. AI Credits: hold -> commit, hold -> release
text = "Cần thiết kế lại trang chủ cho quán cà phê nhỏ, có menu, giờ mở cửa và bản đồ."
gkey = str(uuid.uuid4())
body = {"action": "job_brief_optimize", "input": text, "lang": "vi", "expected_cost": 15}
st, j = call("POST", BILLING, "/billing/ai/generations", client, body, extra={"Idempotency-Key": gkey})
check("4a a wrong expected cost is 409 COST_CHANGED with the real cost", st == 409 and j.get("code") == "COST_CHANGED"
      and (j.get("details") or {}).get("cost") == 10, (st, j))
check("4b and nothing was held", me(client)["wallet"]["balance"] == 300)
body["expected_cost"] = 10
st, g = call("POST", BILLING, "/billing/ai/generations", client, body, extra={"Idempotency-Key": gkey})
check("4c confirmed run is 202 pending", st == 202 and g.get("status") == "pending" and g.get("cost") == 10, (st, g))
st2, g2 = call("POST", BILLING, "/billing/ai/generations", client, body, extra={"Idempotency-Key": gkey})
check("4d a retry with the same key is the same run", g2.get("generation_id") == g.get("generation_id"), (st2, g2))
w = me(client)["wallet"]
check("4e 10 Credits held once", w["balance"] == 290 and w["held"] == 10, w)
publish("ai.generate.completed", {"generation_id": g["generation_id"], "ok": True, "output": "Bản brief đã tối ưu", "error_code": ""})
r = wait(lambda: (lambda x: x if x.get("status") != "pending" else None)(generation(client, g["generation_id"])))
w = me(client)["wallet"]
check("4f result stored, Credits committed", r and r["status"] == "succeeded" and r.get("output") == "Bản brief đã tối ưu"
      and w["balance"] == 290 and w["held"] == 0 and w["period_used"] == 10, (r, w))
st, g = call("POST", BILLING, "/billing/ai/generations", client, {**body, "input": text + " Thêm form đặt bàn."},
             extra={"Idempotency-Key": str(uuid.uuid4())})
publish("ai.generate.completed", {"generation_id": g["generation_id"], "ok": False, "output": "", "error_code": "PROVIDER_ERROR"})
r = wait(lambda: (lambda x: x if x.get("status") != "pending" else None)(generation(client, g["generation_id"])))
w = me(client)["wallet"]
check("4g a failed run releases its Credits", r and r["status"] == "failed" and w["balance"] == 290 and w["held"] == 0, (r, w))
publish("ai.generate.completed", {"generation_id": g["generation_id"], "ok": True, "output": "late", "error_code": ""})
time.sleep(2)
r = generation(client, g["generation_id"])
check("4h a late result for a failed run changes nothing", r.get("status") == "failed" and me(client)["wallet"]["balance"] == 290, r)

# 4i-4n. ADR-059 job_import: flat 50, one hold per key, invalid_output refunded exactly once
st, q = call("GET", BILLING, f"/billing/ai/quote?action=job_import&chars={len(text)}", client)
check("4i job_import quote is 50", st == 200 and q.get("cost") == 50 and q.get("balance") == 290, (st, q))
ibody = {"action": "job_import", "input": text, "lang": "vi", "expected_cost": 50}
ikey = str(uuid.uuid4())
st, g = call("POST", BILLING, "/billing/ai/generations", client, ibody, extra={"Idempotency-Key": ikey})
st2, g2 = call("POST", BILLING, "/billing/ai/generations", client, ibody, extra={"Idempotency-Key": ikey})
w = me(client)["wallet"]
check("4j job_import retried with one key: one run, 50 held once", st == 202 and g2.get("generation_id") == g.get("generation_id")
      and w["balance"] == 240 and w["held"] == 50, (st, g, g2, w))
for _ in range(2):
    publish("ai.generate.completed", {"generation_id": g["generation_id"], "ok": False, "output": "", "error_code": "invalid_output"})
r = wait(lambda: (lambda x: x if x.get("status") != "pending" else None)(generation(client, g["generation_id"])))
time.sleep(2)
releases = psql(f"SELECT count(*) FROM billing.credit_transactions WHERE generation_id='{g['generation_id']}' AND kind='release'")
w = me(client)["wallet"]
check("4k invalid_output twice: failed, one release, 290 back", r and r["status"] == "failed" and releases == "1"
      and w["balance"] == 290 and w["held"] == 0, (r, releases, w))

# 5. on Plus, 7 open jobs
ids = []
for n in range(7):
    st, j, jid = post_job(client, n)
    if st == 200 and jid:
        ids.append(jid)
check("5a seven jobs published on Plus (limit 10)", len(ids) == 7, (st, j))
check("5b job-service counts 7 of 10", job_limit(client) == {"active": 7, "limit": 10}, job_limit(client))

# 6. the plan ends: grace, then Free with KYC = 5
psql(f"UPDATE billing.subscriptions SET current_period_start = now() - interval '31 days', "
     f"current_period_end = now() - interval '1 minute' WHERE account_id='{client}'")
s = wait(lambda: (lambda x: x if (x.get("subscription") or {}).get("status") == "grace" else None)(me(client)), timeout=20)
check("6a period over -> grace, plan and limit kept", s and s["plan"] == "plus" and s["project_limit"] == 10, s)
psql(f"UPDATE billing.subscriptions SET grace_ends_at = now() - interval '1 minute' WHERE account_id='{client}'")
s = wait(lambda: (lambda x: x if x.get("plan") == "free" else None)(me(client)), timeout=20)
check("6b grace over -> Free, limit 5 (KYC kept)", s and s["project_limit"] == 5 and s["subscription"] is None, s)
l = wait(lambda: (lambda x: x if x.get("limit") == 5 else None)(job_limit(client)))
check("6c job-service: 7 open against a limit of 5", l == {"active": 7, "limit": 5}, l)

# 7. D12: nothing closes, applications still work, only a new post is refused
st, mine = call("GET", JOBS, "/me/jobs?status=open", client)
check("7a all 7 jobs are still open", st == 200 and len(mine.get("items", [])) == 7, (st, mine))
proposal = {"price_vnd": 6500000, "days": 12, "cover_letter": "I have shipped a dozen shop landing pages with Figma "
            "and can deliver the hero, pricing table and mobile layout within two weeks."}
st, p = call("POST", JOBS, f"/jobs/{ids[0]}/proposals", freelancer, proposal, roles="FREELANCER")
check("7b a freelancer still applies to an over-limit job", st == 201, (st, p))
st, j, extra_id = post_job(client, 7)
check("7c an 8th job is refused 403 PROJECT_LIMIT_REACHED {limit 5, active 7}", st == 403 and j.get("code") == "PROJECT_LIMIT_REACHED"
      and j.get("details") == {"limit": 5, "active": 7}, (st, j))
time.sleep(3)
check("7d no job was closed by the system", psql(f"SELECT count(*) FROM job.jobs WHERE client_id='{client}' AND status='open'") == "7")

# 8. upgrade: Pro has no limit, the refused job can go out
key, inv = pay(client, "pro", "new", "8a Pro")
check("8b Pro has no intro price: 520.000", inv.get("amount_vnd") == 520000 and inv.get("is_intro") is False, inv)
check("8c transfer accepted", webhook(f"BIL-PRO-{RUN}", 520000, inv.get("payment_code", "")) == 200)
m = wait(lambda: (lambda x: x if x.get("plan") == "pro" else None)(me(client)))
check("8d Pro active, unlimited, 800 Credits", m and m["project_limit"] is None and m["wallet"]["balance"] == 800, m)
l = wait(lambda: (lambda x: x if x.get("limit") is None and x.get("active") == 7 else None)(job_limit(client)))
check("8e job-service: unlimited", l == {"active": 7, "limit": None}, l)
st, j = call("POST", JOBS, f"/jobs/{extra_id}/publish", client) if extra_id else (0, {})
check("8f the refused job now publishes", st == 200, (st, j))

passed = sum(ok for _, ok in results)
print(f"\n{passed}/{len(results)} passed")
sys.exit(0 if passed == len(results) else 1)
