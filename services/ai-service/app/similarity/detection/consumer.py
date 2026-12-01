"""RabbitMQ consumer: asset.uploaded → detect → detection.completed.

`handle_asset_uploaded` is a pure function over injected collaborators
(engine, fetch, owner_of) so the full event→payload path is unit tested
without a broker. `run_consumer` is the aio-pika transport around it; the
aio_pika import is deferred so tests run without the package installed.

Contract (ADR-001 bước 8–10): ai-service is a pure function — it never touches
Postgres or the chain; the verdict payload goes back on the queue and
asset-service owns the state machine.
"""
from __future__ import annotations

import asyncio
import json
import logging
import os
from collections import Counter
from dataclasses import asdict

import httpx

from app.similarity.detection import policy
from app.similarity.detection.engine import (
    DetectionEngine,
    ScanResult,
    get_engine,
    project_of,
    public_level,
)
from app.similarity.detection.project_score import aggregate, rank

log = logging.getLogger("similarity.consumer")

EXCHANGE = "asset.events"
TOPIC_UPLOADED = "asset.uploaded"
TOPIC_COMPLETED = "detection.completed"
QUEUE = "ai-service.detection"

# {cid} and {content_hash} placeholders; default is the public Pinata gateway.
DEFAULT_BUNDLE_URL = "https://gateway.pinata.cloud/ipfs/{cid}"


def fetch_bundle(event: dict, url_template: str | None = None, timeout: float = 60.0) -> bytes:
    """Download the uploaded bundle. asset-service v2 sends a short-lived
    presigned ``bundle_url`` (private MinIO staging object) — use it as-is.
    Older events fall back to the cid/content_hash URL template."""
    url = event.get("bundle_url") or ""
    if not url:
        template = url_template or os.getenv("BUNDLE_URL_TEMPLATE", DEFAULT_BUNDLE_URL)
        cid = event.get("cid") or ""
        content_hash = event.get("content_hash") or ""
        if "{cid}" in template and not cid:
            raise ValueError("event has no cid — bundle not pinned to IPFS")
        if "{content_hash}" in template and not content_hash:
            raise ValueError("event has no content_hash")
        url = template.format(cid=cid, content_hash=content_hash)
    resp = httpx.get(url, timeout=timeout, follow_redirects=True)
    resp.raise_for_status()
    return resp.content


def _unknown_owner(_project: str) -> str | None:
    """Owner lookup for matched projects. Dataset corpus docs have no platform
    owner → None → treated as another owner (conservative). Bước 3 wires the
    real mapping when REGISTERED assets get indexed."""
    return None


def _coverage(scan: ScanResult, engine: DetectionEngine) -> dict:
    """What the scan compared, so that no reader can take silence for a clean result."""
    if not scan.files:
        status = "none"
    elif scan.partial or scan.files_limited or scan.skipped:
        status = "partial"
    else:
        status = "full"
    return {
        "status": status,
        "files_total": scan.files_total,
        "files_compared": len(scan.files),
        "files_limited": scan.files_limited,
        "skipped": scan.skipped,
        "languages": dict(sorted(Counter(f.lang for f in scan.files).items())),
        "reference": engine.reference(),
    }


def _level(top, files) -> str:
    """Band of the strongest match; "" when nothing was compared."""
    if top:
        return top.level
    return public_level(max((f.level for f in files), key=rank)) if files else ""


def handle_asset_uploaded(
    event: dict,
    engine: DetectionEngine,
    fetch=fetch_bundle,
    owner_of=_unknown_owner,
) -> dict:
    """Process one asset.uploaded event into a detection.completed payload.
    Never raises: failures become verdict ERROR so asset-service can mark the
    asset FAILED instead of the message poisoning the queue."""
    base = {
        "asset_id": event.get("asset_id"),
        "owner_id": event.get("owner_id"),
        "content_hash": event.get("content_hash"),
        "cid": event.get("cid", ""),  # passthrough for blockchain-service register
    }
    if not base["asset_id"] or not base["owner_id"]:
        return {**base, "verdict": "ERROR", "error": "event missing asset_id/owner_id"}

    try:
        data = fetch(event)
        scan = engine.scan(data)
        matches = aggregate(
            scan.files, scan.query_rare_fps, scan.doc_rare_fps, project_of, engine.level_of
        )
    except Exception as exc:  # every failure must become an event
        log.exception("detection failed for asset %s", base["asset_id"])
        # Only the type: the message of an HTTP error quotes the presigned MinIO URL (internal host,
        # access key id, signature), and asset-service shows this field to the seller.
        return {**base, "verdict": "ERROR", "error": type(exc).__name__}

    top = matches[0] if matches else None
    verdict = policy.decide(
        top.level if top else None,
        same_owner=top is not None and owner_of(top.project) == base["owner_id"],
        files_compared=len(scan.files),
    )

    payload = {
        **base,
        "verdict": verdict,
        "level": _level(top, scan.files),
        "project_matches": [asdict(m) for m in matches[:5]],
        "evidence": [
            {"path": f.path, "score": f.score, "level": f.level, "matched_spans": f.matched_spans}
            for f in scan.files
            if f.is_suspect
        ][:20],
        "summary": {
            "files_scanned": len(scan.files),
            "files_skipped": sum(scan.skipped.values()),
            "suspects": sum(1 for f in scan.files if f.is_suspect),
            "partial": scan.partial,
            "elapsed_ms": scan.elapsed_ms,
            "coverage": _coverage(scan, engine),
        },
        "error": None,
    }
    # §13 hard boundary, same guard module3's own API enforces.
    if "is_violation" in json.dumps(payload):
        return {**base, "verdict": "ERROR", "error": "contract breach: is_violation in payload"}
    return payload


async def run_consumer(rabbit_url: str) -> None:
    """Consume asset.uploaded and publish detection.completed. Engine load
    (index unpickle) and per-message detection run in the default executor so
    the event loop stays free."""
    import aio_pika  # deferred: only the running service needs it

    loop = asyncio.get_running_loop()
    try:
        engine = await loop.run_in_executor(None, get_engine)
    except Exception:
        log.exception("similarity index unavailable — detection consumer disabled")
        return

    conn = await aio_pika.connect_robust(rabbit_url)
    channel = await conn.channel()
    await channel.set_qos(prefetch_count=1)
    exchange = await channel.declare_exchange(
        EXCHANGE, aio_pika.ExchangeType.TOPIC, durable=True
    )
    queue = await channel.declare_queue(QUEUE, durable=True)
    await queue.bind(exchange, TOPIC_UPLOADED)
    log.info("detection consumer bound to %s/%s", EXCHANGE, TOPIC_UPLOADED)

    async with queue.iterator() as it:
        async for message in it:
            async with message.process():  # ack after handling; handler never raises
                try:
                    event = json.loads(message.body)
                except json.JSONDecodeError:
                    log.error("dropping malformed event: %r", message.body[:200])
                    continue
                result = await loop.run_in_executor(
                    None, handle_asset_uploaded, event, engine
                )
                await exchange.publish(
                    aio_pika.Message(
                        json.dumps(result).encode(),
                        content_type="application/json",
                        delivery_mode=aio_pika.DeliveryMode.PERSISTENT,
                    ),
                    routing_key=TOPIC_COMPLETED,
                )
                log.info(
                    "asset %s → %s (level=%s)",
                    result.get("asset_id"), result.get("verdict"), result.get("level"),
                )
