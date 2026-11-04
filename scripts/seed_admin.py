"""Prova Admin accounts for the LOCAL dev stack (ADR-036), so /?v=admin can be tried at once:

    admin@example.com    ADMIN + SUPER_ADMIN  (every permission, KYC review included)
    admin2@example.com   ADMIN                (a second admin: no KYC tab, dashboard conflicts)

Password: the seed_demo one (Demo-Password-2026). The accounts are registered through the
api-gateway like a user (register -> Mailhog OTP -> login); the staff roles go straight into
account_roles, because nobody can grant a role over the API before the first admin exists
(docs/rbac.md). Re-runnable.

    python scripts/seed_admin.py [gateway_url]     # default http://localhost:8080

Needs postgres, redis, mailhog, user-service and api-gateway up. Refuses any gateway that is
not on this machine: a known password must never reach a shared environment. Stdlib only."""
import subprocess, sys, urllib.parse

import seed_demo
from seed_demo import PASSWORD, account, api

POSTGRES = "freelance-digital-postgres-1"
ACCOUNTS = [
    ("admin", "Prova Admin", ["ADMIN", "SUPER_ADMIN"]),
    ("admin2", "Prova Admin 2", ["ADMIN"]),
]


def grant(email, roles):
    """Activates each role for the account, idempotently. Values are fixed above, never user input."""
    codes = ", ".join(f"'{r}'" for r in roles)
    sql = (
        "INSERT INTO account_roles (account_id, role_id) "
        f"SELECT a.id, r.id FROM accounts a JOIN roles r ON r.code IN ({codes}) "
        f"WHERE a.email = '{email}' AND a.deleted_at IS NULL "
        "ON CONFLICT (account_id, role_id) DO UPDATE SET is_active = true, expires_at = NULL"
    )
    out = subprocess.run(["docker", "exec", POSTGRES, "psql", "-U", "freelance", "-d", "freelance",
                          "-v", "ON_ERROR_STOP=1", "-tAc", sql], capture_output=True, text=True)
    if out.returncode != 0:
        sys.exit(f"grant {roles} to {email}: {out.stderr.strip()}")


def main():
    host = urllib.parse.urlparse(seed_demo.GW).hostname
    if host not in ("localhost", "127.0.0.1"):
        sys.exit(f"seed_admin only runs against a local dev stack, not {host}")
    for label, name, roles in ACCOUNTS:
        email = f"{label}@example.com"
        account(label, name)
        grant(email, roles)
        tok = account(label, name)  # a new login, so the token carries the roles
        st, j = api("GET", "/me", None, tok)
        have = {r["code"] if isinstance(r, dict) else r for r in (j.get("data") or {}).get("roles") or []}
        if st != 200 or not set(roles) <= have:
            sys.exit(f"{email}: expected roles {roles}, /me answered {st} {sorted(have)}")
        print(f"{email}  {PASSWORD}  {' + '.join(roles)}")
    print("Đăng nhập rồi mở /?v=admin.")


if __name__ == "__main__":
    main()
