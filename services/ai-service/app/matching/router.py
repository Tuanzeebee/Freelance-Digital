from fastapi import APIRouter
from pydantic import BaseModel

router = APIRouter()


class MatchRequest(BaseModel):
    query: str
    top_k: int = 10


class MatchResult(BaseModel):
    id: str
    score: float


@router.post("/search", response_model=list[MatchResult])
def search(req: MatchRequest) -> list[MatchResult]:
    # TODO: Sentence-BERT embedding + vector search
    return []
