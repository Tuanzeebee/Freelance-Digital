from fastapi import APIRouter
from pydantic import BaseModel

router = APIRouter()


class PricingRequest(BaseModel):
    category: str
    complexity: float
    word_count: int


class PricingResult(BaseModel):
    suggested_price_usd: float


@router.post("/predict", response_model=PricingResult)
def predict(req: PricingRequest) -> PricingResult:
    # TODO: XGBoost model inference
    return PricingResult(suggested_price_usd=0.0)
