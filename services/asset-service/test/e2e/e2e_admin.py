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


def items(j):
    return (j.get("data") or {}).get("results") or []


# --- query engine (Task 4) ---
def check_query():
    st, j = api("GET", "/admin/datasets", token=user_tok)
    check("query: a normal user is refused the catalog (403)", st == 403, (st, j))
    st, j = query([{"dataset": "users", "measures": [{"agg": "count"}]}], user_tok)
    check("query: a normal user is refused queries (403)", st == 403, (st, j))

    for i in range(3):
        psql(f"INSERT INTO job.jobs(id, client_id, status, title, created_at, updated_at) "
             f"VALUES ('{uuid.uuid4()}', '{user_id}', '{'open' if i else 'closed'}', 'q {RUN}', now(), now())")
    want = dict(r.split("|") for r in psql(
        f"SELECT status, count(*) FROM job.jobs WHERE client_id='{user_id}' GROUP BY status").splitlines())
    st, j = query([{"dataset": "jobs", "dimensions": [{"column": "status"}], "measures": [{"agg": "count"}],
                    "filters": [{"column": "client_id", "op": "eq", "values": [user_id]}]}])
    got = {r[0]: r[1] for r in ((items(j) or [{}])[0].get("data") or {}).get("rows", [])}
    check("query: jobs counted by status match the database", st == 200 and got == want and want, (got, want))

    st, j = query([{"dataset": "users", "measures": [{"agg": "count"}]},
                   {"dataset": "users", "columns": ["password_hash"]},
                   {"dataset": "users", "columns": ["id"], "filters": [{"column": "id", "op": "eq", "values": [user_id]}]}])
    res = items(j)
    check("query: a batch answers each query on its own", st == 200 and len(res) == 3 and res[0].get("data")
          and (res[1].get("error") or {}).get("code") == "VALIDATION_ERROR"
          and (res[2].get("data") or {}).get("rows") == [[user_id]], res)

    st, j = query([{"dataset": "users", "columns": ["id"], "filters": [{"column": "email", "op": "contains", "values": ["%"]}]}])
    rows = ((items(j) or [{}])[0].get("data") or {}).get("rows")
    check("query: contains \"%\" is a literal, not a wildcard", st == 200 and rows == [], (st, j))

    st, j = query([{"dataset": "jobs", "measures": [{"agg": "count"}],
                    "filters": [{"column": "created_at", "op": "between", "values": ["2000-01-01", "2000-01-02"]}]},
                   {"dataset": "orders", "measures": [{"agg": "sum", "column": "amount"}]}])
    res = items(j)
    check("query: a date range with no rows counts 0, money without a currency is refused",
          st == 200 and (res[0].get("data") or {}).get("rows") == [["0"]]
          and (res[1].get("error") or {}).get("code") == "VALIDATION_ERROR", res)


# --- ban / unban (Task 5) ---
def check_ban():
    _, v_email, v_id, v_cookie = new_account("adm-victim")
    _, m_email, m_id, _ = new_account("adm-mod")
    grant(m_id, "MODERATOR", m_email)

    st, j = api("POST", f"/admin/users/{v_id}/ban", {"reason": "spam"}, admin_tok)
    check("ban: admin bans a user", st == 200 and (j.get("data") or {}).get("is_banned") is True, (st, j))
    st, _, _ = http("POST", GW + "/auth/refresh", headers={"Cookie": v_cookie})
    check("ban: the banned user cannot refresh (401)", st == 401, st)
    tok, _ = login(v_email)
    check("ban: the banned user cannot log in", not tok, "got a token")
    st, j = query([{"dataset": "users", "columns": ["is_banned", "ban_reason"],
                    "filters": [{"column": "id", "op": "eq", "values": [v_id]}]}])
    check("ban: users.is_banned reads true", (((items(j) or [{}])[0].get("data") or {}).get("rows")) == [["true", "spam"]], j)

    st, j = api("POST", f"/admin/users/{v_id}/unban", None, admin_tok)
    tok, _ = login(v_email)
    check("unban: the user logs in again", st == 200 and tok, (st, j))

    st, j = api("POST", f"/admin/users/{admin_id}/ban", {"reason": "x"}, admin_tok)
    check("ban: banning yourself is 400 CANNOT_BAN_SELF", st == 400 and err(j).get("code") == "CANNOT_BAN_SELF", (st, j))
    st, j = api("POST", f"/admin/users/{m_id}/ban", {"reason": "x"}, admin_tok)
    check("ban: a MODERATOR is 403 PROTECTED_ACCOUNT", st == 403 and err(j).get("code") == "PROTECTED_ACCOUNT", (st, j))
    st, j = api("POST", f"/admin/users/{v_id}/ban", {"reason": "x"}, user_tok)
    check("ban: a normal user cannot ban (403)", st == 403, (st, j))

    until = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(time.time() + 5))
    st, j = api("POST", f"/admin/users/{v_id}/ban", {"reason": "cool off", "until": until}, admin_tok)
    tok_during, _ = login(v_email)
    time.sleep(7)
    tok_after, _ = login(v_email)
    st2, j2 = query([{"dataset": "users", "columns": ["is_banned"], "filters": [{"column": "id", "op": "eq", "values": [v_id]}]}])
    check("ban: a timed ban blocks, then expires by itself",
          st == 200 and not tok_during and tok_after
          and (((items(j2) or [{}])[0].get("data") or {}).get("rows")) == [["false"]], (st, j, bool(tok_during), bool(tok_after), j2))


# --- dashboards (Task 13) ---
# The queries of OVERVIEW_TEMPLATE in apps/web/app/components/admin/AdminDashboardView.tsx; keep in step.
OVERVIEW = json.loads('''[
 {"dataset":"users","measures":[{"agg":"count"}],"filters":[{"column":"deleted_at","op":"is_null"}]},
 {"dataset":"users","dimensions":[{"column":"created_at","bucket":"week"}],"measures":[{"agg":"count"}]},
 {"dataset":"jobs","dimensions":[{"column":"status"}],"measures":[{"agg":"count"}]},
 {"dataset":"assets","dimensions":[{"column":"sale_status"}],"measures":[{"agg":"count"}]},
 {"dataset":"cases","dimensions":[{"column":"kind"}],"measures":[{"agg":"count"}]},
 {"dataset":"orders","dimensions":[{"column":"completed_at","bucket":"month"}],"measures":[{"agg":"sum","column":"amount"}],
  "filters":[{"column":"status","op":"eq","values":["COMPLETED"]},{"column":"currency","op":"eq","values":["VND"]}]}
]''')


def widget(query, wid="w1"):
    return {"id": wid, "title": "E2E", "viz": "bar", "size": 2, "query": query}


def check_dashboards():
    good = {"dataset": "jobs", "dimensions": [{"column": "status"}], "measures": [{"agg": "count"}]}
    st, j = api("POST", "/admin/dashboards", {"name": f"E2E {RUN}", "widgets": [widget(good)]}, admin_tok)
    d = j.get("data") or {}
    check("dashboard: created with one widget at version 1", st == 201 and d.get("version") == 1 and len(d.get("widgets") or []) == 1, (st, j))
    st, j = api("POST", "/admin/dashboards", {"name": f"E2E bad {RUN}", "widgets": [widget({"dataset": "users", "columns": ["password_hash"]})]}, admin_tok)
    check("dashboard: a widget with a bad query is 400", st == 400 and err(j).get("code") == "VALIDATION_ERROR", (st, j))

    did = d.get("id")
    body = {"name": f"E2E {RUN} v2", "widgets": [widget(good), widget(OVERVIEW[0], "w2")], "version": 1}
    st, j = api("PUT", f"/admin/dashboards/{did}", body, admin_tok)
    check("dashboard: an edit at version 1 is saved as version 2", st == 200 and (j.get("data") or {}).get("version") == 2, (st, j))
    st, j = api("PUT", f"/admin/dashboards/{did}", {**body, "name": "stale"}, admin_tok)
    check("dashboard: a second edit at version 1 is 409 DASHBOARD_CONFLICT", st == 409 and err(j).get("code") == "DASHBOARD_CONFLICT", (st, j))
    st, j = api("GET", "/admin/dashboards", token=admin_tok)
    mine = [x for x in (j.get("data") or {}).get("dashboards", []) if x.get("id") == did]
    check("dashboard: the stale edit changed nothing", mine and mine[0]["name"] == f"E2E {RUN} v2" and mine[0]["version"] == 2, mine)
    st, j = api("GET", "/admin/dashboards", token=user_tok)
    check("dashboard: a normal user cannot list dashboards (403)", st == 403, (st, j))
    st, j = api("DELETE", f"/admin/dashboards/{did}", token=admin_tok)
    check("dashboard: delete is 200", st == 200, (st, j))

    st, j = query(OVERVIEW)
    res = items(j)
    check("dashboard: the overview template runs in one batch, every widget has data",
          st == 200 and len(res) == len(OVERVIEW) and all(r.get("data") for r in res), [r.get("error") for r in res])
    # what the builder sends: a month bucket, and a money sum it grouped by currency (D7)
    st, j = query([{"dataset": "jobs", "dimensions": [{"column": "created_at", "bucket": "month"}], "measures": [{"agg": "count"}]},
                   {"dataset": "orders", "dimensions": [{"column": "currency"}], "measures": [{"agg": "sum", "column": "amount"}]}])
    res = items(j)
    check("dashboard: builder specs (month bucket, money grouped by currency) are accepted",
          st == 200 and len(res) == 2 and all(r.get("data") for r in res), [r.get("error") for r in res])


# The web admin screens of the verified escrow workflow (docs/escrow/01_DESIGN.md §4.8, §5, §6)
# call these through the gateway; before 05/11 /admin/provider-commands was not forwarded (404).
def check_escrow_dispute_routes():
    st, j = api("GET", "/orders/payment-methods", token=user_tok)
    check("web: payment-methods says sandbox on the test stack (N5 banner)",
          st == 200 and (j.get("data") or {}).get("sandbox") is True, (st, j))
    st, j = api("GET", "/admin/provider-commands", token=admin_tok)
    check("web: GET /admin/provider-commands reaches escrow through the gateway (admin 200)",
          st == 200 and isinstance((j.get("data") or {}).get("items"), list), (st, j))
    st, j = api("GET", "/admin/provider-commands", token=user_tok)
    check("web: provider commands refuse a normal user (403)", st == 403, (st, j))
    st, j = api("GET", "/staff/arbiter-wallets", token=admin_tok)
    check("web: GET /staff/arbiter-wallets (admin 200)",
          st == 200 and isinstance((j.get("data") or {}).get("wallets"), list), (st, j))
    st, j = api("GET", "/staff/queue?status=IN_REVIEW", token=admin_tok)
    check("web: GET /staff/queue (admin 200)", st == 200 and "cases" in (j.get("data") or {}), (st, j))
    st, j = api("GET", "/dev/clock", token=admin_tok)
    check("web: GET /dev/clock (admin 200, offset >= 0)",
          st == 200 and (j.get("data") or {}).get("offset_seconds", -1) >= 0, (st, j))


check_catalog()
check_private_job_title()
check_query()
check_ban()
check_dashboards()
check_escrow_dispute_routes()

print(f"\n{sum(results)}/{len(results)} passed")
sys.exit(0 if all(results) else 1)
