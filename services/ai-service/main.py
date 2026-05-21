from fastapi import FastAPI

from app.matching.router import router as matching_router
from app.pricing.router import router as pricing_router
from app.similarity.router import router as similarity_router

app = FastAPI(title="ai-service", version="0.1.0")


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok", "service": "ai-service"}


app.include_router(matching_router, prefix="/api/v1/matching", tags=["matching"])
app.include_router(similarity_router, prefix="/api/v1/similarity", tags=["similarity"])
app.include_router(pricing_router, prefix="/api/v1/pricing", tags=["pricing"])
