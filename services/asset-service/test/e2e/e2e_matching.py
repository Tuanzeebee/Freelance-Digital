"""Persisted job matching E2E (ADR-058) through the api-gateway on the p3e2e stack.
Real accounts (register -> Mailhog OTP -> login), real RabbitMQ and ai-service ranking.
Publishing a job stores one matching result (ready within a minute, job.match_requested once in the
outbox); a budget-only edit keeps it (same matched_at, no new request); a skills edit shows the old
list as stale, then a new result; another client gets 404; "Run again" is 202 and asks once more;
a closed job keeps its result readable and refresh is 409; ai-service logs never carry the job text.
Stdlib only. Needs postgres redis rabbitmq mailhog + user-service, job-service, api-gateway,
ai-service (profile ai). Run from this directory (see README.md)."""
import datetime, json, re, subprocess, sys, time, urllib.error, urllib.request, uuid

GW = (sys.argv[1] if len(sys.argv) > 1 else "http://localhost:28080") + "/api/v1"
MAILHOG = "http://localhost:28025"
PW = "Correct-Horse-Battery-9"
RUN = uuid.uuid4().hex[:8]
results = []


def check(name, ok, info=""):
    results.append(bool(ok))
    print(("PASS " if ok else "FAIL ") + name + ("" if ok else f"  -> {info}"))


def api(method, path, body=None, token=None):
    h = {"X-Client-Type": "web"}
    data = None
    if body is not None:
        data, h["Content-Type"] = json.dumps(body).encode(), "application/json"
    if token:
        h["Authorization"] = "Bearer " + token
    r = urllib.request.Request(GW + path, data=data, method=method, headers=h)
    try:
        with urllib.request.urlopen(r) as resp:
            st, b = resp.status, resp.read()
    except urllib.error.HTTPError as e:
        st, b = e.code, e.read()
    try:
        return st, json.loads(b)
    except ValueError:
        return st, {}


def psql(sql):
    return subprocess.run(["docker", "exec", "p3e2e-postgres-1", "psql", "-U", "freelance", "-tAc", sql],
                          capture_output=True, text=True).stdout.strip()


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


def new_client(label):
    email = f"{label}-{RUN}@example.com"
    st, _ = api("POST", "/auth/register", {"email": email, "password": PW, "display_name": f"E2E {label}"})
    code = otp_for(email)
    st2, _ = api("POST", "/auth/verify-email", {"email": email, "otp": code})
    st3, j = api("POST", "/auth/login", {"email": email, "password": PW})
    tok = j.get("data", {}).get("access_token", "")
    if not (st in (200, 201, 202) and code and st2 == 200 and tok):
        sys.exit(f"cannot set up the {label} account: register {st}, otp {code}, verify {st2}, login {st3}")
    return tok


def job_body(skills):
    today = datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=7))).date()  # Asia/Ho_Chi_Minh
    return {"title": f"Figma landing page designer {RUN}", "category": "design", "project_type": "one_time",
            "level": "intermediate", "description": "Design a landing page in Figma for a coffee shop: hero, menu, "
            "pricing and a mobile layout. Deliver Figma files and PNG exports.", "target_audience": "Coffee lovers",
            "figma_url": "", "budget_type": "range", "skills": skills, "deliverables": ["Figma file"],
            "budget_min_vnd": 5000000, "budget_max_vnd": 8000000, "duration_days": 14,
            "deadline": (today + datetime.timedelta(days=30)).isoformat()}


def matches(tok, jid):
    st, j = api("GET", f"/jobs/{jid}/matches", None, tok)
    return st, j.get("data") or {}


def wait_ready(tok, jid, not_matched_at=None, timeout=90):
    """Polls like the page does until a result newer than not_matched_at is stored."""
    deadline = time.time() + timeout
    while time.time() < deadline:
        st, d = matches(tok, jid)
        if d.get("status") == "ready" and d.get("matched_at") != not_matched_at:
            return d
        if d.get("status") == "failed":
            return d
        time.sleep(2)
    return d


def requests_for(jid):
    return int(psql(f"SELECT count(*) FROM job.outbox WHERE routing_key = 'job.match_requested' "
                    f"AND payload->>'job_id' = '{jid}'") or 0)


# register is limited per IP: clear user-service's limiter keys (test stack only)
subprocess.run(["docker", "exec", "p3e2e-redis-1", "redis-cli", "-n", "0", "EVAL",
                "for _,k in ipairs(redis.call('keys','auth:rl:*')) do redis.call('del',k) end", "0"], capture_output=True)
client = new_client("mclient")
other = new_client("mother")

# ---------------- 1. publish -> one stored result ----------------
body = job_body(["figma", "ui-design"])
st, j = api("POST", "/jobs", body, client)
jid = j.get("data", {}).get("id", "")
st2, _ = api("POST", f"/jobs/{jid}/publish", None, client)
check("1a draft + publish", st == 201 and st2 == 200, f"{st} {st2}")
d = wait_ready(client, jid)
check("1b result stored and ready", d.get("status") == "ready" and len(d.get("matches", [])) > 0,
      {k: d.get(k) for k in ("status", "retrieval_method", "matched_at")})
check("1c not stale, ranked by final_score",
      d.get("stale") is False and [m["final_score"] for m in d["matches"]] == sorted((m["final_score"] for m in d["matches"]), reverse=True))
check("1d exactly one job.match_requested", requests_for(jid) == 1, requests_for(jid))
first_at = d.get("matched_at")
st, j = api("GET", "/me/jobs", None, client)
card = next((it for it in (j.get("data") or {}).get("items", []) if it["job"]["id"] == jid), {})
check("1e Manage Jobs card carries the stored summary", (card.get("match") or {}).get("status") == "ready"
      and card["match"].get("count") == len(d.get("matches", [])) and card["match"].get("matched_at") == first_at, card.get("match"))
st, j = api("GET", "/jobs?skills=figma", None, other)
leaked = [it for it in (j.get("data") or {}).get("items", []) if it["job"]["id"] == jid and "match" in it]
check("1f the public list never carries it", st == 200 and not leaked, leaked)

# ---------------- 2. budget-only edit keeps the result ----------------
body["budget_max_vnd"] = 9000000
st, _ = api("PUT", f"/jobs/{jid}", body, client)
time.sleep(3)
st2, d = matches(client, jid)
check("2a budget edit saved", st == 200, st)
check("2b same result, no new request", d.get("matched_at") == first_at and d.get("status") == "ready" and requests_for(jid) == 1,
      {"matched_at": d.get("matched_at"), "first": first_at, "requests": requests_for(jid)})

# ---------------- 3. skills edit -> stale, then a new result ----------------
body["skills"] = ["figma", "ui-design", "webflow"]
st, _ = api("PUT", f"/jobs/{jid}", body, client)
_, d = matches(client, jid)
check("3a skills edit shows the old list as stale",
      st == 200 and (d.get("stale") is True and d.get("status") == "pending" and len(d.get("matches", [])) > 0
                     or d.get("status") == "ready" and d.get("matched_at") != first_at),  # ai-service may already have answered
      {k: d.get(k) for k in ("status", "stale", "matched_at")})
d = wait_ready(client, jid, not_matched_at=first_at)
check("3b new result stored", d.get("status") == "ready" and d.get("matched_at") != first_at and d.get("stale") is False,
      {k: d.get(k) for k in ("status", "stale", "matched_at")})
check("3c second job.match_requested", requests_for(jid) == 2, requests_for(jid))

# ---------------- 4. owner only ----------------
st, j = api("GET", f"/jobs/{jid}/matches", None, other)
st2, _ = api("POST", f"/jobs/{jid}/matches/refresh", None, other)
st3, _ = api("GET", f"/jobs/{jid}/matches")
check("4a another client 404 (read and refresh)", st == 404 and st2 == 404, f"{st} {st2}")
check("4b no token 401", st3 == 401, st3)

# ---------------- 5. run again ----------------
st, j = api("POST", f"/jobs/{jid}/matches/refresh", None, client)
check("5a refresh 202 pending, third request", st == 202 and j.get("data", {}).get("status") == "pending" and requests_for(jid) == 3,
      f"{st} {j.get('data')} {requests_for(jid)}")
second_at = d.get("matched_at")
d = wait_ready(client, jid, not_matched_at=second_at)
check("5b refreshed result stored", d.get("status") == "ready" and d.get("matched_at") != second_at, d.get("matched_at"))

# ---------------- 6. closed job ----------------
st, _ = api("POST", f"/jobs/{jid}/close", {"reason": "hired someone else"}, client)
st2, d = matches(client, jid)
st3, _ = api("POST", f"/jobs/{jid}/matches/refresh", None, client)
check("6a closed job keeps its result readable", st == 200 and st2 == 200 and d.get("status") == "ready", f"{st} {st2} {d.get('status')}")
check("6b refresh of a closed job 409", st3 == 409, st3)

# ---------------- 7. no job text in ai-service logs ----------------
logs = subprocess.run(["docker", "logs", "p3e2e-ai-service-1"], capture_output=True, text=True)
text = logs.stdout + logs.stderr
# ai-service logs at WARNING, so the per-message INFO line (job id only) is not printed; the error line's
# content is pinned by test_job_consumer.py. Here: nothing it printed carries the job text.
check("7a ai-service never logged the job text", RUN not in text and "coffee shop" not in text, "job text in the ai-service log")

print(f"\n{sum(results)}/{len(results)} passed")
sys.exit(0 if all(results) else 1)
