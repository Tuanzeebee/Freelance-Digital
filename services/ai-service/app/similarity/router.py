from fastapi import APIRouter
from pydantic import BaseModel

router = APIRouter()


class SimilarityRequest(BaseModel):
    asset_a: str
    asset_b: str


class SimilarityResult(BaseModel):
    ast_score: float
    phash_score: float
    overall: float


@router.post("/compare", response_model=SimilarityResult)
def compare(req: SimilarityRequest) -> SimilarityResult:
    # TODO: AST diff for code assets, perceptual hash for images
    return SimilarityResult(ast_score=0.0, phash_score=0.0, overall=0.0)
