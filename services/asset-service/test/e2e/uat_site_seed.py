"""Seeds two listed assets with a static site for uat_web_site.cjs (PE-2 Part B), owned by a real account.

  python uat_site_seed.py <seller account id>   -> prints {"published": {...}, "fresh": {...}} as JSON

The first asset gets a packaged, published site preview; the second only offers the site option (for the seller's
opt-in dialog). Same stack and flags as e2e_site.py.
"""
import sys

exec(open("e2e_site.py", encoding="utf-8").read().split("# ================================================================ S1")[0])

UAT_INDEX = ('<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
             f'<title>Bản chạy thử {RUN}</title>'
             '<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>'
             '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Be+Vietnam+Pro:wght@800&display=swap">'
             '<link rel="stylesheet" href="style.css"></head><body>'
             f'<main><h1 id="hero">Mẫu landing page {RUN}</h1><p>Đặt lịch, thanh toán, quản lý khách hàng.</p>'
             '<form id="lead" action="https://example.com/collect" method="post"><input name="email" value="a@b.c"><button>Gửi</button></form>'
             '<a id="out" href="https://example.com/" target="_top">Liên kết ra ngoài</a><canvas id="c" width="200" height="60"></canvas></main>'
             '<script src="app.js"></script></body></html>')
UAT_SITE = [
    ("dist\\index.html", UAT_INDEX),
    ("dist\\style.css", "body{margin:0;font-family:system-ui;background:#f5f7fb;color:#0a2540}main{padding:48px 32px}"
                        "h1{font-family:'Be Vietnam Pro',sans-serif;font-weight:800;font-size:40px;margin:0 0 12px}\n/*# sourceMappingURL=style.css.map */\n"),
    ("dist\\app.js", "const c=document.getElementById('c').getContext('2d');c.fillStyle='#0052ff';c.fillRect(0,0,200,60);"
                     "document.body.dataset.ready='1';\n//# sourceMappingURL=app.js.map\n"),
    ("dist\\app.js.map", '{"version":3,"sources":["../src/main.ts"]}'),
    ("dist\\.env", f"API_KEY=planted-{RUN}"),
    ("src\\main.ts", f'export const key = "src-{RUN}"'),
    ("README.md", "# UAT site " + RUN),
]

seller = sys.argv[1]
pub = listed(seller, SELLER[0], SELLER[1], windows_zip_of(UAT_SITE), "Landing page mẫu " + RUN)
st, b = create_site(owner_h(seller), pub)
pid = (b.get("data") or {}).get("id")
p = wait_status(owner_h(seller), pub, pid, {"READY", "FAILED"}, timeout=180)
assert p and p["status"] == "READY", p
st, _, _ = req("POST", f"{API}/{pub}/previews/{pid}/publish", {"output_hash": p["output_hash"]}, owner_h(seller))
assert st == 200, st
fresh = listed(seller, SELLER[0], SELLER[1], windows_zip_of(UAT_SITE + [("dist/about.txt","fresh " + uuid.uuid4().hex)]), "Landing page chưa đóng gói " + RUN)
print(json.dumps({"published": {"asset": pub, "preview": pid}, "fresh": {"asset": fresh}, "run": RUN}))
