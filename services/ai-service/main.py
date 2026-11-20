import asyncio
import logging
import os
import threading
from contextlib import asynccontextmanager, suppress

from fastapi import FastAPI

from app.jobimport.router import router as job_import_router
from app.matching.router import router as matching_router
from app.pricing.router import router as pricing_router
from app.similarity.router import router as similarity_router


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Detection consumer (asset.uploaded → detection.completed) and image
    # moderation (image.moderate → image.moderated.<kind>, ADR-035) start only
    # when a broker is configured; the HTTP API works without them.
    task: asyncio.Task | None = None
    profile_task: asyncio.Task | None = None
    moderation_task: asyncio.Task | None = None
    assist_task: asyncio.Task | None = None
    job_match_task: asyncio.Task | None = None
    rabbit_url = os.getenv("RABBITMQ_URL")
    if rabbit_url:
        from app.assist.consumer import run_consumer as run_assist_consumer
        from app.matching.consumer import run_profile_consumer
        from app.matching.job_consumer import run_job_match_consumer
        from app.moderation.consumer import run_consumer as run_moderation_consumer
        from app.similarity.detection.consumer import run_consumer

        task = asyncio.create_task(run_consumer(rabbit_url))
        profile_task = asyncio.create_task(run_profile_consumer(rabbit_url))
        # Persisted job matching (ADR-058): job.match_requested -> job.matched.
        job_match_task = asyncio.create_task(run_job_match_consumer(rabbit_url))
        moderation_task = asyncio.create_task(run_moderation_consumer(rabbit_url))
        # Paid AI writing help (ai.generate.requested, ADR-048): off without OPENAI_API_KEY/OPENAI_MODEL.
        assist_task = asyncio.create_task(run_assist_consumer(rabbit_url))
    else:
        logging.getLogger("similarity.consumer").info(
            "RABBITMQ_URL not set — detection consumer disabled"
        )
    if os.getenv("TRANSLATOR_WARMUP") == "1":
        # Load the vi->en model off the event loop now: lazily, the first
        # Vietnamese match pays a cold load (tens of seconds) and the web proxy
        # gives up first. Opt-in so tests never download the ~300MB model.
        from app.matching.router import _translator

        threading.Thread(target=_translator.warm, name="translator-warmup", daemon=True).start()
    if os.getenv("SBERT_WARMUP") == "1":
        # Vietnamese queries go to multilingual SBERT first (ADR-042): load the model and embed
        # the live profiles now, not on the first Vietnamese match. Opt-in, like the translator.
        from app.matching.router import warm_sbert

        threading.Thread(target=warm_sbert, name="sbert-warmup", daemon=True).start()
    yield
    for t in (task, profile_task, moderation_task, assist_task, job_match_task):
        if t is not None:
            t.cancel()
            with suppress(asyncio.CancelledError, Exception):
                await t


app = FastAPI(title="ai-service", version="0.1.0", lifespan=lifespan)


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok", "service": "ai-service"}


app.include_router(matching_router, prefix="/api/v1/matching", tags=["matching"])
app.include_router(similarity_router, prefix="/api/v1/similarity", tags=["similarity"])
app.include_router(pricing_router, prefix="/api/v1/pricing", tags=["pricing"])
app.include_router(job_import_router, prefix="/api/v1/ai/job-import", tags=["job-import"])  # ADR-059
