"""Deliveries demo data for ONE existing account on the LOCAL dev stack (ADR-041), so the
"Bàn giao & nghiệm thu" tab has something to try right after a Privy sign-in.

    python scripts/seed_deliveries.py <email>    # the account must have signed in once (Privy)

It creates two signed contracts with two milestones each:
  A. <email> is the CLIENT, demo.anh@example.com the freelancer; milestone 1 is already
     delivered (a PDF + a link), so <email> can accept it or request a revision.
  B. demo.client1@example.com is the client, <email> the FREELANCER; nothing delivered yet,
     so <email> uploads files and delivers.
Every run makes two new contracts. The demo accounts come from `make seed-demo`.

No password and no login: like the api-gateway, it calls job-service directly
(localhost:8088) with X-User-* headers signed by INTERNAL_HMAC_SECRET, which it reads
from the running job-service container's config and never prints. Dev stack only. Stdlib only."""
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

JOB = "http://localhost:8088/api/v1"
PG, JOBC = "freelance-digital-postgres-1", "freelance-digital-job-service-1"
TODAY = datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=7))).date()  # Asia/Ho_Chi_Minh
STAMP = datetime.datetime.now().strftime("%d/%m %H:%M")


def psql(sql):
    return subprocess.run(["docker", "exec", PG, "psql", "-U", "freelance", "-d", "freelance", "-tAc", sql],
                          capture_output=True, text=True, check=True).stdout.strip()


# the image is distroless (no printenv): read the variable from the container's config
SECRET = next((e.split("=", 1)[1] for e in json.loads(subprocess.run(["docker", "inspect", "-f", "{{json .Config.Env}}", JOBC],
              capture_output=True, text=True, check=True).stdout) if e.startswith("INTERNAL_HMAC_SECRET=")), "dev-internal-secret")


def account(email, by_privy=False):
    """-> (account id, comma-joined active role codes), or exit."""
    where = (f"a.id = (SELECT account_id FROM privy_identities WHERE lower(contact_email) = lower('{email}') LIMIT 1)"
             if by_privy else f"lower(a.email) = lower('{email}')")
    row = psql(f"SELECT a.id, coalesce((SELECT string_agg(r.code, ',' ORDER BY r.code) FROM account_roles ar JOIN roles r "
               f"ON r.id = ar.role_id WHERE ar.account_id = a.id AND ar.is_active), '') FROM accounts a WHERE {where}")
    if not row:
        sys.exit(f"no account for {email}" + (": sign in once on the web with Privy first" if by_privy else ": run `make seed-demo` first"))
    return tuple(row.split("|"))


def call(who, method, path, body=None):
    """-> (status, data) as account `who` = (id, roles), signed like the api-gateway."""
    acct, roles = who
    ts = str(int(time.time()))
    sig = base64.urlsafe_b64encode(hmac.new(SECRET.encode(), f"{acct}\n\n{roles}\n\n{ts}".encode(), hashlib.sha256).digest()).rstrip(b"=")
    h = {"X-User-ID": acct, "X-Username": "", "X-User-Roles": roles, "X-User-Wallet": "", "X-Internal-Timestamp": ts,
         "X-Internal-Signature": sig.decode(), "X-Client-Type": "web"}
    data = None
    if body is not None:
        data, h["Content-Type"] = json.dumps(body).encode(), "application/json"
    for _ in range(10):  # 429: job-service allows 30 writes a minute per account
        try:
            with urllib.request.urlopen(urllib.request.Request(JOB + path, data=data, method=method, headers=h)) as r:
                return r.status, (json.loads(r.read() or b"{}").get("data") or {})
        except urllib.error.HTTPError as e:
            if e.code == 429:
                time.sleep(7)
                continue
            return e.code, json.loads(e.read() or b"{}")
    return 429, {}


def must(res, what, ok=(200, 201)):
    st, d = res
    if st not in ok:
        sys.exit(f"{what}: {st} {d}")
    return d


due = lambda days: (TODAY + datetime.timedelta(days=days)).isoformat()  # noqa: E731
JOB_BODY = {"category": "design", "project_type": "one_time", "level": "intermediate", "target_audience": "Khách mua hàng online 18-35 tuổi",
            "description": "Thiết kế lại trang chủ một shop online nhỏ: hero mới, bảng giá và bản mobile. Bàn giao file Figma và ảnh xuất từng màn hình.",
            "figma_url": "", "budget_type": "range", "skills": ["figma", "ui-design"], "deliverables": ["File Figma", "Ảnh PNG từng màn hình"],
            "budget_min_vnd": 5000000, "budget_max_vnd": 8000000, "duration_days": 14, "deadline": due(30)}
TERMS = {"rights_kind": "exclusive_license", "license_term_months": 24, "territory": "Việt Nam", "field": "thương mại điện tử",
         "portfolio": "after_days", "portfolio_days": 30,
         "milestones": [{"title": "Thiết kế", "amount_vnd": 3000000, "due_date": due(10), "review_days": 5, "max_revisions": 2},
                        {"title": "Hoàn thiện", "amount_vnd": 3500000, "due_date": due(20), "review_days": 5, "max_revisions": 1}]}
C_PARTY = {"legal_name": "Công ty TNHH Dữ liệu mẫu", "address": "1 Lê Lợi, Quận 1, TP.HCM"}
F_PARTY = {"legal_name": "Người làm dữ liệu mẫu", "address": "2 Trần Phú, Huế", "background": []}
PROPOSAL = {"price_vnd": 6500000, "days": 12, "cover_letter": "Tôi đã làm nhiều trang chủ cho shop online bằng Figma, "
            "giao được hero, bảng giá và bản mobile trong hai tuần."}


def signed_contract(client, freelancer, title):
    """A public job of `client`, the proposal of `freelancer`, a contract both signed -> contract id."""
    jid = must(call(client, "POST", "/jobs", {**JOB_BODY, "title": title}), "create job")["id"]
    must(call(client, "POST", f"/jobs/{jid}/publish"), "publish job")
    pid = must(call(freelancer, "POST", f"/jobs/{jid}/proposals", PROPOSAL), "proposal")["id"]
    k = must(call(client, "POST", f"/jobs/{jid}/contracts", {"proposal_id": pid}), "hire")["contract"]["id"]
    must(call(client, "PUT", f"/contracts/{k}", TERMS), "terms")
    must(call(client, "PUT", f"/contracts/{k}/party", C_PARTY), "client identity")
    must(call(client, "POST", f"/contracts/{k}/send"), "send")
    cv = must(call(freelancer, "PUT", f"/contracts/{k}/party", F_PARTY), "freelancer identity")
    for who in (freelancer, client):
        must(call(who, "POST", f"/contracts/{k}/sign", {"version": cv["contract"]["version"], "contract_hash": cv["contract_hash"]}), "sign")
    return k


def deliver_pdf(freelancer, k):
    """Milestone 1 of k: upload a small PDF (scanned by ClamAV) and deliver it with a link."""
    pdf = (b"%PDF-1.4\n% seed " + STAMP.encode() + b"\n1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n"
           b"2 0 obj << /Type /Pages /Kids [] /Count 0 >> endobj\ntrailer << /Root 1 0 R >>\n%%EOF\n")
    up = must(call(freelancer, "POST", f"/contracts/{k}/milestones/1/files",
                   {"filename": "thiet-ke-trang-chu.pdf", "size": len(pdf), "sha256": hashlib.sha256(pdf).hexdigest()}), "declare file")
    urllib.request.urlopen(urllib.request.Request(up["upload_url"], data=pdf, method="PUT", headers={"Content-Type": "application/octet-stream"}))
    fid, end = up["attachment"]["id"], time.time() + 180
    while True:  # 503 while ClamAV is still starting
        st, a = call(freelancer, "POST", f"/contracts/{k}/milestones/1/files/{fid}/complete")
        if st != 503 or time.time() > end:
            break
        time.sleep(5)
    if st != 200 or a.get("scan_status") != "clean":
        sys.exit(f"complete file: {st} {a}")
    must(call(freelancer, "POST", f"/contracts/{k}/milestones/1/deliveries",
              {"note": "Bản thiết kế trang chủ: hero, bảng giá và bản mobile.", "links": ["https://www.figma.com/file/demo-prova"],
               "file_ids": [fid]}), "deliver")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    me = account(sys.argv[1], by_privy=True)
    if "BOTH" not in me[1].split(","):
        sys.exit(f"{sys.argv[1]} has roles '{me[1]}': it needs BOTH (client and freelancer); switch the persona on the web first")
    anh, client1 = account("demo.anh@example.com"), account("demo.client1@example.com")
    ka = signed_contract(me, anh, f"[Seed] Bạn là client {STAMP}")
    deliver_pdf(anh, ka)
    kb = signed_contract(client1, me, f"[Seed] Bạn là freelancer {STAMP}")
    print(f"A  contract {ka}  job '[Seed] Bạn là client {STAMP}': you are the client, milestone 1 is waiting for your review")
    print(f"B  contract {kb}  job '[Seed] Bạn là freelancer {STAMP}': you are the freelancer, nothing delivered yet")
    print("Open http://localhost:3000, the contract, then the tab 'Bàn giao & nghiệm thu'.")
