"""PE-2 C2 local check: the production Caddy block for site previews in front of the p3e2e preview-gateway.

Runs caddy:<prod tag> with the real infrastructure/docker/caddy/Caddyfile and preview-site.caddy on the internal
"preview" network, a throwaway self-signed certificate for *.preview.localhost (made at run time with the Go image,
like scripts/check-caddy-log-redaction.sh), publishes 443 on localhost:28443, then opens a real session and fetches
it over TLS as a sandboxed iframe would. Needs what e2e_site.py needs (PREVIEW_SITE_ENABLED=true exported, stack up).

  python c2_caddy_tls_check.py
"""
import shutil
import tempfile

exec(open("e2e_site.py", encoding="utf-8").read().split("# ================================================================ S1")[0])

NAME, PORT = "p3e2e-caddy-tls-check", 28443
CADDY_DIR = os.path.join(REPO, "infrastructure", "docker", "caddy")
IMAGE = re.search(r"caddy:[0-9][^\s]*", open(os.path.join(REPO, "docker-compose.prod.yml"), encoding="utf-8").read()).group(0)

owner = str(uuid.uuid4())
oh = owner_h(owner)
pub = listed(owner, SELLER[0], SELLER[1], windows_zip_of(SITE + [("dist\\c2.txt","c2 " + RUN)]), "C2 TLS " + RUN)
tmp = tempfile.mkdtemp()
try:
    st, b = create_site(oh, pub)
    pid = (b.get("data") or {}).get("id")
    p = wait_status(oh, pub, pid, {"READY", "FAILED"}, timeout=180)
    check("C2: a site preview READY on the stack", p and p["status"] == "READY", p and p.get("status"))
    st, _, _ = req("POST", f"{API}/{pub}/previews/{pid}/publish", {"output_hash": p["output_hash"]}, oh)
    st, url, _ = site_session(buyer_h(str(uuid.uuid4())), pub, pid)
    label = label_of(url)
    check("C2: a buyer session gives a label", st in (200, 201) and label, (st, url))

    subprocess.run(["docker", "run", "--rm", "-v", f"{tmp}:/out", "-w", "/out", "golang:1.26-alpine", "sh", "-c",
                    "go run /usr/local/go/src/crypto/tls/generate_cert.go --host '*.preview.localhost' --ecdsa-curve P256 >/dev/null 2>&1"
                    " && mv cert.pem origin.pem && mv key.pem origin.key && chmod 644 origin.pem origin.key"], check=True)
    open(os.path.join(tmp, "site.caddy"), "w").write("import /etc/caddy/preview-site.caddy\n")
    subprocess.run(["docker", "rm", "-f", NAME], capture_output=True)
    # as in production: Caddy on the default network (an internal network publishes no port) and on "preview"
    subprocess.run(["docker", "run", "-d", "--name", NAME, "--network", "p3e2e_default", "-p", f"{PORT}:443",
                    "-e", "PUBLIC_WEB_HOST=:80", "-e", "MINIO_PUBLIC_ENDPOINT=:81", "-e", "ACME_EMAIL=check@example.invalid",
                    "-e", "PREVIEW_SITE_DOMAIN=preview.localhost",
                    "-v", f"{os.path.join(CADDY_DIR, 'Caddyfile')}:/etc/caddy/Caddyfile:ro",
                    "-v", f"{os.path.join(CADDY_DIR, 'preview-site.caddy')}:/etc/caddy/preview-site.caddy:ro",
                    "-v", f"{tmp}:/etc/caddy/preview-tls:ro", IMAGE], check=True, capture_output=True)
    subprocess.run(["docker", "network", "connect", "p3e2e_preview", NAME], check=True)
    host = f"{label}.preview.localhost"

    def curl(path="/", dest="iframe"):
        args = ["curl", "-sk", "-D", "-", "-o", os.devnull, "-m", "15", "--resolve", f"{host}:{PORT}:127.0.0.1"]
        if dest:
            args += ["-H", f"Sec-Fetch-Dest: {dest}"]
        out = subprocess.run(args + [f"https://{host}:{PORT}{path}"], capture_output=True, text=True).stdout
        lines = out.splitlines()
        code = int(lines[0].split()[1]) if lines and lines[0].startswith("HTTP") else 0
        hdr = {l.split(":", 1)[0].lower(): l.split(":", 1)[1].strip() for l in lines[1:] if ":" in l}
        return code, hdr

    end, code, hdr = time.time() + 30, 0, {}
    while time.time() < end and code != 200:
        code, hdr = curl("/")
        time.sleep(1)
    check("C2: Caddy serves the session over TLS through preview-gateway (200 text/html)",
          code == 200 and hdr.get("content-type", "").startswith("text/html"), (code, hdr.get("content-type")))
    csp = hdr.get("content-security-policy", "")
    check("C2: the gateway's CSP and headers reach the browser unchanged (Caddy adds none)",
          "frame-ancestors" in csp and "connect-src 'self'" in csp and hdr.get("x-content-type-options") == "nosniff"
          and hdr.get("referrer-policy") == "no-referrer" and "strict-transport-security" not in hdr and "x-frame-options" not in hdr,
          {k: hdr.get(k) for k in ("content-security-policy", "x-content-type-options", "referrer-policy", "strict-transport-security", "x-frame-options")})
    code, _ = curl("/app.js")
    check("C2: a script of the site over TLS", code == 200, code)
    code, _ = curl("/", dest=None)
    check("C2: opened as a page (no Sec-Fetch-Dest) is refused through Caddy too (403)", code == 403, code)
    code, _ = curl("/.env")
    check("C2: a dropped file is 404 through Caddy", code == 404, code)
    logs = subprocess.run(["docker", "logs", NAME], capture_output=True, text=True)
    check("C2: the label never reaches Caddy's log", label not in (logs.stdout + logs.stderr), None)
finally:
    subprocess.run(["docker", "rm", "-f", NAME], capture_output=True)
    shutil.rmtree(tmp, ignore_errors=True)

passed = sum(1 for _, ok in results if ok)
print(f"\n{passed}/{len(results)} passed")
sys.exit(0 if passed == len(results) else 1)
