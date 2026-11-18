"""Wallet sandbox accounts for the LOCAL dev stack (ADR-054).

Sign in on the web once with each email, then:

    make seed-sandbox BUYER=you@gmail.com SELLER=friend@gmail.com

Both accounts get the SANDBOX role, directly in the database and in the escrow and
asset projections (on a shared environment an admin grants it in Prova Admin, which
also publishes account.sandbox_changed). The seller gets one demo listing priced at
0.01 test AVAX, with a small real file to download. Sign out and in again so the session carries the role. Re-runnable,
local only, stdlib only."""
import subprocess
import sys
import uuid

POSTGRES = "freelance-digital-postgres-1"
WORKER = "freelance-digital-asset-worker-1"
PRICE_WEI = 10 ** 16


def psql(sql, **params):
    cmd = ["docker", "exec", "-i", POSTGRES, "psql", "-U", "freelance", "-d", "freelance", "-v", "ON_ERROR_STOP=1", "-tA"]
    for k, v in params.items():
        cmd += ["-v", f"{k}={v}"]
    out = subprocess.run(cmd + ["-f", "-"], input=sql, capture_output=True, text=True)
    if out.returncode != 0:
        sys.exit(f"psql: {out.stderr.strip()}")
    return [line for line in out.stdout.splitlines() if line.strip()]


def account_of(email):
    ids = psql("SELECT p.account_id FROM privy_identities p JOIN accounts a ON a.id = p.account_id "
               "WHERE lower(p.contact_email) = lower(:'email') AND a.deleted_at IS NULL;", email=email)
    if len(ids) != 1:
        sys.exit(f"{email}: cần đúng một tài khoản Privy, đang có {len(ids)}. Đăng nhập web bằng email đó một lần rồi chạy lại.")
    return ids[0]


def grant(account):
    psql("""INSERT INTO account_roles (account_id, role_id) SELECT :'account'::uuid, id FROM roles WHERE code = 'SANDBOX'
            ON CONFLICT (account_id, role_id) DO UPDATE SET is_active = true, expires_at = NULL;
            INSERT INTO escrow.sandbox_accounts (account_id, sandbox, updated_at) VALUES (:'account'::uuid, true, now())
            ON CONFLICT (account_id) DO UPDATE SET sandbox = true, updated_at = now();
            INSERT INTO sandbox_accounts (account_id, sandbox, updated_at) VALUES (:'account'::uuid, true, now())
            ON CONFLICT (account_id) DO UPDATE SET sandbox = true, updated_at = now();""", account=account)


def demo_listing(seller):
    title = "Bộ giao diện demo (testnet)"
    found = psql("SELECT id FROM assets WHERE owner_id = :'seller'::uuid AND title = :'title' AND deleted_at IS NULL;", seller=seller, title=title)
    if found:
        return found[0]
    aid = str(uuid.uuid4())
    psql(f"""INSERT INTO assets (id, owner_id, content_hash, title, status, version, size_bytes, file_count, seller_wallet,
               category, asset_type, tags, license, price_vnd, price_avax_wei, sale_status, listed_at, registered_at, onchain_asset_id)
             VALUES (:'aid'::uuid, :'seller'::uuid, encode(sha256(:'aid'::bytea), 'hex'), :'title', 'REGISTERED', 1, 1000, 3,
               '0x{"ab" * 20}', 'ui-kit', 'template_web', ARRAY['demo'], 'personal', 150000, {PRICE_WEI}, 'LISTED', now(), now(),
               '0x' || encode(sha256(('oc' || :'aid')::bytea), 'hex'));
             INSERT INTO escrow.offers (asset_id, seller_id, asset_version, title, price_vnd, price_avax_wei, listed, occurred_at)
             VALUES (:'aid'::uuid, :'seller'::uuid, 1, :'title', 150000, {PRICE_WEI}, true, now());""", aid=aid, seller=seller, title=title)
    return aid


def seal_file(aid):
    out = subprocess.run(["docker", "exec", WORKER, "/asset-worker", "seal-demo", aid], capture_output=True, text=True)
    if out.returncode != 0:
        print(f"Chưa tạo được file mẫu, người mua sẽ không tải được: {out.stderr.strip()[-200:]}")
        return
    parts = out.stdout.split()
    if len(parts) == 3:  # nothing printed: the listing already has its file
        psql("UPDATE assets SET content_hash = :'hash', size_bytes = :size, file_count = :files WHERE id = :'aid'::uuid;",
             hash=parts[0], size=parts[1], files=parts[2], aid=aid)


if len(sys.argv) != 3 or not all(a.strip() for a in sys.argv[1:]):
    sys.exit("Cách dùng: make seed-sandbox BUYER=<email> SELLER=<email>")
buyer, seller = account_of(sys.argv[1]), account_of(sys.argv[2])
if buyer == seller:
    sys.exit("Người mua và người bán phải là hai tài khoản khác nhau.")
grant(buyer)
grant(seller)
print(f"SANDBOX: {sys.argv[1]}, {sys.argv[2]}")
listing = demo_listing(seller)
seal_file(listing)
print(f"Tài sản demo: {listing}")
print("Đăng xuất rồi đăng nhập lại. Người bán mở Ví của tôi và bấm Dùng ví chính trước khi có người mua.")
