"""Job posting + attachment safety E2E (ADR-008) through the api-gateway on the p3e2e stack.
Real accounts (register -> Mailhog OTP -> login -> persona), real ClamAV, real MinIO.
Client: draft, presigned PUT + complete (clean PNG; EICAR in a zip -> rejected/infected;
zip holding setup.exe -> rejected/archive; .rar -> 400), a never-uploaded file blocks publish
(409 ATTACHMENTS_PENDING + pending_ids, then removed), Figma host check, publish twice.
Guest: sees one clean file but downloading needs a sign-in (401, ruling 40); a signed-in
freelancer downloads the original bytes (nosniff, attachment); the freelancer is refused POST /jobs; a job with a t.me link is flagged, listed for the moderator
(flags hidden from guests) and closed by the moderator; a second client who uploads two EICARs
is locked out of posting (POSTING_BLOCKED); MinIO holds the file sealed (no PNG header).
Proposals (minimal, no accept/hire): freelancer applies (201, no moderation flags), a second apply is
409 ALREADY_APPLIED, the client and guests see applicants_count 1, only the owner lists the proposals,
withdraw then re-apply works, the BOTH owner applying to its own job is 403 OWN_JOB, a closed job is 409.
Stdlib only. Needs postgres redis rabbitmq minio minio-init clamav mailhog + user-service,
job-service, api-gateway. Run from this directory (see README.md)."""
import base64, datetime, hashlib, io, json, os, re, struct, subprocess, sys, time, urllib.error, urllib.request, uuid, zipfile, zlib

GW = (sys.argv[1] if len(sys.argv) > 1 else "http://localhost:28080") + "/api/v1"
MAILHOG = "http://localhost:28025"
PW = "Correct-Horse-Battery-9"
EICAR = b"X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*"
RUN = uuid.uuid4().hex[:8]
results = []


def check(name, ok, info=""):
    results.append(bool(ok))
    print(("PASS " if ok else "FAIL ") + name + ("" if ok else f"  -> {info}"))


def http(method, url, body=None, token=None, headers=None, raw=None):
    """-> (status, parsed JSON or {}, raw bytes, response headers). `raw` sends bytes as-is."""
    h = {"X-Client-Type": "web", **(headers or {})}
    data = raw
    if raw is None and body is not None:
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
        return st, json.loads(b), b, hd
    except ValueError:
        return st, {}, b, hd


def api(method, path, body=None, token=None):
    st, j, _, _ = http(method, GW + path, body, token)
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
    st, j, _, hd = http("POST", GW + "/auth/login", {"email": email, "password": PW})
    return j.get("data", {}).get("access_token", ""), (hd.get("Set-Cookie") or "").split(";")[0]


def new_account(label, role=None):
    """register -> OTP -> verify -> login; role (FREELANCER/BOTH) switches the persona and refreshes. -> (token, email)."""
    email = f"{label}-{RUN}@example.com"
    st, j = api("POST", "/auth/register", {"email": email, "password": PW, "display_name": f"E2E {label}"})
    code = otp_for(email)
    st2, j2 = api("POST", "/auth/verify-email", {"email": email, "otp": code})
    tok, cookie = login(email)
    if not (st in (200, 201, 202) and code and st2 == 200 and tok):
        sys.exit(f"cannot set up the {label} account: register {st}, otp {code}, verify {st2}, login {bool(tok)}")
    if role:
        st, j = api("PUT", "/me/role", {"role": role}, tok)
        st, j, _, _ = http("POST", GW + "/auth/refresh", headers={"Cookie": cookie})
        tok = j.get("data", {}).get("access_token", "")
        if not tok or claims(tok)["roles"] != [role]:
            sys.exit(f"cannot switch the {label} account to {role}")
    return tok, email


def png():
    """A valid 1x1 PNG plus a random tEXt chunk, so the bytes are unique per run."""
    def chunk(t, d):
        return struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d))
    marker = os.urandom(24).hex().encode()
    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", 1, 1, 8, 2, 0, 0, 0))
            + chunk(b"tEXt", b"Comment\x00" + marker) + chunk(b"IDAT", zlib.compress(b"\x00\xff\x00\x00"))
            + chunk(b"IEND", b"")), marker


def make_zip(entries):
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        for name, data in entries.items():
            z.writestr(name, data)
    return buf.getvalue()


def job_body(title, description=None):
    today = datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=7))).date()  # Asia/Ho_Chi_Minh
    return {"title": f"{title} {RUN}", "category": "design", "project_type": "one_time", "level": "intermediate",
            "description": description or "Redesign the landing page of a small online shop: new hero, pricing table "
            "and a mobile layout. Deliver Figma files and an export of every screen.",
            "target_audience": "Online shoppers aged 18-35", "figma_url": "", "budget_type": "range",
            "skills": ["figma", "ui-design"], "deliverables": ["Figma file", "PNG exports"],
            "budget_min_vnd": 5000000, "budget_max_vnd": 8000000, "duration_days": 14,
            "deadline": (today + datetime.timedelta(days=30)).isoformat()}


def submit(tok, job, name, data, size=None):
    """POST the declaration -> (status, body); the upload itself is put_and_complete."""
    return api("POST", f"/jobs/{job}/attachments", {"filename": name, "size": len(data) if size is None else size,
                                                     "sha256": hashlib.sha256(data).hexdigest()}, tok)


def put_and_complete(tok, job, name, data):
    """declare, PUT to the presigned URL, complete (retrying while clamd is unavailable) -> (put status, status, body)."""
    st, j = submit(tok, job, name, data)
    if st != 201:
        return None, st, j
    up = j["data"]
    put = http("PUT", up["upload_url"], raw=data, headers={"Content-Type": "application/octet-stream"})[0]
    end = time.time() + 120
    while True:
        st, j = api("POST", f"/jobs/{job}/attachments/{up['attachment']['id']}/complete", None, tok)
        if st != 503 or time.time() > end:
            return put, st, j
        time.sleep(3)


def find(path, job_id, tok=None):
    """Walk the keyset pages of a job list until job_id turns up -> that item or None."""
    cursor = ""
    for _ in range(20):
        st, j = api("GET", path + ("&" if "?" in path else "?") + "cursor=" + cursor, None, tok)
        d = j.get("data", {})
        for it in d.get("items", []):
            if it["job"]["id"] == job_id:
                return it
        cursor = d.get("next_cursor", "")
        if not cursor:
            return None


# ---------------- accounts ----------------
# register is limited to 5 per hour per IP and a run registers 5 accounts: clear user-service's limiter keys (test stack only)
subprocess.run(["docker", "exec", "p3e2e-redis-1", "redis-cli", "-n", "0", "EVAL",
                "for _,k in ipairs(redis.call('keys','auth:rl:*')) do redis.call('del',k) end", "0"], capture_output=True)
client, _ = new_account("client")
freelancer, _ = new_account("freelancer", "FREELANCER")
bad, _ = new_account("badclient")
both, _ = new_account("both", "BOTH")
mod, mod_email = new_account("moderator")
mid = claims(mod)["sub"]
# no endpoint grants staff roles: the E2E does what docs/rbac.md says (insert into account_roles), then logs in again
psql(f"INSERT INTO account_roles(account_id, role_id) SELECT '{mid}', id FROM roles WHERE code='MODERATOR' "
     f"ON CONFLICT (account_id, role_id) DO UPDATE SET is_active = TRUE")
psql(f"UPDATE account_roles SET is_active = FALSE WHERE account_id='{mid}' "
     f"AND role_id IN (SELECT id FROM roles WHERE code IN ('CLIENT','FREELANCER','BOTH'))")
mod, _ = login(mod_email)
check("setup: moderator token carries MODERATOR only", claims(mod)["roles"] == ["MODERATOR"], claims(mod))

# 1. draft
st, j = api("POST", "/jobs", job_body("Landing page redesign"), client)
job = j.get("data", {}).get("id", "")
check("1. client creates a draft -> 201", st == 201 and j["data"]["status"] == "draft" and job, (st, j))

# 2. clean PNG
good, marker = png()
put, st, j = put_and_complete(client, job, "brief.png", good)
a_png = j.get("data", {})
check("2. clean PNG: presigned PUT 200, complete -> clean (image/png)",
      put == 200 and st == 200 and a_png.get("scan_status") == "clean" and a_png.get("mime_type") == "image/png", (put, st, j))

# 3. EICAR (inside a zip: the only allowed container whose members clamd unpacks)
put, st, j = put_and_complete(client, job, "samples.zip", make_zip({"eicar.txt": EICAR}))
a_eicar = j.get("data", {})
check("3. EICAR -> rejected / infected (real ClamAV)",
      put == 200 and st == 200 and a_eicar.get("scan_status") == "rejected" and a_eicar.get("reject_reason") == "infected", (put, st, j))

# 4. zip with an executable
put, st, j = put_and_complete(client, job, "tools.zip", make_zip({"setup.exe": b"MZ" + os.urandom(64)}))
a_zip = j.get("data", {})
check("4. zip holding setup.exe -> rejected / archive",
      put == 200 and st == 200 and a_zip.get("scan_status") == "rejected" and a_zip.get("reject_reason") == "archive", (put, st, j))

# 5. .rar
st, j = submit(client, job, "brief.rar", b"Rar!\x1a\x07\x00" + os.urandom(16))
check("5. brief.rar -> 400 VALIDATION_ERROR on filename",
      st == 400 and err(j).get("code") == "VALIDATION_ERROR" and "filename" in err(j).get("details", {}).get("fields", {}), (st, j))

# 6. declared but never uploaded
st, j = submit(client, job, "later.pdf", b"%PDF-1.4 declared only " + os.urandom(8))
pending = j.get("data", {}).get("attachment", {}).get("id", "")
st2, j2 = api("POST", f"/jobs/{job}/publish", None, client)
check("6a. publish with a never-uploaded file -> 409 ATTACHMENTS_PENDING + pending_ids",
      st == 201 and st2 == 409 and err(j2).get("code") == "ATTACHMENTS_PENDING"
      and err(j2).get("details", {}).get("pending_ids") == [pending], (st, st2, j2))
st, _, _, _ = http("DELETE", f"{GW}/jobs/{job}/attachments/{pending}", token=client)
check("6b. the pending file is removed -> 204", st == 204, st)

# 7. Figma host check
figma = "https://www.figma.com/design/AbCdEfGhIj12/Landing?utm_source=x"
st, j = api("PUT", f"/jobs/{job}", {**job_body("Landing page redesign"), "figma_url": "https://figma.com.evil.io/design/AbCdEfGhIj12"}, client)
check("7. figma.com.evil.io -> 400 fields.figma_url",
      st == 400 and err(j).get("code") == "VALIDATION_ERROR" and "figma_url" in err(j).get("details", {}).get("fields", {}), (st, j))

# 8. valid Figma, publish
st, j = api("PUT", f"/jobs/{job}", {**job_body("Landing page redesign"), "figma_url": figma}, client)
st2, j2 = api("POST", f"/jobs/{job}/publish", None, client)
published = j2.get("data", {})
check("8. valid Figma link (normalised) + publish -> 200 open",
      st == 200 and j["data"]["figma_url"] == "https://www.figma.com/design/AbCdEfGhIj12" and st2 == 200
      and published.get("status") == "open" and published.get("published_at"), (st, st2, j, j2))

# 9. publish again
st, j = api("POST", f"/jobs/{job}/publish", None, client)
check("9. publish a second time -> 200, same job, same published_at",
      st == 200 and j["data"]["status"] == "open" and j["data"]["published_at"] == published.get("published_at"), (st, j))

# 10. guest view; downloads need a signed-in account (ruling 40)
st, j = api("GET", f"/jobs?q={RUN}")
item = next((i for i in j.get("data", {}).get("items", []) if i["job"]["id"] == job), None)
files = (item or {}).get("attachments", [])
st_guest, st2, body, hd = 0, 0, b"", {}
if files:
    st_guest = http("GET", f"{GW}/jobs/{job}/attachments/{files[0]['id']}/content")[0]
    st2, _, body, hd = http("GET", f"{GW}/jobs/{job}/attachments/{files[0]['id']}/content", token=freelancer)
check("10a. guest lists the job with exactly one attachment (the clean PNG)",
      st == 200 and item is not None and len(files) == 1 and files[0]["id"] == a_png.get("id")
      and files[0]["scan_status"] == "clean", (st, item))
check("10b. guest download -> 401; a signed-in freelancer gets the original bytes, nosniff + attachment",
      st_guest == 401 and st2 == 200 and body == good and hd.get("X-Content-Type-Options") == "nosniff"
      and hd.get("Content-Disposition", "").startswith("attachment"), (st_guest, st2, len(body), dict(hd)))
st, j = api("GET", f"/jobs/{job}", None, client)
check("10c. owner sees every file (clean + two rejected), the freelancer only the clean one",
      st == 200 and sorted(a["scan_status"] for a in j["data"]["attachments"]) == ["clean", "rejected", "rejected"]
      and [a["id"] for a in api("GET", f"/jobs/{job}", None, freelancer)[1]["data"]["attachments"]] == [a_png["id"]], j)
for who, tok in (("freelancer", freelancer), ("owner", client)):
    st = http("GET", f"{GW}/jobs/{job}/attachments/{a_eicar['id']}/content", token=tok)[0]
    check(f"10d. the rejected EICAR file is never served ({who}) -> 404", st == 404, st)

# 11. freelancer cannot post
st, j = api("POST", "/jobs", job_body("Freelancer posting"), freelancer)
check("11. freelancer POST /jobs -> 403 FORBIDDEN", st == 403 and err(j).get("code") == "FORBIDDEN", (st, j))

# 12. off-platform contact: flagged, moderator queue, moderator closes
st, j = api("POST", "/jobs", job_body("Chat outside job", "Redesign a small shop landing page. Contact me on t.me/x for the "
                                      "details, I will send the files there instead of the platform."), client)
flagged = j.get("data", {}).get("id", "")
st2, j2 = api("POST", f"/jobs/{flagged}/publish", None, client)
in_queue = find("/moderation/jobs", flagged, mod)
guest_view = api("GET", f"/jobs/{flagged}")[1].get("data", {})
check("12a. job with t.me/x is flagged; the moderator sees it in /moderation/jobs, guests do not see the flags",
      st == 201 and st2 == 200 and in_queue and "off_platform_contact" in in_queue["job"]["flags"]
      and "flags" not in guest_view.get("job", {"flags": 1}) and api("GET", "/moderation/jobs", None, client)[0] == 403,
      (st, st2, in_queue, guest_view))
st, j = api("POST", f"/moderation/jobs/{flagged}/close", {"reason": "contact outside the platform"}, mod)
gone = find(f"/jobs?q={RUN}", flagged) is None and api("GET", f"/jobs/{flagged}")[0] == 404
check("12b. moderator closes it -> gone from GET /jobs for guests",
      st == 200 and j["data"]["status"] == "closed" and j["data"]["close_reason"].startswith("moderation: ")
      and gone and find(f"/jobs?q={RUN}", job) is not None, (st, j))

# 13. a second malicious file locks posting (dedicated account: earlier steps keep their one strike)
st, j = api("POST", "/jobs", job_body("Blocked client job"), bad)
bj = j.get("data", {}).get("id", "")
verdicts = []
for n in (1, 2):
    verdicts.append(put_and_complete(bad, bj, f"sample{n}.zip", make_zip({f"eicar{n}.txt": EICAR}))[2].get("data", {}).get("reject_reason"))
st2, j2 = api("POST", "/jobs", job_body("Blocked client job again"), bad)
check("13. two EICAR uploads -> the next draft is 403 POSTING_BLOCKED",
      st == 201 and verdicts == ["infected", "infected"] and st2 == 403 and err(j2).get("code") == "POSTING_BLOCKED", (st, verdicts, st2, j2))

# 14. sealed at rest
key = psql(f"SELECT storage_key FROM job.attachments WHERE id = '{a_png['id']}'")
stored = subprocess.run(["docker", "exec", "p3e2e-minio-1", "sh", "-c", f"cat /data/job-attachments/{key}/xl.meta 2>/dev/null || true"],
                        capture_output=True).stdout
check("14. MinIO (job-attachments) holds ciphertext: no PNG header, none of the file's own bytes",
      key != "" and len(stored) > len(good) and b"\x89PNG" not in stored and marker not in stored, (key, len(stored)))

# 15. minimal proposals (freelancer applies / withdraws, client lists, real applicant counts)
proposal = {"price_vnd": 6500000, "days": 12, "cover_letter": "I have shipped a dozen shop landing pages with Figma "
            "and can deliver the hero, pricing table and mobile layout within two weeks."}
st, j = api("POST", f"/jobs/{job}/proposals", proposal, freelancer)
p1 = j.get("data", {})
check("15a. freelancer applies -> 201 submitted, own proposal carries no moderation flags",
      st == 201 and p1.get("status") == "submitted" and p1.get("job_id") == job and p1.get("price_vnd") == 6500000
      and p1.get("days") == 12 and "flags" not in p1 and p1.get("freelancer_id") == claims(freelancer)["sub"], (st, j))
st, j = api("POST", f"/jobs/{job}/proposals", proposal, freelancer)
check("15b. applying twice -> 409 ALREADY_APPLIED", st == 409 and err(j).get("code") == "ALREADY_APPLIED", (st, j))
st, j = api("GET", f"/jobs/{job}", None, client)
listed = find(f"/jobs?q={RUN}", job)
check("15c. GET /jobs/:id shows applicants_count == 1 (owner and guest), and so does the public list",
      st == 200 and j["data"]["applicants_count"] == 1 and api("GET", f"/jobs/{job}")[1]["data"]["applicants_count"] == 1
      and listed is not None and listed["applicants_count"] == 1, (st, j, listed))
st, j = api("GET", f"/jobs/{job}/proposals", None, client)
items = j.get("data", {}).get("items", [])
check("15d. the client lists the proposals -> 1 item, no flags key",
      st == 200 and len(items) == 1 and items[0]["id"] == p1.get("id") and "flags" not in items[0], (st, j))
check("15e. only the owner lists them: another freelancer 404, guest 401",
      api("GET", f"/jobs/{job}/proposals", None, freelancer)[0] == 404 and api("GET", f"/jobs/{job}/proposals")[0] == 401)
st, j = api("POST", f"/jobs/{job}/proposals", proposal, client)
st2, j2 = api("POST", f"/jobs/{job}/proposals", {"price_vnd": 5, "days": 0, "cover_letter": "short"}, freelancer)
fields = err(j2).get("details", {}).get("fields", {})
check("15f. client role applying -> 403 FORBIDDEN; out-of-range input -> 400 with field messages",
      st == 403 and err(j).get("code") == "FORBIDDEN" and st2 == 400 and err(j2).get("code") == "VALIDATION_ERROR"
      and sorted(fields) == ["cover_letter", "days", "price_vnd"], (st, st2, j2))
st, j = api("POST", f"/me/proposals/{p1.get('id')}/withdraw", None, freelancer)
st2, j2 = api("GET", f"/jobs/{job}", None, client)
st3, j3 = api("GET", f"/jobs/{job}/proposals", None, client)
check("15g. withdraw -> 200 withdrawn; applicants_count back to 0 and the client's list is empty",
      st == 200 and j["data"]["status"] == "withdrawn" and j["data"]["withdrawn_at"] and j2["data"]["applicants_count"] == 0
      and j3["data"]["items"] == [], (st, j, j2, j3))
st, j = api("POST", f"/jobs/{job}/proposals", proposal, freelancer)
p2 = j.get("data", {})
check("15h. re-applying after the withdrawal -> 201 (a new proposal), applicants_count 1 again",
      st == 201 and p2.get("id") != p1.get("id") and api("GET", f"/jobs/{job}")[1]["data"]["applicants_count"] == 1, (st, j))
st, j = api("GET", "/me/proposals", None, freelancer)
mine = j.get("data", {}).get("items", [])
check("15i. GET /me/proposals: newest first with the job title and status; the client has none to list",
      st == 200 and [i["proposal"]["id"] for i in mine] == [p2.get("id"), p1.get("id")]
      and mine[0]["job_title"].endswith(RUN) and mine[0]["job_status"] == "open" and "flags" not in mine[0]["proposal"]
      and api("GET", "/me/proposals", None, client)[0] == 403, (st, j))
st, j = api("POST", "/jobs", job_body("Own job application"), both)
own = j.get("data", {}).get("id", "")
st2, _ = api("POST", f"/jobs/{own}/publish", None, both)
st3, j3 = api("POST", f"/jobs/{own}/proposals", proposal, both)
check("15j. a BOTH account applying to its own job -> 403 OWN_JOB",
      st == 201 and st2 == 200 and st3 == 403 and err(j3).get("code") == "OWN_JOB", (st, st2, st3, j3))
st, j = api("POST", f"/jobs/{flagged}/proposals", proposal, freelancer)
st2, j2 = api("POST", f"/jobs/{bj}/proposals", proposal, freelancer)
check("15k. applying to a closed job or to a draft -> 409 INVALID_STATE",
      st == 409 and err(j).get("code") == "INVALID_STATE" and st2 == 409 and err(j2).get("code") == "INVALID_STATE", (st, j, st2, j2))
st, j = api("POST", f"/jobs/{job}/close", {"reason": "hired someone else"}, client)
st2, j2 = api("GET", f"/jobs/{job}/proposals", None, client)
st3, j3 = api("GET", "/me/proposals", None, freelancer)
check("15l. closing the job leaves the proposal alone: still listed (submitted), job_status closed for the freelancer",
      st == 200 and st2 == 200 and [i["status"] for i in j2["data"]["items"]] == ["submitted"]
      and j3["data"]["items"][0]["job_status"] == "closed" and j3["data"]["items"][0]["proposal"]["status"] == "submitted",
      (st, j2, j3))
st, j = api("POST", f"/me/proposals/{p2.get('id')}/withdraw", None, freelancer)
check("15m. the freelancer can still withdraw from the closed job -> 200", st == 200 and j["data"]["status"] == "withdrawn", (st, j))

# keep the persistent test DB tidy for the next run
for tok, jid in ((client, job), (bad, bj), (both, own)):
    api("POST", f"/jobs/{jid}/close", {"reason": "e2e cleanup"}, tok)

print(f"\n{sum(results)}/{len(results)} passed")
sys.exit(0 if all(results) else 1)
