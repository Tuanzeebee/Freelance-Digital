# Module 2 — AI Pricing: Tài liệu bảo vệ trước hội đồng

> Flow end-to-end + số liệu làm sạch + benchmark + API + danh sách notebook trình chiếu
> + bộ câu hỏi giả định & câu trả lời. Mọi con số trong file này sinh từ code
> (`reports/*.json`, notebooks chạy `nbconvert --execute`) — không có số dán tay.
> Đọc kèm: `README.md` (giới hạn), specs `02/03/04_AI_PRICING_*.md` (phương pháp).

---

## 1. FLOW TOÀN CỤC (data → train → benchmark → API)

```
┌─ 5 nguồn Kaggle (proxy) ─────────────────────────────────────────────────┐
│ contracts 1.3M ⭐giá chốt · fiverr_gigs 1.3K · fiverr_offers 6.2K        │
│ upwork_2024 53K · upwork_hashiromer 20K                                  │
└──────────────┬───────────────────────────────────────────────────────────┘
               ▼  src/data/ingest.py
┌─ LÀM SẠCH (5 bước, log từng bước → reports/ingest_log.json) ─────────────┐
│ ① schema chung 12 cột  ② LOẠI hourly (contracts 45%, upwork 43–58%)      │
│ ③ lọc giá ≤0 / <$1 / >P99 từng nguồn  ④ dedup title+giá+seller (~2.000)  │
│ ⑤ quy đổi USD→VND (26.000, 2026-07-11) → 614.295 label sạch              │
│ + effort_labels.parquet riêng (duration 14K + hours 558K — chỉ cho U2b)  │
└──────────────┬───────────────────────────────────────────────────────────┘
               ▼  split GROUP-AWARE (GroupShuffleSplit theo seller/org;
               │   không nhóm → stratify theo source|category), seed=42
        train 433K │ val 92K │ test 89K   (test niêm phong tới bước đánh giá)
               ▼
┌─ TRAIN (src/models/train.py — fit CHỈ trên train) ───────────────────────┐
│ sklearn Pipeline: impute + OHE category/subcategory + LOO similar-price  │
│ + TF-IDF title→SVD64 → XGBoost point (log1p, early-stop trên val)        │
│ + 3 XGBoost quantile P25/50/75 + CONFORMAL 2 đuôi calibrate trên val     │
│ → models/: pipeline.joblib, model_*.json, metadata.json (tái lập 100%)   │
└──────────────┬───────────────────────────────────────────────────────────┘
               ▼  ĐÁNH GIÁ PHASE-GATED (dừng chờ duyệt ở mỗi 🔴)
┌─ v2: 🔴 A (data) → 🔴 D (benchmark test): XGBoost +2,03% < luật 10%      │
│ v3: 🔴 E0 signal audit → 🔴 E0.5 feature utility → E1 → 🔴 E2 benchmark  │
│ KẾT LUẬN E2: không model nào thắng ≥10% → serve median_subcategory       │
└──────────────┬───────────────────────────────────────────────────────────┘
               ▼  service.py + router.py (FastAPI, mount /api/v1/pricing)
┌─ API 3 TẦNG ─────────────────────────────────────────────────────────────┐
│ rule_based (nhóm lạ) → bootstrap-baseline (HIỆN TẠI) → marketplace (sau) │
│ + 4 nút U2c (AI prefill, log correction) + §6B mismatch guard            │
│ POST /suggest-price → {p25,p50,p75, confidence, pricing_source, flags}   │
└──────────────────────────────────────────────────────────────────────────┘
```

## 2. DATA & LÀM SẠCH — SỐ THẬT (reports/ingest_log.json)

| Nguồn | Raw | Loại hourly | Loại outlier >P99 | Dedup | **Giữ lại** |
|---|---:|---:|---:|---:|---:|
| contracts (giá chốt thật) | 1.292.791 | 586.738 (45,4%) | 5.834 | 388 | **578.528** |
| fiverr_gigs | 1.259 | 0 | 13 | 39 | **1.207** |
| fiverr_offers ⭐benchmark chính | 6.183 | 0 | 55 | 23 | **6.075** |
| upwork_2024 | 53.058 | 22.956 (43,3%) | 218 | 1.250 | **20.405** |
| upwork_hashiromer | 19.981 | 11.536 (57,7%) | 65 | 300 | **8.080** |
| **Tổng** | | | | | **614.295** |

Vì sao từng bước: **hourly bị loại** vì label là "giá một món hàng", rate/giờ không phải;
**dedup** vì cùng gig bị scrape 2 lần rơi 2 phía split = rò rỉ (audit Phase A tự tìm ra
~2.000 bản sao và có test chặn); **P99 từng nguồn** vì đuôi dài (notebook 01 §2b chứng minh
kết luận KHÔNG nhạy với ngưỡng); **split theo seller** vì cùng seller nhiều gig → random
split sẽ rò `seller_rating` qua test.

**Benchmark chính = fiverr_offers** (quyết định GATE E0): nguồn duy nhất có
**subcategory** (129 nhóm) và giá "gói/sản phẩm" — gần bài toán định giá asset nhất.
Pooled 4 nguồn chỉ là bảng phụ vì thang giá khác nhau hẳn (gói Fiverr $5–100 vs budget
dự án Upwork hàng nghìn USD — trộn lại là đo sai bài toán).

## 3. ĐÁNH GIÁ & BENCHMARK — CHUỖI 5 GATE

Protocol chống rò rỉ (mọi gate): tune/chọn trên **val**, báo cáo trên **test chưa đụng**;
mọi encoder/thống kê fit CHỈ trên train; synthetic không bao giờ vào bảng metric;
R²>0,95 = cờ đỏ rò rỉ; luật quyết định **chốt trước khi nhìn số**.

| Gate | Câu hỏi | Kết quả (số thật) |
|---|---|---|
| 🔴 A (v2) | Data đủ & sạch? | 614K label; contracts có total_paid thật nhưng thiếu category/rating → 4 nguồn niêm yết làm label chính |
| 🔴 D (v2) | XGBoost thắng median-category ≥10% MAE? | **Không** — chỉ +2,03% → serve baseline |
| 🔴 E0 (v3) | Có tín hiệu vượt phân khúc không? | category giải thích 5,9% phương sai, +subcategory → 26,5%; probe text +12,5% vs category nhưng **−16,7% vs subcategory**; 74,6% giá nằm ở 10 mốc |
| 🔴 E0.5 (v3.1) | Feature nào thực sự có ích? (đo trên residual đã khử subcategory) | **Chỉ `subcategory` KEEP (+5,29%)**; 21/22 DROP; `similar_assets_avg_price` gây hại **−18,45%** dù SHAP cao nhất |
| 🔴 E2 (v3) | Model nào được serve? | XGBoost v3 +8,94% (<10%) nhưng lift within-subcategory **−9,46%**, Spearman thua; kNN-comps hoà → **serve `median_subcategory`** |

Bảng chính E2 (fiverr_offers test n=912, `reports/metrics_v3.json`):

| Model | MedAE (VND) | Lift trong-subcategory | Spearman | Coverage sau conformal |
|---|---:|---:|---:|---:|
| **median_subcategory** (serve) | **346.580** | 0% | **0,564** | 60,6%* |
| XGBoost v3 (subcategory-only) | 315.593 | −9,46% | 0,562 | 50,3% |
| kNN-comps k=10 | 346.840 | −33,2% | 0,455 | 51,5% |
| median_category | 462.020 | −61,4% | 0,438 | — |
| XGBoost v2-features | 438.509 | −70,5% | 0,323 | — |
| Linear(log) | 425.211 | −60,9% | 0,277 | — |

\* over-cover do giá lượng tử hoá — lệch hướng AN TOÀN, đã khai báo (notebook 05 §2).

## 4. API (FastAPI, mount `/api/v1/pricing`)

- `POST /suggest-price` — chỉ bắt buộc `asset_type`; optional: description, seller
  history, `subcategory`, 4 nút U2c, evidence `file_size_kb`. Response:
  `suggested_price + price_range{p25,p50,p75} + confidence + mode + pricing_source
  + top_factors + declared_values/declared_by + flags`.
- `GET /health` — expose `serving_model` (hiện: `median_subcategory_baseline`).
- `GET /test-ui` — trang demo end-to-end (nối detection Module 3 → preset → giá).
- Confidence: trần `medium` ở bootstrap (label proxy — CẤM giả vờ chắc chắn);
  cold-start/OOD/mismatch → `low` + nới range. Input sai → 422.
- 78 test pytest (ingest/leakage/features/coldstart/api/comps/text/effort/buttons/guard).

## 5. NOTEBOOK NÀO SHOW KHI BẢO VỆ (thứ tự trình chiếu đề xuất)

| # | Notebook | Show để chứng minh gì | Hình/cell đắt giá nhất |
|---|---|---|---|
| 1 | `01_data_evidence` | Data thật, làm sạch có log, phân phối cần log-scale, split không rò rỉ, bảng mapping feature | §2 bảng lọc từng nguồn + §5 bằng chứng seller không vắt qua split |
| 2 | `04_signal_audit` (🔴E0) | Biết TRƯỚC trần tín hiệu — làm khoa học chứ không mò | Variance decomposition 5,9%→26,5% + oracle probe thua subcategory |
| 3 | `04b_feature_utility` (🔴E0.5) | Chấm từng feature bằng số trên residual — phương pháp trung tâm | **Scatter "đẹp giả"** (spearman raw vs resid): nhóm comps/similar_price cao raw ≈0 resid; bảng verdict KEEP/DROP |
| 4 | `05_benchmark_v3` (🔴E2) | Luật chốt trước → phán quyết tự động; ablation nhóm kiểm chéo | Bảng 6 model + bar MedAE/lift + cell phán quyết |
| 5 | `03_demo_pricing` | Sản phẩm chạy thật: case tay, cold-start, 422 | Demo API + `/test-ui` live nếu có thời gian |
| (dự phòng) | `02_benchmark` (🔴D v2) | Nếu bị hỏi "v2 đã làm gì" — ablation similar_price, SHAP, coverage 38% trước conformal | Ablation with/without similar_price |

Mạch kể chuyện 1 câu: *"Chúng em đo trần tín hiệu trước (E0), chấm từng feature bằng
số (E0.5), benchmark với luật chốt trước (E2) — và trung thực serve baseline phân khúc
mịn vì không gì thắng ≥10%, thay vì ép một model 'AI' kém hơn ra sản phẩm."*

---

## 6. CÂU HỎI GIẢ ĐỊNH & CÂU TRẢ LỜI

### Nhóm A — Data

**A1. Data lấy ở đâu? Có phải giá asset Web3 thật không?**
Không — và đây là khai báo trung thực số 1. FDASmart chưa launch nên chưa có giao dịch
thật; label là **proxy** từ 5 dataset Kaggle giá dịch vụ freelance (Fiverr/Upwork,
614.295 record sạch). Vì vậy confidence API bị trần `medium`, giá chỉ là gợi ý tham
khảo, và kiến trúc 3 tầng có sẵn đường retrain `marketplace_mode` khi có data thật.

**A2. Làm sạch thế nào, có kiểm chứng không?**
5 bước, log từng bước vào `reports/ingest_log.json` (bảng §2 ở trên): loại hourly
(586K record contracts), giá ≤0/<$1, outlier >P99 từng nguồn, khử ~2.000 bản sao
scrape trùng, quy đổi tỷ giá cố định có ghi ngày. Notebook 01 §2b chứng minh kết luận
không nhạy với ngưỡng outlier. Có test pytest chặn regression (`test_ingest`).

**A3. Tại sao tỷ giá cố định 26.000? Không sợ lệch?**
Model làm việc hoàn toàn trong VND để nhất quán; tỷ giá + ngày ghi trong `config.py`
và metadata artifact. Sai số tỷ giá vài % không đổi bản chất vì mọi model được so trên
CÙNG label — thứ hạng không đổi. Khi cần chỉ đổi 1 hằng số và retrain.

**A4. 614K label mà benchmark chỉ dùng 6.075 của fiverr_offers — phí data?**
Không phí: đây là phát hiện của GATE E0 (per-source breakdown). Trộn 4 nguồn là trộn
2 bài toán khác nhau (giá gói $5–100 vs budget dự án hàng nghìn USD) — MedAE pooled
1,3 triệu VND bị Upwork chi phối, đo sai bài "định giá một món hàng". fiverr_offers
là nguồn duy nhất có subcategory và gần bài toán nhất. 558K record contracts vẫn được
dùng — làm nhãn cho effort model (U2b), đúng chỗ của nó.

**A5. Data có bị rò rỉ giữa train/test không?**
3 lớp phòng thủ, đều có test: (1) split **group-aware** theo seller/org — một seller
không bao giờ ở 2 split; (2) dedup title+giá trước split (audit Phase A tìm ra và vá);
(3) mọi encoder (LOO similar-price, TF-IDF, comps k-NN, target stats) fit CHỈ trên
train — `test_no_leakage.py`, `test_comps_no_leakage.py` xanh. Bonus: R² âm trên test
là bằng chứng ngược — có rò rỉ thì R² đã cao bất thường (luật cờ đỏ R²>0,95).

### Nhóm B — Phương pháp & model

**B1. Độ chính xác của model là bao nhiêu?**
Trả lời bằng metric đúng cho phân phối đuôi dài: **MedAE 346.580 VND** (~$13,3) trên
giá median nhóm ~$20–30, **Spearman 0,564** (xếp hạng đắt/rẻ đúng chiều), khoảng
[P25,P75] phủ ~50–60% giá thật sau conformal. KHÔNG dùng một con số "accuracy %" vì
đây là regression giá đuôi dài — MAE/R² đã được chứng minh gãy trên data này (R² âm
cho CẢ baseline lẫn model → phương sai bị đuôi chi phối, notebook 04 §7).

**B2. Tại sao serve baseline mà vẫn gọi là "AI Pricing"?**
Ba lý do. (1) Kết luận "serve median_subcategory" là ĐẦU RA của một quy trình ML đầy
đủ: 3 gate, 22 feature được chấm bằng số, 6 model benchmark, luật chốt trước — chọn
baseline vì nó THẮNG, không phải vì không làm model. (2) Tầng service vẫn là hệ thống
thông minh: prefill 4 nút từ text, mismatch guard chống bịa mô tả, conformal
calibration khoảng giá, cold-start logic. (3) Toàn bộ khung XGBoost + comps k-NN +
effort model nằm sẵn chờ data thật — serve baseline là trạng thái đúng của HÔM NAY,
không phải kết cục vĩnh viễn.

**B3. Vì sao XGBoost thua cái median đơn giản?**
Vì trong data proxy này, text chỉ có **title ~48 ký tự** — không đủ tín hiệu phân biệt
"landing page 1 trang" với "hệ thống e-commerce" bên trong cùng subcategory (GATE E0
đo được: oracle probe thua median-subcategory 16,7%). Cộng thêm giá bị lượng tử hoá
74,6% ở 10 mốc → median cực mạnh về sai số tuyệt đối. Đây là tính chất của DATA, không
phải lỗi model — và chúng em CHỨNG MINH điều đó bằng số thay vì đoán.

**B4. Tại sao vứt 21/22 feature? Có quá tay không?**
Không — mỗi feature bị vứt đều có bằng chứng số trong `reports/feature_utility.json`:
đo trên **residual đã khử subcategory** (nguyên lý: baseline đã biết category rồi,
feature chỉ có ích nếu thêm thông tin BÊN TRONG phân khúc), bằng drop-column ΔMedAE —
bỏ feature ra retrain mà model TỐT LÊN thì feature đó gây hại. Kiểm chéo 2 lần: ablation
NHÓM ở E2 (thêm cả cụm U1/U2 vào đều tệ đi). Ví dụ đắt nhất: `similar_assets_avg_price`
— SHAP cao nhất bảng (0,72) nhưng bỏ đi MedAE tốt lên 18,45% — "feature quan trọng với
model" ≠ "feature có ích".

**B5. Sao không dùng deep learning / LLM / embedding API?**
(1) Tabular + 6K record: cây gradient boosting là đúng công cụ, DL cần data lớn hơn
nhiều; (2) benchmark phải TÁI LẬP ĐƯỢC — cấm gọi API online trong đường sinh số (luật
v3 §6), mọi thứ offline + seed cố định, train 2 lần ra cùng metric; (3) đã thử lớp
biểu diễn text mạnh dần: độ dài → TF-IDF+SVD → k-NN comps ngữ nghĩa — GATE E0 chứng
minh trần tín hiệu nằm ở DATA (title ngắn), không phải ở model mạnh hay yếu. LLM không
tạo ra thông tin không tồn tại trong 48 ký tự.

**B6. Conformal calibration là gì, sao cần?**
Phase D phát hiện khoảng [P25,P75] của quantile XGBoost chỉ phủ 38% giá thật (danh
nghĩa 50%) — khoảng quá hẹp, tạo cảm giác chắc chắn giả. v3 calibrate 2 đuôi trên val
(kiểu CQR: scale khoảng cách đuôi quanh P50 tới coverage 50%) → coverage val 39%→50,0%,
test 50,3%. Hệ số lưu trong metadata, service áp lúc predict. Đây là sửa lỗi "model
giả vờ tự tin" — quan trọng với sản phẩm gợi ý giá.

**B7. Chống rò rỉ nhãn effort (hours) thế nào?**
`corr(hours, total_paid) = 0,61` — hours gần như là giá viết cách khác, nên nhãn thô
hours/duration/total_paid bị CẤM TUYỆT ĐỐI làm feature giá. Chúng chỉ là TARGET của
effort model phụ (text → predicted_effort), và effort model loại mọi row trùng title
với val/test trước khi fit. Có test riêng: `test_no_actual_effort_leak.py` (4 assert
theo spec v3.1 §C.3).

### Nhóm C — Kết quả & tính trung thực

**C1. Nếu model không thắng thì đề tài đóng góp gì?**
Đóng góp là **phương pháp + hệ thống + kết luận âm tính có bằng chứng**: (1) khung
đánh giá 3 gate với Feature Utility Audit trên residual — tái dùng được cho mọi module
ML của platform; (2) phát hiện định lượng "title ngắn không vượt được phân khúc mịn"
— ai làm pricing trên data tương tự đều cần biết; (3) hệ thống serving production đủ
tầng (cold-start, confidence, guard chống gian lận, nút UX, correction logging) sẵn
sàng nuốt data thật. Một kết quả âm tính được chứng minh chặt vẫn là kết quả khoa học.

**C2. MedAE 346K VND (~$13) có lớn quá không?**
Đặt trong ngữ cảnh: giá điển hình của nhóm là $15–30 (media giá lượng tử ở mốc
$5/$10/$25), phân phối đuôi tới hàng trăm USD. Sai số median ~$13 với chỉ thông tin
"loại + phân khúc + title" là mức trần của data này — bằng chứng: KHÔNG model nào
(6 model, 22 feature) làm tốt hơn ≥10%. Sản phẩm bù bằng KHOẢNG giá + confidence thay
vì một con số giả chính xác.

**C3. Coverage baseline 60,6% — vượt gate [45,55]% thì sao?**
Gate coverage áp cho TẦNG MODEL (điều kiện để bật model), không phải điều kiện của
baseline. Khoảng của baseline là empirical P25/P75 của nhóm — over-cover vì giá lượng
tử hoá (nhiều giá thật rơi ĐÚNG mốc biên, không co được nữa mà không sụp). Lệch về
hướng AN TOÀN (khoảng rộng hơn danh nghĩa) và được khai báo trong notebook 05 §2 thay
vì ép số đẹp.

**C4. Các ngưỡng (10%, [45,55]%, k=10, +2% KEEP) lấy đâu ra?**
Tất cả **chốt trước khi nhìn số** và ghi trong spec (v2 §6.D, v3.1 §A1/§B3) — đây là
điểm phương pháp quan trọng nhất: không có chuyện thấy 8,94% rồi hạ ngưỡng xuống 8%.
XGBoost v3 đạt +8,94% vẫn bị từ chối vì luật là 10% VÀ lift within-subcategory dương
VÀ Spearman ≥ baseline — nó trượt cả 3.

**C5. Kết quả có tái lập được không?**
Có: seed cố định (42) xuyên suốt, mọi hằng số trong `config.py`, artifact ghi
`metadata.json` (dataset_hash, exchange_rate+date, feature_order, conformal_tails),
notebook chạy `nbconvert --execute` từ đầu, 78 test pytest. Chạy lại 2 lần cùng seed
→ cùng metric (đã kiểm ở test determinism của comps).

### Nhóm D — Sản phẩm & API

**D1. Seller mới tinh, catalog trống thì sao (cold-start)?**
Có logic riêng (§8): thiếu toàn bộ seller history → điền default từ metadata (không
magic number), confidence hạ `low`, khoảng giá nới ×1,25 mỗi phía. Nhóm asset chưa từng
có trong train → tầng `rule_based` dùng quantile toàn cục. Không bao giờ crash — có
`test_coldstart.py`.

**D2. Seller bịa mô tả "enterprise system" để đẩy giá thì sao?**
Thiết kế §6B: **text = lời khai, artifact = bằng chứng**. File 3KB + mô tả enterprise
→ lệch percentile >40 → confidence `low`, khoảng nới, giá CAP theo nhánh evidence,
flag `text_evidence_mismatch`; và khi có cờ này, KHÔNG nút bấm nào (kể cả license
Exclusive) đẩy giá vượt cap — có test đúng case này. Chiều ngược (file lớn, mô tả sơ
sài) chỉ nới range vì thiếu thông tin ≠ gian lận. Lớp cuối: giá gợi ý CHỈ hiện cho
seller lúc đăng, cấm UI dùng làm "AI certified price" cho buyer; marketplace_mode chỉ
học từ giá chốt thành công → asset treo giá bịa không bán được thì không lọt vào
training data — hệ thống tự miễn dịch.

**D3. 4 nút bấm là gì, sao không bắt user điền form?**
Nguyên tắc v3: không bắt user gõ thêm bất kỳ trường nào. 4 nút 1 chạm (quy mô S/M/L,
mức hoàn thiện, license, kèm docs/support) được **AI prefill sẵn** từ mô tả — user chỉ
sửa nếu sai, không bấm gì vẫn ra giá. Nút "lời khai" chỉ dịch điểm gợi ý bên trong
[P25,P75] (không phá khoảng); nút "điều khoản bán" đổi bản chất món hàng nên nhân cả
khoảng theo hệ số công khai. Mỗi lần user sửa prefill = 1 label miễn phí được log lại
(`corrections.jsonl`) làm training data tương lai.

**D4. Latency có đạt yêu cầu <500ms của platform không?**
Serving hiện tại là tra bảng quantiles nhóm + parser regex + phép nhân — sub-millisecond;
artifact load 1 lần lúc startup (singleton). Nhánh model XGBoost (khi bật lại) cũng chỉ
là 3 lần predict trên 1 hàng — vài ms. Không có network call nào trong đường predict.

**D5. Module này nối với phần còn lại của platform thế nào?**
Nằm trong `ai-service` (FastAPI) cùng Module 3, mount `/api/v1/pricing`; asset-service
gọi qua API Gateway khi seller đăng asset. `/test-ui` demo end-to-end: upload code →
detection (Module 3) → preset điền thông tin → suggest-price. `asset_type` FDASmart
map sang phân khúc proxy qua `PROXY_ANCHORS` (config).

### Nhóm E — Hướng phát triển

**E1. Bao giờ model "thật" được bật?**
Điều kiện ghi sẵn trong kiến trúc: ≥300 giao dịch thật/asset_type → retrain
`marketplace_mode`. Lúc đó 3 thứ đang "ngủ" tham chiến: (1) evidence features từ
artifact thật (LOC, file size, polycount...) — thứ seller không bịa được; (2) mô tả
dài + comps k-NN ngữ nghĩa (hạ tầng `comps.py` đã có, test sẵn); (3) corrections từ
nút bấm làm nhãn declared thật. Luật vẫn giữ: model chỉ được serve khi thắng baseline
≥10% trên metric quyết định.

**E2. Nếu làm lại từ đầu, làm gì khác?**
Chạy Feature Utility Audit (E0.5) TRƯỚC v2 — nó sẽ tiết kiệm toàn bộ công xây
`similar_assets_avg_price` và chỉ ra từ đầu rằng cần subcategory. Bài học đã ghi vào
spec v3.1 như một nguyên lý: *một feature chỉ có ích nếu thêm thông tin bên trong
phân khúc*.

---

## 7. BẢNG SỐ TRA CỨU NHANH (khi bị hỏi dồn)

| Con số | Giá trị | Nguồn |
|---|---|---|
| Label sạch tổng / benchmark chính | 614.295 / 6.075 (fiverr_offers) | ingest_log.json |
| Split | train 433K · val 92K · test 89K (bench: 4.252/911/912) | ingest_log.json |
| Phương sai giải thích bởi category / +subcategory | 5,9% / 26,5% | signal_audit.json |
| Oracle probe vs category / vs subcategory | +12,49% / **−16,65%** | signal_audit.json |
| Giá lượng tử hoá 10 mốc | 74,6% | signal_audit.json |
| Feature KEEP / DROP | 1 (`subcategory`, +5,29%) / 21 | feature_utility.json |
| `similar_assets_avg_price` drop-column | **−18,45%** (gây hại) | feature_utility.json |
| corr(hours, total_paid) | 0,612 thô / 0,459 log | feature_utility.json |
| MedAE: median_sub / XGB v3 / kNN | 346.580 / 315.593 (+8,94%) / 346.840 | metrics_v3.json |
| Lift within-subcategory XGB v3 / kNN | −9,46% / −33,2% | metrics_v3.json |
| Coverage sau conformal: XGB / kNN / baseline | 50,3% / 51,5% / 60,6% | metrics_v3.json |
| Conformal val: trước → sau | 39,0% → 50,0% | models/metadata.json |
| v2: XGBoost vs median-category (MAE test) | +2,03% (luật cần ≥10%) | metrics.json |
| Test pytest / notebook | 78 xanh / 6 notebook nbconvert sạch | pytest, notebooks/ |
| Serving | `median_subcategory_baseline`, confidence trần medium | metadata.json, /health |
