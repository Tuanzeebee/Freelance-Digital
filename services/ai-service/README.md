# ai-service

Python + FastAPI. Provides three ML capabilities:

- **matching/** — semantic search via Sentence-BERT embeddings
- **similarity/** — AST diff (code) + perceptual hash (images)
- **pricing/** — XGBoost regression for price suggestions

## Local

```bash
pip install -r requirements.txt
uvicorn main:app --reload --port 8084
```
