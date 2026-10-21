"""RabbitMQ consumer: profile.match_card (user-service) -> live BM25 freelancer index.

Mirrors app/similarity/detection/consumer.py (deferred aio_pika import, connect_robust,
ack-after-handling). The exchange is declared exactly like the detection consumer does
so declarations never conflict. Logs carry account_id only -- never profile content.
"""
from __future__ import annotations

import asyncio
import json
import logging

log = logging.getLogger("matching.consumer")

EXCHANGE = "fdasmart.events"
TOPIC = "profile.match_card"
QUEUE = "ai-service.match-cards"


async def handle_message(body: bytes) -> None:
    """Apply one card. Bad JSON / missing account_id is logged and dropped (caller acks)."""
    try:
        card = json.loads(body)
    except json.JSONDecodeError:
        log.error("dropping malformed match_card (%d bytes)", len(body))
        return
    if not isinstance(card, dict) or not card.get("account_id"):
        log.error("dropping match_card without account_id")
        return

    from app.matching.router import apply_match_card  # lazy: router loads the index

    try:
        # CPU-bound rebuild + pickle save stay off the event loop so /match is not blocked.
        # ponytail: full BM25 rebuild + full pickle save per card (O(N) each, O(N^2) for a backfill); batch/debounce saves or move to an incremental index (OpenSearch) when profiles grow
        await asyncio.to_thread(apply_match_card, card)
    except Exception:
        # Ack anyway: requeueing a card that crashes the rebuild would poison the queue.
        # The next card for this account (or make matching-backfill) repairs the index.
        log.exception("failed to apply match_card for account %s", card["account_id"])
        return
    log.info("match_card account=%s active=%s", card["account_id"], bool(card.get("active")))


async def _consume(rabbit_url: str) -> None:
    import aio_pika  # deferred: only the running service needs it

    conn = await aio_pika.connect_robust(rabbit_url)
    async with conn:
        channel = await conn.channel()
        await channel.set_qos(prefetch_count=1)
        exchange = await channel.declare_exchange(
            EXCHANGE, aio_pika.ExchangeType.TOPIC, durable=True
        )
        queue = await channel.declare_queue(QUEUE, durable=True)
        await queue.bind(exchange, TOPIC)
        log.info("profile consumer bound to %s/%s", EXCHANGE, TOPIC)

        async with queue.iterator() as it:
            async for message in it:
                async with message.process():  # ack after handling; handle_message never raises
                    await handle_message(message.body)


async def run_profile_consumer(rabbit_url: str, max_backoff: float = 30.0) -> None:
    """Consume forever. connect_robust reconnects after the first connection; this loop
    covers a failed startup (broker not ready) with a visible log and backoff."""
    delay = 1.0
    while True:
        try:
            await _consume(rabbit_url)
            return
        except asyncio.CancelledError:
            raise
        except Exception:
            log.exception("profile consumer failed - retrying in %.0fs", delay)
            await asyncio.sleep(delay)
            delay = min(delay * 2, max_backoff)
