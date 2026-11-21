"""RabbitMQ consumer: job.match_requested (job-service) -> job.matched (ADR-058).

job-service stores the result per job and drops an answer whose input_hash is no longer the
job's current one, so this consumer only ranks and answers. Ranking is the same cached code
as POST /matching/match. Logs carry job_id only: the payload holds job text.
Mirrors app/matching/consumer.py (deferred aio_pika import, connect_robust, ack-after-handling)
and app/moderation/consumer.py for the publish.
"""
from __future__ import annotations

import asyncio
import json
import logging

log = logging.getLogger("matching.job_consumer")

EXCHANGE = "fdasmart.events"
TOPIC_REQUEST = "job.match_requested"
TOPIC_RESULT = "job.matched"
QUEUE = "ai-service.job-match"


def handle_job_match(event: dict, rank=None) -> dict | None:
    """Rank one request. None when it cannot be answered (no job_id/input_hash): the caller logs
    and acks. A ranking failure is answered with the exception class only, never its message,
    which may quote the job text."""
    if not isinstance(event, dict) or not event.get("job_id") or not event.get("input_hash"):
        return None
    out = {"schema_version": 1, "job_id": event["job_id"], "input_hash": event["input_hash"]}
    try:
        from app.matching.schemas import MatchRequest

        if rank is None:
            from app.matching.router import (
                match as rank,  # lazy: the router loads the index
            )
        req = MatchRequest(
            title=event.get("title") or "",
            description=event.get("description") or "",
            required_skills=event.get("required_skills") or [],
            top_k=event.get("top_k") or 10,
        )
        resp = rank(req)
    except Exception as exc:  # noqa: BLE001 — job-service must always get an answer
        # Class name only: the message (and a traceback) may quote the job text.
        log.error("job match failed for job %s: %s", event["job_id"], type(exc).__name__)
        return {**out, "retrieval_method": None, "matches": [], "error": type(exc).__name__}
    return {**out, "retrieval_method": resp.retrieval_method,
            "matches": [m.model_dump() for m in resp.matches]}


async def _consume(rabbit_url: str) -> None:
    import aio_pika  # deferred: only the running service needs it

    conn = await aio_pika.connect_robust(rabbit_url)
    async with conn:
        channel = await conn.channel()
        await channel.set_qos(prefetch_count=1)
        exchange = await channel.declare_exchange(EXCHANGE, aio_pika.ExchangeType.TOPIC, durable=True)
        queue = await channel.declare_queue(QUEUE, durable=True)
        await queue.bind(exchange, TOPIC_REQUEST)
        log.info("job match consumer bound to %s/%s", EXCHANGE, TOPIC_REQUEST)

        async with queue.iterator() as it:
            async for message in it:
                async with message.process():  # ack after handling; handle_job_match never raises
                    try:
                        event = json.loads(message.body)
                    except json.JSONDecodeError:
                        log.error("dropping malformed job match request (%d bytes)", len(message.body))
                        continue
                    # CPU-bound ranking (and a cold model load) stays off the event loop.
                    result = await asyncio.to_thread(handle_job_match, event)
                    if result is None:
                        log.error("dropping job match request without job_id/input_hash")
                        continue
                    await exchange.publish(
                        aio_pika.Message(
                            json.dumps(result).encode(),
                            content_type="application/json",
                            delivery_mode=aio_pika.DeliveryMode.PERSISTENT,
                        ),
                        routing_key=TOPIC_RESULT,
                    )
                    log.info("job.matched job=%s n=%d error=%s", result["job_id"], len(result["matches"]),
                             result.get("error"))


async def run_job_match_consumer(rabbit_url: str, max_backoff: float = 30.0) -> None:
    """Consume forever; the loop covers a failed startup (broker not ready) with backoff."""
    delay = 1.0
    while True:
        try:
            await _consume(rabbit_url)
            return
        except asyncio.CancelledError:
            raise
        except Exception:
            log.exception("job match consumer failed - retrying in %.0fs", delay)
            await asyncio.sleep(delay)
            delay = min(delay * 2, max_backoff)
