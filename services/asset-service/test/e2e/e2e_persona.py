"""Live check of PUT /me/role through the gateway (isolated p3e2e stack) and
of the web app's same-origin proxy. Run from this directory (see README.md)."""
import base64, json, re, subprocess, sys, time, urllib.request, urllib.error, uuid

GW = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:28080"
results = []


def check(name, ok, info=""):
    results.append(ok)
    print(("PASS " if ok else "FAIL ") + name + ("" if ok else f"  -> {info}"))


def req(method, path, body=None, token=None, extra=None, base=None):
    h = {"Content-Type": "application/json", "X-Client-Type": "web", **(extra or {})}
    if token:
        h["Authorization"] = "Bearer " + token
    r = urllib.request.Request((base or GW) + path, data=json.dumps(body).encode() if body is not None else None,
                               method=method, headers=h)
    try:
        with urllib.request.urlopen(r) as resp:
            return resp.status, json.loads(resp.read() or b"{}"), resp.headers
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read() or b"{}"), e.headers


def claims(tok):
    p = tok.split(".")[1]
    return json.loads(base64.urlsafe_b64decode(p + "=" * (-len(p) % 4)))


def otp_for(email):
    # MailHog has no host port in the isolated stack: query it from inside the network.
    for _ in range(20):
        out = subprocess.run(["docker", "run", "--rm", "--network", "p3e2e_default", "curlimages/curl", "-s",
                              "http://mailhog:8025/api/v2/search?kind=to&query=" + email],
                             capture_output=True, text=True).stdout
        m = re.search(r"\b(\d{6})\b", json.loads(out or "{}").get("items", [{}])[0].get("Content", {}).get("Body", "")
                      if out and json.loads(out).get("items") else "")
        if m:
            return m.group(1)
        time.sleep(1)
    return None


email = f"seller-{uuid.uuid4().hex[:8]}@example.com"
pw = "Correct-Horse-Battery-9"
st, b, _ = req("POST", "/api/v1/auth/register", {"email": email, "password": pw, "display_name": "Seller Test"})
check("register accepted (202, no email enumeration)", st in (200, 201, 202), (st, b))
code = otp_for(email)
check("OTP email delivered", code is not None)
st, b, _ = req("POST", "/api/v1/auth/verify-email", {"email": email, "otp": code})
check("verify email", st == 200, (st, b))
st, b, h = req("POST", "/api/v1/auth/login", {"email": email, "password": pw})
tok = b.get("data", {}).get("access_token", "")
cookie = (h.get("Set-Cookie") or "").split(";")[0]
check("login -> CLIENT only", st == 200 and claims(tok)["roles"] == ["CLIENT"], (st, tok and claims(tok)))

st, b, _ = req("PUT", "/api/v1/me/role", {"role": "ADMIN"}, tok)
check("self-assign ADMIN rejected 400 ROLE_NOT_SELECTABLE", st == 400 and b["error"]["code"] == "ROLE_NOT_SELECTABLE", (st, b))
st, b, _ = req("PUT", "/api/v1/me/role", {"role": "BOTH"}, None)
check("unauthenticated -> 401", st == 401, st)
st, b, _ = req("PUT", "/api/v1/me/role", {"role": "BOTH"}, tok)
roles = sorted(r["code"] for r in b.get("data", {}).get("roles", []))
check("PUT /me/role BOTH -> roles [BOTH]", st == 200 and roles == ["BOTH"], (st, b))
st, b, _ = req("POST", "/api/v1/auth/refresh", None, None, {"Cookie": cookie})
tok2 = b.get("data", {}).get("access_token", "")
check("refreshed token carries BOTH", st == 200 and claims(tok2)["roles"] == ["BOTH"], (st, tok2 and claims(tok2)))

# Seller can now reach asset creation (no wallet yet -> WALLET_REQUIRED, not FORBIDDEN)
st, b, _ = req("POST", "/api/v1/assets", {"title": "Role test kit", "category": "landing-page", "asset_type": "template_web",
                                           "file_name": "kit.zip", "file_size": 10}, tok2)
check("seller without wallet -> 400 WALLET_REQUIRED", st == 400 and b["error"]["code"] == "WALLET_REQUIRED", (st, b))
st, b, _ = req("POST", "/api/v1/assets", {"title": "Role test kit", "category": "landing-page", "asset_type": "template_web",
                                           "file_name": "kit.zip", "file_size": 10}, tok)
check("old CLIENT token still cannot sell (403)", st == 403, (st, b))

print(f"\n{sum(results)}/{len(results)} passed")
