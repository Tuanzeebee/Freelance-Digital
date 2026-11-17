"""RabbitMQ consumer: ai.generate.requested -> ai.generate.completed (ADR-048 §6).

billing-service holds the credits and decides what a result means; ai-service only calls OpenAI.
Every request gets exactly one answer, ok or failed, so billing can commit or refund; a request
with no generation_id is dropped. `handle_request` is unit tested without a broker.
"""
from __future__ import annotations

import asyncio
import json
import logging
import os

from app.assist.generator import GenerateError, generate, make_client
from app.assist.prompts import PROMPTS

log = logging.getLogger("assist.consumer")

EXCHANGE = "fdasmart.events"
TOPIC_REQUEST = "ai.generate.requested"
TOPIC_DONE = "ai.generate.completed"
QUEUE = "ai-service.assist"


def enabled() -> bool:
    """On only with a key and a model: there is no default model, the owner picks it."""
    return bool(os.getenv("OPENAI_API_KEY")) and bool(os.getenv("OPENAI_MODEL"))


def handle_request(event: dict, client, model: str, sleep=None) -> dict | None:
    gid = event.get("generation_id")
    if not gid:
        return None
    action, text = event.get("action"), event.get("input")
    if action not in PROMPTS or not isinstance(text, str) or not text.strip():
        return {"generation_id": gid, "ok": False, "error_code": "provider_error"}
    kw = {} if sleep is None else {"sleep": sleep}
    try:
        out = generate(action, text, event.get("lang") or "", client, model, **kw)
    except GenerateError as exc:
        return {"generation_id": gid, "ok": False, "error_code": exc.code}
    except Exception as exc:  # noqa: BLE001 — billing must always get an answer
        log.warning("generation %s failed: %s", gid, type(exc).__name__)
        return {"generation_id": gid, "ok": False, "error_code": "provider_error"}
    return {"generation_id": gid, "ok": True, "output": out}


async def run_consumer(rabbit_url: str) -> None:
    if not enabled():
        log.info("OPENAI_API_KEY or OPENAI_MODEL not set — assist consumer disabled")
        return
    import aio_pika  # deferred: only the running service needs it

    loop = asyncio.get_running_loop()
    client, model = make_client(), os.environ["OPENAI_MODEL"]
    conn = await aio_pika.connect_robust(rabbit_url)
    channel = await conn.channel()
    await channel.set_qos(prefetch_count=4)
    exchange = await channel.declare_exchange(EXCHANGE, aio_pika.ExchangeType.TOPIC, durable=True)
    queue = await channel.declare_queue(QUEUE, durable=True)
    await queue.bind(exchange, TOPIC_REQUEST)
    log.info("assist consumer bound to %s/%s (model %s)", EXCHANGE, TOPIC_REQUEST, model)

    async with queue.iterator() as it:
        async for message in it:
            async with message.process():
                try:
                    event = json.loads(message.body)
                except json.JSONDecodeError:
                    log.error("dropping malformed generation request")
                    continue
                result = await loop.run_in_executor(None, handle_request, event, client, model)
                if result is None:
                    log.error("dropping generation request without generation_id")
                    continue
                await exchange.publish(
                    aio_pika.Message(
                        json.dumps(result).encode(),
                        content_type="application/json",
                        delivery_mode=aio_pika.DeliveryMode.PERSISTENT,
                    ),
                    routing_key=TOPIC_DONE,
                )
                log.info("generation %s -> %s", result["generation_id"], "ok" if result["ok"] else result["error_code"])
