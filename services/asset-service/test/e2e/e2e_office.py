"""PE-2 Part A E2E: watermarked previews of Office documents (ADR-065, D-23) on the p3e2e stack.

Needs what e2e_preview.py needs (README.md; PREVIEW_ENABLED=true, EVIDENCE_ENABLED=true, the evidence key in the
repo-root .env, COMPOSE_PROFILES=worker,chain,ai, anvil + blockchain-service) plus PREVIEW_PDF_ENABLED=true and
PREVIEW_OFFICE_ENABLED=true exported, pdf-renderer and office-renderer up. Run from this directory: python e2e_office.py

Fixtures: real PPTX/ODP/PPT/DOCX/ODT/DOC/XLSX files, converted from flat ODF by plain soffice in the office-renderer
image (a throwaway container, not the service). It stops/starts p3e2e-office-renderer-1, recreates asset-service +
asset-worker with the office flag off and on, and runs scripts/test-office-renderer-isolation.sh.
"""
import shutil
import tempfile

exec(open("e2e_preview.py").read().split("# ================================================================ A: images")[0])

REPO = os.path.abspath(os.path.join("..", "..", "..", ".."))
GITBASH = r"C:\Program Files\Git\bin\bash.exe"  # on Windows plain "bash" is WSL's, which has no docker
NS = ('xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" '
      'xmlns:draw="urn:oasis:names:tc:opendocument:xmlns:drawing:1.0" xmlns:svg="urn:oasis:names:tc:opendocument:xmlns:svg-compatible:1.0" '
      'xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0"')
VI = "Tiếng Việt có dấu: hợp đồng, thanh toán, người bán, bản quyền."


def flat(mime, body):
    return (f'<?xml version="1.0" encoding="UTF-8"?><office:document {NS} office:version="1.3" office:mimetype="{mime}">'
            f"<office:body>{body}</office:body></office:document>")


def fixtures():
    """{ext: bytes} for the seven formats, made by plain soffice in the office-renderer image."""
    d = tempfile.mkdtemp(prefix="e2e-office-")
    slides = "".join(f'<draw:page draw:name="s{i}"><draw:frame svg:x="1cm" svg:y="1cm" svg:width="24cm" svg:height="4cm"><draw:text-box>'
                     f"<text:p>Slide {i + 1} {RUN} — {VI}</text:p></draw:text-box></draw:frame></draw:page>" for i in range(12))
    paras = "".join(f"<text:p>Đoạn {i} {RUN}. {VI} {VI} {VI}</text:p>" for i in range(80))
    rows = "".join("<table:table-row>" + "".join(f'<table:table-cell office:value-type="float" office:value="{r * 8 + c}"><text:p>{r * 8 + c}</text:p></table:table-cell>'
                                                 for c in range(8)) + "</table:table-row>" for r in range(200))
    for name, mime, body in (("deck.fodp", "presentation", f"<office:presentation>{slides}</office:presentation>"),
                             ("text.fodt", "text", f"<office:text>{paras}</office:text>"),
                             ("sheet.fods", "spreadsheet", f'<office:spreadsheet><table:table table:name="S">{rows}</table:table></office:spreadsheet>')):
        with open(os.path.join(d, name), "w", encoding="utf-8", newline="") as f:
            f.write(flat("application/vnd.oasis.opendocument." + mime, body))
    conv = ("export HOME=/tmp; cd /f && for t in pptx odp ppt; do soffice --headless --convert-to $t deck.fodp >/dev/null 2>&1; done && "
            "for t in docx odt doc; do soffice --headless --convert-to $t text.fodt >/dev/null 2>&1; done && "
            "soffice --headless --convert-to xlsx sheet.fods >/dev/null 2>&1; chmod a+r /f/*")
    subprocess.run(["docker", "run", "--rm", "-u", "0", "--network", "none", "-v", f"{d}:/f", "--entrypoint", "sh", "p3e2e-office-renderer",
                    "-c", conv], check=True, capture_output=True)
    out = {}
    for ext, src in (("pptx", "deck"), ("odp", "deck"), ("ppt", "deck"), ("docx", "text"), ("odt", "text"), ("doc", "text"), ("xlsx", "sheet")):
        with open(os.path.join(d, f"{src}.{ext}"), "rb") as f:
            out[ext] = f.read()
    shutil.rmtree(d, ignore_errors=True)
    return out


def office_options(h, aid):
    end = time.time() + 60
    while req("GET", f"{API}/{aid}/preview-options", None, h)[0] != 200 and time.time() < end:
        time.sleep(1)
    st, b, _ = req("GET", f"{API}/{aid}/preview-options", None, h)
    return st, {o["strategy"]: o for o in (body(b).get("data") or {}).get("options", [])}


def create(h, aid, path, strategy="office"):
    st, b, _ = req("POST", f"{API}/{aid}/previews", {"strategy": strategy, **({"source_path": path} if path else {})}, h)
    return st, (body(b).get("data") or {}).get("id")


def recreate(office_flag):
    """asset-service + asset-worker again with PREVIEW_OFFICE_ENABLED set (PDF on); waits until the API answers."""
    env = {**os.environ, "PREVIEW_PDF_ENABLED": "true", "PREVIEW_OFFICE_ENABLED": office_flag}
    subprocess.run(["docker", "compose", "-p", "p3e2e", "-f", os.path.join(REPO, "docker-compose.yml"), "-f", "compose.e2e.yml",
                    "up", "-d", "--no-build", "--force-recreate", "asset-service", "asset-worker"], env=env, capture_output=True, check=True)
    subprocess.run(["docker", "restart", "p3e2e-api-gateway-1"], capture_output=True)  # its proxy caches the old address
    end = time.time() + 120
    while time.time() < end:
        try:
            if req("GET", f"{API}/{oid}/previews", None, oh())[0] == 200 and req("GET", f"{GATEWAY}/{oid}/previews", None, {})[0] == 200:
                return
        except Exception:
            pass
        time.sleep(2)


assert os.environ.get("PREVIEW_OFFICE_ENABLED") == "true" and os.environ.get("PREVIEW_PDF_ENABLED") == "true", \
    "export PREVIEW_PDF_ENABLED=true PREVIEW_OFFICE_ENABLED=true (and start the stack with them)"
DOCS = fixtures()
NAMES = {ext: f"Docs\\file.{ext}" for ext in DOCS}
owner_o = str(uuid.uuid4())


def oh():
    return owner_h(owner_o)


# ================================================================ O1: every format, one listed bundle
oid = listed(owner_o, SELLER[0], SELLER[1], windows_zip_of([(NAMES[e], DOCS[e]) for e in DOCS] + [("README.md", "# Office " + RUN)]), "Office " + RUN)
st, opts = office_options(oh(), oid)
check("O1: options list the seven Office files (names normalised)", st == 200
      and sorted(opts.get("office", {}).get("source_paths", [])) == sorted(f"Docs/file.{e}" for e in DOCS), (st, opts.get("office")))

stop = threading.Event()
rpeak, rs = peak_sampler("p3e2e-office-renderer-1", stop)
t0 = time.time()
st, pid = create(oh(), oid, "Docs\\file.pptx")
check("O1: create office pptx -> 202 QUEUED", st == 202 and pid, st)
p = wait_status(oh(), oid, pid, {"READY", "FAILED"}, timeout=300)
took = time.time() - t0
check("O1: pptx READY with 2 pages (12 slides -> 20 %), all approved by the NSFW model", p and p["status"] == "READY" and len(p["pages"]) == 2
      and all(g["status"] == "approved" for g in p["pages"]), p and (p["status"], p.get("error_code"), p["pages"]))
wlog = subprocess.run(["docker", "logs", "p3e2e-asset-worker-1"], capture_output=True, text=True).stderr
check("O1: asset-worker logs the conversion (type, sizes, LibreOffice build), no content",
      any(f"preview {pid}: office converted type=pptx" in l and "LibreOffice 26.8" in l for l in wlog.splitlines()))
check("O1: publish with the reviewed hash -> 200", req("POST", f"{API}/{oid}/previews/{pid}/publish", {"output_hash": p["output_hash"]}, oh())[0] == 200)
r = p1(owner_o, SELLER[0], oid, pid)
rend = claims(r["jws"]).get("render", {}) if r else {}
mid = rend.get("intermediate") or {}
check("O1: P1_RENDER anchored, renderer office-renderer/libreoffice+pdf-renderer/pdfium-wasm, build names both",
      r is not None and r["anchor"]["tx_hash"] and rend.get("renderer", {}).get("name") == "office-renderer/libreoffice+pdf-renderer/pdfium-wasm"
      and "LibreOffice 26.8" in rend["renderer"].get("build", "") and "go-pdfium" in rend["renderer"].get("build", ""), rend.get("renderer"))
check("O1: P1 source is the PPTX (path, size, sha256), the intermediate PDF is named by size and sha256, 2 outputs",
      rend.get("sources") == [{"path": "Docs/file.pptx", "size": len(DOCS["pptx"]), "sha256": sha(DOCS["pptx"])}]
      and mid.get("format") == "pdf" and len(mid.get("sha256", "")) == 64 and mid.get("size", 0) > 0 and len(rend.get("outputs", [])) == 2,
      (rend.get("sources"), mid))
code, out = script(oid)
check("O1: scripts/verify_asset.mjs VERIFIED with the office P1 receipt", code == 0 and "VERIFIED" in out, out[-600:])
st, gkey = session({}, oid, pid, GATEWAY)
outs = {o["n"]: o for o in rend.get("outputs", [])}
served = []
for n in (1, 2):
    s2, lg, h = page(oid, pid, n, "lg", gkey, GATEWAY)
    served.append(lg)
    check(f"O1: guest page {n} is the watermarked JPEG the receipt names, private no-store", st == 201 and s2 == 200
          and sha(lg) == outs.get(n, {}).get("lg_sha256") and h.get("Cache-Control") == "private, no-store", (st, s2))
check("O1: no served byte string equals a bundle file (Review Focus 5)", all(sha(b) not in {sha(v) for v in DOCS.values()} for b in served))
gl = previews({}, oid, GATEWAY)[1] or []
check("O1: guests list it as an office preview with a watermark flag", [(v["strategy"], v["watermark"], len(v["pages"])) for v in gl] == [("office", True, 2)], gl)

times = {"pptx": took}
for ext in ("odp", "ppt", "docx", "odt", "doc", "xlsx"):
    t0 = time.time()
    st, xp = create(oh(), oid, f"Docs/file.{ext}")
    # one live office preview per asset: the published pptx one must go first
    if st == 409:
        req("DELETE", f"{API}/{oid}/previews/{pid}", None, oh())
        st, xp = create(oh(), oid, f"Docs/file.{ext}")
    q = wait_status(oh(), oid, xp, {"READY", "FAILED"}, timeout=300)
    times[ext] = time.time() - t0
    check(f"O1: {ext} -> READY with pages, all approved", st == 202 and q and q["status"] == "READY" and len(q["pages"]) >= 1
          and all(g["status"] == "approved" for g in q["pages"]), q and (q["status"], q.get("error_code"), len(q["pages"])))
    req("DELETE", f"{API}/{oid}/previews/{xp}", None, oh())
stop.set()
rs.join(5)
print("office: create -> READY seconds " + ", ".join(f"{k} {v:.1f}" for k, v in times.items()) + f"; office-renderer container peak {rpeak[0]:.0f} MiB")

# ================================================================ O2: hostile and broken files
OLE2 = b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1"
ENCRYPTED = OLE2 + bytes(1024) + "EncryptionInfo".encode("utf-16-le") + bytes(512) + "EncryptedPackage".encode("utf-16-le")
try:
    sealed(owner_o, SELLER[0], windows_zip_of([("Docs\\locked.docx", ENCRYPTED), ("README.md", "# Locked " + RUN)]), "Locked " + RUN)
    enc = "sealed"
except AssertionError as e:
    enc = str(e)
bid = sealed(owner_o, SELLER[0], windows_zip_of([("Docs\\fake.pptx", b"<html><body>not a deck</body></html>"),
                                                 ("Docs\\broken.doc", OLE2 + os.urandom(4096)), ("Docs\\one.docx", DOCS["docx"]),
                                                 ("Shots\\a.png", png(600, 400, 1)), ("README.md", "# Broken " + RUN)]), "Broken " + RUN)
office_options(oh(), bid)
for path, want in (("Docs/fake.pptx", "OFFICE_CORRUPT"), ("Docs/broken.doc", "OFFICE_CORRUPT")):
    st, fpid = create(oh(), bid, path)
    fp = wait_status(oh(), bid, fpid, {"FAILED", "READY"}, timeout=180)
    check(f"O2: {path} -> FAILED {want}", st == 202 and fp and fp["status"] == "FAILED" and fp.get("error_code") == want, fp and (fp["status"], fp.get("error_code")))
if enc == "sealed":
    print("O2: an encrypted OOXML file passed ClamAV; checked by the worker instead")
    eid = sealed(owner_o, SELLER[0], windows_zip_of([("Docs\\locked.docx", ENCRYPTED), ("README.md", "# Locked2 " + RUN)]), "Locked2 " + RUN)
    office_options(oh(), eid)
    st, epid = create(oh(), eid, "Docs/locked.docx")
    ep = wait_status(oh(), eid, epid, {"FAILED", "READY"}, timeout=180)
    check("O2: an encrypted OOXML file -> FAILED OFFICE_ENCRYPTED", ep and ep.get("error_code") == "OFFICE_ENCRYPTED", ep and ep.get("error_code"))
else:
    check("O2: a bundle with an encrypted OOXML file is refused at upload by ClamAV, before any preview", "Encrypted" in enc, enc)

# renderer down: office retried then RENDERER_OFF, image previews unaffected
subprocess.run(["docker", "stop", "p3e2e-office-renderer-1"], capture_output=True)
st, dpid = create(oh(), bid, "Docs/one.docx")
st, ipid = create(oh(), bid, None, "images")
ip = wait_status(oh(), bid, ipid, {"SELECTING", "FAILED"}, timeout=120)
check("O2: office-renderer down: an image preview still scans to SELECTING", ip and ip["status"] == "SELECTING", ip and ip["status"])
dp = wait_status(oh(), bid, dpid, {"FAILED", "READY"}, timeout=360)
check("O2: office-renderer down: the office preview is retried, then FAILED RENDERER_OFF", dp and dp["status"] == "FAILED"
      and dp.get("error_code") == "RENDERER_OFF" and int(psql(f"select attempt from asset_previews where id='{dpid}'") or 0) >= 3,
      dp and (dp["status"], dp.get("error_code")))
subprocess.run(["docker", "start", "p3e2e-office-renderer-1"], capture_output=True)
end = time.time() + 120
while time.time() < end and "ready in" not in subprocess.run(["docker", "logs", "--since", "2m", "p3e2e-office-renderer-1"], capture_output=True, text=True).stderr:
    time.sleep(2)

iso = subprocess.run([GITBASH if os.path.exists(GITBASH) else "bash", os.path.join(REPO, "scripts", "test-office-renderer-isolation.sh"), "p3e2e"],
                     capture_output=True, text=True)
print(iso.stdout)
check("O2: scripts/test-office-renderer-isolation.sh ISOLATED", iso.returncode == 0 and "ISOLATED" in iso.stdout, iso.stdout[-400:])

# ================================================================ O3: flag off and on (published one from O1 again)
st, pid = create(oh(), oid, "Docs/file.pptx")
p = wait_status(oh(), oid, pid, {"READY", "FAILED"}, timeout=300)
req("POST", f"{API}/{oid}/previews/{pid}/publish", {"output_hash": p["output_hash"]}, oh())
st, okey = session({}, oid, pid, GATEWAY)
check("O3: republished office preview has a guest key", st == 201 and page(oid, pid, 1, "thumb", okey, GATEWAY)[0] == 200, st)
recreate("false")
check("O3: flag off: guests no longer list the office preview", previews({}, oid, GATEWAY)[1] == [], previews({}, oid, GATEWAY)[1])
check("O3: flag off: a key from before is 403, a new session 404", page(oid, pid, 1, "thumb", okey, GATEWAY)[0] == 403
      and session({}, oid, pid, GATEWAY)[0] == 404)
_, opts_off = office_options(oh(), bid)
check("O3: flag off: office not offered, create 422", "office" not in opts_off and create(oh(), bid, "Docs/one.docx")[0] == 422, list(opts_off))
check("O3: flag off: pdf and images still offered", {"images", "pdf"} <= set(opts_off), list(opts_off))
recreate("true")
st, k3 = session({}, oid, pid, GATEWAY)
check("O3: flag on again: the published office preview is back with a new key", st == 201 and page(oid, pid, 1, "thumb", k3, GATEWAY)[0] == 200, st)

passed = sum(1 for _, ok in results if ok)
print(f"\n{passed}/{len(results)} passed")
sys.exit(0 if passed == len(results) else 1)
