"""Prova Admin roles for the LOCAL dev stack (ADR-036).

The web signs in only through Privy (email code, Google, GitHub) or a wallet, and a Privy login
maps to an account by its DID, never by email (ADR-010 Q1). So to use /?v=admin in the browser:
sign in on the web once, as usual, then grant that account the staff roles:

    python scripts/seed_admin.py --email you@gmail.com     # make seed-admin EMAIL=you@gmail.com

It finds the one live account whose Privy contact email matches and gives it ADMIN + SUPER_ADMIN
(every permission, KYC review included). Sign out and in again: the session carries the roles.

Without --email it creates two password accounts for scripts and API tests only (they CANNOT
sign in on the web, which has no password form):

    admin@example.com    ADMIN + SUPER_ADMIN
    admin2@example.com   ADMIN                (a second admin: no KYC tab, dashboard conflicts)

    python scripts/seed_admin.py [gateway_url]           # default http://localhost:8080

Password: the seed_demo one (Demo-Password-2026). They are registered through the api-gateway
like a user (register -> Mailhog OTP -> login); that mode needs postgres, redis, mailhog,
user-service and api-gateway up and refuses any gateway not on this machine. The --email mode
only needs postgres. Roles go straight into account_roles in both: nobody can grant a role over
the API before the first admin exists (docs/rbac.md). Re-runnable. Stdlib only."""
import subprocess, sys, urllib.parse

EMAIL = None
if "--email" in sys.argv:  # taken out before seed_demo reads sys.argv[1] as the gateway
    i = sys.argv.index("--email")
    if i + 1 >= len(sys.argv) or not sys.argv[i + 1].strip():
        sys.exit("--email needs an address")
    EMAIL = sys.argv[i + 1].strip()
    del sys.argv[i:i + 2]

import seed_demo
from seed_demo import PASSWORD, account, api

POSTGRES = "freelance-digital-postgres-1"
FULL = ["ADMIN", "SUPER_ADMIN"]
ACCOUNTS = [
    ("admin", "Prova Admin", FULL),
    ("admin2", "Prova Admin 2", ["ADMIN"]),
]


def psql(sql, **params):
    """Runs sql in the dev database. Values are psql variables (:'name'), quoted by psql itself."""
    cmd = ["docker", "exec", "-i", POSTGRES, "psql", "-U", "freelance", "-d", "freelance",
           "-v", "ON_ERROR_STOP=1", "-tA"]
    for k, v in params.items():
        cmd += ["-v", f"{k}={v}"]
    out = subprocess.run(cmd + ["-f", "-"], input=sql, capture_output=True, text=True)
    if out.returncode != 0:
        sys.exit(f"psql: {out.stderr.strip()}")
    return [line for line in out.stdout.splitlines() if line.strip()]


def grant(account_id, roles):
    """Activates each role for the account, idempotently. Role codes are the constants above."""
    codes = ", ".join(f"'{r}'" for r in roles)
    psql("INSERT INTO account_roles (account_id, role_id) "
         f"SELECT :'account'::uuid, r.id FROM roles r WHERE r.code IN ({codes}) "
         "ON CONFLICT (account_id, role_id) DO UPDATE SET is_active = true, expires_at = NULL;",
         account=account_id)
    return set(psql("SELECT r.code FROM account_roles ar JOIN roles r ON r.id = ar.role_id "
                    "WHERE ar.account_id = :'account'::uuid AND ar.is_active "
                    "AND (ar.expires_at IS NULL OR ar.expires_at > NOW());", account=account_id))


def grant_privy(email):
    ids = psql("SELECT p.account_id FROM privy_identities p JOIN accounts a ON a.id = p.account_id "
               "WHERE lower(p.contact_email) = lower(:'email') AND a.deleted_at IS NULL;", email=email)
    if not ids:
        sys.exit(f"Không có tài khoản Privy nào với email {email}. Đăng nhập web bằng email đó một lần rồi chạy lại.")
    if len(ids) > 1:
        sys.exit(f"{len(ids)} tài khoản Privy cùng email {email} ({', '.join(ids)}); không biết gán cho tài khoản nào.")
    have = grant(ids[0], FULL)
    if not set(FULL) <= have:
        sys.exit(f"{email}: expected roles {FULL}, account has {sorted(have)}")
    print(f"{email} (account {ids[0]})  {' + '.join(sorted(have))}")
    print("Đăng xuất rồi đăng nhập lại trên web, sau đó mở http://localhost:3000/?v=admin.")


def seed_password_accounts():
    host = urllib.parse.urlparse(seed_demo.GW).hostname
    if host not in ("localhost", "127.0.0.1"):
        sys.exit(f"seed_admin only runs against a local dev stack, not {host}")
    for label, name, roles in ACCOUNTS:
        email = f"{label}@example.com"
        account(label, name)
        ids = psql("SELECT id FROM accounts WHERE email = :'email' AND deleted_at IS NULL;", email=email)
        grant(ids[0], roles)
        tok = account(label, name)  # a new login, so the token carries the roles
        st, j = api("GET", "/me", None, tok)
        have = {r["code"] if isinstance(r, dict) else r for r in (j.get("data") or {}).get("roles") or []}
        if st != 200 or not set(roles) <= have:
            sys.exit(f"{email}: expected roles {roles}, /me answered {st} {sorted(have)}")
        print(f"{email}  {PASSWORD}  {' + '.join(roles)}")
    print("Chỉ dùng cho script/API: web không có ô mật khẩu. Để vào /?v=admin trên web: --email <email Privy của bạn>.")


if __name__ == "__main__":
    grant_privy(EMAIL) if EMAIL else seed_password_accounts()
