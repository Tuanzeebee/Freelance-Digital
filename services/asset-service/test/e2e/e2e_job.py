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
Confidential (nda) job, Luong A P0: client_id is hidden from strangers; an nda job shows guests and unsigned
freelancers only its summary (GET /jobs/:id and the list); the NDA text + hash need a sign-in (401), applying and
downloading before signing are 403 NDA_REQUIRED, a wrong or malformed hash is 409 NDA_CHANGED / 400, the CLIENT-only
owner signing is 403 FORBIDDEN, signing is idempotent (same accepted_at); a signed freelancer reads everything and
downloads the original bytes; the owner edits the title but not the NDA terms; the owner's access log holds one
view_details (two reads in an hour) and one download, no ip, never the owner; the log is append-only in Postgres;
a moderator reads in full and is logged.
NDA templates and versions, ADR-014 (17a-17m): publishing an nda job needs the previewed nda_confirmed_hash; a
software-v1 template job (DEMO label in the text); a new NDA version is preview + confirm; an old signer drops to
the summary and 403 NDA_REQUIRED until they sign again, and can still reread the version they signed; content equal
to an old version is 409 NDA_VERSION_EXISTS; a PDF NDA (purpose nda) is downloadable before signing, logged as
download_nda, never served by the brief route, and the brief stays 403; a PDF with JavaScript is rejected
(active_content -> 422 on publish); an NDA file still pending blocks publish (409 NDA_FILE_SCANNING).
Notifications, Dot 0 (18a-18k): proposal -> the client's bell and websocket (gateway, subprotocols prova.v1 + bearer),
401/404 on the unsigned sockets, owner close vs moderation close, nda leak check, read state, a re-sent outbox row
notifies once, RabbitMQ stopped and started (docker stop p3e2e-rabbitmq-1), append-only trigger.
Wave 1 (19a-19m): invitations (one call for two, skips, viewed -> applied, decline, 20 a day refused whole, contact
details in the message 400), client-side triage the freelancer never sees except a rejection, the client's job stats,
profile cards under the private rule, fit score through the gateway in request order, the access log filtered by action, and no client_status in the freelancer's own submit/withdraw responses.
Wave 1 part B (20a-20h): job revisions (important or not), job.updated with field names only, reconfirm (409 INVALID_STATE
twice, 409 JOB_CHANGED on a stale revision), revisions under the NDA rights, job.nda_version_created to signers and
applicants (never the owner), append-only revisions, and on an nda job reconfirm needs the current NDA while reading the
revisions is logged (20i).
Dot 3 part B (22k, 23a-23h): a signed contract cannot be cancelled, only terminated with a reason of the party's own list;
the board locks; the other party is told with ids only and replies once; the former contractor cannot apply again and
reads the reopened nda job as a summary; reopening needs a valid deadline, tells the live applicants (not the rejected
one) without job.updated; a replacement draft copies the chosen milestones; the termination notes are anchored.
Dot 3 part C (24a-24d): only the freelancer of a signed contract plans the start day (today .. the first milestone); the
client is told with ids only; silence escalates from level 1 (the freelancer) to levels 2 and 3 (both), shown as
progress.level and progress_level; a progress update ends it; plans, updates and reminders are anchored without text.
Deliveries, ADR-041 (26a-26k): the freelancer declares delivery files per milestone (.zip refused, a PDF scans clean and stays
theirs until submitted), submits v1 (note, https links, files), the client is told with numbers only, downloads are logged as
download_delivery (a moderator gives a reason), a revision needs a reason, v2 is accepted, the last milestone completes the
contract (terminate -> 409 CONTRACT_COMPLETED); progress updates carry up to 3 links; a moderator clears a false-positive
strike once; submissions and decisions are anchored without text and append-only; a completed contract locks its board and its
milestones; an approved image is delivered, the contract terminated in review, and both parties still download it; a year
after closing, a retention round purges a delivered file's object (410 FILE_EXPIRED, hash and proof kept).
Stdlib only. Needs postgres redis rabbitmq minio minio-init clamav mailhog + user-service,
job-service, notification-service (up before the job events), api-gateway, ai-service (profile ai). Run from this directory (see README.md)."""
import atexit, base64, datetime, hashlib, io, json, os, re, socket, struct, subprocess, sys, time, urllib.error, urllib.request, uuid, zipfile, zlib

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


# This script opens many jobs per client; the Free plan allows 3 (ADR-048 §7). While it runs,
# job-service's copy of the Free limit is unlimited; e2e_billing.py covers the limits. Removed
# again on exit.
psql("""CREATE OR REPLACE FUNCTION job.e2e_unlimited() RETURNS trigger AS $$
BEGIN IF NEW.plan = 'free' THEN NEW.project_limit := NULL; END IF; RETURN NEW; END $$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS e2e_unlimited ON job.plan_limits;
CREATE TRIGGER e2e_unlimited BEFORE INSERT OR UPDATE ON job.plan_limits FOR EACH ROW EXECUTE FUNCTION job.e2e_unlimited();
UPDATE job.plan_limits SET project_limit = NULL WHERE plan = 'free';""")
atexit.register(psql, "DROP TRIGGER IF EXISTS e2e_unlimited ON job.plan_limits; DROP FUNCTION IF EXISTS job.e2e_unlimited();")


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


def submit(tok, job, name, data, size=None, purpose=None):
    """POST the declaration -> (status, body); the upload itself is put_and_complete."""
    body = {"filename": name, "size": len(data) if size is None else size, "sha256": hashlib.sha256(data).hexdigest()}
    if purpose:
        body["purpose"] = purpose
    return api("POST", f"/jobs/{job}/attachments", body, tok)


def put_and_complete(tok, job, name, data, purpose=None):
    """declare, PUT to the presigned URL, complete (retrying while clamd is unavailable) -> (put status, status, body)."""
    st, j = submit(tok, job, name, data, purpose=purpose)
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


MQ = "http://localhost:25673/api"
MQ_AUTH = "Basic " + base64.b64encode(b"guest:guest").decode()


def owner_file(tok, job_id, aid):
    """The owner's view of one file (a brief file or the newest logo) -> dict, {} if not there."""
    d = api("GET", f"/jobs/{job_id}", None, tok)[1].get("data", {})
    return next((a for a in d.get("attachments", []) + [d.get("logo") or {}] if a.get("id") == aid), {})


def wait_moderation(tok, job_id, aid, want="approved", timeout=300):
    """ADR-035: an image is shown to others once ai-service approves it -> the owner's view of the file."""
    end = time.time() + timeout
    while time.time() < end:
        a = owner_file(tok, job_id, aid)
        if a.get("moderation") == want:
            return a
        time.sleep(1)
    return owner_file(tok, job_id, aid)


def strikes(account_id):
    return psql(f"SELECT count(*) FROM job.attachments WHERE uploaded_by = '{account_id}' AND reject_reason = 'infected'")


def summary_only(v):
    """True when a JobView holds the public part of an nda job and nothing else."""
    job = v.get("job", {})
    return (v.get("access") == "summary" and job.get("visibility") == "nda" and job.get("summary", "") != ""
            and job.get("description") == "" and v.get("attachments") == [] and "client_id" not in job)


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
wait_moderation(client, job, a_png.get("id"))  # ADR-035: others see an image once ai-service approved it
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

cid, fid = claims(client)["sub"], claims(freelancer)["sub"]
seen = [api("GET", f"/jobs/{job}", None, tok)[1].get("data", {}).get("job", {}) for tok in (None, freelancer, client)]
check("10e. GET /jobs/:id has no client_id for a guest or a freelancer; the owner gets it",
      all(s.get("id") == job for s in seen) and "client_id" not in seen[0] and "client_id" not in seen[1]
      and seen[2].get("client_id") == cid, seen)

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

# 16. confidential (nda) job: summary for strangers, the NDA gate, the access log, append-only evidence
nda_body = {**job_body("Confidential rebrand", "Confidential: the brand book, packaging mock-ups and the launch plan of a "
                       "cosmetics line, with every colour and font decision. Deliver Figma files and PNG exports."),
            "visibility": "nda", "summary": "Rebrand of a cosmetics line: logo, packaging and a launch kit.",
            "nda_penalty_vnd": 5000000, "nda_extra_terms": "Do not share the colour palette.\r\nNo screenshots outside the platform."}
st, j = api("POST", "/jobs", nda_body, client)
nda_job = j.get("data", {}).get("id", "")
nda_bytes, _ = png()
put, st_f, jf = put_and_complete(client, nda_job, "brand-book.png", nda_bytes)
nda_png = jf.get("data", {})
wait_moderation(client, nda_job, nda_png.get("id"))
# ADR-014 C2: an nda job publishes only with the hash of the NDA preview the client read
st0, j0 = api("POST", f"/jobs/{nda_job}/publish", None, client)
preview_hash = api("GET", f"/jobs/{nda_job}/nda", None, client)[1].get("data", {}).get("nda_hash", "")
check("16a0. publishing an nda job without nda_confirmed_hash -> 400 on fields.nda_confirmed_hash; the owner previews the draft NDA",
      st0 == 400 and "nda_confirmed_hash" in err(j0).get("details", {}).get("fields", {})
      and re.fullmatch(r"[0-9a-f]{64}", preview_hash) is not None, (st0, j0, preview_hash))
st2, j2 = api("POST", f"/jobs/{nda_job}/publish", {"nda_confirmed_hash": preview_hash}, client)
check("16a. client drafts an nda job (summary, 5.000.000 penalty, CRLF extra terms) with a clean PNG, publishes -> 200 nda / nda-v1",
      st == 201 and put == 200 and st_f == 200 and nda_png.get("scan_status") == "clean" and st2 == 200
      and j2.get("data", {}).get("visibility") == "nda" and j2["data"].get("nda_template") == "nda-v1"
      and j2["data"].get("status") == "open", (st, put, st_f, st2, j2))

st, j = api("GET", f"/jobs/{nda_job}")
in_list = find(f"/jobs?q={RUN}", nda_job)
check("16b. a guest gets access=summary, no description, no files, no client_id -- in GET /jobs/:id and in the list",
      st == 200 and summary_only(j.get("data", {})) and in_list is not None and summary_only(in_list), (st, j, in_list))

st_guest = api("GET", f"/jobs/{nda_job}/nda")[0]
st, j = api("GET", f"/jobs/{nda_job}/nda", None, freelancer)
terms = j.get("data", {})
nda_hash, nda_text = terms.get("nda_hash", ""), terms.get("text", "")
check("16c. NDA text: guest 401; freelancer 200, the penalty clause, LF only, 64-hex hash, accepted=false",
      st_guest == 401 and st == 200 and "ph\u1ea1t vi ph\u1ea1m v\xe0 b\u1ed3i th\u01b0\u1eddng thi\u1ec7t h\u1ea1i" in nda_text
      and "\r" not in nda_text and re.fullmatch(r"[0-9a-f]{64}", nda_hash) is not None
      and terms.get("accepted") is False and terms.get("template") == "nda-v1", (st_guest, st, nda_hash, terms.get("accepted")))

st, j = api("POST", f"/jobs/{nda_job}/proposals", proposal, freelancer)
st2, j2, _, _ = http("GET", f"{GW}/jobs/{nda_job}/attachments/{nda_png.get('id')}/content", token=freelancer)
check("16d. before signing, applying and downloading are both 403 NDA_REQUIRED",
      st == 403 and err(j).get("code") == "NDA_REQUIRED" and st2 == 403 and err(j2).get("code") == "NDA_REQUIRED", (st, j, st2, j2))

st, j = api("POST", f"/jobs/{nda_job}/nda/accept", {"nda_hash": "0" * 64}, freelancer)
st2, j2 = api("POST", f"/jobs/{nda_job}/nda/accept", {"nda_hash": "xyz"}, freelancer)
check("16e. signing a wrong hash -> 409 NDA_CHANGED; a malformed hash -> 400 VALIDATION_ERROR on fields.nda_hash",
      st == 409 and err(j).get("code") == "NDA_CHANGED" and st2 == 400 and err(j2).get("code") == "VALIDATION_ERROR"
      and "nda_hash" in err(j2).get("details", {}).get("fields", {}), (st, j, st2, j2))

st, j = api("POST", f"/jobs/{nda_job}/nda/accept", {"nda_hash": nda_hash}, client)
check("16f. the owner (CLIENT role only) signing -> 403 FORBIDDEN (the role check runs before OWN_JOB)",
      st == 403 and err(j).get("code") == "FORBIDDEN", (st, j))

st, j = api("POST", f"/jobs/{nda_job}/nda/accept", {"nda_hash": nda_hash}, freelancer)
signed = j.get("data", {})
st2, j2 = api("POST", f"/jobs/{nda_job}/nda/accept", {"nda_hash": nda_hash}, freelancer)
st3, j3 = api("GET", f"/jobs/{nda_job}/nda", None, freelancer)
check("16g. freelancer signs the right hash -> 201; signing again -> 201 with the same accepted_at; GET /nda accepted=true",
      st == 201 and signed.get("job_id") == nda_job and signed.get("account_id") == fid and signed.get("accepted_at")
      and st2 == 201 and j2.get("data", {}).get("accepted_at") == signed.get("accepted_at")
      and st3 == 200 and j3.get("data", {}).get("accepted") is True, (st, j, st2, j2, st3, j3))

reads = [api("GET", f"/jobs/{nda_job}", None, freelancer) for _ in range(2)]
st, _, body, _ = http("GET", f"{GW}/jobs/{nda_job}/attachments/{nda_png.get('id')}/content", token=freelancer)
check("16h. the signed freelancer reads access=full twice (whole description, the one file) and downloads the original bytes",
      all(s == 200 and r.get("data", {}).get("access") == "full"
          and r["data"].get("job", {}).get("description") == nda_body["description"]
          and [a["id"] for a in r["data"].get("attachments", [])] == [nda_png.get("id")] for s, r in reads)
      and st == 200 and body == nda_bytes, ([(s, r.get("data", {}).get("access")) for s, r in reads], st, len(body)))

st, j = api("POST", f"/jobs/{nda_job}/proposals", proposal, freelancer)
check("16i. the signed freelancer applies -> 201", st == 201 and j.get("data", {}).get("job_id") == nda_job, (st, j))

st, j = api("PUT", f"/jobs/{nda_job}", {**nda_body, "title": nda_body["title"] + " v2"}, client)
st2, j2 = api("PUT", f"/jobs/{nda_job}", {**nda_body, "nda_penalty_vnd": 6000000}, client)
again = api("GET", f"/jobs/{nda_job}/nda", None, freelancer)[1].get("data", {})
check("16j. the owner re-sends the whole body with a new title -> 200, signature still valid; a new penalty -> 400 on fields.nda_penalty_vnd",
      st == 200 and j.get("data", {}).get("title", "").endswith(" v2") and again.get("nda_hash") == nda_hash
      and again.get("accepted") is True and st2 == 400 and err(j2).get("code") == "VALIDATION_ERROR"
      and "nda_penalty_vnd" in err(j2).get("details", {}).get("fields", {}), (st, j, again.get("accepted"), st2, j2))

api("GET", f"/jobs/{nda_job}", None, client)  # the owner reads too: it must leave no trace in the log
st, j = api("GET", f"/jobs/{nda_job}/access-log", None, client)
log = j.get("data", {}).get("items", [])
check("16k. owner's access log: one view_details (two reads), one download with attachment_id, no ip, no owner entry; freelancer 404",
      st == 200 and [i["action"] for i in log].count("view_details") == 1 and len(log) == 2
      and [i["attachment_id"] for i in log if i["action"] == "download"] == [nda_png.get("id")]
      and all(i["account_id"] == fid and "ip" not in i for i in log)
      and api("GET", f"/jobs/{nda_job}/access-log", None, freelancer)[0] == 404, (st, log))

count_sql = f"SELECT count(*) FROM job.access_log WHERE job_id='{nda_job}'"
before = psql(count_sql)
wipe = subprocess.run(["docker", "exec", "p3e2e-postgres-1", "psql", "-U", "freelance", "-tAc",
                       f"DELETE FROM job.access_log WHERE job_id='{nda_job}'"], capture_output=True, text=True)
after = psql(count_sql)
evidence = psql(f"SELECT count(*) FROM job.nda_acceptances WHERE job_id='{nda_job}' AND account_id='{fid}' "
                f"AND ip IS NOT NULL AND user_agent <> ''")
check("16l. DELETE FROM job.access_log removes nothing (append-only trigger); the signature row keeps ip + user_agent",
      before == after and before not in ("", "0") and "append-only" in wipe.stderr and evidence == "1", (before, after, wipe.stderr, evidence))

st, j = api("GET", f"/jobs/{nda_job}", None, both)
mine_in_list = find(f"/jobs?q={RUN}", nda_job, freelancer)
check("16m. an unsigned BOTH account gets the summary; the list stays summary even for the freelancer who signed (Q6)",
      st == 200 and summary_only(j.get("data", {})) and mine_in_list is not None and summary_only(mine_in_list),
      (st, j, mine_in_list))

mid_view = api("GET", f"/jobs/{nda_job}", None, mod)
st, j = api("GET", f"/jobs/{nda_job}/access-log", None, mod)
mod_log = [i for i in j.get("data", {}).get("items", []) if i["account_id"] == mid]
check("16n. a moderator reads the job in full, is written to the access log (view_details) and may read the log",
      mid_view[0] == 200 and mid_view[1].get("data", {}).get("access") == "full" and st == 200
      and [i["action"] for i in mod_log] == ["view_details"], (mid_view[0], st, mod_log))

# 17. NDA templates and versions (ADR-014)
st, j = api("GET", "/jobs/nda-templates", None, client)
tpls = {t["code"]: t for t in j.get("data", [])}
sw = tpls.get("software-v1", {})
check("17a. GET /jobs/nda-templates -> 4 templates, software-v1 has locked articles",
      st == 200 and len(tpls) == 4 and any(a.get("locked") for a in sw.get("articles", [])), (st, list(tpls)))

tpl_body = {**nda_body, "title": f"Delivery app NDA {RUN}", "nda_extra_terms": "", "nda_mode": "template",
            "nda_template": "software-v1", "nda_articles": sw.get("articles", [])}
st, j = api("POST", "/jobs", tpl_body, client)
tjob = j.get("data", {}).get("id", "")
h1 = api("GET", f"/jobs/{tjob}/nda", None, client)[1].get("data", {}).get("nda_hash", "")
st2, j2 = api("POST", f"/jobs/{tjob}/publish", {"nda_confirmed_hash": h1}, client)
v1row = psql(f"SELECT version || ' ' || confirmation || ' ' || (created_by = '{cid}') FROM job.nda_versions WHERE job_id='{tjob}'")
st3, j3 = api("GET", f"/jobs/{tjob}/nda", None, freelancer)
t1 = j3.get("data", {})
check("17b. template job publishes with the confirmed hash -> version 1 (explicit, by the client); the text carries the DEMO label",
      st == 201 and st2 == 200 and v1row == "1 explicit true" and st3 == 200 and t1.get("nda_hash") == h1
      and t1.get("version") == 1 and "BẢN DEMO" in t1.get("text", ""), (st, st2, j2, v1row, st3, t1.get("version")))

st, j = api("POST", f"/jobs/{tjob}/nda/accept", {"nda_hash": h1}, freelancer)
st2, j2 = api("GET", f"/jobs/{tjob}", None, freelancer)
check("17c. freelancer signs version 1 -> 201 version 1, reads access=full",
      st == 201 and j.get("data", {}).get("version") == 1 and j2.get("data", {}).get("access") == "full", (st, j, st2))

new_nda = {"nda_mode": "template", "nda_template": "software-v1", "nda_penalty_vnd": nda_body["nda_penalty_vnd"],
           "nda_articles": sw.get("articles", []) + [{"title": "Bổ sung", "body": "Không chia sẻ build ngoài nền tảng."}]}
st, j = api("POST", f"/jobs/{tjob}/nda/versions/preview", new_nda, client)
pv = j.get("data", {})
h2 = pv.get("terms", {}).get("nda_hash", "")
st2, j2 = api("POST", f"/jobs/{tjob}/nda/versions", {**new_nda, "base_version": 1, "nda_confirmed_hash": h2}, client)
st3, j3 = api("POST", f"/jobs/{tjob}/nda/versions", {**new_nda, "base_version": 1, "nda_confirmed_hash": h2, "confirm": True}, client)
check("17d. preview -> base_version 1, version 2; create without confirm -> 400; with confirm -> 201 version 2",
      st == 200 and pv.get("base_version") == 1 and pv.get("terms", {}).get("version") == 2 and h2 not in ("", h1)
      and st2 == 400 and "confirm" in err(j2).get("details", {}).get("fields", {})
      and st3 == 201 and j3.get("data", {}).get("version") == 2, (st, pv.get("base_version"), st2, j2, st3, j3))

st, j = api("GET", f"/jobs/{tjob}", None, freelancer)
st2, j2 = api("POST", f"/jobs/{tjob}/proposals", proposal, freelancer)
st3, j3 = api("GET", f"/jobs/{tjob}/nda", None, freelancer)
t2 = j3.get("data", {})
check("17e. the signer of version 1 gets the summary and 403 NDA_REQUIRED; GET /nda shows version 2 unsigned, signed_versions [1]",
      st == 200 and summary_only(j.get("data", {})) and st2 == 403 and err(j2).get("code") == "NDA_REQUIRED"
      and t2.get("version") == 2 and t2.get("accepted") is False and t2.get("signed_versions") == [1], (st, st2, j2, t2.get("signed_versions")))

st, j = api("POST", f"/jobs/{tjob}/nda/accept", {"nda_hash": h2}, freelancer)
st2, j2 = api("GET", f"/jobs/{tjob}", None, freelancer)
st3, j3 = api("GET", f"/jobs/{tjob}/nda?version=1", None, freelancer)
st4, j4 = api("POST", f"/jobs/{tjob}/nda/versions/preview", {**new_nda, "nda_articles": sw.get("articles", [])}, client)
check("17f. signing version 2 -> 201 v2, full again; version 1 still readable (accepted); the old content -> 409 NDA_VERSION_EXISTS v1",
      st == 201 and j.get("data", {}).get("version") == 2 and j2.get("data", {}).get("access") == "full"
      and st3 == 200 and j3.get("data", {}).get("version") == 1 and j3["data"].get("accepted") is True
      and st4 == 409 and err(j4).get("code") == "NDA_VERSION_EXISTS" and err(j4).get("details", {}).get("version") == 1,
      (st, j, st2, st3, j3.get("data", {}).get("version"), st4, j4))

# PDF NDA
pdf = (b"%PDF-1.4\n% " + RUN.encode() + b"\n1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n"
       b"2 0 obj << /Type /Pages /Kids [] /Count 0 >> endobj\ntrailer << /Root 1 0 R >>\n%%EOF\n")
file_body = {**nda_body, "title": f"Game build NDA {RUN}", "nda_extra_terms": "", "nda_penalty_vnd": 0, "nda_mode": "file"}
st, j = api("POST", "/jobs", file_body, client)
fjob = j.get("data", {}).get("id", "")
brief_bytes, _ = png()
put_b, st_b, jb = put_and_complete(client, fjob, "brief.png", brief_bytes)
brief_id = jb.get("data", {}).get("id")
wait_moderation(client, fjob, brief_id)
put, st_f, jf = put_and_complete(client, fjob, "nda.pdf", pdf, purpose="nda")
ndaf = jf.get("data", {})
st2, j2 = api("PUT", f"/jobs/{fjob}", {**file_body, "nda_file_id": ndaf.get("id")}, client)
fprev = api("GET", f"/jobs/{fjob}/nda", None, client)[1].get("data", {})
st3, j3 = api("POST", f"/jobs/{fjob}/publish", {"nda_confirmed_hash": fprev.get("nda_hash", "")}, client)
check("17g. a PDF NDA (purpose nda, clean) is chosen and published; its hash is the file's sha256",
      st == 201 and st_f == 200 and ndaf.get("scan_status") == "clean" and ndaf.get("purpose") == "nda" and st2 == 200
      and fprev.get("nda_hash") == hashlib.sha256(pdf).hexdigest() and fprev.get("file", {}).get("filename") == "nda.pdf"
      and st3 == 200, (st, st_f, ndaf, st2, j2, fprev, st3, j3))

st, j, body, hd = http("GET", f"{GW}/jobs/{fjob}/nda/file", token=both)
check("17h. an unsigned BOTH account downloads the NDA PDF: 200, the original bytes, application/pdf, attachment, nosniff",
      st == 200 and body == pdf and hd.get("Content-Type") == "application/pdf"
      and (hd.get("Content-Disposition") or "").startswith("attachment") and hd.get("X-Content-Type-Options") == "nosniff",
      (st, len(body), dict(hd or {})))

log = api("GET", f"/jobs/{fjob}/access-log", None, client)[1].get("data", {}).get("items", [])
bid = claims(both)["sub"]
check("17i. the owner's access log holds download_nda by that account with the NDA file's id",
      [(i["action"], i["account_id"], i["attachment_id"]) for i in log] == [("download_nda", bid, ndaf.get("id"))], log)

st, j, _, _ = http("GET", f"{GW}/jobs/{fjob}/attachments/{brief_id}/content", token=both)
st2, j2, _, _ = http("GET", f"{GW}/jobs/{fjob}/attachments/{ndaf.get('id')}/content", token=both)
st3, j3 = api("GET", f"/jobs/{fjob}", None, both)
check("17j. reading the NDA opens nothing else: the brief is 403 NDA_REQUIRED, the job stays summary",
      st == 403 and err(j).get("code") == "NDA_REQUIRED" and st3 == 200 and summary_only(j3.get("data", {})), (st, j, st3))
own_view = api("GET", f"/jobs/{fjob}", None, client)[1].get("data", {})
check("17k. the NDA file is never served by the brief route (owner 404) and is not listed as an attachment",
      st2 in (403, 404) and api("GET", f"/jobs/{fjob}/attachments/{ndaf.get('id')}/content", None, client)[0] == 404
      and [a["id"] for a in own_view.get("attachments", [])] == [brief_id], (st2, own_view.get("attachments")))

js_pdf = b"%PDF-1.4\n% " + RUN.encode() + b"\n1 0 obj << /Type /Action /S /JavaScript /JS (app.alert(1)) >> endobj\n%%EOF\n"
st, j = api("POST", "/jobs", {**file_body, "title": f"JS NDA {RUN}"}, client)
jsjob = j.get("data", {}).get("id", "")
_, st_f, jf = put_and_complete(client, jsjob, "nda.pdf", js_pdf, purpose="nda")
jsf = jf.get("data", {})
api("PUT", f"/jobs/{jsjob}", {**file_body, "title": f"JS NDA {RUN}", "nda_file_id": jsf.get("id")}, client)
st2, j2 = api("POST", f"/jobs/{jsjob}/publish", {"nda_confirmed_hash": "0" * 64}, client)
check("17l. a PDF with /JavaScript is rejected (active_content); publish -> 422 NDA_FILE_REJECTED with the reason",
      st_f == 200 and jsf.get("scan_status") == "rejected" and jsf.get("reject_reason") == "active_content"
      and st2 == 422 and err(j2).get("code") == "NDA_FILE_REJECTED"
      and err(j2).get("details", {}).get("reject_reason") == "active_content", (st_f, jsf, st2, j2))

st, j = api("POST", "/jobs", {**file_body, "title": f"Pending NDA {RUN}"}, client)
pjob = j.get("data", {}).get("id", "")
st_s, js_ = submit(client, pjob, "nda.pdf", pdf, purpose="nda")  # declared, never uploaded: stays pending
pend = js_.get("data", {}).get("attachment", {})
api("PUT", f"/jobs/{pjob}", {**file_body, "title": f"Pending NDA {RUN}", "nda_file_id": pend.get("id")}, client)
st2, j2 = api("POST", f"/jobs/{pjob}/publish", {"nda_confirmed_hash": "0" * 64}, client)
check("17m. an NDA file still pending blocks publish -> 409 NDA_FILE_SCANNING",
      st_s == 201 and pend.get("scan_status") == "pending" and st2 == 409 and err(j2).get("code") == "NDA_FILE_SCANNING", (st_s, pend, st2, j2))

# 18. notifications (wave 0): job event -> outbox -> RabbitMQ -> notification-service -> REST bell + websocket
NOTIF_DIRECT = "ws://localhost:28085/ws"  # notification-service itself (compose.e2e.yml publishes 28085)
WS_URL = GW.replace("http://", "ws://") + "/ws"
WS_GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"


def ws_handshake(url, protocols, timeout=10):
    """Send the upgrade request -> (socket, status, lower-cased response headers, Sec-WebSocket-Accept correct)."""
    host, port, path = re.fullmatch(r"ws://([^/:]+):(\d+)(/.*)", url).groups()
    s = socket.create_connection((host, int(port)), timeout=timeout)
    key = base64.b64encode(os.urandom(16)).decode()
    s.sendall((f"GET {path} HTTP/1.1\r\nHost: {host}:{port}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n"
               f"Sec-WebSocket-Key: {key}\r\nSec-WebSocket-Version: 13\r\n"
               + (f"Sec-WebSocket-Protocol: {protocols}\r\n" if protocols else "") + "\r\n").encode())
    head = b""
    while not head.endswith(b"\r\n\r\n"):  # byte by byte: never swallow the first frame
        c = s.recv(1)
        if not c:
            break
        head += c
    lines = head.decode("latin-1").split("\r\n")
    hdrs = {k.strip().lower(): v.strip() for k, v in (l.split(":", 1) for l in lines[1:] if ":" in l)}
    accept = base64.b64encode(hashlib.sha1((key + WS_GUID).encode()).digest()).decode()
    return s, int(lines[0].split()[1]), hdrs, hdrs.get("sec-websocket-accept") == accept


def ws_open(url, protocols):
    """Handshake that must end in 101 selecting prova.v1 -> the open socket."""
    s, status, hdrs, accept_ok = ws_handshake(url, protocols)
    if status != 101 or hdrs.get("sec-websocket-protocol") != "prova.v1" or not accept_ok:
        s.close()
        raise RuntimeError(f"upgrade refused: {status} protocol={hdrs.get('sec-websocket-protocol')} accept_ok={accept_ok}")
    return s


def _recvn(s, n):
    buf = b""
    while len(buf) < n:
        c = s.recv(n - len(buf))
        if not c:
            raise ConnectionError("websocket closed")
        buf += c
    return buf


def ws_recv_text(s, timeout=15):
    """Next text frame (unmasked, 7- or 16-bit length); control frames are skipped. socket.timeout if none in time."""
    end = time.time() + timeout
    while True:
        s.settimeout(max(end - time.time(), 0.01))
        b0, b1 = _recvn(s, 2)
        op, n = b0 & 0x0F, b1 & 0x7F
        if b1 & 0x80:
            raise ValueError("server frames must not be masked")
        if n == 126:
            n = struct.unpack(">H", _recvn(s, 2))[0]
        elif n == 127:
            raise ValueError("64-bit frame length is not supported by this client")
        payload = _recvn(s, n)
        if op == 1:
            return payload.decode()
        if op == 8:
            raise ConnectionError(f"websocket closed by the server, code {struct.unpack('>H', payload[:2])[0] if payload else None}")


def ws_wait(s, pred, timeout=15):
    """First pushed JSON message for which pred is true, else None after timeout seconds."""
    end = time.time() + timeout
    while time.time() < end:
        try:
            m = json.loads(ws_recv_text(s, end - time.time()))
        except socket.timeout:
            return None
        if pred(m):
            return m
    return None


def notif_wait(tok, kind, pred, timeout=15):
    """Poll the bell (GET /me/notifications) until a `kind` item with pred(data) shows -> (item or None, page)."""
    end, page = time.time() + timeout, {}
    while True:
        page = api("GET", "/me/notifications?limit=50", None, tok)[1].get("data", {})
        for it in page.get("items", []):
            if it["kind"] == kind and pred(it["data"]):
                return it, page
        if time.time() > end:
            return None, page
        time.sleep(0.5)


def open_job(tok, title, body=None):
    st, j = api("POST", "/jobs", body or job_body(title), tok)
    jid = j.get("data", {}).get("id", "")
    st2, j2 = api("POST", f"/jobs/{jid}/publish", None, tok)
    if not (st == 201 and st2 == 200 and j2["data"]["status"] == "open"):
        sys.exit(f"cannot open the job '{title}': {st} {st2} {j} {j2}")
    return jid


def outbox_id(proposal_id):
    return psql(f"SELECT id FROM job.outbox WHERE routing_key='job.proposal_submitted' AND payload->>'proposal_id'='{proposal_id}'")


def psql_err(sql):
    r = subprocess.run(["docker", "exec", "p3e2e-postgres-1", "psql", "-U", "freelance", "-c", sql], capture_output=True, text=True)
    return r.returncode, r.stderr


subprocess.run(["docker", "exec", "p3e2e-redis-1", "redis-cli", "-n", "0", "EVAL",
                "for _,k in ipairs(redis.call('keys','auth:rl:*')) do redis.call('del',k) end", "0"], capture_output=True)
nc, _ = new_account("notifclient")
nf, _ = new_account("notiffreelancer", "FREELANCER")
cid = claims(nc)["sub"]

# 18a. a proposal reaches the client's bell
jn1 = open_job(nc, "Notification job")
st, j = api("POST", f"/jobs/{jn1}/proposals", proposal, nf)
p_a = j.get("data", {}).get("id", "")
sub_a, page = notif_wait(nc, "job.proposal_submitted", lambda d: d.get("job_id") == jn1)
check("18a. freelancer applies -> 201; the client's bell gets job.proposal_submitted for that job (proposal_id, unread, unread_count >= 1)",
      st == 201 and sub_a is not None and sub_a["data"].get("proposal_id") == p_a and sub_a["read_at"] is None
      and page.get("unread_count", 0) >= 1, (st, sub_a, page.get("unread_count")))

# 18b. websocket through the gateway: 101 selecting prova.v1, then a pushed notification
st_w, msg = 0, None
try:
    sock, open_err = ws_open(WS_URL, f"prova.v1, bearer.{nc}"), None
except Exception as e:  # noqa: BLE001 -- reported through the check
    sock, open_err = None, e
if sock:
    st_w, jw = api("POST", f"/me/proposals/{p_a}/withdraw", None, nf)
    msg = ws_wait(sock, lambda m: m.get("type") == "notification" and m["notification"]["kind"] == "job.proposal_withdrawn")
    sock.close()
check("18b. websocket via the gateway -> 101 selecting prova.v1; the withdrawal is pushed as type=notification kind=job.proposal_withdrawn",
      sock is not None and msg is not None and st_w == 200 and msg["notification"]["data"].get("job_id") == jn1
      and msg["notification"]["data"].get("proposal_id") == p_a, (open_err, msg))

# 18c. the gateway refuses an unauthenticated socket
s1, st_none, _, _ = ws_handshake(WS_URL, "prova.v1")
s2, st_junk, _, _ = ws_handshake(WS_URL, "prova.v1, bearer.not-a-token")
s1.close()
s2.close()
check("18c. the gateway socket without a token -> 401, with a junk token -> 401", st_none == 401 and st_junk == 401, (st_none, st_junk))

# 18d. notification-service itself trusts only the gateway's signature
s1, st_unsigned, _, _ = ws_handshake(NOTIF_DIRECT, None)
s2, st_path, _, _ = ws_handshake(f"{NOTIF_DIRECT}/{cid}", None)
s1.close()
s2.close()
check("18d. notification-service direct: /ws without the gateway signature -> 401; /ws/<account id> -> 404",
      st_unsigned == 401 and st_path == 404, (st_unsigned, st_path))

# 18e. the owner closes the job: the applicant is told, the owner is not told about their own action
st, j = api("POST", f"/jobs/{jn1}/proposals", proposal, nf)
st_c, jc = api("POST", f"/jobs/{jn1}/close", {"reason": "hired someone else"}, nc)
closed_f, _ = notif_wait(nf, "job.closed", lambda d: d.get("job_id") == jn1)
page_c = api("GET", "/me/notifications?limit=50", None, nc)[1].get("data", {})  # the same event already reached the freelancer
own = [it for it in page_c.get("items", []) if it["kind"] in ("job.closed", "job.removed_by_moderation") and it["data"].get("job_id") == jn1]
check("18e. the freelancer re-applies, the client closes the job -> the freelancer gets job.closed; the client gets nothing about their own close",
      st == 201 and st_c == 200 and closed_f is not None and closed_f["data"].get("job_title") and not own, (st, st_c, closed_f, own))

# 18f. a moderator removes a job that has an applicant
jn2 = open_job(nc, "Moderated notification job")
st, j = api("POST", f"/jobs/{jn2}/proposals", proposal, nf)
why = f"fake brand logo {RUN}"
st_m, jm = api("POST", f"/moderation/jobs/{jn2}/close", {"reason": why}, mod)
removed, _ = notif_wait(nc, "job.removed_by_moderation", lambda d: d.get("job_id") == jn2)
closed_f, _ = notif_wait(nf, "job.closed", lambda d: d.get("job_id") == jn2)
check("18f. moderator closes a job with an applicant -> the client gets job.removed_by_moderation with the plain reason, the applicant job.closed",
      st == 201 and st_m == 200 and removed is not None and removed["data"].get("reason") == why
      and closed_f is not None, (st, st_m, removed, closed_f))

# 18g. a confidential job leaks nothing but ids and the title into the notification
st, j = api("POST", "/jobs", {**nda_body, "title": f"Confidential notification {RUN}"}, nc)
jn3 = j.get("data", {}).get("id", "")
prev = api("GET", f"/jobs/{jn3}/nda", None, nc)[1].get("data", {}).get("nda_hash", "")
st_p, jp = api("POST", f"/jobs/{jn3}/publish", {"nda_confirmed_hash": prev}, nc)
signed_hash = api("GET", f"/jobs/{jn3}/nda", None, nf)[1].get("data", {}).get("nda_hash", "")
st_s, js = api("POST", f"/jobs/{jn3}/nda/accept", {"nda_hash": signed_hash}, nf)
st_a, ja = api("POST", f"/jobs/{jn3}/proposals", proposal, nf)
nda_note, _ = notif_wait(nc, "job.proposal_submitted", lambda d: d.get("job_id") == jn3)
check("18g. proposal on an nda job -> the notification's data keys stay within {job_id, job_title, proposal_id}",
      st == 201 and st_p == 200 and st_s == 201 and st_a == 201 and nda_note is not None
      and {"job_id", "proposal_id"} <= set(nda_note["data"]) <= {"job_id", "job_title", "proposal_id"}, (st, st_p, st_s, st_a, nda_note))

# 18h. read state
st, jr = api("POST", f"/me/notifications/{sub_a['id']}/read", None, nc)
st_other = api("POST", f"/me/notifications/{sub_a['id']}/read", None, nf)[0]
st_all, jall = api("POST", "/me/notifications/read-all", None, nc)
page_after = api("GET", "/me/notifications?limit=50", None, nc)[1].get("data", {})
check("18h. POST /:id/read sets read_at; another account marking it -> 404; read-all brings unread_count to 0",
      st == 200 and jr["data"].get("read_at") and st_other == 404 and st_all == 200
      and page_after.get("unread_count") == 0 and page_after["items"] and all(it["read_at"] for it in page_after["items"]),
      (st, jr, st_other, st_all, page_after.get("unread_count")))

# 18i. an event the relay sends twice notifies once (UNIQUE source_event_id + recipient)
oid = outbox_id(p_a)
count_sql = f"SELECT count(*) FROM notification.notifications WHERE source_event_id='{oid}' AND recipient_id='{cid}'"
before = psql(count_sql)
psql(f"UPDATE job.outbox SET published_at = NULL WHERE id = '{oid}'")
end = time.time() + 15
while not psql(f"SELECT published_at FROM job.outbox WHERE id='{oid}'") and time.time() < end:
    time.sleep(0.3)
republished = bool(psql(f"SELECT published_at FROM job.outbox WHERE id='{oid}'"))
while time.time() < end:  # the redelivery has been consumed (acked) once the queue is empty
    q = subprocess.run(["docker", "exec", "p3e2e-rabbitmq-1", "rabbitmqctl", "-q", "list_queues", "name", "messages"],
                       capture_output=True, text=True).stdout
    if re.search(r"^notification-service\.events\s+0\s*$", q, re.M):
        break
    time.sleep(0.3)
after = psql(count_sql)
page = api("GET", "/me/notifications?limit=50", None, nc)[1].get("data", {})
dups = [it for it in page.get("items", []) if it["kind"] == "job.proposal_submitted" and it["data"].get("proposal_id") == p_a]
check("18i. the outbox row is un-published and the relay sends it again -> the client still has exactly one notification for it",
      oid and before == "1" and republished and after == "1" and len(dups) == 1, (oid, before, republished, after, len(dups)))

# 18j. broker down: the proposal still succeeds, the event waits in the outbox, the consumer reconnects
jn4 = open_job(nc, "Broker outage job")
subprocess.run(["docker", "stop", "p3e2e-rabbitmq-1"], capture_output=True)
try:
    st, j = api("POST", f"/jobs/{jn4}/proposals", proposal, nf)
    p_j = j.get("data", {}).get("id", "")
    time.sleep(3)  # a few relay rounds with the broker down
    waiting = psql(f"SELECT count(*) FROM job.outbox WHERE routing_key='job.proposal_submitted' AND payload->>'proposal_id'='{p_j}' AND published_at IS NULL")
finally:
    subprocess.run(["docker", "start", "p3e2e-rabbitmq-1"], capture_output=True)
end = time.time() + 90
while time.time() < end and subprocess.run(["docker", "inspect", "-f", "{{.State.Health.Status}}", "p3e2e-rabbitmq-1"],
                                           capture_output=True, text=True).stdout.strip() != "healthy":
    time.sleep(1)
sub_j, _ = notif_wait(nc, "job.proposal_submitted", lambda d: d.get("job_id") == jn4, timeout=45)
done = psql(f"SELECT count(*) FROM job.outbox WHERE routing_key='job.proposal_submitted' AND payload->>'proposal_id'='{p_j}' AND published_at IS NOT NULL")
check("18j. RabbitMQ stopped: the proposal is still 201 and its outbox row waits; after the broker is back the client gets the notification",
      st == 201 and waiting == "1" and sub_j is not None and done == "1", (st, waiting, sub_j, done))

# 18k. the notification table is append-only except read_at
rc_u, e_u = psql_err(f"UPDATE notification.notifications SET kind = 'x.y' WHERE id = '{sub_a['id']}'")
rc_d, e_d = psql_err(f"DELETE FROM notification.notifications WHERE id = '{sub_a['id']}'")
kept = psql(f"SELECT kind FROM notification.notifications WHERE id='{sub_a['id']}'")
check("18k. psql UPDATE of kind and DELETE on notification.notifications are both refused by the trigger; the row is unchanged",
      rc_u != 0 and "not allowed" in e_u and rc_d != 0 and "not allowed" in e_d and kept == "job.proposal_submitted",
      (rc_u, e_u, rc_d, e_d, kept))

# 19. wave 1 (spec 2026-10-20-dot1): invitations, client-side triage, job stats, profile cards, fit score, access-log filter
CARD_KEYS = {"account_id", "username", "display_name", "headline", "avatar_urls", "rating_avg", "rating_count", "kyc_verified", "skills"}
subprocess.run(["docker", "exec", "p3e2e-redis-1", "redis-cli", "-n", "0", "EVAL",
                "for _,k in ipairs(redis.call('keys','auth:rl:*')) do redis.call('del',k) end", "0"], capture_output=True)
c19, _ = new_account("w1client")
f1, _ = new_account("w1free1", "FREELANCER")
f2, _ = new_account("w1free2", "FREELANCER")
priv, _ = new_account("w1private", "FREELANCER")
c19_id, f1_id, f2_id, priv_id = (claims(t)["sub"] for t in (c19, f1, f2, priv))
j19 = open_job(c19, "Wave 1 invitations job")


def invitation_status(fid):
    items = api("GET", f"/jobs/{j19}/invitations", None, c19)[1].get("data", {}).get("items", [])
    return next((i["status"] for i in items if i["freelancer_id"] == fid), None)


def my_proposal(tok, pid):
    return next((i for i in api("GET", "/me/proposals", None, tok)[1].get("data", {}).get("items", []) if i["proposal"]["id"] == pid), {})


# 19a. one call invites two; the invitee's bell gets the notice, with ids and the title only (never the message)
st, j = api("POST", f"/jobs/{j19}/invitations", {"freelancer_ids": [f1_id, f2_id], "message": "Chào bạn, mời bạn xem job này"}, c19)
inv = {i["freelancer_id"]: i for i in j.get("data", {}).get("invited", [])}
iid = lambda fid: inv.get(fid, {}).get("id", str(uuid.uuid4()))  # noqa: E731
note, _ = notif_wait(f1, "job.invitation_created", lambda d: d.get("job_id") == j19)
check("19a. C invites F1 and F2 in one call -> 201, both invited; F1's bell gets job.invitation_created whose data stays within {job_id, job_title}",
      st == 201 and set(inv) == {f1_id, f2_id} and all(i["status"] == "invited" for i in inv.values())
      and note is not None and set(note["data"]) <= {"job_id", "job_title"}, (st, j, note))

# 19b. someone already invited and the owner are skipped, not errors
st, j = api("POST", f"/jobs/{j19}/invitations", {"freelancer_ids": [f1_id, c19_id]}, c19)
skipped = {s["freelancer_id"]: s["reason"] for s in j.get("data", {}).get("skipped", [])}
check("19b. inviting F1 again and C itself -> 201, nobody invited; skipped already_invited and own_account",
      st == 201 and j["data"]["invited"] == [] and skipped == {f1_id: "already_invited", c19_id: "own_account"}, (st, j))

# 19c. opening the job marks the invitation viewed
st, _ = api("GET", f"/jobs/{j19}", None, f1)
seen = invitation_status(f1_id)
check("19c. F1 opens GET /jobs/:id -> 200; C's GET /jobs/:id/invitations shows F1 viewed", st == 200 and seen == "viewed", (st, seen))

# 19d. applying marks it applied
st, j = api("POST", f"/jobs/{j19}/proposals", proposal, f1)
p19 = j.get("data", {}).get("id", "")
done = invitation_status(f1_id)
check("19d. F1 applies -> 201; the invitation is applied", st == 201 and done == "applied", (st, j, done))

# 19e. decline: once, idempotent, never after applying, nobody else's
st, j = api("POST", f"/me/invitations/{iid(f2_id)}/decline", None, f2)
st2, j2 = api("POST", f"/me/invitations/{iid(f2_id)}/decline", None, f2)
st3, j3 = api("POST", f"/me/invitations/{iid(f1_id)}/decline", None, f1)
st4, _ = api("POST", f"/me/invitations/{iid(f2_id)}/decline", None, f1)
check("19e. F2 declines -> 200 declined, again -> 200; F1 declining an applied invitation -> 409 INVALID_STATE; another account -> 404",
      st == 200 and j["data"]["status"] == "declined" and st2 == 200 and j2["data"]["status"] == "declined"
      and st3 == 409 and err(j3).get("code") == "INVALID_STATE" and st4 == 404, (st, j, st2, st3, j3, st4))

# 19f. 20 invitations in 24 hours per job: the batch past it is refused whole
rows = lambda: psql(f"SELECT count(*) FROM job.invitations WHERE job_id='{j19}'")  # noqa: E731
st, j = api("POST", f"/jobs/{j19}/invitations", {"freelancer_ids": [str(uuid.uuid4()) for _ in range(18)]}, c19)
before = rows()
st2, j2 = api("POST", f"/jobs/{j19}/invitations", {"freelancer_ids": [str(uuid.uuid4())]}, c19)
check("19f. 18 more (20 in 24 h) -> 201; one more -> 429 INVITATION_LIMIT with daily_left=0, and job.invitations keeps its 20 rows",
      st == 201 and len(j["data"]["invited"]) == 18 and st2 == 429 and err(j2).get("code") == "INVITATION_LIMIT"
      and err(j2).get("details", {}).get("daily_left") == 0 and before == rows() == "20", (st, st2, j2, before, rows()))

# 19g. nobody moderates the message, so contact details are refused outright
st, j = api("POST", f"/jobs/{j19}/invitations", {"freelancer_ids": [str(uuid.uuid4())], "message": "gọi 0912345678"}, c19)
check("19g. a message with a phone number -> 400 VALIDATION_ERROR on fields.message",
      st == 400 and "message" in err(j).get("details", {}).get("fields", {}), (st, j))

# 19h. client-side triage: the freelancer only ever learns of a rejection
st, j = api("PUT", f"/jobs/{j19}/proposals/{p19}/client-status", {"status": "shortlisted"}, c19)
_, mine, raw, _ = http("GET", GW + "/me/proposals", token=f1)
listed = next((i for i in mine.get("data", {}).get("items", []) if i["proposal"]["id"] == p19), {})
st2, _ = api("PUT", f"/jobs/{j19}/proposals/{p19}/client-status", {"status": "rejected"}, c19)
rej, _ = notif_wait(f1, "job.proposal_rejected", lambda d: d.get("job_id") == j19)
after = my_proposal(f1, p19)
st3, j3 = api("PUT", f"/jobs/{j19}/proposals/{p19}/client-status", {"status": "viewed"}, c19)
check("19h. shortlist -> 200, F1's /me/proposals has no client_status and rejected=false; reject -> 200, F1 gets job.proposal_rejected "
      "and rejected=true; changing it again -> 409",
      st == 200 and j["data"].get("client_status") == "shortlisted" and b"client_status" not in raw and listed.get("rejected") is False
      and st2 == 200 and rej is not None and after.get("rejected") is True and st3 == 409, (st, j, listed, st2, rej, after, st3, j3))

# 19i. the client's counts (a declined invitation does not stop applying; it becomes applied)
st, jf2, f2_raw, _ = http("POST", f"{GW}/jobs/{j19}/proposals", proposal, f2)
p_f2 = jf2.get("data", {}).get("id", "")
f2_inv = invitation_status(f2_id)
st_s, js = api("GET", "/me/jobs/stats", None, c19)
check("19i. F2 applies after declining -> 201, invitation applied; C's /me/jobs/stats: open 1, new_applicants 1, pending_invitations 18",
      st == 201 and f2_inv == "applied" and st_s == 200
      and js["data"] == {"draft": 0, "open": 1, "closed": 0, "new_applicants": 1, "pending_invitations": 18, "nda_open": 0}, (st, f2_inv, st_s, js))

# 19j. profile cards by account id, under the visibility rule of GET /profiles/:username
api("GET", "/profiles/me", None, f1)
api("GET", "/profiles/me", None, priv)
st_v, jv = api("PATCH", "/profiles/me", {"visibility": "private"}, priv)
st, j = api("GET", f"/profile-cards?ids={f1_id},{priv_id}", None, c19)
st2, _ = api("GET", "/profile-cards?ids=" + ",".join(str(uuid.uuid4()) for _ in range(51)), None, c19)
st3, _ = api("GET", f"/profile-cards?ids={f1_id}", None, None)
cards = j.get("data", {}).get("cards", [])
check("19j. /profile-cards?ids=F1,P (P private) -> only F1's card, public fields only; 51 ids -> 400; no token -> 401",
      st_v == 200 and st == 200 and [c["account_id"] for c in cards] == [f1_id] and set(cards[0]) <= CARD_KEYS
      and st2 == 400 and st3 == 401, (st_v, jv, st, j, st2, st3))

# 19k. fit score of a given list (raw ai-service JSON through the gateway)
ghost1, ghost2 = str(uuid.uuid4()), str(uuid.uuid4())
st, j = api("POST", "/matching/score", {"title": "Landing page redesign", "description": "Figma landing page for an online shop",
                                       "required_skills": ["figma"], "freelancer_ids": [ghost1, f1_id, ghost2]}, c19)
scores = j.get("scores", [])
check("19k. POST /matching/score via the gateway -> 200, scores in request order, unknown ids indexed=false with a null score",
      st == 200 and [s.get("id") for s in scores] == [ghost1, f1_id, ghost2]
      and all(s["indexed"] is False and s["score"] is None for s in scores if s["id"] in (ghost1, ghost2))
      and j.get("retrieval_method") in ("bm25", "bm25_translated", "skills_only"), (st, j))

# 19l. the access log filtered by action, on the server
fterms = api("GET", f"/jobs/{fjob}/nda", None, f1)[1].get("data", {})
st_s, _ = api("POST", f"/jobs/{fjob}/nda/accept", {"nda_hash": fterms.get("nda_hash", "")}, f1)
st_v, _ = api("GET", f"/jobs/{fjob}", None, f1)
st_d, _, body_d, _ = http("GET", f"{GW}/jobs/{fjob}/nda/file", token=f1)
acts_all = [i["action"] for i in api("GET", f"/jobs/{fjob}/access-log", None, client)[1].get("data", {}).get("items", [])]
acts_f = [(i["action"], i["account_id"]) for i in api("GET", f"/jobs/{fjob}/access-log?action=download_nda", None, client)[1].get("data", {}).get("items", [])]
st_x, jx = api("GET", f"/jobs/{fjob}/access-log?action=x", None, client)
check("19l. F1 signs the PDF NDA, opens the job and downloads the NDA; ?action=download_nda -> only download_nda rows (F1's among them) "
      "while the full log also has view_details; ?action=x -> 400",
      st_s in (200, 201) and st_v == 200 and st_d == 200 and body_d == pdf and "view_details" in acts_all and acts_f
      and all(a == "download_nda" for a, _ in acts_f) and ("download_nda", f1_id) in acts_f and st_x == 400,
      (st_s, st_v, st_d, acts_all, acts_f, st_x, jx))

# 19m. the freelancer's own submit and withdraw responses never carry the client-side status either
st, _ = api("PUT", f"/jobs/{j19}/proposals/{p_f2}/client-status", {"status": "shortlisted"}, c19)
st2, jw, w_raw, _ = http("POST", f"{GW}/me/proposals/{p_f2}/withdraw", token=f2)
check("19m. C shortlists F2's proposal; F2's own responses (submit 201, withdraw 200) carry no client_status",
      st == 200 and st2 == 200 and jw.get("data", {}).get("status") == "withdrawn"
      and b"client_status" not in f2_raw and b"client_status" not in w_raw, (st, st2, f2_raw[:300], w_raw[:300]))

# 20. wave 1 part B (spec 2026-10-20-dot1 D12-D17): job edits, reconfirmation, new NDA versions announced
NEW_DESC = f"Redesign the landing page and add a blog section {RUN}: new hero, pricing table, a mobile layout and two article templates."
b20 = job_body("Wave 1 edit job")
j20 = open_job(c19, "Wave 1 edit job", b20)
pf1 = api("POST", f"/jobs/{j20}/proposals", proposal, f1)[1].get("data", {}).get("id", "")
pf2 = api("POST", f"/jobs/{j20}/proposals", proposal, f2)[1].get("data", {}).get("id", "")
revs = lambda: psql(f"SELECT string_agg(revision || ':' || important, ' ' ORDER BY revision) FROM job.job_revisions WHERE job_id='{j20}'")  # noqa: E731
flags = lambda: {r["id"]: r.get("reconfirm_revision") for r in api("GET", f"/jobs/{j20}/proposals", None, c19)[1].get("data", {}).get("items", [])}  # noqa: E731
reconfirm = lambda tok, pid, rev: api("POST", f"/me/proposals/{pid}/reconfirm", {"revision": rev, "price_vnd": 6500000, "days": 12}, tok)  # noqa: E731

# 20a. an important edit: revision 1, both applicants told which field changed
st, _ = api("PUT", f"/jobs/{j20}", {**b20, "description": NEW_DESC}, c19)
u1, _ = notif_wait(f1, "job.updated", lambda d: d.get("job_id") == j20 and d.get("fields") == "description")
u2, _ = notif_wait(f2, "job.updated", lambda d: d.get("job_id") == j20 and d.get("fields") == "description")
check("20a. C edits the description of an open job with 2 applicants -> revision 1 important; F1 and F2 get job.updated "
      "with fields=description, important=1",
      st == 200 and revs() == "1:true" and u1 is not None and u2 is not None
      and u1["data"].get("important") == "1" and u2["data"].get("important") == "1", (st, revs(), u1, u2))

# 20b. both proposals wait for reconfirmation, as the client sees them
f20 = flags()
check("20b. GET /jobs/:id/proposals (client) -> both proposals reconfirm_revision=1", f20 == {pf1: 1, pf2: 1}, f20)

# 20c. reconfirm once; a second time there is nothing pending
st, j = reconfirm(f1, pf1, 1)
st2, j2 = reconfirm(f1, pf1, 1)
check("20c. F1 reconfirms revision 1 -> 200, flag cleared and reconfirmed_at set; again -> 409 INVALID_STATE",
      st == 200 and j["data"].get("reconfirm_revision") is None and j["data"].get("reconfirmed_at")
      and st2 == 409 and err(j2).get("code") == "INVALID_STATE", (st, j, st2, j2))

# 20d. the client edits again in between: the stale revision is refused
st, _ = api("PUT", f"/jobs/{j20}", {**b20, "description": NEW_DESC, "budget_max_vnd": 7000000}, c19)
st2, j2 = reconfirm(f2, pf2, 1)
st3, j3 = reconfirm(f2, pf2, 2)
check("20d. C lowers the budget -> revision 2; F2 reconfirming revision 1 -> 409 JOB_CHANGED, revision 2 -> 200",
      st == 200 and revs() == "1:true 2:true" and st2 == 409 and err(j2).get("code") == "JOB_CHANGED" and st3 == 200, (st, revs(), st2, j2, st3, j3))

# 20e. a title edit is recorded and told, but asks nobody to reconfirm
st, _ = api("PUT", f"/jobs/{j20}", {**b20, "description": NEW_DESC, "budget_max_vnd": 7000000, "title": b20["title"] + " v2"}, c19)
u3, _ = notif_wait(f2, "job.updated", lambda d: d.get("job_id") == j20 and d.get("fields") == "title")
f20 = flags()
check("20e. C edits only the title -> revision 3 not important, no flag (F1 keeps 2, F2 none); F2 gets job.updated with important=''",
      st == 200 and revs() == "1:true 2:true 3:false" and f20 == {pf1: 2, pf2: None}
      and u3 is not None and u3["data"].get("important") == "", (st, revs(), f20, u3))

# new NDA version: S signed v1 only, F signed v1 and applied
n20_body = {**nda_body, "title": f"Wave 1 NDA job {RUN}", "nda_extra_terms": "", "nda_mode": "template",
            "nda_template": "software-v1", "nda_articles": sw.get("articles", [])}
n20 = api("POST", "/jobs", n20_body, c19)[1].get("data", {}).get("id", "")
nh1 = api("GET", f"/jobs/{n20}/nda", None, c19)[1].get("data", {}).get("nda_hash", "")
st_p, _ = api("POST", f"/jobs/{n20}/publish", {"nda_confirmed_hash": nh1}, c19)
st_s, _ = api("POST", f"/jobs/{n20}/nda/accept", {"nda_hash": nh1}, priv)
st_f, _ = api("POST", f"/jobs/{n20}/nda/accept", {"nda_hash": nh1}, f1)
st_a, _ = api("POST", f"/jobs/{n20}/proposals", proposal, f1)
n20_v2 = {"nda_mode": "template", "nda_template": "software-v1", "nda_penalty_vnd": nda_body["nda_penalty_vnd"],
          "nda_articles": sw.get("articles", []) + [{"title": "Bổ sung", "body": f"Không chia sẻ bản dựng {RUN}."}]}
nh2 = api("POST", f"/jobs/{n20}/nda/versions/preview", n20_v2, c19)[1].get("data", {}).get("terms", {}).get("nda_hash", "")
st_v, jv = api("POST", f"/jobs/{n20}/nda/versions", {**n20_v2, "base_version": 1, "nda_confirmed_hash": nh2, "confirm": True}, c19)
nv_f, _ = notif_wait(f1, "job.nda_version_created", lambda d: d.get("job_id") == n20)
nv_s, _ = notif_wait(priv, "job.nda_version_created", lambda d: d.get("job_id") == n20)
nv_c, _ = notif_wait(c19, "job.nda_version_created", lambda d: d.get("job_id") == n20, timeout=2)

# 20f. the revisions follow the detail rights; job.updated never carries a value
st, j = api("GET", f"/jobs/{n20}/revisions", None, priv)
st2, j2 = api("POST", f"/jobs/{n20}/proposals", proposal, priv)
outbox = psql(f"SELECT string_agg(payload::text, ' ') FROM job.outbox WHERE routing_key='job.updated' AND payload->>'job_id'='{j20}'")
check("20f. S (signed v1, not v2) GET /jobs/:id/revisions -> 403 NDA_REQUIRED, the same as applying; job.updated data and "
      "outbox payloads carry neither the old nor the new description",
      st == 403 and err(j).get("code") == "NDA_REQUIRED" and st2 == 403 and err(j2).get("code") == "NDA_REQUIRED"
      and set(u1["data"]) <= {"job_id", "job_title", "fields", "important"}
      and NEW_DESC not in json.dumps(u1) and "Redesign the landing page of a small" not in json.dumps(u1)
      and outbox and NEW_DESC not in outbox and "Redesign the landing page of a small" not in outbox, (st, j, st2, j2, u1, outbox))

# 20g. a new NDA version reaches every signer and applicant, never the owner
check("20g. C creates NDA v2 -> F (applied) and S (signed v1 only) get job.nda_version_created with version=2; C gets nothing",
      st_p == 200 and st_s == 201 and st_f == 201 and st_a == 201 and st_v == 201
      and nv_f is not None and nv_f["data"].get("version") == "2" and nv_s is not None and nv_s["data"].get("version") == "2"
      and nv_c is None, (st_p, st_s, st_f, st_a, st_v, jv, nv_f, nv_s, nv_c))

# 20i. on an nda job, keeping a proposal needs the current NDA, and reading what changed is logged
st, _ = api("PUT", f"/jobs/{n20}", {**n20_body, "nda_articles": n20_v2["nda_articles"], "description": NEW_DESC}, c19)
pn = next((i["proposal"] for i in api("GET", "/me/proposals", None, f1)[1].get("data", {}).get("items", []) if i["proposal"]["job_id"] == n20), {})
st2, j2 = reconfirm(f1, pn.get("id", ""), pn.get("reconfirm_revision") or 1)
st_s2, _ = api("POST", f"/jobs/{n20}/nda/accept", {"nda_hash": nh2}, f1)
st3, _ = api("GET", f"/jobs/{n20}/revisions", None, f1)
logged = [(i["action"], i["account_id"]) for i in api("GET", f"/jobs/{n20}/access-log", None, c19)[1].get("data", {}).get("items", [])]
st4, _ = reconfirm(f1, pn.get("id", ""), pn.get("reconfirm_revision") or 1)
check("20i. C edits the nda job's description: F1 (signed v1 only) reconfirming -> 403 NDA_REQUIRED; after signing v2, "
      "GET /jobs/:id/revisions -> 200 and logged as F1's view_details, reconfirm -> 200",
      st == 200 and pn.get("reconfirm_revision") == 1 and st2 == 403 and err(j2).get("code") == "NDA_REQUIRED"
      and st_s2 == 201 and st3 == 200 and ("view_details", f1_id) in logged and st4 == 200, (st, pn, st2, j2, st_s2, st3, logged, st4))

# 20h. revisions are append-only
code_u, out_u = psql_err(f"UPDATE job.job_revisions SET important = NOT important WHERE job_id='{j20}'")
code_d, out_d = psql_err(f"DELETE FROM job.job_revisions WHERE job_id='{j20}'")
check("20h. psql UPDATE and DELETE on job.job_revisions -> refused by the append-only trigger",
      code_u != 0 and "append-only" in out_u and code_d != 0 and "append-only" in out_d and revs() == "1:true 2:true 3:false",
      (code_u, out_u, code_d, out_d))

# 21. contracts, Dot 2 part A (spec 2026-10-21-dot2): hire from a proposal, sign, NDA lock, decline/cancel, anchored proof
VN_TODAY = (datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(hours=7)).date()
due = lambda d: (VN_TODAY + datetime.timedelta(days=d)).isoformat()  # noqa: E731
TERMS = {"rights_kind": "exclusive_license", "license_term_months": 24, "territory": "Việt Nam", "field": "thương mại điện tử",
         "portfolio": "after_days", "portfolio_days": 30,
         "milestones": [{"title": "Thiết kế", "amount_vnd": 3000000, "due_date": due(10), "review_days": 5, "max_revisions": 2},
                        {"title": "Hoàn thiện", "amount_vnd": 3500000, "due_date": due(20), "review_days": 5, "max_revisions": 1}]}
C_PARTY = {"legal_name": f"Công ty TNHH E2E {RUN}", "address": f"1 Lê Lợi, Quận 1, TP.HCM {RUN}"}
F_PARTY = {"legal_name": f"Nguyễn Văn E2E {RUN}", "address": f"2 Trần Phú, Huế {RUN}", "background": [{"name": "Bootstrap", "license_or_owner": "MIT"}]}
cdata = lambda j: j.get("data") or {}  # noqa: E731


def clear_write_limit():
    # job-service allows 30 writes a minute per account; this section makes more than that for C
    subprocess.run(["docker", "exec", "p3e2e-redis-1", "redis-cli", "-n", "4", "EVAL",  # job-service uses Redis DB 4
                    "for _,k in ipairs(redis.call('keys','job:rl:*')) do redis.call('del',k) end", "0"], capture_output=True)


def open_nda_job(title):
    b = {**nda_body, "title": f"{title} {RUN}", "nda_extra_terms": "", "nda_mode": "template", "nda_template": "software-v1", "nda_articles": sw.get("articles", [])}
    jid = api("POST", "/jobs", b, c19)[1].get("data", {}).get("id", "")
    h = api("GET", f"/jobs/{jid}/nda", None, c19)[1].get("data", {}).get("nda_hash", "")
    api("POST", f"/jobs/{jid}/publish", {"nda_confirmed_hash": h}, c19)
    return jid, h


def apply_signed(jid, h, tok):
    api("POST", f"/jobs/{jid}/nda/accept", {"nda_hash": h}, tok)
    return api("POST", f"/jobs/{jid}/proposals", proposal, tok)[1].get("data", {}).get("id", "")


def sign(tok, k, cv):
    return api("POST", f"/contracts/{k}/sign", {"version": cv["contract"]["version"], "contract_hash": cv["contract_hash"]}, tok)


clear_write_limit()
j21, h21 = open_nda_job("Contract job")
p21 = apply_signed(j21, h21, f1)
p21b = apply_signed(j21, h21, f2)
p21p = apply_signed(j21, h21, priv)  # rejected before the hire: not told when the job reopens (23d)
api("PUT", f"/jobs/{j21}/proposals/{p21p}/client-status", {"status": "rejected"}, c19)

# 21a. hire: a draft at version 1 from the proposal's price and days
st, j = api("POST", f"/jobs/{j21}/contracts", {"proposal_id": p21}, c19)
k21 = cdata(j).get("contract", {}).get("id", "")
st2, j2 = api("POST", f"/jobs/{j21}/contracts", {"proposal_id": p21b}, c19)
check("21a. C hires F1 -> 201 draft v1, one milestone of the proposal price; a second contract on the job -> 409 CONTRACT_EXISTS",
      st == 201 and cdata(j)["contract"]["status"] == "draft" and cdata(j)["contract"]["version"] == 1
      and [m["amount_vnd"] for m in cdata(j)["milestones"]] == [6500000] and st2 == 409 and err(j2).get("code") == "CONTRACT_EXISTS",
      (st, j, st2, j2))
check("21a. the draft's field is the job category (design -> Thiết kế), in the text too (Đợt 3 A3)",
      cdata(j).get("contract", {}).get("field") == "Thiết kế" and "lĩnh vực Thiết kế." in cdata(j).get("doc_text", ""),
      (cdata(j).get("contract", {}).get("field"), cdata(j).get("doc_text", "")[-600:]))

# 21b. a draft is the client's alone
st, _ = api("GET", f"/contracts/{k21}", None, f1)
st2, j2 = api("GET", "/me/contracts?role=freelancer", None, f1)
check("21b. before it is sent F1 gets 404 on the contract and does not list it",
      st == 404 and st2 == 200 and k21 not in json.dumps(j2), (st, st2, j2))

# 21c. edit the terms and the client identity, then send
st, j = api("PUT", f"/contracts/{k21}", TERMS, c19)
st_p, jp = api("PUT", f"/contracts/{k21}/party", C_PARTY, c19)
st_s, js = api("POST", f"/contracts/{k21}/send", None, c19)
check("21c. C edits the terms -> v2, fills its identity -> v3, sends -> sent v3; the text names the NDA version and the demo notice",
      st == 200 and cdata(j)["contract"]["version"] == 2 and st_p == 200 and cdata(jp)["contract"]["version"] == 3
      and st_s == 200 and cdata(js)["contract"]["status"] == "sent" and cdata(js)["contract"]["version"] == 3
      and "NDA áp dụng: phiên bản 1" in cdata(js).get("doc_text", "") and "không thu, giữ hay chi tiền" in cdata(js).get("doc_text", ""),
      (st, st_p, st_s, cdata(js).get("contract"), cdata(js).get("doc_text", "")[-400:]))

# 21d. the freelancer is told and can read it
n_sent, _ = notif_wait(f1, "job.contract_sent", lambda d: d.get("contract_id") == k21)
st, j = api("GET", f"/contracts/{k21}", None, f1)
check("21d. F1 gets job.contract_sent (contract_id, version 3) and reads the contract (my_role freelancer, no IP or user agent)",
      n_sent is not None and n_sent["data"].get("version") == "3" and st == 200 and cdata(j).get("my_role") == "freelancer"
      and "user_agent" not in json.dumps(j), (n_sent, st, j))

# 21e. both identities filled; the client signs v4
st, j = api("PUT", f"/contracts/{k21}/party", F_PARTY, f1)
cv4 = cdata(j)
st2, j2 = sign(c19, k21, cv4)
check("21e. F1 fills its identity -> v4 (still sent); C signs v4 -> 200, one signature, still sent",
      st == 200 and cv4["contract"]["version"] == 4 and cv4["contract"]["status"] == "sent" and st2 == 200
      and [s_["role"] for s_ in cdata(j2)["signatures"]] == ["client"] and cdata(j2)["contract"]["status"] == "sent", (st, j, st2, j2))

# 21f. a change makes the old signature void
st, j = api("PUT", f"/contracts/{k21}/party", {**F_PARTY, "address": f"3 Hùng Vương, Huế {RUN}"}, f1)
cv5 = cdata(j)
st2, j2 = sign(c19, k21, cv4)
n_chg, _ = notif_wait(c19, "job.contract_changed", lambda d: d.get("contract_id") == k21 and d.get("version") == "5")
check("21f. F1 changes its address -> v5 with no signature; C signing v4 -> 409 CONTRACT_CHANGED; C gets job.contract_changed v5",
      st == 200 and cv5["contract"]["version"] == 5 and cv5["signatures"] == [] and st2 == 409 and err(j2).get("code") == "CONTRACT_CHANGED"
      and n_chg is not None, (st, cv5.get("signatures"), st2, j2, n_chg))

# 21g. both sign v5: signed, the job closes as hired
st, j = sign(f1, k21, cv5)
n_ps, _ = notif_wait(c19, "job.contract_party_signed", lambda d: d.get("contract_id") == k21)
st2, j2 = sign(c19, k21, cv5)
jobv = api("GET", f"/jobs/{j21}", None, c19)[1].get("data", {}).get("job", {})
n_ok, _ = notif_wait(f1, "job.contract_signed", lambda d: d.get("contract_id") == k21)
check("21g. F1 then C sign v5 -> signed; C was told job.contract_party_signed, F1 job.contract_signed; job closed, close_reason hired",
      st == 200 and st2 == 200 and cdata(j2)["contract"]["status"] == "signed" and n_ps is not None and n_ok is not None
      and jobv.get("status") == "closed" and jobv.get("close_reason") == "hired", (st, st2, cdata(j2).get("contract"), n_ps, n_ok, jobv))

# 21h. the other applicant is told; the hired freelancer still reads the closed nda job in full
n_cl, _ = notif_wait(f2, "job.closed", lambda d: d.get("job_id") == j21)
n_cl1, _ = notif_wait(f1, "job.closed", lambda d: d.get("job_id") == j21, timeout=2)
st, j = api("GET", f"/jobs/{j21}", None, f1)
st2, j2 = api("GET", f"/jobs/{j21}", None, f2)
check("21h. F2 gets job.closed, F1 (hired) does not; F1 reads the closed nda job in full (description), F2 does not",
      n_cl is not None and n_cl1 is None and st == 200 and cdata(j).get("job", {}).get("description")
      and not (cdata(j2).get("job") or {}).get("description"), (n_cl, n_cl1, st, j, st2, j2))

# 21i. a second job: a sent contract locks its NDA
clear_write_limit()
j21b, h21b = open_nda_job("Contract lock job")
p21c = apply_signed(j21b, h21b, f1)
k21b = cdata(api("POST", f"/jobs/{j21b}/contracts", {"proposal_id": p21c}, c19)[1]).get("contract", {}).get("id", "")
api("PUT", f"/contracts/{k21b}", TERMS, c19)
api("PUT", f"/contracts/{k21b}/party", C_PARTY, c19)
st_s, _ = api("POST", f"/contracts/{k21b}/send", None, c19)
nv = {"nda_mode": "template", "nda_template": "software-v1", "nda_penalty_vnd": nda_body["nda_penalty_vnd"],
      "nda_articles": sw.get("articles", []) + [{"title": "Bổ sung", "body": f"Không chia sẻ mã nguồn {RUN}."}]}
st, j = api("POST", f"/jobs/{j21b}/nda/versions/preview", nv, c19)
st2, j2 = api("POST", f"/jobs/{j21b}/nda/versions", {**nv, "base_version": 1, "nda_confirmed_hash": "00" * 32, "confirm": True}, c19)
check("21i. with a sent contract, NDA preview and create -> 409 NDA_LOCKED_BY_CONTRACT",
      st_s == 200 and st == 409 and err(j).get("code") == "NDA_LOCKED_BY_CONTRACT" and st2 == 409 and err(j2).get("code") == "NDA_LOCKED_BY_CONTRACT",
      (st_s, st, j, st2, j2))

# 21j. decline: needs a reason, tells the client, frees the job for a new contract
st0, j0 = api("POST", f"/contracts/{k21b}/decline", {"reason": " "}, f1)
st, j = api("POST", f"/contracts/{k21b}/decline", {"reason": "Thời hạn quá gấp"}, f1)
n_dc, _ = notif_wait(c19, "job.contract_declined", lambda d: d.get("contract_id") == k21b)
st2, j2 = api("POST", f"/contracts/{k21b}/cancel", {"reason": "x"}, c19)
check("21j. F1 declines without a reason -> 400, with one -> declined, C gets job.contract_declined; cancelling it after -> 409",
      st0 == 400 and st == 200 and cdata(j)["contract"]["status"] == "declined" and cdata(j)["contract"]["decline_reason"] == "Thời hạn quá gấp"
      and n_dc is not None and st2 == 409, (st0, j0, st, j, n_dc, st2, j2))

# 21k. a new contract on the same proposal, sent then cancelled by the client; the freelancer is told
k21c = cdata(api("POST", f"/jobs/{j21b}/contracts", {"proposal_id": p21c}, c19)[1]).get("contract", {}).get("id", "")
api("PUT", f"/contracts/{k21c}", TERMS, c19)
api("PUT", f"/contracts/{k21c}/party", C_PARTY, c19)
st_s, _ = api("POST", f"/contracts/{k21c}/send", None, c19)
st_f, _ = api("POST", f"/contracts/{k21c}/cancel", {"reason": "Đổi kế hoạch"}, f1)
st, j = api("POST", f"/contracts/{k21c}/cancel", {"reason": "Đổi kế hoạch"}, c19)
n_cc, _ = notif_wait(f1, "job.contract_cancelled", lambda d: d.get("contract_id") == k21c)
st_n, _ = api("POST", f"/jobs/{j21b}/nda/versions/preview", nv, c19)
check("21k. after a decline a new contract can be made; F1 cancelling a sent one -> 403, C -> cancelled and F1 told; the NDA unlocks",
      k21c and st_s == 200 and st_f == 403 and st == 200 and cdata(j)["contract"]["status"] == "cancelled" and n_cc is not None and st_n == 200,
      (k21c, st_s, st_f, st, j, n_cc, st_n))

# 21l. the public proof: every event anchored on Anvil after one anchoring round
ANCHOR_ADDR = "0x23618e81E3f5cdF7f54C3d65f7FBc0aBf5B21E8f"  # Anvil dev account #8 (compose.e2e ANCHOR_PRIVATE_KEY)
VERIFY = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "..", "job-service", "scripts", "verify_contract_proof.py")
anchored = lambda evs: bool(evs) and all((e.get("anchor") or {}).get("status") == "ANCHORED" for e in evs)  # noqa: E731
subprocess.run(["docker", "restart", "p3e2e-job-service-1"], capture_output=True)  # ANCHOR_INTERVAL is 1h here; a round runs at start
end, evs, st_p, jp, raw_p = time.time() + 90, [], 0, {}, b""
while time.time() < end:
    st_p, jp, raw_p, _ = http("GET", f"{GW}/contracts/{k21}/proof")
    evs = cdata(jp).get("events", []) if st_p == 200 else []
    if anchored(evs):
        break
    time.sleep(3)
kinds = [e["kind"] for e in evs]
check("21l. GET /contracts/:id/proof without a sign-in -> 200; after a job-service restart every event is ANCHORED (<= 90 s), "
      "with the 5 versions, all 3 signatures (C's void one on v4 too) and the status changes",
      st_p == 200 and anchored(evs) and kinds.count("contract_signature") == 3 and kinds.count("contract_version") == 5
      and "contract_status" in kinds, (st_p, kinds, evs[-1:] if evs else jp))

# 21m. the proof names nobody, and the independent script verifies it against the chain
raw = raw_p.decode()
r = subprocess.run([sys.executable, VERIFY, "--api", GW.rsplit("/api/v1", 1)[0], k21, "--rpc", "http://localhost:8545", "--anchor-address", ANCHOR_ADDR],
                   capture_output=True, text=True)
check("21m. the proof carries no account id, name or address; verify_contract_proof.py -> VERIFIED (exit 0)",
      all(x not in raw for x in (c19_id, f1_id, C_PARTY["legal_name"], F_PARTY["legal_name"], C_PARTY["address"], RUN))
      and r.returncode == 0 and "VERIFIED" in r.stdout, (r.returncode, (r.stdout + r.stderr)[-500:]))

# 21n. signatures and versions are append-only
code_d, out_d = psql_err(f"DELETE FROM job.contract_signatures WHERE contract_id='{k21}'")
code_u, out_u = psql_err(f"UPDATE job.contract_versions SET doc_text = 'x' WHERE contract_id='{k21}'")
check("21n. psql DELETE on job.contract_signatures and UPDATE on job.contract_versions -> refused by the append-only trigger",
      code_d != 0 and "append-only" in out_d and code_u != 0 and "append-only" in out_u, (code_d, out_d, code_u, out_u))

# 22. task boards, Dot 2 part B (plan 2026-10-21-dot2-phan-b): the freelancer's board on the signed contract k21
clear_write_limit()
BOARD = f"/contracts/{k21}/board"
bdata = lambda j: j.get("data") or {}  # noqa: E731


def card_of(view, title):
    return next((k for c in view.get("columns", []) for k in c["cards"] if k["title"] == title), {})


# a second signed contract with its own board, for the "column of another board" check
j22, h22 = open_nda_job("Board job")
p22 = apply_signed(j22, h22, f2)
k22 = cdata(api("POST", f"/jobs/{j22}/contracts", {"proposal_id": p22}, c19)[1]).get("contract", {}).get("id", "")
api("PUT", f"/contracts/{k22}", TERMS, c19)
api("PUT", f"/contracts/{k22}/party", C_PARTY, c19)
api("POST", f"/contracts/{k22}/send", None, c19)
cv22 = cdata(api("PUT", f"/contracts/{k22}/party", {**F_PARTY, "legal_name": f"Trần Văn E2E {RUN}"}, f2)[1])
sign(c19, k22, cv22)
sign(f2, k22, cv22)
b22 = bdata(api("POST", f"/contracts/{k22}/board", {"template": "uiux", "lang": "VN"}, f2)[1])
other_col = (b22.get("columns") or [{}])[0].get("id", "")

# 22a. only the freelancer creates the board, from a template
st_c, j_c = api("POST", BOARD, {"template": "code", "lang": "EN"}, c19)
st, j = api("POST", BOARD, {"template": "code", "lang": "EN"}, f1)
v = bdata(j)
check("22a. C creates the board -> 403; F1 creates it from the code template -> 201 with 4 columns, the last one is_done; a design job suggests uiux",
      st_c == 403 and st == 201 and [c["name"] for c in v["columns"]] == ["To do", "In progress", "Review", "Done"]
      and [c["is_done"] for c in v["columns"]] == [False, False, False, True] and v["suggested_template"] == "uiux" and len(v["milestones"]) == 2,  # a design job suggests the uiux template
      (st_c, st, v.get("columns"), v.get("suggested_template")))

# 22b. who reads, who writes
st1, j1 = api("POST", BOARD, {"template": "uiux", "lang": "EN"}, f1)
st2, _ = api("GET", BOARD, None, f2)
st3, j3 = api("GET", BOARD, None, mod)
st4, _ = api("POST", f"{BOARD}/cards", {"column_id": v["columns"][0]["id"], "title": "x"}, mod)
st5, j5 = api("GET", BOARD, None, c19)
check("22b. a second board -> 409 BOARD_EXISTS; a stranger GET -> 404; the moderator reads (my_role moderator) but cannot write (403); C reads (my_role client)",
      st1 == 409 and err(j1).get("code") == "BOARD_EXISTS" and st2 == 404 and st3 == 200 and bdata(j3).get("my_role") == "moderator"
      and st4 == 403 and st5 == 200 and bdata(j5).get("my_role") == "client", (st1, st2, st3, st4, st5))

# 22c. cards, checklists and the percentage by units
col0, col1, col3 = v["columns"][0]["id"], v["columns"][1]["id"], v["columns"][3]["id"]
SECRET = f"Thẻ bí mật {RUN}"
for t_ in (SECRET, f"Thẻ B {RUN}", f"Thẻ C {RUN}"):
    api("POST", f"{BOARD}/cards", {"column_id": col0, "title": t_}, f1)
cur = bdata(api("GET", BOARD, None, f1)[1])
ca, cb, cc = card_of(cur, SECRET), card_of(cur, f"Thẻ B {RUN}"), card_of(cur, f"Thẻ C {RUN}")
card_in = lambda c, items, **kw: {"title": c["title"], "description": "", "due_date": None, "labels": [], "milestone_seq": None,  # noqa: E731
                                  "checklist": items, **kw}
api("PUT", f"{BOARD}/cards/{ca['id']}", card_in(ca, [{"text": "a1", "done": False}, {"text": "a2", "done": False}]), f1)
st, j = api("PUT", f"{BOARD}/cards/{cb['id']}", card_in(cb, [{"text": "b1", "done": False}, {"text": "b2", "done": False}, {"text": "b3", "done": False}]), f1)
v0 = bdata(j)
cb = card_of(v0, f"Thẻ B {RUN}")
st2, j2 = api("PUT", f"{BOARD}/cards/{cb['id']}", card_in(cb, [{"id": it["id"], "text": it["text"], "done": it["text"] == "b1"} for it in cb["checklist"]]), f1)
v1 = bdata(j2)
check("22c. 3 cards (A: 2 items, B: 3, C: none): 0%; ticking B's first item -> 1 of 6 units = 16%",
      st == 200 and v0["summary"]["percent"] == 0 and v0["summary"]["units_total"] == 6
      and st2 == 200 and v1["summary"]["percent"] == 16 and v1["summary"]["units_done"] == 1, (v0.get("summary"), v1.get("summary")))

# 22d. A into Done: its two units count, the client's timeline shows progress only
st, j = api("POST", f"{BOARD}/cards/{ca['id']}/move", {"column_id": col3, "position": 0}, f1)
api("PUT", f"{BOARD}/cards/{cc['id']}", card_in(cc, [], description="chỉnh sửa chữ"), f1)  # a text edit: recorded, not shown
vc = bdata(api("GET", BOARD, None, c19)[1])
acts = [e["action"] for e in vc["timeline"]]
check("22d. A moved to Done -> 3 of 6 units = 50%; C's timeline has card_done and checklist_checked, only progress actions, no text edit",
      st == 200 and bdata(j)["summary"]["percent"] == 50 and "card_done" in acts and "checklist_checked" in acts and "card_created" in acts
      and set(acts) <= {"card_created", "card_moved", "card_done", "checklist_checked"}, (st, acts, bdata(j).get("summary")))

# 22e. overdue
st, j = api("PUT", f"{BOARD}/cards/{cc['id']}", card_in(cc, [], due_date=due(-1)), f1)
vo = bdata(api("GET", BOARD, None, c19)[1])
check("22e. a card due yesterday outside Done is in summary.overdue (C sees it)",
      st == 200 and [o["card_id"] for o in vo["summary"]["overdue"]] == [cc["id"]], (st, vo["summary"]["overdue"]))

# 22f. column rules
api("POST", f"{BOARD}/columns", {"name": "QA"}, f1)
api("POST", f"{BOARD}/columns", {"name": "Deploy"}, f1)
st7, j7 = api("POST", f"{BOARD}/columns", {"name": "Seventh"}, f1)
st_d, j_d = api("DELETE", f"{BOARD}/columns/{col0}", None, f1)
st_x, j_x = api("DELETE", f"{BOARD}/columns/{col3}", None, f1)
check("22f. a 7th column -> 400; deleting a column that holds cards -> 409 COLUMN_NOT_EMPTY; deleting the Done column -> 409",
      st7 == 400 and err(j7).get("code") == "VALIDATION_ERROR" and st_d == 409 and err(j_d).get("code") == "COLUMN_NOT_EMPTY"
      and st_x == 409, (st7, j7, st_d, j_d, st_x, j_x))

# 22g. ids and values that are not this contract's
st_f, j_f = api("POST", f"{BOARD}/cards/{cc['id']}/move", {"column_id": other_col, "position": 0}, f1)
st_m, j_m = api("PUT", f"{BOARD}/cards/{cc['id']}", card_in(cc, [], milestone_seq=9), f1)
st_l, j_l = api("PUT", f"{BOARD}/cards/{cc['id']}", card_in(cc, [], labels=["pink"]), f1)
check("22g. a column of another board -> 404; milestone seq 9 of 2 -> 400 (fields.milestone_seq); label pink -> 400 (fields.labels)",
      st_f == 404 and st_m == 400 and "milestone_seq" in (err(j_m).get("details") or {}).get("fields", {})
      and st_l == 400 and "labels" in (err(j_l).get("details") or {}).get("fields", {}), (st_f, st_m, j_m, st_l, j_l))

# 22h. archive and restore
st, j = api("POST", f"{BOARD}/cards/{cb['id']}/archive", None, f1)
va = bdata(j)
st2, j2 = api("POST", f"{BOARD}/cards/{cb['id']}/restore", None, f1)
vr = bdata(j2)
check("22h. archiving B takes its 3 units out (A 2 of 2 + C 0 of 1 = 66%) and lists it under archived; restoring puts it back in its column (50%)",
      st == 200 and va["summary"]["percent"] == 66 and [k["id"] for k in va["archived"]] == [cb["id"]]
      and st2 == 200 and card_of(vr, f"Thẻ B {RUN}").get("column_id") == col0 and vr["summary"]["percent"] == 50 and vr["archived"] == [],
      (st, va.get("summary"), st2, vr.get("summary")))

# 22i. the contract list carries the progress
st, j = api("GET", "/me/contracts?role=client", None, c19)
mine = next((x for x in (cdata(j).get("items") or []) if x["contract"]["id"] == k21), {})
check("22i. /me/contracts?role=client lists k21 with board.percent 50 and 1 overdue card",
      st == 200 and (mine.get("board") or {}).get("percent") == 50 and (mine.get("board") or {}).get("overdue") == 1, (st, mine.get("board")))

# 22j. the client's open board hears about a change at once, and the bell does not move
def settled_unread():
    # earlier sections' events (k22 signed, jobs closed) are still being delivered: wait until the bell stops changing
    last, stable, end = None, 0, time.time() + 30
    while time.time() < end and stable < 3:
        n = api("GET", "/me/notifications?limit=1", None, c19)[1].get("data", {}).get("unread_count")
        stable = stable + 1 if n == last else 0
        last = n
        time.sleep(1)
    return last


unread0 = settled_unread()
try:
    sock22, open22 = ws_open(WS_URL, f"prova.v1, bearer.{c19}"), None
except Exception as e:  # noqa: BLE001 -- reported through the check
    sock22, open22 = None, e
msg22, st_mv = None, 0
if sock22:
    time.sleep(1)  # let the gateway finish dialling upstream before the change
    st_mv, _ = api("POST", f"{BOARD}/cards/{cb['id']}/move", {"column_id": col1, "position": 0}, f1)
    msg22 = ws_wait(sock22, lambda m: m.get("type") == "board.changed")
    sock22.close()
time.sleep(2)  # a notification made by the move would have arrived by now
page22 = api("GET", "/me/notifications?limit=50", None, c19)[1].get("data", {})
check("22j. C's websocket gets {type: board.changed, contract_id} after F1 moves a card; unread_count is unchanged and no job.board_changed notification exists",
      sock22 is not None and st_mv == 200 and msg22 is not None and msg22.get("contract_id") == k21 and set(msg22) == {"type", "contract_id"}
      and page22.get("unread_count") == unread0 and not any(i["kind"] == "job.board_changed" for i in page22.get("items", [])),
      (open22, st_mv, msg22, unread0, page22.get("unread_count")))

# 22k. a signed contract is terminated, not cancelled (Dot 3 part B): F1 ends it with a reason of its own list; the board locks
TERM_TEXT = f"Tôi bị ốm dài ngày, không thể tiếp tục {RUN}"
st_c, j_c = api("POST", f"/contracts/{k21}/cancel", {"reason": "e2e: dừng hợp đồng"}, c19)
st_r, j_r = api("POST", f"/contracts/{k21}/terminate", {"reason_code": "late", "explanation": TERM_TEXT}, f1)
st_t, j_t = api("POST", f"/contracts/{k21}/terminate", {"reason_code": "personal", "explanation": TERM_TEXT}, f1)
st_t2, j_t2 = api("POST", f"/contracts/{k21}/terminate", {"reason_code": "quality", "explanation": "lần hai"}, c19)
st_w, j_w = api("POST", f"{BOARD}/cards", {"column_id": col0, "title": "muộn"}, f1)
st_g, j_g = api("GET", BOARD, None, f1)
check("22k. C cancelling the signed contract -> 409 INVALID_STATE; F1 terminating with the client's reason late -> 400 (fields.reason_code), "
      "with personal -> 200 terminated; C terminating again -> 200 unchanged (by the freelancer); F1's board write -> 409 BOARD_LOCKED; "
      "the board is still readable (locked true)",
      st_c == 409 and err(j_c).get("code") == "INVALID_STATE" and st_r == 400 and "reason_code" in (err(j_r).get("details") or {}).get("fields", {})
      and st_t == 200 and cdata(j_t)["contract"]["status"] == "terminated" and cdata(j_t)["contract"]["terminated_by"] == "freelancer"
      and st_t2 == 200 and (cdata(j_t2).get("termination") or {}).get("reason_code") == "personal"
      and st_w == 409 and err(j_w).get("code") == "BOARD_LOCKED" and st_g == 200 and bdata(j_g).get("locked") is True,
      (st_c, j_c, st_r, j_r, st_t, st_t2, j_t2, st_w, j_w, st_g))

# 22l. board events join the contract's chain, anchored, and the proof carries no card text
subprocess.run(["docker", "restart", "p3e2e-job-service-1"], capture_output=True)
end, evs, st_p, raw_p = time.time() + 90, [], 0, b""
while time.time() < end:
    st_p, jp, raw_p, _ = http("GET", f"{GW}/contracts/{k21}/proof")
    evs = cdata(jp).get("events", []) if st_p == 200 else []
    if anchored(evs) and any(e["kind"] == "board_event" for e in evs):
        break
    time.sleep(3)
kinds = [e["kind"] for e in evs]
r = subprocess.run([sys.executable, VERIFY, "--api", GW.rsplit("/api/v1", 1)[0], k21, "--rpc", "http://localhost:8545", "--anchor-address", ANCHOR_ADDR],
                   capture_output=True, text=True)
code_d, out_d = psql_err(f"DELETE FROM job.board_events WHERE contract_id='{k21}'")
check("22l. after an anchoring round the proof of k21 has board_event entries, all ANCHORED, none naming a card; verify_contract_proof.py -> VERIFIED; "
      "DELETE on job.board_events -> refused by the trigger",
      st_p == 200 and anchored(evs) and kinds.count("board_event") >= 10 and SECRET not in raw_p.decode() and "Thẻ" not in raw_p.decode()
      and r.returncode == 0 and "VERIFIED" in r.stdout and code_d != 0 and "append-only" in out_d,
      (st_p, kinds.count("board_event"), r.returncode, (r.stdout + r.stderr)[-300:], code_d, out_d))

# 23. terminations and reopening, Dot 3 part B (plan 2026-10-22-dot3-phan-b): F1 terminated k21 in 22k
clear_write_limit()
REPLY = f"Client chưa gửi tài liệu nên tôi không bắt đầu được {RUN}"
outbox_n = lambda key, field, val: psql(f"SELECT count(*) FROM job.outbox WHERE routing_key='{key}' AND payload->>'{field}'='{val}'")  # noqa: E731

# 23a. the other party is told, with ids only, once for the two terminate calls
n_t, _ = notif_wait(c19, "job.contract_terminated", lambda d: d.get("contract_id") == k21)
check("23a. C gets job.contract_terminated (job_id, job_title, contract_id, version only); one outbox event for the two calls",
      n_t is not None and set(n_t["data"]) == {"job_id", "job_title", "contract_id", "version"} and TERM_TEXT not in json.dumps(n_t)
      and outbox_n("job.contract_terminated", "contract_id", k21) == "1", (n_t, outbox_n("job.contract_terminated", "contract_id", k21)))

# 23b. both parties and the moderator read how it ended; the party it was made against replies once
st, j = api("GET", f"/contracts/{k21}", None, c19)
st_m, j_m = api("GET", f"/contracts/{k21}", None, mod)
st_f, j_f = api("POST", f"/contracts/{k21}/termination-response", {"text": "tôi tự trả lời"}, f1)
st_r, j_r = api("POST", f"/contracts/{k21}/termination-response", {"text": REPLY}, c19)
st_r2, j_r2 = api("POST", f"/contracts/{k21}/termination-response", {"text": "lần hai"}, c19)
n_r, _ = notif_wait(f1, "job.contract_termination_response", lambda d: d.get("contract_id") == k21)
tv = cdata(j).get("termination") or {}
check("23b. C and the moderator read the termination (freelancer, personal, the explanation); F1 replying -> 403; C replies -> 200, "
      "again -> 409 ALREADY_RESPONDED; F1 gets job.contract_termination_response without the text",
      st == 200 and tv.get("by_role") == "freelancer" and tv.get("reason_code") == "personal" and tv.get("explanation") == TERM_TEXT
      and st_m == 200 and (cdata(j_m).get("termination") or {}).get("explanation") == TERM_TEXT
      and st_f == 403 and st_r == 200 and ((cdata(j_r).get("termination") or {}).get("response") or {}).get("text") == REPLY
      and st_r2 == 409 and err(j_r2).get("code") == "ALREADY_RESPONDED" and n_r is not None and REPLY not in json.dumps(n_r),
      (st, tv, st_m, st_f, j_f, st_r, st_r2, j_r2, n_r))

# 23c. the former contractor never comes back to the job
st, j = api("POST", f"/jobs/{j21}/proposals", proposal, f1)
check("23c. F1 applying to the job again -> 409 TERMINATED_ON_JOB", st == 409 and err(j).get("code") == "TERMINATED_ON_JOB", (st, j))

# 23d. reopening: the owner only, a valid deadline, the live applicants told (F2), not the rejected one (priv) nor F1
st_f, _ = api("POST", f"/jobs/{j21}/reopen", {"deadline": due(45)}, f1)
st_b, j_b = api("POST", f"/jobs/{j21}/reopen", {"deadline": due(0)}, c19)
st, j = api("POST", f"/jobs/{j21}/reopen", {"deadline": due(45)}, c19)
st2, j2 = api("POST", f"/jobs/{j21}/reopen", {"deadline": due(60)}, c19)
n_o, _ = notif_wait(f2, "job.reopened", lambda d: d.get("job_id") == j21)
n_p, _ = notif_wait(priv, "job.reopened", lambda d: d.get("job_id") == j21, timeout=3)
n_1, _ = notif_wait(f1, "job.reopened", lambda d: d.get("job_id") == j21, timeout=1)
check("23d. F1 reopening -> 403; C with today as deadline -> 400 (fields.deadline); with a new one -> 200 open, no close reason; again -> 200 "
      "unchanged; F2 gets job.reopened (fields deadline, important), the rejected applicant and F1 do not; no job.updated; one reopening row",
      st_f == 403 and st_b == 400 and "deadline" in (err(j_b).get("details") or {}).get("fields", {})
      and st == 200 and cdata(j).get("status") == "open" and cdata(j).get("close_reason") == "" and cdata(j).get("deadline") == due(45)
      and st2 == 200 and cdata(j2).get("deadline") == due(45)
      and n_o is not None and n_o["data"].get("fields") == "deadline" and n_o["data"].get("important") == "1" and due(45) not in json.dumps(n_o)
      and n_p is None and n_1 is None and outbox_n("job.updated", "job_id", j21) == "0"
      and psql(f"SELECT count(*) FROM job.job_reopenings WHERE job_id='{j21}'") == "1",
      (st_f, st_b, j_b, st, cdata(j), st2, n_o, n_p, n_1, outbox_n("job.updated", "job_id", j21)))

# 23e. the former contractor reads the reopened nda job as a summary, whatever they signed; F2 in full
st, j = api("GET", f"/jobs/{j21}", None, f1)
st2, j2 = api("GET", f"/jobs/{j21}", None, f2)
st3, j3 = api("POST", f"/jobs/{j21}/nda/accept", {"nda_hash": h21}, f1)
check("23e. F1 (still holding a signed NDA) reads the reopened nda job as the summary only and signing again is 409 TERMINATED_ON_JOB; "
      "F2 reads it in full",
      st == 200 and summary_only(cdata(j)) and st3 == 409 and err(j3).get("code") == "TERMINATED_ON_JOB"
      and st2 == 200 and cdata(j2).get("access") == "full" and cdata(j2).get("job", {}).get("description"),
      (st, cdata(j).get("access"), st3, j3, st2, cdata(j2).get("access")))

# 23f. the replacement: F1 skipped when invited; F2 reconfirms, then a draft copies the chosen milestone of k21
st_i, j_i = api("POST", f"/jobs/{j21}/invitations", {"freelancer_ids": [f1_id]}, c19)
rev = max((r["revision"] for r in cdata(api("GET", f"/jobs/{j21}/revisions", None, c19)[1]).get("items") or []), default=0)
st_rc, _ = api("POST", f"/me/proposals/{p21b}/reconfirm", {"revision": rev, "price_vnd": 6500000, "days": 12}, f2)
prog = bdata(api("GET", BOARD, None, c19)[1]).get("milestone_progress", [])
st, j = api("POST", f"/jobs/{j21}/contracts", {"proposal_id": p21b, "copy_from": {"contract_id": k21, "milestone_seqs": [2]}}, c19)
k23 = cdata(j).get("contract", {})
check("23f. inviting F1 -> skipped former_contractor; F2 reconfirms the new deadline; the old board gives milestone_progress for both milestones; "
      "C drafts for F2 copying k21's terms and milestone 2 only -> 201, renumbered 1",
      st_i == 201 and cdata(j_i).get("skipped") == [{"freelancer_id": f1_id, "reason": "former_contractor"}] and st_rc == 200
      and [p_["seq"] for p_ in prog] == [1, 2] and st == 201 and k23.get("rights_kind") == "exclusive_license" and k23.get("license_term_months") == 24
      and [(m_["seq"], m_["title"]) for m_ in cdata(j).get("milestones", [])] == [(1, "Hoàn thiện")],
      (st_i, j_i, rev, st_rc, prog, st, j))

# 23g. the termination notes join k21's chain, anchored, without their text
subprocess.run(["docker", "restart", "p3e2e-job-service-1"], capture_output=True)
end, evs, st_p, raw_p = time.time() + 90, [], 0, b""
while time.time() < end:
    st_p, jp, raw_p, _ = http("GET", f"{GW}/contracts/{k21}/proof")
    evs = cdata(jp).get("events", []) if st_p == 200 else []
    if anchored(evs) and sum(e["kind"] == "termination_note" for e in evs) == 2:
        break
    time.sleep(3)
r = subprocess.run([sys.executable, VERIFY, "--api", GW.rsplit("/api/v1", 1)[0], k21, "--rpc", "http://localhost:8545", "--anchor-address", ANCHOR_ADDR],
                   capture_output=True, text=True)
code_d, out_d = psql_err(f"DELETE FROM job.contract_termination_notes WHERE contract_id='{k21}'")
check("23g. after an anchoring round k21's proof has 2 termination_note entries, all ANCHORED, without the explanation or reply; "
      "verify_contract_proof.py -> VERIFIED; DELETE on job.contract_termination_notes -> refused by the trigger",
      st_p == 200 and anchored(evs) and sum(e["kind"] == "termination_note" for e in evs) == 2
      and TERM_TEXT not in raw_p.decode() and REPLY not in raw_p.decode() and r.returncode == 0 and "VERIFIED" in r.stdout
      and code_d != 0 and "append-only" in out_d,
      (st_p, [e["kind"] for e in evs][-4:], r.returncode, (r.stdout + r.stderr)[-300:], code_d, out_d))

# 24. start plan, progress and reminders, Dot 3 part C (plan 2026-10-22-dot3-phan-c): F2 is hired on a public job and plans
# to start today; compose.e2e.yml runs the reminder round every 3s, and a plan made on its start day gets level 1 one second
# after it, level 2 one second after level 1 and level 3 six seconds after level 2 (the plan-missing and milestone delays
# stay 24h, so earlier contracts are untouched)
clear_write_limit()
PLAN_NOTE, PROGRESS_NOTE = f"Bắt đầu từ trang chủ {RUN}", f"Đã xong bố cục trang chủ {RUN}"
j24 = open_job(c19, "Progress job")
p24 = api("POST", f"/jobs/{j24}/proposals", proposal, f2)[1].get("data", {}).get("id", "")
k24 = cdata(api("POST", f"/jobs/{j24}/contracts", {"proposal_id": p24}, c19)[1]).get("contract", {}).get("id", "")
api("PUT", f"/contracts/{k24}", TERMS, c19)
api("PUT", f"/contracts/{k24}/party", C_PARTY, c19)
api("POST", f"/contracts/{k24}/send", None, c19)
cv24 = cdata(api("PUT", f"/contracts/{k24}/party", F_PARTY, f2)[1])
sign(f2, k24, cv24)
st_sg, j_sg = sign(c19, k24, cv24)
reminders24 = lambda: psql(f"SELECT coalesce(string_agg(kind || '/' || level, ',' ORDER BY at), '') FROM job.contract_reminders WHERE contract_id='{k24}'")  # noqa: E731

# 24a. only the freelancer plans, within today .. the first milestone; the client is told with ids only
st_c, j_c = api("POST", f"/contracts/{k24}/start-plan", {"start_date": due(0)}, c19)
st_b, j_b = api("POST", f"/contracts/{k24}/start-plan", {"start_date": due(-1)}, f2)
st, j = api("POST", f"/contracts/{k24}/start-plan", {"start_date": due(0), "note": PLAN_NOTE}, f2)
n_sp, _ = notif_wait(c19, "job.contract_start_planned", lambda d: d.get("contract_id") == k24)
pv = cdata(j).get("progress") or {}
check("24a. on the signed contract C planning -> 403; F2 planning yesterday -> 400 (fields.start_date); today -> 200 with the plan in progress; "
      "C gets job.contract_start_planned (job_id, job_title, contract_id, version only)",
      cdata(j_sg).get("contract", {}).get("status") == "signed" and st_c == 403 and st_b == 400
      and "start_date" in (err(j_b).get("details") or {}).get("fields", {}) and st == 200
      and [x["start_date"] for x in pv.get("plans", [])] == [due(0)]
      and n_sp is not None and set(n_sp["data"]) == {"job_id", "job_title", "contract_id", "version"} and PLAN_NOTE not in json.dumps(n_sp),
      (st_sg, st_c, st_b, j_b, st, pv, n_sp))

# 24b. silence: level 1 to F2, then levels 2 and 3 to both, one step per round; the contract and the lists show level 3
n_l1, _ = notif_wait(f2, "job.contract_reminder", lambda d: d.get("contract_id") == k24 and d.get("reminder") == "start_due", timeout=30)
n_l3, _ = notif_wait(c19, "job.contract_overdue", lambda d: d.get("contract_id") == k24 and d.get("level") == "3", timeout=45)
n_l2f, _ = notif_wait(f2, "job.contract_overdue", lambda d: d.get("contract_id") == k24 and d.get("level") == "2", timeout=5)
pv = cdata(api("GET", f"/contracts/{k24}", None, c19)[1]).get("progress") or {}
mine = next((x for x in (cdata(api("GET", "/me/contracts?role=client", None, c19)[1]).get("items") or []) if x["contract"]["id"] == k24), {})
check("24b. F2 gets job.contract_reminder (start_due, level 1); C and F2 get job.contract_overdue levels 2 and 3 "
      "(job_id, job_title, contract_id, version, reminder, level, milestone_seq only); progress.level 3 and progress_level 3 in /me/contracts",
      n_l1 is not None and n_l1["data"].get("level") == "1" and n_l3 is not None and n_l3["data"].get("reminder") == "start_final"
      and set(n_l3["data"]) == {"job_id", "job_title", "contract_id", "version", "reminder", "level", "milestone_seq"}
      and n_l2f is not None and pv.get("level") == 3 and mine.get("progress_level") == 3
      and reminders24() == "start_due/1,start_overdue/2,start_final/3",
      (n_l1, n_l3, n_l2f, pv.get("level"), mine.get("progress_level"), reminders24()))

# 24c. a progress update is a response: level 0, nothing more is sent; the expected date never moves a milestone
st, j = api("POST", f"/contracts/{k24}/progress", {"note": PROGRESS_NOTE, "expected_date": due(2)}, f2)
st_e, j_e = api("POST", f"/contracts/{k24}/progress", {"note": " "}, f2)
n_pg, _ = notif_wait(c19, "job.contract_progress", lambda d: d.get("contract_id") == k24)
time.sleep(8)  # two more rounds
pv = cdata(api("GET", f"/contracts/{k24}", None, f2)[1])
check("24c. F2's progress update -> 200 (level 0, the update listed, milestones unchanged); an empty note -> 400 (fields.note); "
      "C gets job.contract_progress without the note; no reminder after it",
      st == 200 and (cdata(j).get("progress") or {}).get("level") == 0 and [u["note"] for u in (cdata(j).get("progress") or {}).get("updates", [])] == [PROGRESS_NOTE]
      and [m_["due_date"] for m_ in pv.get("milestones", [])] == [due(10), due(20)] and (pv.get("progress") or {}).get("level") == 0
      and st_e == 400 and "note" in (err(j_e).get("details") or {}).get("fields", {})
      and n_pg is not None and PROGRESS_NOTE not in json.dumps(n_pg) and reminders24() == "start_due/1,start_overdue/2,start_final/3",
      (st, j, st_e, j_e, n_pg, reminders24()))

# 24d. the plan, the update and the reminders join k24's chain, anchored, without the notes; all three tables are append-only
subprocess.run(["docker", "restart", "p3e2e-job-service-1"], capture_output=True)
end, evs, st_p, raw_p = time.time() + 90, [], 0, b""
want24 = {"start_plan": 1, "progress_update": 1, "contract_reminder": 3}
while time.time() < end:
    st_p, jp, raw_p, _ = http("GET", f"{GW}/contracts/{k24}/proof")
    evs = cdata(jp).get("events", []) if st_p == 200 else []
    if anchored(evs) and all(sum(e["kind"] == k_ for e in evs) == n_ for k_, n_ in want24.items()):
        break
    time.sleep(3)
r = subprocess.run([sys.executable, VERIFY, "--api", GW.rsplit("/api/v1", 1)[0], k24, "--rpc", "http://localhost:8545", "--anchor-address", ANCHOR_ADDR],
                   capture_output=True, text=True)
refused = [psql_err(f"DELETE FROM job.{t_} WHERE contract_id='{k24}'") for t_ in ("contract_start_plans", "contract_progress_updates", "contract_reminders")]
check("24d. after an anchoring round k24's proof has 1 start_plan, 1 progress_update and 3 contract_reminder entries, all ANCHORED, "
      "without the notes; verify_contract_proof.py -> VERIFIED; DELETE on the three tables -> refused by the trigger",
      st_p == 200 and anchored(evs) and all(sum(e["kind"] == k_ for e in evs) == n_ for k_, n_ in want24.items())
      and PLAN_NOTE not in raw_p.decode() and PROGRESS_NOTE not in raw_p.decode() and r.returncode == 0 and "VERIFIED" in r.stdout
      and all(code_ != 0 and "append-only" in out_ for code_, out_ in refused),
      (st_p, [e["kind"] for e in evs][-6:], r.returncode, (r.stdout + r.stderr)[-300:], refused))

# ---------------- 25. job logo and image moderation (ADR-035) ----------------
clear_write_limit()
cid, fid = claims(client)["sub"], claims(freelancer)["sub"]
strikes0 = strikes(cid)
subprocess.run(["docker", "stop", "p3e2e-ai-service-1"], capture_output=True)  # moderation down: images stay pending
lj = api("POST", "/jobs", job_body("Logo job"), client)[1].get("data", {}).get("id", "")
_, st_l, jl = put_and_complete(client, lj, "logo.png", png()[0], purpose="logo")
logo1 = jl.get("data", {})
shot_bytes, _ = png()
_, st_s, js = put_and_complete(client, lj, "shot.png", shot_bytes)
shot = js.get("data", {})
check("25a. a logo and a brief image complete clean + moderation pending; the logo is stored as image/png",
      st_l == 200 and logo1.get("purpose") == "logo" and logo1.get("scan_status") == "clean" and logo1.get("moderation") == "pending"
      and logo1.get("mime_type") == "image/png" and st_s == 200 and shot.get("moderation") == "pending", (st_l, jl, st_s, js))

st_pub = api("POST", f"/jobs/{lj}/publish", None, client)[0]
fv = api("GET", f"/jobs/{lj}", None, freelancer)[1].get("data", {})
st_logo = http("GET", f"{GW}/jobs/{lj}/logo")[0]
st_c = http("GET", f"{GW}/jobs/{lj}/attachments/{shot.get('id')}/content", token=freelancer)[0]
check("25b. moderation down: the published job shows the freelancer no image, no logo_id, no owner logo; GET /jobs/:id/logo and the image content 404",
      st_pub == 200 and fv.get("attachments") == [] and fv.get("job", {}).get("logo_id") is None and "logo" not in fv
      and st_logo == 404 and st_c == 404, (st_pub, fv.get("attachments"), fv.get("job", {}).get("logo_id"), st_logo, st_c))

badimg = put_and_complete(client, lj, "bad.png", png()[0])[2].get("data", {})
st, j, _, _ = http("POST", MQ + "/exchanges/%2F/fdasmart.events/publish", {
    "properties": {"content_type": "application/json"}, "routing_key": "image.moderated.job", "payload_encoding": "string",
    "payload": json.dumps({"ref_id": badimg.get("id"), "parent_id": lj, "kind": "job", "verdict": "nsfw", "score": 0.97, "model": "e2e"})},
    headers={"Authorization": MQ_AUTH})
rej = wait_moderation(client, lj, badimg.get("id"), "rejected", 30)
fv = api("GET", f"/jobs/{lj}", None, freelancer)[1].get("data", {})
st_sub, jsub = submit(client, lj, "after.pdf", b"%PDF-1.4 after")
if st_sub == 201:
    http("DELETE", f"{GW}/jobs/{lj}/attachments/{jsub['data']['attachment']['id']}", token=client)
check("25c. an nsfw verdict on image.moderated.job -> rejected/inappropriate: the owner sees it, the freelancer does not, "
      "no strike (count unchanged, the client still uploads)",
      j.get("routed") is True and rej.get("scan_status") == "rejected" and rej.get("reject_reason") == "inappropriate"
      and all(a["id"] != badimg.get("id") for a in fv.get("attachments", [])) and strikes(cid) == strikes0 and st_sub == 201,
      (j, rej, strikes0, strikes(cid), st_sub))

subprocess.run(["docker", "start", "p3e2e-ai-service-1"], capture_output=True)
a_logo = wait_moderation(client, lj, logo1.get("id"))
a_shot = wait_moderation(client, lj, shot.get("id"))
st_logo, _, body_logo, hd_logo = http("GET", f"{GW}/jobs/{lj}/logo")
item = find(f"/jobs?q={RUN}", lj)
fv = api("GET", f"/jobs/{lj}", None, freelancer)[1].get("data", {})
st_c, _, body_c, _ = http("GET", f"{GW}/jobs/{lj}/attachments/{shot.get('id')}/content", token=freelancer)
time.sleep(5)  # ai-service also answers the queued request for bad.png (safe): that must not undo the rejection
check("25d. ai-service back: both approved without anyone acting; a guest gets the logo (200 image/png, public cache, nosniff), "
      "GET /jobs carries logo_id, the freelancer sees and loads the image; the late verdict leaves bad.png rejected",
      a_logo.get("moderation") == "approved" and a_shot.get("moderation") == "approved" and st_logo == 200
      and body_logo[:8] == b"\x89PNG\r\n\x1a\n" and hd_logo.get("Content-Type") == "image/png"
      and hd_logo.get("Cache-Control") == "public, max-age=3600" and hd_logo.get("X-Content-Type-Options") == "nosniff"
      and (item or {}).get("job", {}).get("logo_id") == logo1.get("id")
      and [a["id"] for a in fv.get("attachments", [])] == [shot.get("id")] and st_c == 200 and body_c == shot_bytes
      and owner_file(client, lj, badimg.get("id")).get("moderation") == "rejected",
      (a_logo, a_shot, st_logo, dict(hd_logo or {}), (item or {}).get("job", {}).get("logo_id"), fv.get("attachments"), st_c))

logo2 = put_and_complete(client, lj, "logo2.png", png()[0], purpose="logo")[2].get("data", {})
a2 = wait_moderation(client, lj, logo2.get("id"))
oview = api("GET", f"/jobs/{lj}", None, client)[1].get("data", {})
old_gone = psql(f"SELECT deleted_at IS NOT NULL FROM job.attachments WHERE id = '{logo1.get('id')}'")
st_old = http("GET", f"{GW}/jobs/{lj}/attachments/{logo1.get('id')}/content", token=client)[0]
check("25e. a second logo replaces the first once approved: logo_id is the new one, the old file is removed (404), no logo in the brief list",
      a2.get("moderation") == "approved" and oview.get("job", {}).get("logo_id") == logo2.get("id") and old_gone == "t" and st_old == 404
      and all(a.get("purpose") != "logo" for a in oview.get("attachments", [])), (a2, oview.get("job", {}).get("logo_id"), old_gone, st_old))

clear_write_limit()
_, st_x, jx = put_and_complete(client, lj, "logo.png", b"MZ\x90\x00" + os.urandom(200), purpose="logo")
x = jx.get("data", {})
check("25f. an .exe renamed logo.png -> rejected (type_mismatch), no strike, the approved logo stays",
      st_x == 200 and x.get("scan_status") == "rejected" and x.get("reject_reason") == "type_mismatch" and strikes(cid) == strikes0
      and http("GET", f"{GW}/jobs/{lj}/logo")[0] == 200, (st_x, jx, strikes(cid)))

nj = api("POST", "/jobs", {**nda_body, "title": f"NDA logo job {RUN}"}, client)[1].get("data", {}).get("id", "")
nlogo = put_and_complete(client, nj, "logo.png", png()[0], purpose="logo")[2].get("data", {})
plan_bytes, _ = png()
nimg = put_and_complete(client, nj, "plan.png", plan_bytes)[2].get("data", {})
wait_moderation(client, nj, nlogo.get("id"))
wait_moderation(client, nj, nimg.get("id"))
nh = api("GET", f"/jobs/{nj}/nda", None, client)[1].get("data", {}).get("nda_hash", "")
st_np = api("POST", f"/jobs/{nj}/publish", {"nda_confirmed_hash": nh}, client)[0]
oview = api("GET", f"/jobs/{nj}", None, client)[1].get("data", {})
col = psql(f"SELECT logo_id FROM job.jobs WHERE id = '{nj}'")
check("25g. an nda job with an approved logo: logo_id is null in GET /jobs/:id even for the owner (the column holds it), its logo route 404",
      st_np == 200 and "logo_id" in oview.get("job", {}) and oview["job"]["logo_id"] is None and col == nlogo.get("id")
      and http("GET", f"{GW}/jobs/{nj}/logo")[0] == 404, (st_np, oview.get("job", {}).get("logo_id"), col))

api("POST", f"/jobs/{nj}/nda/accept", {"nda_hash": nh}, freelancer)
logged = lambda: psql(f"SELECT count(*) FROM job.access_log WHERE job_id = '{nj}' AND account_id = '{fid}' "
                      f"AND attachment_id = '{nimg.get('id')}' AND action = 'download'")
n0 = logged()
st_d, _, body_d, _ = http("GET", f"{GW}/jobs/{nj}/attachments/{nimg.get('id')}/content", token=freelancer)
check("25h. a freelancer who signed the NDA loads the approved brief image (the original bytes) and the access log gets one download row",
      st_d == 200 and body_d == plan_bytes and int(logged() or 0) == int(n0 or 0) + 1, (st_d, n0, logged()))

# ---------------- 26. deliveries and acceptance (docs/planning/delivery-milestone, ADR-041) ----------------
# F2 is hired on a public job (contract-v1: no auto-acceptance); milestone 1 goes v1 (a PDF, a link) -> revision -> v2 ->
# accepted, milestone 2 (a link only) -> accepted, and the contract is completed. Then progress links (O6) on k24 and a
# moderator clearing a false-positive strike (D16b)
clear_write_limit()
DLV_NOTE, REV_REASON = f"Bản thiết kế trang chủ {RUN}", f"Thiếu bản mobile {RUN}"
j26 = open_job(c19, "Delivery job")
p26 = api("POST", f"/jobs/{j26}/proposals", proposal, f2)[1].get("data", {}).get("id", "")
k26 = cdata(api("POST", f"/jobs/{j26}/contracts", {"proposal_id": p26}, c19)[1]).get("contract", {}).get("id", "")
api("PUT", f"/contracts/{k26}", TERMS, c19)
api("PUT", f"/contracts/{k26}/party", C_PARTY, c19)
api("POST", f"/contracts/{k26}/send", None, c19)
cv26 = cdata(api("PUT", f"/contracts/{k26}/party", F_PARTY, f2)[1])
sign(f2, k26, cv26)
sign(c19, k26, cv26)
b26 = bdata(api("POST", f"/contracts/{k26}/board", {"template": "code", "lang": "VN"}, f2)[1])  # locked once completed (26i)
files26 = lambda seq: f"/contracts/{k26}/milestones/{seq}/files"  # noqa: E731
ms26 = lambda tok, seq: next((m_ for m_ in ((cdata(api("GET", f"/contracts/{k26}", None, tok)[1]).get("deliveries") or {}).get("milestones") or [])  # noqa: E731
                              if m_["seq"] == seq), {})


def deliver_file(tok, seq, name, data):
    """declare, PUT, complete one delivery file -> (declare status, complete status, body)."""
    st, j = api("POST", files26(seq), {"filename": name, "size": len(data), "sha256": hashlib.sha256(data).hexdigest()}, tok)
    if st != 201:
        return st, None, j
    up = j["data"]
    http("PUT", up["upload_url"], raw=data, headers={"Content-Type": "application/octet-stream"})
    end = time.time() + 120
    while True:
        st2, j2 = api("POST", f"{files26(seq)}/{up['attachment']['id']}/complete", None, tok)
        if st2 != 503 or time.time() > end:
            return st, st2, j2
        time.sleep(3)


# 26a. only the freelancer declares files; a .zip is refused; a PDF scans clean and stays the uploader's until submitted
dpdf = b"%PDF-1.4\n% " + RUN.encode() + b" delivery\n1 0 obj << /Type /Catalog >> endobj\n%%EOF\n"
st_cz = api("POST", files26(1), {"filename": "a.pdf", "size": len(dpdf), "sha256": hashlib.sha256(dpdf).hexdigest()}, c19)[0]
st_z, j_z = api("POST", files26(1), {"filename": "all.zip", "size": 100, "sha256": hashlib.sha256(b"z").hexdigest()}, f2)
st_d, st_f, j_f = deliver_file(f2, 1, "design.pdf", dpdf)
f26 = cdata(j_f)
pend = (cdata(api("GET", f"/contracts/{k26}", None, f2)[1]).get("deliveries") or {}).get("pending_files") or []
pend_c = (cdata(api("GET", f"/contracts/{k26}", None, c19)[1]).get("deliveries") or {}).get("pending_files")
st_cd = http("GET", f"{GW}{files26(1)}/{f26.get('id')}/content", token=c19)[0]
check("26a. the client declaring a delivery file -> 403; F2 declaring a .zip -> 400; F2's PDF -> 201 then clean (milestone_seq 1); "
      "pending_files lists it for F2 only; the client cannot download it before it is submitted (404)",
      st_cz == 403 and st_z == 400 and st_d == 201 and st_f == 200 and f26.get("scan_status") == "clean" and f26.get("milestone_seq") == 1
      and [x["id"] for x in pend] == [f26.get("id")] and pend_c == [] and st_cd == 404,
      (st_cz, st_z, j_z, st_d, st_f, j_f, pend, pend_c, st_cd))

# 26b. v1: the note, a link and the PDF; the client is told with ids and numbers only
st_e, j_e = api("POST", f"/contracts/{k26}/milestones/1/deliveries", {"note": DLV_NOTE, "links": ["http://figma.com/x"], "file_ids": [f26.get("id")]}, f2)
st_c, _ = api("POST", f"/contracts/{k26}/milestones/1/deliveries", {"note": DLV_NOTE, "links": ["https://www.figma.com/file/x"]}, c19)
st, j = api("POST", f"/contracts/{k26}/milestones/1/deliveries", {"note": DLV_NOTE, "links": ["https://www.figma.com/file/x"], "file_ids": [f26.get("id")]}, f2)
st_again, _ = api("POST", f"/contracts/{k26}/milestones/1/deliveries", {"note": DLV_NOTE, "links": ["https://a.com"]}, f2)
n_sub, _ = notif_wait(c19, "job.delivery_submitted", lambda d: d.get("contract_id") == k26)
m1 = ms26(c19, 1)
d1 = (m1.get("deliveries") or [{}])[0]
check("26b. a http link -> 400 (fields.links[0]); the client delivering -> 403; F2's v1 -> 201, milestone 1 in_review with review_due_at, "
      "the file and the manifest hash shown; a second submission while in review -> 409; the client gets job.delivery_submitted "
      "(job_id, job_title, contract_id, version, milestone_seq 1, delivery_version 1) without the note",
      st_e == 400 and "links[0]" in (err(j_e).get("details") or {}).get("fields", {}) and st_c == 403 and st == 201 and st_again == 409
      and m1.get("state") == "in_review" and m1.get("review_due_at") and m1.get("review_open") is True
      and d1.get("version") == 1 and d1.get("note") == DLV_NOTE and [x["id"] for x in d1.get("files", [])] == [f26.get("id")]
      and len(d1.get("manifest_hash", "")) == 64
      and n_sub is not None and set(n_sub["data"]) == {"job_id", "job_title", "contract_id", "version", "milestone_seq", "delivery_version"}
      and n_sub["data"]["milestone_seq"] == "1" and n_sub["data"]["delivery_version"] == "1" and DLV_NOTE not in json.dumps(n_sub),
      (st_e, j_e, st_c, st, st_again, m1, n_sub))

# 26c. downloads: the client reads the bytes (logged as download_delivery); the brief route never serves a delivery file;
# a moderator needs a reason, which is logged
dlog = lambda acc: psql(f"SELECT coalesce(string_agg(coalesce(reason_code,'-'), ',' ORDER BY at), '') FROM job.access_log "  # noqa: E731
                        f"WHERE attachment_id = '{f26.get('id')}' AND account_id = '{acc}' AND action = 'download_delivery'")
c19id = claims(c19)["sub"]
st_cl, _, body_cl, hd_cl = http("GET", f"{GW}{files26(1)}/{f26.get('id')}/content", token=c19)
st_br = http("GET", f"{GW}/jobs/{j26}/attachments/{f26.get('id')}/content", token=c19)[0]
st_m0, j_m0 = api("GET", f"{files26(1)}/{f26.get('id')}/content", None, mod)
st_m1, _, body_m1, _ = http("GET", f"{GW}{files26(1)}/{f26.get('id')}/content?reason_code=dispute_review", token=mod)
st_ms = http("GET", f"{GW}{files26(2)}/{f26.get('id')}/content", token=c19)[0]
check("26c. the client downloads v1's PDF (200, the original bytes, attachment, nosniff), logged once as download_delivery; the brief "
      "route -> 404; under the wrong milestone -> 404; a moderator without a reason -> 400 (fields.reason_code), with dispute_review -> 200, logged with it",
      st_cl == 200 and body_cl == dpdf and "attachment" in (hd_cl.get("Content-Disposition") or "") and hd_cl.get("X-Content-Type-Options") == "nosniff"
      and dlog(c19id) == "-" and st_br == 404 and st_ms == 404
      and st_m0 == 400 and "reason_code" in (err(j_m0).get("details") or {}).get("fields", {}) and st_m1 == 200 and body_m1 == dpdf
      and dlog(mid) == "dispute_review",
      (st_cl, dict(hd_cl or {}), dlog(c19id), st_br, st_ms, st_m0, j_m0, st_m1, dlog(mid)))

# 26d. a revision needs a reason; F2 is told without it; v2 (a link only) is accepted and F2 is told
st_r0, j_r0 = api("POST", f"/contracts/{k26}/deliveries/{d1.get('id')}/request-revision", {"reason": " "}, c19)
st_rf = api("POST", f"/contracts/{k26}/deliveries/{d1.get('id')}/request-revision", {"reason": REV_REASON}, f2)[0]
st_r, j_r = api("POST", f"/contracts/{k26}/deliveries/{d1.get('id')}/request-revision", {"reason": REV_REASON}, c19)
n_rev, _ = notif_wait(f2, "job.delivery_revision_requested", lambda d: d.get("contract_id") == k26)
st_v2, j_v2 = api("POST", f"/contracts/{k26}/milestones/1/deliveries", {"note": DLV_NOTE + " v2", "links": ["https://www.figma.com/file/x2"]}, f2)
d2 = ((ms26(f2, 1).get("deliveries")) or [{}])[0]
st_old = api("POST", f"/contracts/{k26}/deliveries/{d1.get('id')}/accept", None, c19)[0]
st_af = api("POST", f"/contracts/{k26}/deliveries/{d2.get('id')}/accept", None, f2)[0]
st_a, _ = api("POST", f"/contracts/{k26}/deliveries/{d2.get('id')}/accept", None, c19)
n_acc, _ = notif_wait(f2, "job.delivery_accepted", lambda d: d.get("contract_id") == k26 and d.get("milestone_seq") == "1")
m1 = ms26(c19, 1)
check("26d. an empty reason -> 400 (fields.reason); F2 requesting -> 403; the client's request -> 200 (revision_requested, 1 of 2 used); "
      "F2 gets job.delivery_revision_requested without the reason; v2 -> 201; accepting the old v1 -> 409; F2 accepting -> 403; the client "
      "accepts v2 -> 200, milestone 1 accepted; F2 gets job.delivery_accepted (delivery_version 2, auto \"\")",
      st_r0 == 400 and "reason" in (err(j_r0).get("details") or {}).get("fields", {}) and st_rf == 403 and st_r == 200
      and n_rev is not None and REV_REASON not in json.dumps(n_rev) and st_v2 == 201 and d2.get("version") == 2
      and st_old == 409 and st_af == 403 and st_a == 200 and m1.get("state") == "accepted" and m1.get("revisions_used") == 1
      and [x["version"] for x in m1.get("deliveries", [])] == [2, 1] and m1["deliveries"][1].get("review", {}).get("reason") == REV_REASON
      and n_acc is not None and n_acc["data"].get("delivery_version") == "2" and n_acc["data"].get("auto") == "",
      (st_r0, j_r0, st_rf, st_r, n_rev, st_v2, j_v2, d2, st_old, st_af, st_a, m1, n_acc))

# 26e. the last milestone accepted completes the contract: both are told, it ends no other way, and the files stay readable
st_m2, j_m2 = api("POST", f"/contracts/{k26}/milestones/2/deliveries", {"note": "Hoàn thiện", "links": ["https://github.com/a/b/commit/1a2b"]}, f2)
d3 = ((ms26(f2, 2).get("deliveries")) or [{}])[0]
st_a2, j_a2 = api("POST", f"/contracts/{k26}/deliveries/{d3.get('id')}/accept", None, c19)
n_dc, _ = notif_wait(c19, "job.contract_completed", lambda d: d.get("contract_id") == k26)
n_df, _ = notif_wait(f2, "job.contract_completed", lambda d: d.get("contract_id") == k26)
st_t, j_t = api("POST", f"/contracts/{k26}/terminate", {"reason_code": "personal", "explanation": TERM_TEXT}, f2)
st_pg = api("POST", f"/contracts/{k26}/progress", {"note": "sau khi xong"}, f2)[0]
mine26 = next((x for x in (cdata(api("GET", "/me/contracts?role=freelancer", None, f2)[1]).get("items") or []) if x["contract"]["id"] == k26), {})
st_after = http("GET", f"{GW}{files26(1)}/{f26.get('id')}/content", token=c19)[0]
check("26e. milestone 2 (a link only) -> 201, accepted -> 200 and the contract is completed; C and F2 get job.contract_completed; "
      "terminating -> 409 CONTRACT_COMPLETED; a progress update -> 409; /me/contracts shows completed; the client still downloads v1's PDF",
      st_m2 == 201 and st_a2 == 200 and cdata(j_a2).get("contract", {}).get("status") == "completed"
      and n_dc is not None and n_df is not None and st_t == 409 and err(j_t).get("code") == "CONTRACT_COMPLETED" and st_pg == 409
      and mine26.get("contract", {}).get("status") == "completed" and st_after == 200,
      (st_m2, j_m2, st_a2, cdata(j_a2).get("contract", {}).get("status"), n_dc, n_df, st_t, j_t, st_pg, mine26.get("contract"), st_after))

# 26f. progress links (O6): up to three https links ride on an update of k24, never in the event; four -> 400
LINKS24 = ["https://github.com/a/b/commit/1a2b", "https://www.figma.com/file/x"]
st_l4, j_l4 = api("POST", f"/contracts/{k24}/progress", {"note": "bốn link", "links": [f"https://a.com/{i}" for i in range(4)]}, f2)
st_l, j_l = api("POST", f"/contracts/{k24}/progress", {"note": f"Có link {RUN}", "links": [" " + LINKS24[0] + " ", LINKS24[1]]}, f2)
ev24 = psql(f"SELECT count(*) || '/' || count(*) FILTER (WHERE payload::text LIKE '%figma%') FROM job.outbox "
            f"WHERE routing_key = 'job.contract_progress' AND payload->>'contract_id' = '{k24}'")
upd = ((cdata(j_l).get("progress") or {}).get("updates") or [{}])[0]
check("26f. a progress update with 4 links -> 400 (fields.links); with 2 -> 200, stored trimmed and shown; the event names no link",
      st_l4 == 400 and "links" in (err(j_l4).get("details") or {}).get("fields", {}) and st_l == 200 and upd.get("links") == LINKS24
      and ev24 == "2/0",
      (st_l4, j_l4, st_l, upd, ev24))

# 26g. a moderator clears one of the badclient's two EICAR strikes (D16b): the posting lock lifts; once only; never the owner
bid = claims(bad)["sub"]
inf = psql(f"SELECT id FROM job.attachments WHERE uploaded_by = '{bid}' AND reject_reason = 'infected' ORDER BY created_at LIMIT 1")
st_b0, j_b0 = api("POST", "/jobs", job_body("Still blocked"), bad)
st_fc = api("POST", f"/moderation/jobs/attachments/{inf}/false-positive", {"reason": "ClamAV nhầm"}, client)[0]
st_fe, j_fe = api("POST", f"/moderation/jobs/attachments/{inf}/false-positive", {"reason": ""}, mod)
st_fp, j_fp = api("POST", f"/moderation/jobs/attachments/{inf}/false-positive", {"reason": f"ClamAV nhầm {RUN}"}, mod)
st_fp2, j_fp2 = api("POST", f"/moderation/jobs/attachments/{inf}/false-positive", {"reason": "lần hai"}, mod)
st_b1, j_b1 = api("POST", "/jobs", job_body("Unblocked"), bad)
bj2 = j_b1.get("data", {}).get("id", "")
check("26g. with two strikes the badclient is 403 POSTING_BLOCKED; a client marking a false positive -> 403; the moderator without a "
      "reason -> 400, with one -> 201, again -> 409 STRIKE_ALREADY_REVIEWED; one strike left: the badclient posts a draft -> 201",
      st_b0 == 403 and err(j_b0).get("code") == "POSTING_BLOCKED" and st_fc == 403 and st_fe == 400 and st_fp == 201
      and st_fp2 == 409 and err(j_fp2).get("code") == "STRIKE_ALREADY_REVIEWED" and st_b1 == 201,
      (inf, st_b0, j_b0, st_fc, st_fe, j_fe, st_fp, j_fp, st_fp2, j_fp2, st_b1, j_b1))

# 26h. the three submissions and the three decisions join k26's chain, anchored, without the note or the reason;
# deliveries and decisions are append-only, a submitted file cannot be deleted
subprocess.run(["docker", "restart", "p3e2e-job-service-1"], capture_output=True)
end, evs, st_p, raw_p = time.time() + 90, [], 0, b""
want26 = {"delivery": 3, "delivery_review": 3}
while time.time() < end:
    st_p, jp, raw_p, _ = http("GET", f"{GW}/contracts/{k26}/proof")
    evs = cdata(jp).get("events", []) if st_p == 200 else []
    if anchored(evs) and all(sum(e["kind"] == k_ for e in evs) == n_ for k_, n_ in want26.items()):
        break
    time.sleep(3)
r = subprocess.run([sys.executable, VERIFY, "--api", GW.rsplit("/api/v1", 1)[0], k26, "--rpc", "http://localhost:8545", "--anchor-address", ANCHOR_ADDR],
                   capture_output=True, text=True)
refused = [psql_err(f"DELETE FROM job.{t_} WHERE contract_id='{k26}'") for t_ in ("deliveries", "delivery_reviews")]
refused.append(psql_err(f"DELETE FROM job.attachments WHERE id='{f26.get('id')}'"))
check("26h. after an anchoring round k26's proof has 3 delivery and 3 delivery_review entries, all ANCHORED, without the note or the "
      "reason; verify_contract_proof.py -> VERIFIED; DELETE on deliveries, delivery_reviews and the submitted file -> refused by the trigger",
      st_p == 200 and anchored(evs) and all(sum(e["kind"] == k_ for e in evs) == n_ for k_, n_ in want26.items())
      and DLV_NOTE not in raw_p.decode() and REV_REASON not in raw_p.decode() and r.returncode == 0 and "VERIFIED" in r.stdout
      and all(code_ != 0 for code_, _ in refused),
      (st_p, [e["kind"] for e in evs][-8:], r.returncode, (r.stdout + r.stderr)[-300:], refused))

# 26i. a completed contract locks its board; F2 still reads the job; the milestones of a sent contract cannot change
st_w, j_w = api("POST", f"/contracts/{k26}/board/cards", {"column_id": (b26.get("columns") or [{}])[0].get("id"), "title": "sau khi xong"}, f2)
st_job = api("GET", f"/jobs/{j26}", None, f2)[0]
frozen = [psql_err(f"UPDATE job.contract_milestones SET review_days = 9 WHERE contract_id='{k26}'"),
          psql_err(f"DELETE FROM job.contract_milestones WHERE contract_id='{k26}'")]
check("26i. on the completed contract F2's board write -> 409 BOARD_LOCKED; F2 still reads the job (200); UPDATE and DELETE on "
      "contract_milestones -> refused by the trigger",
      b26.get("columns") and st_w == 409 and err(j_w).get("code") == "BOARD_LOCKED" and st_job == 200 and all(code_ != 0 for code_, _ in frozen),
      (b26.get("columns"), st_w, j_w, st_job, frozen))

# 26j. another contract: an image goes into a submission once ai-service approved it; the client terminates while it is
# in review; both parties still download it (D5) and nothing more can be decided or delivered
clear_write_limit()
j27 = open_job(c19, "Delivery terminate job")
p27 = api("POST", f"/jobs/{j27}/proposals", proposal, f2)[1].get("data", {}).get("id", "")
k27 = cdata(api("POST", f"/jobs/{j27}/contracts", {"proposal_id": p27}, c19)[1]).get("contract", {}).get("id", "")
api("PUT", f"/contracts/{k27}", TERMS, c19)
api("PUT", f"/contracts/{k27}/party", C_PARTY, c19)
api("POST", f"/contracts/{k27}/send", None, c19)
cv27 = cdata(api("PUT", f"/contracts/{k27}/party", F_PARTY, f2)[1])
sign(f2, k27, cv27)
sign(c19, k27, cv27)
img27, _ = png()
st_id = api("POST", f"/contracts/{k27}/milestones/1/files", {"filename": "screen.png", "size": len(img27), "sha256": hashlib.sha256(img27).hexdigest()}, f2)
up27 = cdata(st_id[1])
http("PUT", up27.get("upload_url", "http://invalid"), raw=img27, headers={"Content-Type": "application/octet-stream"})
_, j_ic = api("POST", f"/contracts/{k27}/milestones/1/files/{(up27.get('attachment') or {}).get('id')}/complete", None, f2)
i27 = cdata(j_ic)
end, mod27 = time.time() + 300, ""
while time.time() < end:
    pend27 = (cdata(api("GET", f"/contracts/{k27}", None, f2)[1]).get("deliveries") or {}).get("pending_files") or []
    mod27 = next((x.get("moderation") for x in pend27 if x["id"] == i27.get("id")), "")
    if mod27 == "approved":
        break
    time.sleep(1)
st_dl, j_dl = api("POST", f"/contracts/{k27}/milestones/1/deliveries", {"note": "Ảnh màn hình", "file_ids": [i27.get("id")]}, f2)
d27 = ((next((m_ for m_ in ((cdata(j_dl).get("deliveries") or {}).get("milestones") or []) if m_["seq"] == 1), {})).get("deliveries") or [{}])[0]
img_path = f"{GW}/contracts/{k27}/milestones/1/files/{i27.get('id')}/content"
st_ci, _, body_ci, hd_ci = http("GET", img_path, token=c19)
st_tm, j_tm = api("POST", f"/contracts/{k27}/terminate", {"reason_code": "quality", "explanation": TERM_TEXT}, c19)
st_ca, _, body_ca, _ = http("GET", img_path, token=c19)
st_fa, _, body_fa, _ = http("GET", img_path, token=f2)
st_acc = api("POST", f"/contracts/{k27}/deliveries/{d27.get('id')}/accept", None, c19)[0]
st_rv = api("POST", f"/contracts/{k27}/deliveries/{d27.get('id')}/request-revision", {"reason": "muộn"}, c19)[0]
st_d2 = api("POST", f"/contracts/{k27}/milestones/2/deliveries", {"note": "sau khi chấm dứt", "links": ["https://a.com"]}, f2)[0]
m27 = next((m_ for m_ in ((cdata(api("GET", f"/contracts/{k27}", None, c19)[1]).get("deliveries") or {}).get("milestones") or []) if m_["seq"] == 1), {})
check("26j. a delivery image is approved by ai-service, then submitted (201) and the client loads the original bytes (image/png); "
      "the client terminates while it is in review -> 200 terminated; afterwards both parties still download it (D5); accept, "
      "revision and delivering milestone 2 -> 409; milestone 1 shows contract_ended",
      i27.get("moderation") in ("pending", "approved") and mod27 == "approved" and st_dl == 201 and st_ci == 200 and body_ci == img27
      and hd_ci.get("Content-Type") == "image/png" and st_tm == 200 and cdata(j_tm).get("contract", {}).get("status") == "terminated"
      and st_ca == 200 and body_ca == img27 and st_fa == 200 and body_fa == img27
      and st_acc == 409 and st_rv == 409 and st_d2 == 409 and m27.get("contract_ended") is True,
      (i27, mod27, st_dl, j_dl, st_ci, dict(hd_ci or {}), st_tm, j_tm, st_ca, st_fa, st_acc, st_rv, st_d2, m27))

# 26k. retention (D13, Phase 6): k26 closed a year ago (backdated); a job-service restart runs a retention round that
# removes the delivered PDF's object; the row, its size and the delivery hash stay, a download is 410 FILE_EXPIRED,
# and the anchored proof still verifies
psql(f"UPDATE job.contracts SET closed_at = closed_at - interval '366 days' WHERE id = '{k26}'")
hash26 = (ms26(c19, 1).get("deliveries") or [{}])[-1].get("manifest_hash")
subprocess.run(["docker", "restart", "p3e2e-job-service-1"], capture_output=True)
end, purged = time.time() + 90, ""
while time.time() < end:
    purged = psql(f"SELECT object_purged_at IS NOT NULL FROM job.attachments WHERE id = '{f26.get('id')}'")
    if purged == "t":
        break
    time.sleep(2)
st_x, j_x = api("GET", f"{files26(1)}/{f26.get('id')}/content", None, c19)
st_xm, j_xm = api("GET", f"{files26(1)}/{f26.get('id')}/content?reason_code=dispute_review", None, mod)
v1 = (ms26(c19, 1).get("deliveries") or [{}])[-1]
fx = next((x for x in v1.get("files", []) if x["id"] == f26.get("id")), {})
r = subprocess.run([sys.executable, VERIFY, "--api", GW.rsplit("/api/v1", 1)[0], k26, "--rpc", "http://localhost:8545", "--anchor-address", ANCHOR_ADDR],
                   capture_output=True, text=True)
check("26k. a year after k26 closed a restart's retention round purges the delivered PDF (object_purged_at set, row kept); the client "
      "and a moderator get 410 FILE_EXPIRED; the view still lists design.pdf with its size, expired, and the same delivery hash; "
      "verify_contract_proof.py -> VERIFIED",
      purged == "t" and st_x == 410 and err(j_x).get("code") == "FILE_EXPIRED" and st_xm == 410
      and fx.get("expired") is True and fx.get("filename") == "design.pdf" and fx.get("size_bytes") == len(dpdf)
      and v1.get("manifest_hash") == hash26 and r.returncode == 0 and "VERIFIED" in r.stdout,
      (purged, st_x, j_x, st_xm, fx, v1.get("manifest_hash"), hash26, r.returncode, (r.stdout + r.stderr)[-300:]))

# 27a-27c. retention holds (ADR-062 G1-G5): k27 (terminated, its delivered image) closed a year ago; a moderator holds
# it, so a restart's real retention round keeps the image; only another moderator releases it, and the next round purges it
subprocess.run(["docker", "exec", "p3e2e-redis-1", "redis-cli", "-n", "0", "EVAL",
                "for _,k in ipairs(redis.call('keys','auth:rl:*')) do redis.call('del',k) end", "0"], capture_output=True)
mod2, mod2_email = new_account("moderator2")
m2id = claims(mod2)["sub"]
psql(f"INSERT INTO account_roles(account_id, role_id) SELECT '{m2id}', id FROM roles WHERE code='MODERATOR' "
     f"ON CONFLICT (account_id, role_id) DO UPDATE SET is_active = TRUE")
mod2, _ = login(mod2_email)
holds27 = f"/moderation/jobs/contracts/{k27}/holds"
HOLD = {"reason_code": "dispute", "reason_text": "Hai bên báo tranh chấp về milestone 1"}


def restart_round(attachment_id, expect_purge):
    """Restart job-service (its boot runs a retention round) and read object_purged_at of attachment_id. A round logs
    only when it purges, so with expect_purge it waits for that line; otherwise it waits for the API and 15 s."""
    since = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    subprocess.run(["docker", "restart", "p3e2e-job-service-1"], capture_output=True)
    end = time.time() + 90
    while time.time() < end:
        if expect_purge:
            logs = subprocess.run(["docker", "logs", "--since", since, "p3e2e-job-service-1"], capture_output=True, text=True)
            if "delivered file(s) purged" in logs.stdout + logs.stderr:
                break
        elif api("GET", f"/contracts/{k27}", None, c19)[0] == 200:
            time.sleep(15)
            break
        time.sleep(2)
    return psql(f"SELECT object_purged_at IS NOT NULL FROM job.attachments WHERE id = '{attachment_id}'")


st_hc = api("POST", holds27, HOLD, c19)[0]
st_h, j_h = api("POST", holds27, HOLD, mod)
hid = cdata(j_h).get("id", "")
view27 = json.dumps(api("GET", f"/contracts/{k27}", None, c19)[1])
psql(f"UPDATE job.contracts SET closed_at = closed_at - interval '366 days' WHERE id = '{k27}'")
kept27 = restart_round(i27.get("id"), False)
st_k, _, body_k, _ = http("GET", img_path, token=c19)
check("27a. a party cannot place a hold (403); a moderator holds k27 (201, source moderator); the parties' contract view "
      "never shows it; a year after k27 closed a restart's real retention round keeps the held image and the client still "
      "downloads it",
      st_hc == 403 and st_h == 201 and cdata(j_h).get("source") == "moderator" and hid and hid not in view27
      and kept27 == "f" and st_k == 200 and body_k == img27,
      (st_hc, st_h, j_h, kept27, st_k))

st_same, j_same = api("POST", f"/moderation/jobs/holds/{hid}/release", {"reason": "tự gỡ"}, mod)
st_party = api("POST", f"/moderation/jobs/holds/{hid}/release", {"reason": "gỡ giúp"}, c19)[0]
st_list, j_list = api("GET", holds27, None, mod2)
check("27b. the moderator who placed the hold cannot release it (403 SAME_MODERATOR), a party cannot (403), another "
      "moderator lists it (one active hold)",
      st_same == 403 and err(j_same).get("code") == "SAME_MODERATOR" and st_party == 403 and st_list == 200
      and [x.get("id") for x in (j_list.get("data") or [])] == [hid] and (j_list.get("data") or [{}])[0].get("released_at") is None,
      (st_same, j_same, st_party, st_list, j_list))

st_rel, j_rel = api("POST", f"/moderation/jobs/holds/{hid}/release", {"reason": "Tranh chấp đã đóng"}, mod2)
st_rel2 = api("POST", f"/moderation/jobs/holds/{hid}/release", {"reason": "lần hai"}, mod)[0]
gone27 = restart_round(i27.get("id"), True)
st_g, j_g = api("GET", f"/contracts/{k27}/milestones/1/files/{i27.get('id')}/content", None, c19)
check("27c. a second moderator releases it (200, released_at set), a second release is 409; the next restart's round purges "
      "the image and the client gets 410 FILE_EXPIRED",
      st_rel == 200 and cdata(j_rel).get("released_at") and st_rel2 == 409 and gone27 == "t"
      and st_g == 410 and err(j_g).get("code") == "FILE_EXPIRED",
      (st_rel, j_rel, st_rel2, gone27, st_g, j_g))

# 27d-27h. two-sided milestone payment record (ADR-062 G6-G10) on k26 (completed: C19 client, F2 freelancer); Prova moves
# no money, it records what the parties say
pay26 = f"/contracts/{k26}/milestones/1/payments"
REF26 = f"FT{RUN}PAY"
today_vn = (datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(hours=7)).strftime("%Y-%m-%d")
tomorrow_vn = (datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(hours=31)).strftime("%Y-%m-%d")
DECL = {"method": "bank_transfer", "reference": REF26, "paid_on": today_vn, "note": "Chuyển khoản Vietcombank"}
pay_of = lambda j: (next((m_ for m_ in ((cdata(j).get("deliveries") or {}).get("milestones") or []) if m_["seq"] == 1), {}))  # noqa: E731
st_pf = api("POST", pay26, DECL, f2)[0]
st_pz, j_pz = api("POST", pay26, {**DECL, "paid_on": tomorrow_vn}, c19)
st_pd, j_pd = api("POST", pay26, DECL, c19)
m_pd = pay_of(j_pd)
decl1 = (m_pd.get("payments") or [{}])[-1].get("id", "")
n_pd, _ = notif_wait(f2, "job.payment_declared", lambda d: d.get("contract_id") == k26)
check("27d. the freelancer cannot declare (403); a paid_on tomorrow is 400 fields.paid_on; the client declares milestone 1 paid "
      "(201, payment declared, rights still with the freelancer); F2 is told job.payment_declared with the milestone only",
      st_pf == 403 and st_pz == 400 and "paid_on" in ((err(j_pz).get("details") or {}).get("fields") or {}) and st_pd == 201
      and m_pd.get("payment") == "declared" and m_pd.get("rights") == "with_freelancer" and decl1
      and n_pd and n_pd["data"].get("milestone_seq") == "1" and REF26 not in json.dumps(n_pd),
      (st_pf, st_pz, j_pz, st_pd, m_pd, n_pd))

st_pc, j_pc = api("POST", f"{pay26}/{decl1}/contest", {"reason": "Chưa thấy tiền về tài khoản"}, f2)
n_pc, _ = notif_wait(c19, "job.payment_contested", lambda d: d.get("contract_id") == k26)
st_pd2, j_pd2 = api("POST", pay26, {**DECL, "reference": REF26 + "2"}, c19)
st_open = api("POST", pay26, DECL, c19)[1]
decl2 = (pay_of(j_pd2).get("payments") or [{}])[-1].get("id", "")
check("27e. F2 contests the declaration with a reason (201, contested) and C19 is told job.payment_contested; C19 declares again "
      "(201); a third declaration while that one waits is 409 DECLARATION_OPEN",
      st_pc == 201 and pay_of(j_pc).get("payment") == "contested" and n_pc and st_pd2 == 201
      and pay_of(j_pd2).get("payment") == "declared" and err(st_open).get("code") == "DECLARATION_OPEN" and decl2 != decl1,
      (st_pc, j_pc, n_pc, st_pd2, st_open))

st_ok, j_ok = api("POST", f"{pay26}/confirm", {"declaration_id": decl2}, f2)
m_ok = pay_of(j_ok)
n_ok, _ = notif_wait(c19, "job.payment_confirmed", lambda d: d.get("contract_id") == k26)
st_ok2, j_ok2 = api("POST", f"{pay26}/confirm", {"declaration_id": decl2}, f2)
st_x26 = api("POST", f"{pay26}/confirm", {"declaration_id": decl2}, f1)[0]
m_c19 = pay_of(api("GET", f"/contracts/{k26}", None, c19)[1])
want_rights = "transferred" if cdata(api("GET", f"/contracts/{k26}", None, c19)[1]).get("contract", {}).get("rights_kind") == "assignment" else "licensed"
check("27f. F2 confirms the second declaration (201): payment confirmed, rights transferred (assignment) or licensed (licence), C19 is told "
      "job.payment_confirmed and reads the same; confirming again is 409 PAYMENT_CLOSED; another freelancer is 404",
      st_ok == 201 and m_ok.get("payment") == "confirmed" and m_ok.get("rights") == want_rights and m_ok.get("payment_confirmed_at")
      and n_ok and st_ok2 == 409 and err(j_ok2).get("code") == "PAYMENT_CLOSED" and st_x26 == 404
      and m_c19.get("rights") == want_rights and len(m_c19.get("payments") or []) == 4,
      (st_ok, m_ok, n_ok, st_ok2, j_ok2, st_x26, m_c19))

out26 = psql(f"SELECT string_agg(payload::text, ' ') FROM job.outbox WHERE routing_key LIKE 'job.payment_%' AND payload->>'contract_id' = '{k26}'")
n_keys = psql(f"SELECT count(*) FROM job.outbox WHERE routing_key LIKE 'job.payment_%' AND payload->>'contract_id' = '{k26}'")
check("27g. the four payment events in the outbox carry ids and the milestone only: no reference, method, amount or reason",
      n_keys == "4" and REF26 not in out26 and "bank_transfer" not in out26 and "Chưa thấy" not in out26 and "amount" not in out26,
      (n_keys, out26[:400]))

subprocess.run(["docker", "restart", "p3e2e-job-service-1"], capture_output=True)
end, evs, st_p, raw_p = time.time() + 90, [], 0, b""
while time.time() < end:
    st_p, jp, raw_p, _ = http("GET", f"{GW}/contracts/{k26}/proof")
    evs = cdata(jp).get("events", []) if st_p == 200 else []
    if anchored(evs) and sum(e["kind"] == "milestone_payment" for e in evs) == 4:
        break
    time.sleep(3)
r = subprocess.run([sys.executable, VERIFY, "--api", GW.rsplit("/api/v1", 1)[0], k26, "--rpc", "http://localhost:8545", "--anchor-address", ANCHOR_ADDR],
                   capture_output=True, text=True)
refused = [psql_err(f"DELETE FROM job.milestone_payments WHERE contract_id='{k26}'"),
           psql_err(f"UPDATE job.milestone_payments SET reference = 'x' WHERE contract_id='{k26}'")]
check("27h. after an anchoring round k26's proof has 4 milestone_payment entries, all ANCHORED, without the reference or the "
      "reason; verify_contract_proof.py -> VERIFIED; DELETE and UPDATE on milestone_payments are refused by the trigger",
      st_p == 200 and anchored(evs) and sum(e["kind"] == "milestone_payment" for e in evs) == 4
      and REF26 not in raw_p.decode() and "Chưa thấy" not in raw_p.decode() and r.returncode == 0 and "VERIFIED" in r.stdout
      and all(code_ != 0 for code_, _ in refused),
      (st_p, [e["kind"] for e in evs][-6:], r.returncode, (r.stdout + r.stderr)[-300:], refused))

# 27i. a receipt the client never declared (ADR-062 G6 rev.): on k27 (terminated, milestone 1 delivered but never accepted)
# F2 must give evidence; with it the payment is confirmed but the rights stay with the freelancer, because the
# milestone was not accepted; a confirmation without declaration_id is 400; the client cannot record a receipt
pay27 = f"/contracts/{k27}/milestones/1/payments"
st_r0, j_r0 = api("POST", f"{pay27}/receipt", {"method": "cash", "reference": "", "paid_on": today_vn}, f2)
st_rc = api("POST", f"{pay27}/receipt", {"method": "cash", "reference": "BN-27", "paid_on": today_vn}, c19)[0]
st_c0, j_c0 = api("POST", f"{pay27}/confirm", {}, f2)
st_r1, j_r1 = api("POST", f"{pay27}/receipt", {"method": "cash", "reference": "BN-27", "paid_on": today_vn, "note": "Nhận tiền mặt"}, f2)
m27p = pay_of(j_r1)
rec27 = (m27p.get("payments") or [{}])[-1]
check("27i. F2 records a receipt the client never declared: without a reference 400 fields.reference, the client cannot (403), "
      "confirm without declaration_id 400; with evidence 201 -> payment confirmed, the record carries method, reference and the "
      "milestone amount, and rights stay with the freelancer because milestone 1 was never accepted",
      st_r0 == 400 and "reference" in ((err(j_r0).get("details") or {}).get("fields") or {}) and st_rc == 403
      and st_c0 == 400 and "declaration_id" in ((err(j_c0).get("details") or {}).get("fields") or {})
      and st_r1 == 201 and m27p.get("payment") == "confirmed" and m27p.get("rights") == "with_freelancer"
      and rec27.get("kind") == "confirmed" and rec27.get("declaration_id") is None and rec27.get("reference") == "BN-27"
      and (rec27.get("amount_vnd") or 0) > 0,
      (st_r0, j_r0, st_rc, st_c0, j_c0, st_r1, m27p))

# 27j-27l. contract-v2 (ADR-062 G11-G13) is built but off: a new contract is still contract-v1, so this switches one draft
# to contract-v2 by SQL (dev DB only). Criteria are required on v2 and refused on v1; a revision names unmet criteria;
# an accepted milestone gets payment_due_at = 00:00 VN of acceptance day + 8. The reminder timing itself is covered by
# the Go tests (no dev clock here): this only checks nothing is sent before the deadline.
clear_write_limit()
j28 = open_job(c19, "Contract v2 job")
p28 = api("POST", f"/jobs/{j28}/proposals", proposal, f2)[1].get("data", {}).get("id", "")
k28 = cdata(api("POST", f"/jobs/{j28}/contracts", {"proposal_id": p28}, c19)[1]).get("contract", {}).get("id", "")
tmpl_new = psql(f"SELECT template FROM job.contracts WHERE id = '{k28}'")
CRIT = ["Đủ 12 màn hình", "Có bản tối", "Có file Figma"]
T28 = {**TERMS, "milestones": [{**TERMS["milestones"][0], "max_revisions": 1, "acceptance_criteria": CRIT}]}
st_v1c, j_v1c = api("PUT", f"/contracts/{k28}", T28, c19)  # still contract-v1: criteria refused
psql(f"UPDATE job.contracts SET template = 'contract-v2' WHERE id = '{k28}' AND status = 'draft'")
st_v2n, j_v2n = api("PUT", f"/contracts/{k28}", {**TERMS, "milestones": [TERMS["milestones"][0]]}, c19)
st_v2, j_v2 = api("PUT", f"/contracts/{k28}", T28, c19)
v28 = cdata(j_v2)
api("PUT", f"/contracts/{k28}/party", C_PARTY, c19)
api("POST", f"/contracts/{k28}/send", None, c19)
cv28 = cdata(api("PUT", f"/contracts/{k28}/party", F_PARTY, f2)[1])
sign(f2, k28, cv28)
sign(c19, k28, cv28)
st28 = psql(f"SELECT status || ' ' || template FROM job.contracts WHERE id = '{k28}'")
check("27j. a new contract is still contract-v1 (G11) and refuses acceptance criteria (400 fields.milestones.0.acceptance_criteria); "
      "switched to contract-v2 by SQL it requires them (400) and stores three; both sign it",
      tmpl_new == "contract-v1" and st_v1c == 400 and "milestones.0.acceptance_criteria" in ((err(j_v1c).get("details") or {}).get("fields") or {})
      and st_v2n == 400 and "milestones.0.acceptance_criteria" in ((err(j_v2n).get("details") or {}).get("fields") or {})
      and st_v2 == 200 and ((v28.get("milestones") or [{}])[0].get("acceptance_criteria")) == CRIT and st28 == "signed contract-v2",
      (tmpl_new, st_v1c, j_v1c, st_v2n, j_v2n, st_v2, v28.get("milestones"), st28))

ms28 = lambda: next((m_ for m_ in ((cdata(api("GET", f"/contracts/{k28}", None, c19)[1]).get("deliveries") or {}).get("milestones") or [])  # noqa: E731
                     if m_["seq"] == 1), {})
dl28 = {"note": DLV_NOTE, "links": ["https://www.figma.com/file/v2"]}
api("POST", f"/contracts/{k28}/milestones/1/deliveries", dl28, f2)
d28 = (ms28().get("deliveries") or [{}])[0]
rev28 = f"/contracts/{k28}/deliveries/{d28.get('id')}/request-revision"
st_k0, j_k0 = api("POST", rev28, {"reason": REV_REASON}, c19)
st_k4, j_k4 = api("POST", rev28, {"reason": REV_REASON, "criteria_refs": [4]}, c19)
st_k, j_k = api("POST", rev28, {"reason": REV_REASON, "criteria_refs": [2]}, c19)
r28 = ((pay_of(j_k).get("deliveries") or [{}])[0]).get("review") or {}
refs_db = psql(f"SELECT criteria_refs FROM job.delivery_reviews WHERE delivery_id = '{d28.get('id')}'")
check("27k. a v2 revision without criteria_refs or with one out of range -> 400 fields.criteria_refs and nothing written; with [2] "
      "-> 200, the review shows criteria_refs [2] and the database holds {2}",
      st_k0 == 400 and "criteria_refs" in ((err(j_k0).get("details") or {}).get("fields") or {})
      and st_k4 == 400 and "criteria_refs" in ((err(j_k4).get("details") or {}).get("fields") or {})
      and st_k == 200 and r28.get("criteria_refs") == [2] and refs_db == "{2}",
      (st_k0, j_k0, st_k4, j_k4, st_k, r28, refs_db))

api("POST", f"/contracts/{k28}/milestones/1/deliveries", dl28, f2)
d28b = (ms28().get("deliveries") or [{}])[0]
st_a28, j_a28 = api("POST", f"/contracts/{k28}/deliveries/{d28b.get('id')}/accept", None, c19)
m28 = pay_of(j_a28)
acc_vn = (datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(hours=7)).date()
want_due = (datetime.datetime.combine(acc_vn + datetime.timedelta(days=8), datetime.time()) - datetime.timedelta(hours=7)).strftime("%Y-%m-%dT%H:%M:%SZ")
rem28 = psql(f"SELECT count(*) FROM job.contract_reminders WHERE contract_id = '{k28}' AND kind LIKE 'payment_%'")
check("27l. accepting v2 milestone 1 completes the contract and shows payment_due_at = 00:00 VN of acceptance day + 8 "
      "(stored UTC), not overdue, rights still with the freelancer (unpaid); no payment reminder yet",
      st_a28 == 200 and cdata(j_a28).get("contract", {}).get("status") == "completed" and m28.get("payment_due_at") == want_due
      and m28.get("payment_overdue") is False and m28.get("rights") == "with_freelancer" and rem28 == "0",
      (st_a28, m28.get("payment_due_at"), want_due, m28.get("payment_overdue"), m28.get("rights"), rem28))

# keep the persistent test DB tidy for the next run
for tok, jid in ((client, lj), (client, nj), (client, job), (bad, bj), (both, own), (client, nda_job), (client, tjob), (client, fjob), (nc, jn3), (nc, jn4), (c19, j19), (c19, j20), (c19, n20), (c19, j21b), (c19, j22), (c19, j21), (c19, j26), (c19, j27), (c19, j28), (bad, bj2)):
    api("POST", f"/jobs/{jid}/close", {"reason": "e2e cleanup"}, tok)

print(f"\n{sum(results)}/{len(results)} passed")
sys.exit(0 if all(results) else 1)
