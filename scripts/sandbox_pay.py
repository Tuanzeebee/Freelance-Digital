"""Pretend the bank received a VietQR transfer, on the local dev stack only.

Signs a sandbox bank webhook the way escrow-service expects (APP_ENV=development):
    python scripts/sandbox_pay.py PVS7K2Q9MX 26000
The code is the transfer note shown under the QR (PVS... for a plan, FDA... for an order).
A different amount tests the mismatch path. The same --txn twice tests a bank redelivery.
"""
import argparse
import hashlib
import hmac
import json
import os
import time
import urllib.error
import urllib.request

p = argparse.ArgumentParser()
p.add_argument("code")
p.add_argument("amount", type=int)
p.add_argument("--txn", default=f"DEV-{int(time.time())}")
p.add_argument("--url", default="http://127.0.0.1:8080/api/v1/payments/webhook/sandbox")
a = p.parse_args()

body = json.dumps({"txn_id": a.txn, "amount": a.amount, "content": f"CK {a.code} thanh toan",
                   "account_no": "0123456789", "account_name": "NGUYEN VAN A",
                   "received_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())}).encode()
secret = os.environ.get("SANDBOX_WEBHOOK_SECRET", "dev-sandbox-webhook-secret").encode()
r = urllib.request.Request(a.url, body, {"Content-Type": "application/json",
                                         "X-Sandbox-Signature": hmac.new(secret, body, hashlib.sha256).hexdigest()})
try:
    with urllib.request.urlopen(r) as res:
        print(res.status, res.read().decode())
except urllib.error.HTTPError as e:
    print(e.code, e.read().decode())
