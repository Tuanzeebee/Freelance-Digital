"""RabbitMQ consumer: image.moderate -> image.moderated.<kind> (ADR-035 D10).

Same contract as the detection consumer: ai-service is a pure function. It
never touches Postgres or object storage beyond the presigned GET it is given;
the owning service (asset-service or job-service) holds the image state and
decides what a verdict means. `handle_image_moderate` is unit tested without a
broker; `run_consumer` is the aio-pika transport around it.
"""
from __future__ import annotations

import asyncio
import json
import logging
import os

import httpx

log = logging.getLogger("moderation.consumer")

EXCHANGE = "fdasmart.events"
TOPIC_REQUEST = "image.moderate"
QUEUE = "ai-service.moderation"
KINDS = ("asset", "job", "preview")  # preview: PE-1 Part C pages (asset-worker)
MAX_IMAGE_BYTES = 5 << 20
DEFAULT_THRESHOLD = 0.8


def threshold_from_env() -> float:
    return float(os.getenv("NSFW_THRESHOLD", DEFAULT_THRESHOLD))


def fetch_image(url: str, timeout: float = 30.0) -> bytes:
    """Download the presigned thumbnail, refusing anything over MAX_IMAGE_BYTES."""
    with httpx.stream("GET", url, timeout=timeout) as resp:
        resp.raise_for_status()
        buf = bytearray()
        for chunk in resp.iter_bytes():
            buf += chunk
            if len(buf) > MAX_IMAGE_BYTES:
                raise ValueError("image over 5MB")
    return bytes(buf)


def routing_key(result: dict) -> str:
    return f"image.moderated.{result['kind']}"


def handle_image_moderate(event: dict, classifier, fetch=fetch_image, threshold: float = DEFAULT_THRESHOLD):
    """One request -> one verdict payload, or None for a request no service can
    use (no ref_id, unknown kind, no URL): it is acked and dropped. Never raises:
    any fetch or model failure is verdict "error", which leaves the image
    pending for the owner's sweeper to request again (fail-closed)."""
    kind, ref_id, url = event.get("kind"), event.get("ref_id"), event.get("image_url")
    if kind not in KINDS or not ref_id or not url:
        return None
    base = {
        "ref_id": ref_id,
        "parent_id": event.get("parent_id"),
        "kind": kind,
        "model": classifier.model_id,
    }
    try:
        score = classifier.score(fetch(url))
    except Exception as exc:  # noqa: BLE001 — every failure must become a verdict (fail-closed)
        log.warning("moderation failed for %s %s: %s", kind, ref_id, type(exc).__name__)
        return {**base, "verdict": "error", "score": None}
    return {**base, "verdict": "nsfw" if score >= threshold else "safe", "score": round(score, 4)}


async def run_consumer(rabbit_url: str) -> None:
    """Consume image.moderate and publish image.moderated.<kind>. A model that
    fails to load disables the consumer: requests stay queued and images stay
    pending, never approved by default."""
    import aio_pika  # deferred: only the running service needs it

    from app.moderation.classifier import get_classifier

    loop = asyncio.get_running_loop()
    classifier = get_classifier()
    try:
        await loop.run_in_executor(None, classifier.load)
    except Exception:
        log.exception("NSFW model unavailable — moderation consumer disabled")
        return
    threshold = threshold_from_env()

    conn = await aio_pika.connect_robust(rabbit_url)
    channel = await conn.channel()
    await channel.set_qos(prefetch_count=1)
    exchange = await channel.declare_exchange(EXCHANGE, aio_pika.ExchangeType.TOPIC, durable=True)
    queue = await channel.declare_queue(QUEUE, durable=True)
    await queue.bind(exchange, TOPIC_REQUEST)
    log.info("moderation consumer bound to %s/%s (threshold %.2f)", EXCHANGE, TOPIC_REQUEST, threshold)

    async with queue.iterator() as it:
        async for message in it:
            async with message.process():  # ack after handling; handler never raises
                try:
                    event = json.loads(message.body)
                except json.JSONDecodeError:
                    log.error("dropping malformed moderation request")
                    continue
                result = await loop.run_in_executor(
                    None, handle_image_moderate, event, classifier, fetch_image, threshold
                )
                if result is None:
                    log.error("dropping unusable moderation request (kind=%r)", event.get("kind"))
                    continue
                await exchange.publish(
                    aio_pika.Message(
                        json.dumps(result).encode(),
                        content_type="application/json",
                        delivery_mode=aio_pika.DeliveryMode.PERSISTENT,
                    ),
                    routing_key=routing_key(result),
                )
                log.info("%s %s -> %s (%s)", result["kind"], result["ref_id"], result["verdict"], result["score"])
