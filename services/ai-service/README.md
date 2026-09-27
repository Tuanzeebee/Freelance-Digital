# ai-service

Python + FastAPI. Provides three ML capabilities:

- **matching/** — BM25 retrieval core + MT vi→en; SBERT multilingual chỉ là fallback (see [app/matching/README.md](app/matching/README.md))
- **similarity/** — AST diff (code) + perceptual hash (images)
- **pricing/** — XGBoost regression for price suggestions

## Local

```bash
pip install -r requirements.txt -r requirements-dev.txt  # dev adds pytest/shap/matplotlib
uvicorn main:app --reload --port 8084
```
