# SKILL: AI Service Development

## Khi nào dùng skill này?
- Code trong `services/ai-service/`
- Train hoặc update AI models
- Viết pipeline cho matching, similarity, pricing

---

## Stack
- Python: 3.11+
- API: FastAPI + uvicorn
- ML: sentence-transformers, scikit-learn, XGBoost
- Similarity: imagehash, librosa (audio), ast (code)
- Data: pandas, numpy
- Test: pytest
- Container: Docker

---

## 3 Module AI

### Module 1: Matching (Semantic Similarity)
```
Job Description → Sentence-BERT encode → vector
Freelancer Profile → Sentence-BERT encode → vector
cosine_similarity(job_vec, freelancer_vec) → score 0-1
Top-K results sorted by score
```

Model: `paraphrase-multilingual-MiniLM-L12-v2`
- Hỗ trợ tiếng Việt + tiếng Anh
- Nhẹ (~120MB), inference < 100ms
- KHÔNG cần fine-tune từ đầu

### Module 2: Similarity Detection
```
Source Code → AST normalize → structural hash → compare
Image/Design → pHash → hamming distance → compare
Audio/Music → chromaprint fingerprint → compare
Document   → TF-IDF vectors → cosine similarity → compare
```

Threshold: > 80% similarity → flag as potential violation

### Module 3: Pricing
```
Features: [asset_type, file_size, seller_rating,
           seller_sales_count, description_complexity,
           similar_assets_avg_price]
→ XGBoost Regressor → predicted_price
```

---

## API Endpoints (CHUẨN)

```python
# POST /api/v1/ai/match
# Input: job_description, top_k (default 5)
# Output: [{ freelancer_id, score, reason }]

# POST /api/v1/ai/similarity
# Input: file_content, file_type (code|image|audio|document)
# Output: { similarity_score, matched_asset_id, is_violation }

# POST /api/v1/ai/price
# Input: asset_type, file_size, seller_id, description
# Output: { suggested_price_min, suggested_price_max }
```

---

## Code Structure

```
ai-service/
├── app/
│   ├── api/
│   │   ├── routes.py
│   │   └── deps.py          ← Dependencies injection
│   ├── modules/
│   │   ├── matching/
│   │   │   ├── model.py     ← Load SBERT model
│   │   │   ├── service.py   ← Business logic
│   │   │   └── schemas.py   ← Pydantic models
│   │   ├── similarity/
│   │   │   ├── code.py      ← AST-based
│   │   │   ├── image.py     ← pHash-based
│   │   │   ├── audio.py     ← Chromaprint
│   │   │   └── service.py
│   │   └── pricing/
│   │       ├── model.py     ← XGBoost model
│   │       └── service.py
│   ├── core/
│   │   ├── config.py
│   │   └── logging.py
│   └── main.py
├── models/                  ← Saved model files (.pkl, .pt)
├── data/                    ← Training datasets (gitignored)
├── notebooks/               ← Jupyter notebooks training
├── tests/
├── requirements.txt
└── Dockerfile
```

---

## Performance
- Load models một lần khi startup (KHÔNG load mỗi request)
- Batch inference cho matching nhiều freelancers
- Cache embedding của freelancer profiles vào Redis (TTL 1 giờ)
- Target: matching < 500ms cho 1000 freelancers

---

## Training Data Sources

| Module | Source | Link |
|--------|--------|------|
| Matching | Upwork Jobs Dataset | Kaggle |
| Matching | Synthetic (LLM generate) | Script tự tạo |
| Similarity Code | IBM CodeNet | Kaggle |
| Similarity Image | CIFAR + custom | HuggingFace |
| Pricing | Fiverr Gig Dataset | Kaggle |

---

## Evaluation Metrics (PHẢI báo cáo)
- Matching: Precision@K, Recall@K, NDCG@K
- Similarity: Precision, Recall, F1, AUC-ROC
- Pricing: MAE, RMSE, R²
