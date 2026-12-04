"""PE-2 Part B E2E: interactive static-site previews (ADR-065, D-23) on the p3e2e stack.

Needs what e2e_preview.py needs (README.md; PREVIEW_ENABLED=true, EVIDENCE_ENABLED=true, the evidence key in the
repo-root .env, COMPOSE_PROFILES=worker,chain,ai, anvil + blockchain-service) plus PREVIEW_SITE_ENABLED=true exported,
preview-gateway and preview-proxy up (profile worker; preview-proxy is compose.e2e.yml's stand-in for Caddy on
localhost:28096). Run from this directory: python e2e_site.py

It recreates asset-service, asset-worker and preview-gateway with the site flag off and on, and runs
scripts/test-preview-gateway-isolation.sh. Sessions are opened on asset-service directly (signed internal headers, as
the gateway would after a sign-in); the api-gateway route is checked to refuse guests.
"""
import re

exec(open("e2e_preview.py").read().split("# ================================================================ A: images")[0])

REPO = os.path.abspath(os.path.join("..", "..", "..", ".."))
GITBASH = r"C:\Program Files\Git\bin\bash.exe"  # on Windows plain "bash" is WSL's, which has no docker
PROXY = "http://localhost:28096"
DOMAIN = "preview.localhost"
MC = "pgsty/mc:RELEASE.2026-09-16T00-00-00Z"

INDEX = (f'<!doctype html><html><head><meta charset="utf-8"><title>Site {RUN}</title>'
         '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Be+Vietnam+Pro&display=swap">'
         '<link rel="stylesheet" href="style.css"></head><body><h1>Bản chạy thử ' + RUN + '</h1><script src="app.js"></script></body></html>')
SITE = [
    ("dist\\index.html", INDEX),
    ("dist\\app.js", "document.body.dataset.ok = '1';\n//# sourceMappingURL=app.js.map\n"),
    ("dist\\app.js.map", '{"version":3,"sources":["../src/main.ts"],"sourcesContent":["const apiKey = \\"src-' + RUN + '\\""]}'),
    ("dist\\style.css", "body{font-family:'Be Vietnam Pro',sans-serif}\n/*# sourceMappingURL=style.css.map */\n"),
    ("dist\\assets\\logo.png", png(64, 64, 3)),
    ("dist\\docs\\index.html", "<!doctype html><p>docs</p>"),
    ("dist\\.env", f"API_KEY=planted-{RUN}"),
    ("dist\\keys\\id_rsa", f"planted-key-{RUN}"),
    ("dist\\server.php", "<?php echo getenv('API_KEY');"),
    ("src\\main.ts", f'const apiKey = "src-{RUN}"'),
    ("README.md", "# Site " + RUN),
]
SHIPPED = {"index.html", "app.js", "style.css", "assets/logo.png", "docs/index.html"}


def site_options(h, aid):
    end = time.time() + 60
    while req("GET", f"{API}/{aid}/preview-options", None, h)[0] != 200 and time.time() < end:
        time.sleep(1)
    st, b, _ = req("GET", f"{API}/{aid}/preview-options", None, h)
    return st, {o["strategy"]: o for o in (body(b).get("data") or {}).get("options", [])}


def create_site(h, aid, root="dist/", consent="site-v1"):
    st, b, _ = req("POST", f"{API}/{aid}/previews", {"strategy": "site", "site_root": root, "consent_version": consent}, h)
    return st, body(b)


def site_session(h, aid, pid, base=API):
    st, b, _ = req("POST", f"{base}/{aid}/previews/{pid}/site-session", None, h)
    d = body(b)
    return st, (d.get("data") or {}).get("url"), d


def label_of(url):
    m = re.fullmatch(r"http://([a-z2-7]{58})\.preview\.localhost:28096/", url or "")
    return m.group(1) if m else None


def gw(label, path="/", dest="iframe", method="GET", host=None):
    h = {"Host": host or f"{label}.{DOMAIN}"}
    if dest:
        h["Sec-Fetch-Dest"] = dest
    return req(method, PROXY + path, None, h)


def wait_gw(label, want, path="/", timeout=10):
    end, st = time.time() + timeout, None
    while time.time() < end:
        st = gw(label, path)[0]
        if st == want:
            return st
        time.sleep(0.5)
    return st


def bucket_keys(pid):
    out = subprocess.run(["docker", "run", "--rm", "--network", "p3e2e_default", "--entrypoint", "sh", MC, "-c",
                          f"mc alias set r http://minio:9000 prova prova-dev-secret >/dev/null && mc ls --recursive r/asset-previews/site/{pid}/"],
                         capture_output=True, text=True).stdout
    return sorted(l.split()[-1] for l in out.splitlines() if l.strip())


def buyer_h(acc):
    return headers(acc, "FREELANCER")


def recreate(site_flag):
    """asset-service, asset-worker and preview-gateway again with PREVIEW_SITE_ENABLED set; waits until both answer."""
    env = {**os.environ, "PREVIEW_SITE_ENABLED": site_flag}
    subprocess.run(["docker", "compose", "-p", "p3e2e", "-f", os.path.join(REPO, "docker-compose.yml"), "-f", "compose.e2e.yml",
                    "up", "-d", "--no-build", "--force-recreate", "asset-service", "asset-worker", "preview-gateway"], env=env, capture_output=True, check=True)
    for c in ("p3e2e-api-gateway-1", "p3e2e-preview-proxy-1"):
        subprocess.run(["docker", "restart", c], capture_output=True)  # proxies cache the old address
    end = time.time() + 120
    while time.time() < end:
        try:
            if req("GET", f"{API}/{sid}/previews", None, sh())[0] == 200 and gw("x" * 58)[0] in (404, 403):
                return
        except Exception:
            pass
        time.sleep(2)


assert os.environ.get("PREVIEW_SITE_ENABLED") == "true", "export PREVIEW_SITE_ENABLED=true (and start the stack with it)"
owner_s = str(uuid.uuid4())


def sh():
    return owner_h(owner_s)


# ================================================================ S1: packaging, consent, the seller's report
sid = listed(owner_s, SELLER[0], SELLER[1], windows_zip_of([(n, c) for n, c in SITE]), "Site " + RUN)
st, opts = site_options(sh(), sid)
check("S1: options offer the two roots holding index.html (names normalised, shallow first)",
      st == 200 and opts.get("site", {}).get("source_paths") == ["dist/", "dist/docs/"], (st, opts.get("site")))
st, b = create_site(sh(), sid, consent="")
check("S1: create without the opt-in -> 400 naming consent_version", st == 400 and "consent_version" in json.dumps(b), (st, b))
st, b = create_site(sh(), sid, root="src/")
check("S1: a directory without index.html -> 422", st == 422, (st, b))
t0 = time.time()
st, b = create_site(sh(), sid)
pid = (b.get("data") or {}).get("id")
check("S1: create with root dist/ and consent site-v1 -> 202 QUEUED", st == 202 and pid, (st, b))
p = wait_status(sh(), sid, pid, {"READY", "FAILED"}, timeout=180)
took = time.time() - t0
check("S1: READY with the dropped files counted by reason", p and p["status"] == "READY" and p.get("site_root") == "dist/"
      and p.get("skipped") == {"hidden": 1, "secret": 1, "source_map": 1, "not_allowed": 1}, p and (p["status"], p.get("error_code"), p.get("skipped")))
man = (p or {}).get("review_graph") or {}
check("S1: the seller's manifest lists exactly the shipped files and why the others were left out",
      {f["path"] for f in man.get("files", [])} == SHIPPED
      and {d["path"]: d["reason"] for d in man.get("dropped", [])} == {".env": "hidden", "keys/id_rsa": "secret", "app.js.map": "source_map", "server.php": "not_allowed"},
      man)
keys = bucket_keys(pid)
check("S1: asset-previews holds only the shipped files under one attempt (crawl, Review Focus 5)",
      len({k.split("/")[0] for k in keys}) == 1 and all("/f/" in k for k in keys) and {k.split("/f/", 1)[-1] for k in keys} == SHIPPED, keys)
app_obj = subprocess.run(["docker", "run", "--rm", "--network", "p3e2e_default", "--entrypoint", "sh", MC, "-c",
                          f"mc alias set r http://minio:9000 prova prova-dev-secret >/dev/null && mc cat r/asset-previews/site/{pid}/{keys[0].split('/')[0]}/f/app.js"],
                         capture_output=True, text=True).stdout
check("S1: the stored app.js lost its sourceMappingURL line", "sourceMappingURL" not in app_obj and "dataset.ok" in app_obj, app_obj)
wlog = subprocess.run(["docker", "logs", "p3e2e-asset-worker-1"], capture_output=True, text=True).stderr
check("S1: asset-worker logs the packaging (counts only), never a file's content",
      f"preview {pid}: site packaged" in wlog and f"planted-{RUN}" not in wlog and f"src-{RUN}" not in wlog)
_, gl = previews({}, sid, GATEWAY)
check("S1: guests do not see an unpublished site", gl == [], gl)
check("S1: a buyer cannot open an unpublished site (404)", site_session(buyer_h(str(uuid.uuid4())), sid, pid)[0] == 404)
check("S1: the owner reviews the unpublished site (201)", site_session(sh(), sid, pid)[0] == 201)

# ================================================================ S2: publish, receipt
check("S2: publish with the reviewed hash -> 200", req("POST", f"{API}/{sid}/previews/{pid}/publish", {"output_hash": p["output_hash"]}, sh())[0] == 200)
_, gl = previews({}, sid, GATEWAY)
check("S2: guests list the published site (strategy site, no pages, no manifest)",
      [(v["strategy"], v["pages"], "review_graph" in v, "graph" in v) for v in gl or []] == [("site", [], False, False)], gl)
r = p1(owner_s, SELLER[0], sid, pid)
rend = claims(r["jws"]).get("render", {}) if r else {}
s_claim = rend.get("site") or {}
check("S2: P1_RENDER anchored: root, file count, bytes, manifest sha256, consent version, viewer overlay, packager",
      r is not None and r["anchor"]["tx_hash"] and s_claim.get("root") == "dist/" and s_claim.get("files") == 5
      and len(s_claim.get("manifest_sha256", "")) == 64 and s_claim.get("consent_version") == "site-v1"
      and rend.get("watermark", {}).get("policy") == "viewer_overlay" and rend.get("renderer", {}).get("name") == "asset-worker/site-packager",
      rend)
code, out = script(sid)
check("S2: scripts/verify_asset.mjs VERIFIED with the site P1 receipt", code == 0 and "VERIFIED" in out, out[-600:])

# ================================================================ S3: sessions and the gateway
check("S3: a guest through api-gateway is refused (401)", site_session({}, sid, pid, GATEWAY)[0] == 401)
check("S3: no identity on asset-service is refused (401)", site_session({}, sid, pid)[0] == 401)
buyer = str(uuid.uuid4())
st, url, b = site_session(buyer_h(buyer), sid, pid)
lab = label_of(url)
check("S3: a signed-in buyer gets a 15-minute URL on its own 58-character label", st == 201 and lab, (st, url, b))
st, html, h = gw(lab)
check("S3: the iframe gets index.html as text/html with the CSP and every fixed header",
      st == 200 and RUN.encode() in html and h.get("Content-Type") == "text/html; charset=utf-8"
      and f"frame-ancestors {os.environ.get('PREVIEW_PARENT_ORIGIN', 'http://localhost:3000')}" in h.get("Content-Security-Policy", "") and "connect-src 'self'" in h.get("Content-Security-Policy", "")
      and h.get("X-Content-Type-Options") == "nosniff" and h.get("Referrer-Policy") == "no-referrer" and h.get("X-Robots-Tag") == "noindex, nofollow"
      and "camera=()" in h.get("Permissions-Policy", "") and not h.get("Set-Cookie") and not h.get("Server"), (st, dict(h)))
st, js, h = gw(lab, "/app.js")
check("S3: app.js served as text/javascript, no source map line", st == 200 and h.get("Content-Type") == "text/javascript; charset=utf-8"
      and b"sourceMappingURL" not in js, (st, js))
check("S3: /docs/ is docs/index.html; /assets/logo.png is image/png", gw(lab, "/docs/")[1] == b"<!doctype html><p>docs</p>"
      and gw(lab, "/assets/logo.png")[2].get("Content-Type") == "image/png")
for path in ("/app.js.map", "/.env", "/keys/id_rsa", "/server.php", "/../src/main.ts", "/%2e%2e/src/main.ts", "/x%2f..%2fapp.js", "//index.html", "/index.html%00.png"):
    st, b2, h2 = gw(lab, path)
    check(f"S3: {path} -> 404 with the fixed headers", st == 404 and h2.get("X-Content-Type-Options") == "nosniff"
          and "frame-ancestors" in h2.get("Content-Security-Policy", ""), st)
check("S3: opened as a page (Sec-Fetch-Dest document) -> 403", gw(lab, dest="document")[0] == 403)
check("S3: a client that does not say what it fetches -> 403", gw(lab, dest=None)[0] == 403)
check("S3: POST -> 405", gw(lab, method="POST")[0] == 405)
flip = lab[:5] + ("a" if lab[5] != "a" else "b") + lab[6:]
check("S3: a tampered label -> 404, a label under another host -> 404", gw(flip)[0] == 404 and gw(lab, host=f"{lab}.preview.localhost.evil")[0] == 404)
rows = psql(f"SELECT outcome, account_id IS NOT NULL, guest_session IS NULL FROM preview_views WHERE preview_id = '{pid}' AND account_id = '{buyer}'")
cols = psql("SELECT string_agg(column_name, ',' ORDER BY column_name) FROM information_schema.columns WHERE table_name = 'preview_views'")
check("S3: the session is logged (account, outcome opened), and preview_views has no IP/agent column",
      rows == "opened|t|t" and not any(c in cols for c in ("ip", "agent", "fingerprint")), (rows, cols))

# ================================================================ S4: daily quota
heavy = str(uuid.uuid4())
psql(f"INSERT INTO preview_views (id, preview_id, account_id, outcome, viewed_at) SELECT gen_random_uuid(), '{pid}', '{heavy}', 'opened', NOW() - interval '1 hour' FROM generate_series(1, 30)")
st, _, b = site_session(buyer_h(heavy), sid, pid)
check("S4: the 31st session within 24 h -> 429 SITE_SESSION_QUOTA, logged refused_quota", st == 429 and (b.get("error") or {}).get("code") == "SITE_SESSION_QUOTA"
      and psql(f"SELECT count(*) FROM preview_views WHERE account_id = '{heavy}' AND outcome = 'refused_quota'") == "1", (st, b))
psql(f"UPDATE preview_views SET viewed_at = NOW() - interval '25 hours' WHERE account_id = '{heavy}'")
check("S4: sessions older than 24 h no longer count", site_session(buyer_h(heavy), sid, pid)[0] == 201)

# ================================================================ S5: unpublish, republish and disable stop labels
st, url, _ = site_session(buyer_h(buyer), sid, pid)
old = label_of(url)
check("S5: a fresh label works", gw(old)[0] == 200)
check("S5: unpublish -> 200", req("POST", f"{API}/{sid}/previews/{pid}/unpublish", None, sh())[0] == 200)
check("S5: the label stops at once (404) and buyers get no new one", wait_gw(old, 404, timeout=2) == 404 and site_session(buyer_h(buyer), sid, pid)[0] == 404)
p = one(sh(), sid, pid)
req("POST", f"{API}/{sid}/previews/{pid}/publish", {"output_hash": p["output_hash"]}, sh())
st, url, _ = site_session(buyer_h(buyer), sid, pid)
new = label_of(url)
check("S5: republished: the old label stays dead, a new label works", gw(old)[0] == 404 and new != old and gw(new)[0] == 200)
st, b, _ = req("POST", f"{MOD}/{sid}/previews/{pid}/disable", {"reason": "abusive script in the site"}, mod_h())
check("S5: moderator disable -> 200, the label stops at once, no session even for the owner", st == 200 and wait_gw(new, 404, timeout=2) == 404
      and site_session(sh(), sid, pid)[0] == 404, (st, b))
end = time.time() + 60
while time.time() < end and bucket_keys(pid):
    time.sleep(3)
check("S5: the sweep deletes every object of the disabled site (files and markers)", bucket_keys(pid) == [], bucket_keys(pid))

# ================================================================ S6: flag off and on
st, b = create_site(sh(), sid)
pid2 = (b.get("data") or {}).get("id")
p2 = wait_status(sh(), sid, pid2, {"READY", "FAILED"}, timeout=180)
req("POST", f"{API}/{sid}/previews/{pid2}/publish", {"output_hash": p2["output_hash"]}, sh())
st, url, _ = site_session(buyer_h(buyer), sid, pid2)
lab2 = label_of(url)
check("S6: a second site published, its label works", st == 201 and gw(lab2)[0] == 200, st)
recreate("false")
check("S6: flag off: guests no longer list the site", previews({}, sid, GATEWAY)[1] == [], previews({}, sid, GATEWAY)[1])
check("S6: flag off: the gateway answers 404 to a label from before", gw(lab2)[0] == 404)
check("S6: flag off: a session -> 404, logged refused_flag", site_session(buyer_h(buyer), sid, pid2)[0] == 404
      and psql(f"SELECT count(*) FROM preview_views WHERE preview_id = '{pid2}' AND outcome = 'refused_flag'") == "1")
_, opts_off = site_options(sh(), sid)
check("S6: flag off: site not offered, create 422", "site" not in opts_off and create_site(sh(), sid)[0] == 422, list(opts_off))
recreate("true")
st, url, _ = site_session(buyer_h(buyer), sid, pid2)
check("S6: flag on again: the published site is back with a new label", st == 201 and gw(label_of(url))[0] == 200, st)

# ================================================================ S7: isolation
iso = subprocess.run([GITBASH if os.path.exists(GITBASH) else "bash", os.path.join(REPO, "scripts", "test-preview-gateway-isolation.sh"), "p3e2e"],
                     capture_output=True, text=True)
print(iso.stdout[-1200:])
check("S7: scripts/test-preview-gateway-isolation.sh ISOLATED", iso.returncode == 0 and "ISOLATED" in iso.stdout, iso.stdout[-400:])
print(f"site packaged and READY in {took:.1f} s")

passed = sum(1 for _, ok in results if ok)
print(f"\n{passed}/{len(results)} passed")
sys.exit(0 if passed == len(results) else 1)
