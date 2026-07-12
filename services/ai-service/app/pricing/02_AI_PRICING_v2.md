# Module 2 — AI Pricing (FDASmart) — **v2**
## Task spec cho Claude Code — XGBoost Regression gợi ý giá asset

> **Vai trò (Claude Code):** ML engineer senior về tabular regression + pricing. KHÔNG code cho "chạy được", code cho **đúng phương pháp, số đo trung thực, bảo vệ được trước hội đồng**. Đọc `§0 TỰ PHÂN TÍCH LỖI` trước và cam kết không lặp lại.
>
> **Quy ước sản phẩm đầu ra:**
> - Code pipeline/production → **`.py`** trong `src/`.
> - Minh chứng dữ liệu / benchmark / biểu đồ → **`.ipynb`** trong `notebooks/` (phải chạy hết bằng `jupyter nbconvert --execute`).
> - Số liệu cuối → `reports/` (JSON + bảng). Notebook chỉ trình bày, **không tự bịa số**.
>
> **Execution style:** phase-gated. DỪNG ở mỗi 🔴 CHECKPOINT chờ Tuấn duyệt (xem §6, §13). Không fire-and-forget qua Phase A và Phase D.
>
> *v2 = gộp bản Notion (rigor phương pháp) + bản v1 (checkpoint gate, cold-start logic, launch strategy, Karpathy, orchestration).*

---

## 0. TỰ PHÂN TÍCH LỖI (đọc trước — CẤM lặp lại)

Bản phác thảo gốc có các điểm yếu phương pháp. Mọi dòng code phải né:

1. **Ground truth mượn domain khác — khai báo trung thực.** Fiverr/Upwork là giá **dịch vụ/gig** (USD, đôi khi hourly), KHÔNG phải giá **digital asset bán một lần** (code/design/nhạc/3D) bằng VND. Đây là **proxy label**. Bắt buộc: (a) ghi giả định proxy trong README + notebook; (b) chỉ lấy record **fixed-price**, LOẠI hourly khỏi label; (c) quy đổi tiền tệ có ghi tỷ giá + ngày; (d) **ưu tiên giá chốt thật** (total-paid từ dataset contracts) hơn giá niêm yết khi có.

2. **`similar_assets_avg_price` là rò rỉ trá hình nếu làm ẩu.** Tính trung bình có chứa chính record đang dự đoán (hoặc tính trên toàn data trước split) → model "chép đáp án". Bắt buộc: tính **leave-one-out CHỈ trên train**, có **ablation with/without**. Nếu bỏ nó mà R² sụp → báo cáo trung thực rằng model phụ thuộc giá lân cận. Cold-start (asset đầu của một loại) không có feature này → phải có fallback.

3. **2.000 synthetic KHÔNG được chấm điểm model.** Sinh `price = f(features)+noise` rồi cho model học lại `f` → R² cao là **đánh giá vòng tròn** (đúng lỗi Module 3). Synthetic CHỈ để: smoke-test pipeline, test API, demo cold-start. Metric chính đo trên **data thật**.

4. **Schema features không khớp data thật.** Fiverr/Upwork KHÔNG có `file_size_kb`, `keyword_complexity_score`. Cấm bịa cột. Bắt buộc bảng mapping + **2 chế độ schema** `bootstrap_mode` / `marketplace_mode` (xem §4).

5. **Giá đuôi dài + một con số là vô nghĩa.** Bắt buộc: (a) train trên `log1p(price)`; (b) báo MAE/RMSE/MAPE ở **thang giá thật**; (c) output là **KHOẢNG giá** (quantile P25/P50/P75); (d) so **baseline** (median-category, Linear) — không thắng thì nói thẳng.

**Hai bug kỹ thuật CẤM:**
- **Split group-aware, không random theo dòng:** cùng seller nhiều gig → random split rò rỉ `seller_rating`/`seller_total_sales`. Dùng `GroupKFold`/`GroupShuffleSplit` theo `seller_id` (nếu có), tối thiểu theo category.
- **Mọi preprocessing (encoder/scaler/target-stats) fit CHỈ trên train** qua `sklearn.Pipeline`, không rò rỉ qua val/test.

**Bổ sung v2 — reproducibility:** mọi run cố định `SEED`, artifact ghi `metadata.json` (`trained_at`, `exchange_rate`, `exchange_rate_date`, `dataset_hash`, `feature_order`, `cv_metrics`). Chạy 2 lần cùng seed → cùng metric.

---

## 1. KARPATHY GUARDRAILS (áp dụng mọi phase)

- **Think before coding:** feature/định nghĩa mơ hồ (vd `keyword_complexity_score`) → dùng đúng định nghĩa §4.3, không tự bịa biến thể. Nếu vẫn mơ hồ, STOP và hỏi.
- **Simplicity first:** không MLflow/model-registry/abstraction thừa. XGBoost + `sklearn.Pipeline` + joblib + `metadata.json` là đủ.
- **Surgical changes:** chỉ tạo file trong service pricing. Không sửa/"cải thiện" module khác trong monorepo.
- **Goal-driven:** mỗi phase có acceptance kiểm chứng được. Không tự tuyên bố "done" khi chưa có test/notebook chứng minh.

---

## 2. BÀI TOÁN & OUTPUT

- **Input:** metadata asset mới: loại asset, mô tả, thông tin seller, (nếu có) giá asset tương tự.
- **Output JSON:**
```json
{
  "suggested_price": 180000,
  "price_range": {"p25": 140000, "p50": 180000, "p75": 240000},
  "currency": "VND",
  "confidence": "high | medium | low",
  "mode": "bootstrap | marketplace",
  "pricing_source": "model | baseline | rule_based",
  "top_factors": [{"feature": "...", "impact": "..."}]
}
```
- `top_factors` từ SHAP/feature importance → giải thích được với hội đồng + user.
- Đây là **giá gợi ý tham khảo**, seller quyết định cuối — ghi rõ README (tránh over-claim).

---

## 3. DATA — NGUỒN TẢI (link đã kiểm chứng)

### 3.1 Dữ liệu thật (label chính)
| Dataset | Nội dung | Slug |
|---|---|---|
| **Freelance Contracts (1.3M)** ⭐ | Hợp đồng thật: hours, **total paid**, rate — *giá chốt thật* | `asaniczka/freelance-contracts-dataset-1-3-million-entries` |
| **Fiverr Data Gigs** | Gig: title, category, rating, price niêm yết | `muhammadadiltalay/fiverr-data-gigs` |
| **Freelancers' offers on Fiverr** | Offer: category/subcategory, stars, min price | `kirilspiridonov/freelancers-offers-on-fiverr` |
| **Upwork Job Postings 2024 (50K)** | Job posting + budget/hourly range | `asaniczka/upwork-job-postings-dataset-2024-50k-records` |
| **Upwork Jobs (hashiromer)** | Job listings thô | `hashiromer/upwork-jobs` |

**Ưu tiên label (v2):**
- ⭐ **Contracts 1.3M = label chính** nếu có cột total-paid/rate thật → đây là *giá giao dịch*, gần bản chất "asset đã bán" hơn giá niêm yết. Claude Code phải **verify tên cột total-paid thật** ở notebook 01 trước khi dùng; nếu không có → hạ xuống nguồn phụ.
- **Fiverr gig price** = label phụ (giá "một gói/sản phẩm", gần bài toán định giá).
- **Upwork** = so sánh; TÁCH fixed-price khỏi hourly.

Tải: `kaggle datasets download -d <slug>` (cần `~/.kaggle/kaggle.json`). **Nếu không có mạng/key → DỪNG, yêu cầu Tuấn bỏ file vào `data/raw/`. CẤM tự sinh data thay thế.**
> ⚠️ `kaggle.com` không nằm trong allowed domain sandbox Anthropic → bước download chạy trên **máy WSL của Tuấn**, không trong container Claude.ai.

### 3.2 Synthetic (2.000 records — CHỈ demo/smoke-test)
- `src/data/make_synthetic.py` sinh 2.000 record theo schema FDASmart (`asset_type ∈ {SOURCE_CODE, DESIGN, MUSIC, MODEL_3D}`, `file_size_kb`, `description_length`, `seller_rating`, `seller_total_sales`, `keyword_complexity_score`...).
- Giá sinh từ quy luật + noise, **ghi rõ seed + công thức trong docstring**.
- ⚠️ CẤM dùng trong bảng metric chính. Chỉ xuất hiện ở notebook demo + test.

---

## 4. SCHEMA 2 CHẾ ĐỘ & CHIẾN LƯỢC LAUNCH

### 4.1 Bảng mapping feature (bắt buộc, ở notebook 01)
| Feature | Có trong data thật? | `bootstrap_mode` | `marketplace_mode` |
|---|---|---|---|
| category / asset_type | ✅ | ✅ | ✅ |
| description_length | ✅ | ✅ | ✅ |
| seller_rating | ✅ | ✅ | ✅ |
| seller_reviews_count / total_sales | ✅ | ✅ | ✅ |
| similar_assets_avg_price (LOO) | ⚠️ suy ra được | ✅ | ✅ |
| file_size_kb | ❌ chỉ FDASmart | ❌ | ✅ |
| keyword_complexity_score | ❌ chỉ FDASmart | ❌ | ✅ |

- **`bootstrap_mode`**: chỉ feature tồn tại trong data thật → **train được ngay** trên Fiverr/Upwork proxy. Đây là model phục vụ **lúc launch**.
- **`marketplace_mode`**: đủ schema FDASmart (thêm `file_size_kb`, `keyword_complexity_score`) → chỉ train được **sau** khi FDASmart tích luỹ giao dịch thật. v2 chỉ **chuẩn bị khung**, chưa train marketplace bằng data thật (chưa có).

### 4.2 Chiến lược launch (honest — 3 tầng)
```
Tầng 0  rule_based   : catalog TRỐNG (chưa đủ N asset cùng loại)
                       → giá = median-category × hệ số đơn giản, range rộng, confidence="low".
Tầng 1  bootstrap    : có model train trên Fiverr proxy (bootstrap_mode)
                       → phục vụ ngày launch, confidence tối đa "medium" (vì là proxy).
Tầng 2  marketplace  : sau khi có ≥ N giao dịch thật trên FDASmart → retrain marketplace_mode
                       → confidence có thể "high".
```
> Đây là điểm trung thực cốt lõi: **không để một model train trên 2.000 synthetic hay proxy Fiverr quyết giá thật với vẻ chắc chắn.** Service phải khai báo `pricing_source` + `mode` + `confidence` để UI/hội đồng thấy rõ giá đến từ đâu.

### 4.3 `keyword_complexity_score` — ĐỊNH NGHĨA CHỐT (chỉ dùng ở `marketplace_mode`/synthetic)
Deterministic, không embedding online:
```
score = clip( 0.5*norm_len + 0.5*kw_ratio , 0, 1 )
  norm_len = min(len(tokens)/300, 1)
  kw_ratio = (#từ khoá kỹ thuật)/max(#tokens,1)
  từ khoá kỹ thuật = list tĩnh trong build_features.py, tách theo asset_type
      (code: microservice/kubernetes/oauth/payment/realtime/encryption...
       design: 3d/animation/vector/branding...
       music: mastering/stems/mixing/royalty...)
```
> Feature yếu, chấp nhận cho v1 của marketplace. Nếu SHAP ≈ 0 ở benchmark → bỏ, đừng giữ vì tiếc.

---

## 5. CẤU TRÚC REPO

```
services/ai-pricing/                 # đặt ngang hàng ai-matching trong monorepo
├── data/{raw,interim,splits}/       # gitignore
├── src/
│   ├── config.py                    # SEED, đường dẫn, USD_TO_VND + ngày, ASSET_TYPES
│   ├── data/
│   │   ├── download.py              # tải Kaggle (slug tham số hoá)
│   │   ├── ingest.py                # raw → schema chung; lọc hourly; làm sạch giá; quy đổi tiền
│   │   └── make_synthetic.py        # 2.000 record demo (seed cố định, công thức công khai)
│   ├── features/
│   │   └── build_features.py        # feature eng + 2 chế độ schema; LOO no-leakage; cold-start fallback
│   ├── models/
│   │   ├── baselines.py             # median-category + Linear(log)
│   │   ├── train.py                 # XGBoost point + quantile (P25/P50/P75), early stopping
│   │   └── evaluate.py              # protocol §7 → reports/metrics.json
│   └── api/
│       ├── schemas.py               # Pydantic request/response (validate biên)
│       ├── service.py               # load artifact, cold-start defaults, confidence logic
│       └── app.py                   # FastAPI: POST /suggest-price, GET /health
├── notebooks/
│   ├── 01_data_evidence.ipynb       # 🔴 CHECKPOINT A
│   ├── 02_benchmark.ipynb           # 🔴 CHECKPOINT D
│   └── 03_demo_pricing.ipynb        # demo end-to-end (synthetic + case thật)
├── tests/
│   ├── test_ingest.py               # schema; không còn hourly trong label; giá > 0
│   ├── test_no_leakage.py           # seller không ở cả train&test; similar_price không chứa self
│   ├── test_features.py             # 2 chế độ schema; cold-start không crash
│   ├── test_coldstart.py            # thiếu similar_price → fallback + confidence="low" + range rộng hơn
│   └── test_api.py                  # schema response; p25≤p50≤p75; giá>0; input sai → 422
├── models/                          # artifact: model.json, quantile models, encoder, metadata.json
├── reports/                         # metrics.json, bảng, hình
├── requirements.txt                 # xgboost, scikit-learn, pandas, numpy, shap, fastapi, uvicorn,
│                                    #   kaggle, matplotlib, pyarrow, joblib, pydantic, httpx, pytest, jupyter
└── README.md                        # cách chạy + GIỚI HẠN & GIẢ ĐỊNH (proxy label, tỷ giá, mode)
```

---

## 6. THỨ TỰ THỰC THI: DATA → PIPELINE → API → TEST (có CHECKPOINT gate)

### Phase A — DATA (nút chặn đầu tiên)
1. `download.py` tải §3.1 (hoặc Tuấn bỏ file vào `data/raw/`).
2. `ingest.py`: chuẩn hoá schema chung `{source, category, title, description_length, seller_rating, seller_reviews_count, price_usd, price_type, seller_id?}`; **LOẠI hourly** khỏi label; loại giá ≤ 0 + ngoại lai (ghi ngưỡng vào code, giải thích ở notebook); quy đổi USD→VND (tỷ giá + ngày từ `config.py`).
3. Split **group-aware** (theo `seller_id`, không có thì category-stratified) → `data/splits/`.
4. 📓 **`01_data_evidence.ipynb`** phải show: số record mỗi nguồn trước/sau lọc + % hourly bị loại; verify cột total-paid của contracts; phân phối giá (raw + log) + boxplot theo category (chứng minh cần log); missing/rating dist; **bảng mapping §4.1**; kết luận data đủ/thiếu cho feature nào.

> 🔴 **CHECKPOINT A** — DỪNG. Tuấn duyệt: (a) domain gap + label chính (contracts vs Fiverr), (b) `bootstrap_mode` gồm feature nào. **Nếu label sạch < 5.000 record thật → DỪNG, báo trước khi train.**

### Phase B — PIPELINE (feature + model)  `verify bằng pytest`
1. `build_features.py`: 2 chế độ schema; encoder/target-stats fit trên train qua `sklearn.Pipeline`.
2. `similar_assets_avg_price`: **LOO trên train only** + fallback median-category khi cold-start.
3. `baselines.py` + `train.py`: median-category → Linear(log) → XGBoost point(log, early stopping trên val) → XGBoost quantile (α=0.25/0.5/0.75).
4. Lưu artifact + `metadata.json` (§0 reproducibility).

> ✅ verify: `pytest tests/test_ingest.py tests/test_no_leakage.py tests/test_features.py` xanh; `python -m src.models.train` chạy hết, artifact load lại dự đoán được.

### Phase C — API  `verify bằng pytest`
- `schemas.py` (Pydantic validate biên) + `service.py` (cold-start + confidence) + `app.py` (`POST /suggest-price`, `GET /health`). Load model 1 lần lúc startup (lifespan). Chi tiết logic ở §8.

> ✅ verify: `uvicorn src.api.app:app` chạy; request mẫu trả price_range hợp lệ (p25≤p50≤p75, >0); `pytest tests/test_api.py tests/test_coldstart.py` xanh.

### Phase D — TEST + BENCHMARK
1. `pytest` toàn bộ.
2. `evaluate.py` → `reports/metrics.json` theo §7.
3. 📓 **`02_benchmark.ipynb`**: bảng Median vs Linear vs XGBoost (MAE/RMSE/MAPE/R² trên **test**, thang VND); **ablation** with/without `similar_assets_avg_price`; **coverage** % giá thật trong [P25,P75] (~50%; lệch phải bình luận); predicted-vs-actual (log); residual theo category; SHAP → top_factors; kết luận trung thực thắng/thua baseline + giới hạn proxy.
4. 📓 `03_demo_pricing.ipynb`: demo end-to-end (synthetic + case tay, ghi rõ synthetic-only).

> 🔴 **CHECKPOINT D** — DỪNG. Tuấn duyệt bảng benchmark + chọn model chính thức. **Luật quyết định (chốt trước, không chỉnh sau khi thấy số):** XGBoost chỉ được chọn nếu **MAE giảm ≥10%** so với median-category **trên data thật**. Không đạt → dùng baseline (kết quả hợp lệ). R²>0.95 → điều tra rò rỉ trước khi tin.

**Khuyến nghị run mode:** checkpoint-gated cho **A và D** (2 chỗ rủi ro: chất lượng data & tính hợp lệ benchmark). B, C để chạy liên tục vì đã có pytest chặn.

---

## 7. PROTOCOL ĐÁNH GIÁ (không rò rỉ — bắt buộc)

1. Tune HP + chọn feature CHỈ trên **validation**; báo cáo CHỈ trên **test** chưa đụng.
2. Split group-aware theo seller/category — `test_no_leakage.py` kiểm không trùng nhóm giữa splits.
3. Báo đủ **MAE, RMSE, MAPE, R²** ở **thang giá thật** (không chỉ R² trên log — R² log luôn "đẹp" hơn).
4. Luôn có baseline trong cùng bảng. XGBoost không thắng ≥10% MAE → ghi nhận trung thực.
5. R² > 0.95 trên data thật = **cờ đỏ rò rỉ** (thường do `similar_assets_avg_price` sai) → kiểm §0.2 trước khi tin.
6. Synthetic không bao giờ xuất hiện trong bảng metric chính.
7. **Coverage check:** ~50% giá thật phải nằm trong [P25,P75]; lệch xa → quantile chưa calibrate, bình luận.

---

## 8. COLD-START / CONFIDENCE / API LOGIC (cụ thể)

`src/api/service.py`:
```python
COLD_DEFAULTS = {   # lấy từ metadata.json, KHÔNG hardcode magic number
    "seller_rating": <platform median>,
    "seller_reviews_count": 0,
    "similar_assets_avg_price": <category median from catalog>,
}
```
Quy tắc:
- Thiếu feature lịch sử → điền default, đặt cờ, **hạ confidence + nới range**. Model không giả vờ chắc chắn khi thiếu dữ liệu.
- `confidence`: `high` nếu đủ feature + có price prior + mode=marketplace; `medium` nếu bootstrap (proxy) hoặc thiếu 1 feature; `low` nếu cold-start / ngoài phân phối train (file_size/description cực trị) / rule_based.
- `pricing_source` phản ánh đúng tầng đang phục vụ (§4.2): `rule_based` | `model` | `baseline`.
- Input validate qua Pydantic ở biên API; sai range (rating=9) → 422.

---

## 9. ARTIFACT & REPRODUCIBILITY

- `models/` lưu: `model.json` (hoặc `model_p25/p50/p75.json`), `encoder.joblib`, `metadata.json`.
- `metadata.json`: `{model_type, mode, feature_order, target_transform:"log1p", trained_at, seed, exchange_rate, exchange_rate_date, dataset_hash, cv_metrics, beats_baseline}`.
- Deterministic: 2 lần train cùng seed → cùng metric. `evaluate.py` set `beats_baseline` theo luật §6/Phase D.

---

## 10. DEFINITION OF DONE
- [ ] End-to-end: download → ingest → train → api → test bằng lệnh trong README.
- [ ] Notebook 01 + 02 chạy hết bằng `jupyter nbconvert --execute`; hình/bảng sinh từ code, không dán số tay.
- [ ] Metric chính trên data thật; có baseline + ablation `similar_assets_avg_price` + coverage P25–P75.
- [ ] API trả **khoảng giá** + `top_factors` + `mode` + `pricing_source` + `confidence`; cold-start không crash.
- [ ] `test_no_leakage.py` + `test_coldstart.py` PASS.
- [ ] `metadata.json` đầy đủ; `beats_baseline` nhất quán với model đang serve.
- [ ] README ghi rõ GIỚI HẠN: label là proxy giá dịch vụ Fiverr/Upwork (USD→VND, tỷ giá + ngày), không phải giá asset Web3 thật; chiến lược 3 tầng launch; model chỉ gợi ý.

## 11. CẤM (anti-goals)
- Cấm chấm điểm model trên synthetic tự sinh.
- Cấm tính `similar_assets_avg_price` trên toàn bộ data / chứa chính record đang dự đoán.
- Cấm random split theo dòng khi có `seller_id`.
- Cấm báo một con số giá duy nhất không kèm khoảng.
- Cấm bịa cột không có trong data thật; cấm dán số cứng vào notebook.
- Cấm để confidence="high" khi đang ở tầng bootstrap/rule_based.

## 12. QUYẾT ĐỊNH CẦN TUẤN CHỐT (đừng để Claude Code tự quyết)
1. **Tỷ giá USD→VND:** con số cố định + ngày (đề xuất ghi vào `config.py`, model làm việc hoàn toàn trong VND).
2. **Label chính:** contracts-1.3M (giá chốt thật) hay Fiverr gig (giá niêm yết)? → quyết ở Checkpoint A sau khi verify cột.
3. **Ngưỡng N** để chuyển rule_based → bootstrap → marketplace (đề xuất N≈300 giao dịch thật/asset_type).
4. **`keyword_complexity_score`:** dùng list từ khoá §4.3 hay list riêng của Tuấn?
5. **Threshold "đủ data":** giữ mức 5.000 record thật để cho phép train, hay khác?

---

## 13. ORCHESTRATION PROMPT cho Claude Code (copy dán)

```
Đọc 02_AI_PRICING_v2.md. Thực thi theo phase, DỪNG ở mỗi 🔴 CHECKPOINT chờ tôi duyệt.
Tuân thủ §0 (cấm lặp 5 lỗi + 2 bug leakage) và §1 (Karpathy). Metric chính CHỈ trên data thật.

Phase A · DATA:
  download.py, ingest.py (lọc hourly, quy đổi tiền), split group-aware, notebook 01 (đủ minh chứng §6.A).
  -> Chạy notebook 01 bằng nbconvert --execute. DỪNG tại 🔴 CHECKPOINT A. Nếu label sạch <5.000 -> báo tôi.

Phase B · PIPELINE:
  build_features.py (2 mode, LOO no-leakage, fallback), baselines.py, train.py (point + quantile).
  -> pytest test_ingest test_no_leakage test_features phải xanh; train chạy hết, artifact load lại được.

Phase C · API:
  schemas.py, service.py (cold-start + confidence §8), app.py.
  -> uvicorn chạy; request mẫu trả range hợp lệ; pytest test_api test_coldstart xanh.

Phase D · TEST + BENCHMARK:
  evaluate.py -> reports/metrics.json; notebook 02 (baseline vs XGBoost + ablation + coverage + SHAP); notebook 03 demo.
  -> Chạy notebook 02 bằng nbconvert --execute. DỪNG tại 🔴 CHECKPOINT D, chờ tôi chọn model theo luật §6.D.

Karpathy: không thêm gì ngoài spec, không sửa module khác, mỗi phase phải có bằng chứng verify trước khi sang phase sau.
```

---

### Ghi chú cuối
Bản chất trung thực của module: ngày launch FDASmart **không có** giá asset thật, nên model chỉ có thể chạy ở tầng **bootstrap (proxy Fiverr)** với confidence tối đa "medium", hoặc **rule_based** khi catalog trống. XGBoost + quantile ở đây là **khung sẵn sàng**, không phải nguồn chân lý về giá. Khi FDASmart tích luỹ đủ giao dịch thật → retrain `marketplace_mode` trên chính data nội bộ mới là lúc con số đáng tin.
