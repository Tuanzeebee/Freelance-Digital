"""Pretend the bank received a VietQR transfer.

Local dev stack (APP_ENV=development), signed sandbox webhook:
    python scripts/sandbox_pay.py PVS7K2Q9MX 26000
Staging https://provaspace.app (APP_ENV=production, sandbox is 404), signed SePay webhook.
Secrets come from the shell or the repo-root .env (SEPAY_WEBHOOK_SECRET, else SEPAY_TEST_WEBHOOK_SECRET):
    python scripts/sandbox_pay.py PVS7K2Q9MX 26000 --staging
The code is the transfer note shown under the QR (PVS... for a plan, FDA... for an order).
A different amount tests the mismatch path. The same --txn twice tests a bank redelivery.
"""
import argparse
import hashlib
import hmac
import json
import os
import sys
import time
import urllib.error
import urllib.request

p = argparse.ArgumentParser()
p.add_argument("code")
p.add_argument("amount", type=int)
p.add_argument("--staging", action="store_true", help="send a SePay webhook to https://provaspace.app")
p.add_argument("--txn", help="txn id; SePay needs a positive integer")
p.add_argument("--url")
a = p.parse_args()
now = int(time.time())
content = f"CK {a.code} thanh toan"

# Repo-root .env fills anything the shell did not set (comments and blank lines skipped).
env_file = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".env")
if os.path.exists(env_file):
    for line in open(env_file, encoding="utf-8"):
        k, sep, v = line.strip().partition("=")
        if sep and not k.startswith("#"):
            os.environ.setdefault(k.strip(), v.strip().strip('"\''))

if a.staging:
    secret = os.environ.get("SEPAY_WEBHOOK_SECRET") or os.environ.get("SEPAY_TEST_WEBHOOK_SECRET")
    account = os.environ.get("VIETQR_ACCOUNT_NO") or "0000000000"  # same default as docker-compose.yml
    if not secret:
        sys.exit("--staging needs SEPAY_WEBHOOK_SECRET (or SEPAY_TEST_WEBHOOK_SECRET) in the env or .env")
    url = a.url or "https://provaspace.app/api/v1/payments/webhook/sepay"
    body = json.dumps({"id": int(a.txn or now), "accountNumber": account, "transferType": "in",
                       "transferAmount": a.amount, "content": content, "referenceCode": f"STG{a.txn or now}",
                       "transactionDate": time.strftime("%Y-%m-%d %H:%M:%S", time.gmtime(now + 7 * 3600))}).encode()
    ts = str(now)
    headers = {"X-SePay-Timestamp": ts, "X-SePay-Signature": "sha256=" + hmac.new(
        secret.encode(), ts.encode() + b"." + body, hashlib.sha256).hexdigest()}
else:
    url = a.url or "http://127.0.0.1:8080/api/v1/payments/webhook/sandbox"
    body = json.dumps({"txn_id": a.txn or f"DEV-{now}", "amount": a.amount, "content": content,
                       "account_no": "0123456789", "account_name": "NGUYEN VAN A",
                       "received_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(now))}).encode()
    secret = os.environ.get("SANDBOX_WEBHOOK_SECRET", "dev-sandbox-webhook-secret").encode()
    headers = {"X-Sandbox-Signature": hmac.new(secret, body, hashlib.sha256).hexdigest()}

# Cloudflare blocks the default Python-urllib User-Agent (error 1010).
r = urllib.request.Request(url, body, {"Content-Type": "application/json", "User-Agent": "prova-sandbox-pay/1", **headers})
try:
    with urllib.request.urlopen(r) as res:
        print(res.status, res.read().decode())
except urllib.error.HTTPError as e:
    print(e.code, e.read().decode())
