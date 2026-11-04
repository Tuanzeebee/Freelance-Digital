"""Prova Admin E2E (ADR-036) through the api-gateway on the p3e2e stack.
Catalog: GET /admin/datasets lists the 12 admin_read datasets and no column that looks like a secret,
private KYC data, a cover letter or confidential job content; a job that is not public has a NULL title.
Stdlib only. Needs postgres redis rabbitmq mailhog + user-service, api-gateway, and every service's
migrations applied (the views live in the services' own migrations). Run from this directory (see README.md)."""
import base64, json, re, subprocess, sys, time, urllib.error, urllib.request, uuid

GW = (sys.argv[1] if len(sys.argv) > 1 else "http://localhost:28080") + "/api/v1"
MAILHOG = "http://localhost:28025"
PW = "Correct-Horse-Battery-9"
RUN = uuid.uuid4().hex[:8]
results = []

DATASETS = {"users", "user_roles", "kyc_submissions", "jobs", "proposals", "contracts", "assets",
            "orders", "payouts", "refunds", "cases", "violation_reports"}
SENSITIVE = re.compile(r"password|token|secret|nonce|totp|recovery|_key|ocr|doc_hash|review_data|_enc|ip_hash"
                       r"|cover_letter|description|dek")


def check(name, ok, info=""):
    results.append(bool(ok))
    print(("PASS " if ok else "FAIL ") + name + ("" if ok else f"  -> {info}"))


def http(method, url, body=None, token=None, headers=None):
    h = {"X-Client-Type": "web", **(headers or {})}
    data = None
    if body is not None:
        data, h["Content-Type"] = json.dumps(body).encode(), "application/json"
    if token:
        h["Authorization"] = "Bearer " + token
    r = urllib.request.Request(url, data=data, method=method, headers=h)
    try:
        with urllib.request.urlopen(r) as resp:
            st, b, hd = resp.status, resp.read(), resp.headers
    except urllib.error.HTTPError as e:
        st, b, hd = e.code, e.read(), e.headers
    try:
        return st, json.loads(b), hd
    except ValueError:
        return st, {}, hd


def api(method, path, body=None, token=None):
    st, j, _ = http(method, GW + path, body, token)
    return st, j


def err(j):
    return j.get("error") or {}


def psql(sql):
    return subprocess.run(["docker", "exec", "p3e2e-postgres-1", "psql", "-U", "freelance", "-tAc", sql],
                          capture_output=True, text=True).stdout.strip()


def claims(tok):
    p = tok.split(".")[1]
    return json.loads(base64.urlsafe_b64decode(p + "=" * (-len(p) % 4)))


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
    st, j, hd = http("POST", GW + "/auth/login", {"email": email, "password": PW})
    return j.get("data", {}).get("access_token", ""), (hd.get("Set-Cookie") or "").split(";")[0]


def new_account(label):
    """register -> OTP -> verify -> login. -> (token, email, account id, refresh cookie)."""
    email = f"{label}-{RUN}@example.com"
    st, _ = api("POST", "/auth/register", {"email": email, "password": PW, "display_name": f"E2E {label}"})
    code = otp_for(email)
    st2, _ = api("POST", "/auth/verify-email", {"email": email, "otp": code})
    tok, cookie = login(email)
    if not (st in (200, 201, 202) and code and st2 == 200 and tok):
        sys.exit(f"cannot set up the {label} account: register {st}, otp {code}, verify {st2}, login {bool(tok)}")
    return tok, email, claims(tok)["sub"], cookie


def grant(account_id, role, email):
    """No endpoint grants staff roles: insert into account_roles (docs/rbac.md), then log in again."""
    psql(f"INSERT INTO account_roles(account_id, role_id) SELECT '{account_id}', id FROM roles WHERE code='{role}' "
         "ON CONFLICT DO NOTHING")
    return login(email)


# register is 5/h/IP: clear user-service's limiter keys first, as e2e_job.py does
subprocess.run(["docker", "exec", "p3e2e-redis-1", "redis-cli", "-n", "0", "EVAL",
                "for _,k in ipairs(redis.call('keys','auth:rl:*')) do redis.call('del',k) end", "0"], capture_output=True)

user_tok, user_email, user_id, user_cookie = new_account("adm-user")
admin_tok, admin_email, admin_id, _ = new_account("adm-admin")
admin_tok, _ = grant(admin_id, "ADMIN", admin_email)


def query(specs, tok=None):
    return api("POST", "/admin/query", {"queries": specs}, tok or admin_tok)


# --- catalog (Task 2) ---
def check_catalog():
    st, j = api("GET", "/admin/datasets", token=admin_tok)
    names = {d["name"] for d in (j.get("data") or {}).get("datasets", [])}
    check("catalog: admin lists the 12 datasets", st == 200 and DATASETS <= names, f"{st} {sorted(names)}")
    leaked = [f"{d['name']}.{c['name']}" for d in (j.get("data") or {}).get("datasets", [])
              for c in d["columns"] if SENSITIVE.search(c["name"])]
    check("catalog: no sensitive column in any dataset", st == 200 and not leaked, leaked)


def check_private_job_title():
    ids = {v: str(uuid.uuid4()) for v in ("public", "nda", "anonymous")}
    for v, jid in ids.items():
        psql(f"INSERT INTO job.jobs(id, client_id, status, title, visibility, created_at, updated_at) "
             f"VALUES ('{jid}', '{user_id}', 'draft', 'E2E {v} {RUN}', '{v}', now(), now())")
    st, j = query([{"dataset": "jobs", "columns": ["id", "title"],
                    "filters": [{"column": "id", "op": "in", "values": list(ids.values())}]}])
    item = ((j.get("data") or {}).get("results") or [{}])[0]
    rows = {r[0]: r[1] for r in ((item.get("data") or {}).get("rows") or [])}
    check("jobs: a public job keeps its title", st == 200 and rows.get(ids["public"]) == f"E2E public {RUN}", f"{st} {j}")
    check("jobs: nda and anonymous jobs have a NULL title",
          st == 200 and len(rows) == 3 and rows.get(ids["nda"]) is None and rows.get(ids["anonymous"]) is None, rows)


check_catalog()
check_private_job_title()

print(f"\n{sum(results)}/{len(results)} passed")
sys.exit(0 if all(results) else 1)
