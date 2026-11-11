# ai-service

Python + FastAPI. Provides four ML capabilities:

- **matching/** — BM25 for English queries; multilingual SBERT for Vietnamese ones (with or without diacritics), MT vi→en → BM25 only as its fallback (ADR-042; see [app/matching/README.md](app/matching/README.md)). `POST /api/v1/matching/match` ranks the index for a job; `POST /api/v1/matching/score` scores a given list of 1–50 freelancers for the applicants page (ADR-016 D6; unknown ids answer `indexed: false`, `score: null`)
- **similarity/** — source code only: tree-sitter normalize → winnowing fingerprints → MinHash-LSH ∪ inverted index → AST/token verify with line evidence (see [app/similarity/module3_code/README.md](app/similarity/module3_code/README.md)). Images/audio are not implemented.
- **pricing/** — P25/P50/P75 price range: serves the median-subcategory baseline + conformal range (XGBoost was benchmarked and did not beat the baseline by ≥10%), plus the job budget of ADR-013 (VN day rate × work days, see [app/pricing/README.md](app/pricing/README.md))
- **moderation/** — image NSFW check (ADR-035), no HTTP route: consumes `image.moderate` on `fdasmart.events` (queue `ai-service.moderation`), fetches the presigned `image_url`, scores it with the local model `Falconsai/nsfw_image_detection` (weights from `ai-artifacts-v2`, `NSFW_MODEL_DIR`) and publishes `image.moderated.<kind>` with `verdict` `safe | nsfw | error` (`nsfw` when the score ≥ `NSFW_THRESHOLD`, default 0.8). Fail-closed: if the model does not load the consumer stays off and images stay pending in asset-service and job-service.

## Local

```bash
pip install -r requirements.txt -r requirements-dev.txt  # dev adds pytest/shap/matplotlib
uvicorn main:app --reload --port 8084
```
