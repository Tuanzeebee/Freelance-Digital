"""Phase 7 E2E: metrics endpoints, FAILED -> DETECTING retry, every consumer
(asset-service, asset-worker, blockchain-service) surviving a RabbitMQ
restart, gateway refusing the dev HMAC secret in production. Run from this directory (see README.md)."""
import json, re, subprocess, time, uuid

exec(open("e2e_p4.py").read().split("owner = str(uuid.uuid4())")[0])
# Shifted host ports (compose.e2e.yml) — the dev stack keeps the defaults.
API = "http://localhost:28082/api/v1/assets"
MQ = "http://localhost:25673/api"


def metrics(url):
    st, b, _ = req("GET", url)
    return st, b.decode()


def metric_value(text, name, **labels):
    total = 0.0
    for line in text.splitlines():
        if not line.startswith(name) or line.startswith("#"):
            continue
        if all(f'{k}="{v}"' in line for k, v in labels.items()):
            total += float(line.rsplit(" ", 1)[1])
    return total


def psql(sql):
    return subprocess.run(["docker", "exec", "p3e2e-postgres-1", "psql", "-U", "freelance", "-tAc", sql],
                          capture_output=True, text=True).stdout.strip()


def publish(key, payload):
    mq("POST", "/exchanges/%2F/asset.events/publish", {"properties": {}, "routing_key": key,
       "payload": json.dumps(payload), "payload_encoding": "string"})


def container(name):
    out = subprocess.run(["docker", "inspect", "-f", "{{.State.Status}} {{.RestartCount}} {{.State.StartedAt}}", name],
                         capture_output=True, text=True).stdout.strip()
    return out


# --- 1. metrics endpoints
st, text = metrics("http://localhost:28082/metrics")
check("asset-service /metrics served in Prometheus text format",
      st == 200 and "# TYPE http_requests_total counter" in text and "asset_detection_verdicts_total" in text, st)
st, wtext = metrics("http://localhost:29090/metrics")
check("asset-worker :9090/metrics served", st == 200 and "asset_queue_handle_seconds" in wtext, st)

owner = str(uuid.uuid4())
aid = passed_asset(owner, SELLER[0], "metrics-" + owner)
_, wtext = metrics("http://localhost:29090/metrics")
check("worker counted asset.process ok + duration",
      metric_value(wtext, "asset_queue_messages_total", routing_key="asset.process", result="ok") >= 1
      and metric_value(wtext, "asset_queue_handle_seconds_count", routing_key="asset.process") >= 1, wtext[:400])
_, text = metrics("http://localhost:28082/metrics")
check("asset-service counted PASS verdict and routed HTTP by template (no IDs in labels)",
      metric_value(text, "asset_detection_verdicts_total", verdict="PASS") >= 1
      and 'route="/api/v1/assets/:id"' in text and aid not in text, "")
check("outbox relay counted published events", metric_value(wtext, "asset_outbox_published_total") >= 1, "")
st, _, _ = req("GET", "http://localhost:28080/metrics")
check("gateway does not expose asset-service metrics publicly", st in (401, 404), st)

# --- 2. FAILED -> DETECTING retry by the sweep
fowner = str(uuid.uuid4())
fid, _ = (lambda d: (d, None))(None)
data = make_zip({"README.md": "# retry " + fowner, "a.go": "package a // " + fowner})
body = {"title": "Retry kit " + fowner[:6], "category": "landing-page", "asset_type": "template_web",
        "file_name": "kit.zip", "file_size": len(data)}
st, b, _ = req("POST", API, body, hdr(fowner, SELLER[0]))
d = json.loads(b)["data"]
fid = d["asset"]["id"]
st, _, h = req("PUT", d["upload"]["parts"][0]["url"], data, {}, raw=True)
req("POST", f"{API}/{fid}/upload-complete", {"parts": [{"n": 1, "etag": h["ETag"].strip('"')}]}, hdr(fowner, SELLER[0]))
wait(fowner, fid, {"DETECTING"})
publish("detection.completed", {"asset_id": fid, "verdict": "ERROR", "error": "ai down"})
a = status_of(fowner, SELLER[0], fid, {"FAILED"})
check("AI ERROR -> FAILED", a["status"] == "FAILED", a)
psql(f"UPDATE assets SET updated_at = now() - interval '1 hour' WHERE id = '{fid}'")
subprocess.run(["docker", "restart", "p3e2e-asset-worker-1"], capture_output=True)  # sweep runs at start
# ai-service may answer the retried request within milliseconds, so read the history, not the status
retried = ""
for _ in range(30):
    retried = psql(f"SELECT count(*) FROM asset_status_history WHERE asset_id='{fid}' AND from_status='FAILED' AND to_status='DETECTING' AND cause='cron'")
    if retried == "1":
        break
    time.sleep(2)
check("sweep retried detection: FAILED -> DETECTING", retried == "1", retried)
hist = psql(f"SELECT count(*) FROM asset_status_history WHERE asset_id='{fid}' AND to_status='DETECTING'")
check("history records the retry (2x DETECTING)", hist == "2", hist)

# --- 3. RabbitMQ restart: every consumer reconnects, registration still works end to end
before = {n: container(n) for n in ["p3e2e-asset-service-1", "p3e2e-asset-worker-1", "p3e2e-blockchain-service-1"]}
subprocess.run(["docker", "restart", "p3e2e-rabbitmq-1"], capture_output=True)
time.sleep(20)  # broker boot + client backoff
after = {n: container(n) for n in before}
check("no service crashed/restarted on broker restart",
      all(after[n].split()[0] == "running" and after[n].split()[2] == before[n].split()[2] for n in before), after)
_, consumers, _ = mq("GET", "/consumers")
queues = {c["queue"]["name"] for c in json.loads(consumers)}
check("all 4 consumers re-subscribed",
      {"asset-service.status", "asset-worker.jobs", "asset-worker.search", "blockchain-service.registrar"} <= queues, queues)

rowner = str(uuid.uuid4())
raid = passed_asset(rowner, SELLER[0], "reconnect-" + rowner)
p, first = params(rowner, SELLER[0], raid, timeout=40)
check("blockchain-service signs attestations after reconnect", p is not None, first)
tx, s = send_register(SELLER[1], p["args"])
submit(rowner, SELLER[0], raid, tx)
a = status_of(rowner, SELLER[0], raid, {"REGISTERED", "PASSED"}, timeout=60)
check("verify after reconnect -> REGISTERED", s == "0x1" and a["status"] == "REGISTERED", a)
_, text = metrics("http://localhost:28082/metrics")
check("registry.confirmed handled ok (metrics)",
      metric_value(text, "asset_queue_messages_total", routing_key="registry.confirmed", result="ok") >= 1, "")

# --- 4. gateway refuses the dev HMAC secret in production
r = subprocess.run(["docker", "run", "--rm", "-e", "APP_ENV=production", "-e", "INTERNAL_HMAC_SECRET=",
                    "p3e2e-api-gateway"], capture_output=True, text=True, timeout=60)
check("gateway exits when INTERNAL_HMAC_SECRET is unset in production",
      r.returncode != 0 and "INTERNAL_HMAC_SECRET must be set" in (r.stdout + r.stderr), (r.returncode, r.stderr[-300:]))

failed = [n for n, ok in results if not ok]
print(f"\n{len(results) - len(failed)}/{len(results)} passed")
