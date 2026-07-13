# Module 2 — AI Pricing (FDASmart) — **v3 UPGRADE: thoát khỏi "median theo category"**
## Delta spec cho Claude Code — đọc SAU `02_AI_PRICING_v2.md` (mọi luật v2 vẫn hiệu lực)

> **Bối cảnh:** Sau khi chạy hết Phase A–D của v2, kết quả benchmark: **median_category_baseline thắng XGBoost** (không đạt luật MAE giảm ≥10%). Theo luật §6.D của v2, hệ thống đang serve baseline — kết quả HỢP LỆ nhưng chưa "thông minh": giá gợi ý gần như chỉ phụ thuộc category.
>
> **Mục tiêu v3:** model phải nắm được **độ phức tạp, thời gian/công sức làm, quy mô dự án** — nhưng **KHÔNG bắt user nhập thêm form**. Mọi tín hiệu mới phải suy ra từ những gì user vốn đã nhập khi đăng asset: `asset_type`, `title`, `description`, file upload.
>
> **Luật bất di bất dịch kế thừa v2:** metric chính chỉ trên data thật; split group-aware; mọi thống kê/encoder/k-NN fit CHỈ trên train; synthetic không vào bảng metric; báo khoảng giá + confidence; R²>0.95 = cờ đỏ rò rỉ.

---

## 0. CHẨN ĐOÁN — VÌ SAO XGBOOST THUA MEDIAN-CATEGORY (đọc trước khi code)

Bốn nguyên nhân giả thuyết, mỗi cái PHẢI được xác nhận/bác bỏ bằng số trong notebook 04 (§2):

1. **`similar_assets_avg_price` (LOO theo category) ≈ chính baseline.** Feature "mạnh nhất" của model là trung bình giá theo category → model chỉ học lại median-category với thêm noise. Không có lý do gì để nó thắng baseline.
2. **Không feature nào mô tả "job này thực chất là gì".** Trong cùng category, `seller_rating`/`seller_reviews_count`/`description_length` gần như trực giao với giá. Tín hiệu phân biệt "landing page 1 trang" với "hệ thống e-commerce" nằm trong **văn bản title/description** — pipeline v2 vứt bỏ hoàn toàn (chỉ giữ độ dài).
3. **Giá Fiverr/Upwork bị lượng tử hoá** ($5/$10/$25/$50…): phân phối co cụm quanh vài mốc → median cực mạnh về MAE, regression khó thắng.
4. **Category quá thô.** Nếu chỉ dùng category top-level, phần lớn phương sai giá nằm ở subcategory (dataset `kirilspiridonov/freelancers-offers-on-fiverr` CÓ cột subcategory).

**Suy luận chốt:** muốn thắng baseline thì tín hiệu mới phải đến từ (a) **văn bản mô tả** (độ phức tạp, quy mô) và (b) **effort/thời gian** học được từ data có nhãn thời gian thật — không phải từ việc bắt user điền thêm.

**ĐÃ XÁC NHẬN bởi audit đối kháng Phase D (số thật):**
- Nguyên nhân #1 XÁC NHẬN mạnh hơn dự đoán: ablation bỏ `similar_assets_avg_price` MAE còn **tốt hơn** (7,21M < 7,35M) — feature này không chỉ vô dụng mà còn gây hại nhẹ ở bootstrap. U1 thay nó là bắt buộc, không phải tuỳ chọn.
- Nguyên nhân #2 phù hợp: XGBoost chỉ hơn median 2,03% — model gần như không có thông tin gì ngoài category.
- **Nghi phạm MỚI (audit chưa kiểm):** R² thang VND **âm cho cả baseline** (median −0,055) + MAE ~7,3 triệu VND → phương sai bị đuôi dài chi phối, khả năng cao do **trộn 4 nguồn label không đồng nhất** (budget dự án Upwork hàng nghìn USD vs giá gói Fiverr $5–$100). Kiểm bắt buộc ở GATE E0 mục 5–7.
- Coverage quantile 38,15% → phải conformal-calibrate trước khi bật lại tầng model (§4).
- TF-IDF **title** đã thử trên val cho cải thiện mỏng (1,88% vs 1,14%) → tín hiệu ở title ngắn là ít; oracle probe của GATE E0 phải dùng **title + description đầy đủ** mới kết luận được trần tín hiệu text.

---

## 1. NGUỒN TÍN HIỆU ĐÃ XÁC MINH TRONG DATA THẬT (không cần user nhập)

| Tín hiệu người dùng muốn | Nguồn trong data đã có | Cách khai thác |
|---|---|---|
| Độ phức tạp | `title` + `description` (Fiverr/Upwork đều có) | Text features + embedding comps (§3 U1, U2) |
| Thời gian làm / effort | Upwork 2024 (50K) có cột **duration** ("1 to 3 months") + **workload** ("<30 hrs/week"); Contracts 1.3M có **hours** thật | Effort model 2 tầng (§3 U2b) |
| Quy mô dự án | Số deliverables/số lượng trong text ("5 pages", "3 concepts"), scope words | Deterministic parser (§3 U2a) |
| Phân khúc mịn hơn | Cột **subcategory** (Fiverr offers dataset) | Feature + baseline nâng cấp (§3 U3) |

> Claude Code phải VERIFY tên cột thật của từng dataset trong notebook 04 trước khi dùng (đúng tinh thần v2 §3.1). Cột không tồn tại → ghi nhận và bỏ, cấm bịa.

---

## 2. GATE E0 — SIGNAL AUDIT (bắt buộc TRƯỚC khi viết feature mới)

📓 `notebooks/04_signal_audit.ipynb` — trả lời: *"trong data này, có tồn tại tín hiệu vượt category không?"* Nếu không có thì mọi feature engineering đều vô ích — phải biết trước khi tốn công.

1. **Variance decomposition:** % phương sai `log1p(price)` giải thích được bởi category, rồi bởi subcategory (R² của groupby-mean trên train, đánh giá trên val). → Cho biết trần cải thiện khi chỉ làm mịn phân khúc.
2. **Oracle text probe (trần tín hiệu văn bản):** TF-IDF(title+description) → k-NN (k=10, cosine, fit trên TRAIN) → dự đoán = median giá của k comps. So MAE với median-category trên val.
   - Probe **thắng** median-category → văn bản CÓ tín hiệu → làm tiếp U1/U2.
   - Probe **thua** → trần tín hiệu text thấp trong data proxy này → DỪNG, báo cáo trung thực, chỉ triển khai U3 (subcategory median + range) và ghi giới hạn vào README/thesis.
3. **Kiểm lượng tử hoá giá:** % record trùng đúng 10 mốc giá phổ biến nhất. >60% → ghi rõ MAE khó giảm sâu, cân nhắc thêm metric xếp hạng (Spearman giữa giá dự đoán và giá thật) để chứng minh model "hiểu" thứ tự đắt/rẻ dù MAE sát nhau.
4. **Ablation chẩn đoán nguyên nhân #1:** đã có từ audit Phase D (7,21M < 7,35M) — chỉ cần dẫn lại số, không chạy lại.
5. **Per-source breakdown (nghi phạm chính sau audit):** MAE/**MedAE/MAPE** + histogram log-price **riêng từng nguồn** (fiverr_gigs, fiverr_offers, upwork_2024, hashiromer). Nếu MAE pooled bị 1–2 nguồn đuôi dài chi phối → benchmark đang đo "đoán budget dự án Upwork" chứ không phải "định giá gói sản phẩm". Khi đó benchmark chính chuyển về **một nguồn nhất quán gần bài toán asset nhất** (Fiverr gig, đúng ưu tiên v2 §3.1), pooled chỉ báo phụ.
6. **Cross-Upwork dedup:** `hashiromer` và `upwork_2024` cùng scrape Upwork — kiểm job trùng giữa 2 dataset rơi 2 phía train/test (fuzzy match title, không chỉ exact title+giá).
7. **Chốt lại bộ metric:** với đuôi dài, R² thang VND gần vô nghĩa (Phase D: âm cho cả baseline) → metric chính v3 = **MedAE + MAPE + Spearman + within-category lift**; MAE/R² giữ để tham chiếu v2.

> 🔴 **CHECKPOINT E0** — DỪNG, báo Tuấn 4 con số trên + khuyến nghị đi tiếp nhánh nào.

---

## 3. BA NÂNG CẤP (đã suy luận & chọn — làm theo thứ tự ưu tiên)

### U1 — Comps ngữ nghĩa (k-NN embedding) thay cho `similar_assets_avg_price` ⭐ ưu tiên 1
Đổi định nghĩa "asset tương tự": không phải *cùng category* mà là *mô tả giống nhau nhất*.
- `src/features/comps.py`: encode `title + description` bằng **TF-IDF → TruncatedSVD(256)** (mặc định, offline, tái lập được; sentence-transformers local là tuỳ chọn nếu có sẵn model offline — CẤM gọi embedding API online cho số benchmark).
- Index k-NN (cosine) fit **CHỈ trên train**. Feature cho mỗi record: `comps_median_price`, `comps_p25`, `comps_p75`, `comps_mean_distance`, `n_comps_close` (số comps có similarity > ngưỡng).
- **No-leakage:** record thuộc val/test chỉ được query vào index train; trong train dùng leave-one-out (loại chính nó). Thêm `tests/test_comps_no_leakage.py`.
- Cold-start FDASmart: ít comps gần → `n_comps_close` thấp → hạ confidence + nới range (khớp logic §8 v2).
- **Giá trị kép:** đây chính là hạ tầng "similar assets" thật cho marketplace sau này, tái dùng tư duy embedding của Module 3 — điểm cộng khi bảo vệ.

### U2 — Feature độ phức tạp / effort suy từ text (user không phải nhập gì)
**U2a. Parser deterministic** — `src/features/text_features.py` (tái lập 100%, không LLM trong đường benchmark):
- `n_deliverables`: đếm số lượng đi kèm danh từ sản phẩm ("5 pages", "3 concepts", "2 revisions").
- `tech_term_count` theo asset_type (mở rộng list §4.3 v2), `scope_score`: từ quy mô lớn (enterprise, full, complete, end-to-end, platform, system) trừ từ quy mô nhỏ (simple, basic, single, small, minor).
- `title_len_tokens`, `desc_len_tokens`, `has_numbers`, `n_bullet_points`.
- Mỗi regex/list từ khoá phải có docstring + unit test (`tests/test_text_features.py`).

**U2b. Effort model 2 tầng** — `src/models/effort_model.py` (đưa "thời gian làm dự án" vào giá):
- Train model phụ: text → effort, dùng nhãn **duration/workload của Upwork 2024** (classification thứ tự: ngắn/vừa/dài) và/hoặc **hours của Contracts 1.3M** (regression log-hours). Nhãn effort là nhãn THẬT, không bịa.
- Output `predicted_effort` trở thành feature của model giá. Fit trên train split của chính fold đó (cấm rò rỉ chéo).
- Nếu Checkpoint E0 cho thấy text không có tín hiệu → bỏ U2b, giữ U2a làm mô tả.

**U2c — UX INPUT: 3–5 NÚT BẤM thay cho form dài (thiết kế chốt)**

Nguyên tắc: KHÔNG bắt user gõ thêm bất kỳ trường text nào. Toàn bộ input bổ sung là **nút bấm 1 chạm**, mỗi nút là một categorical feature có mật độ thông tin giá cao, và **được AI prefill sẵn** từ title/description/artifact — user chỉ bấm sửa nếu thấy sai. User không bấm gì vẫn phải ra giá được.

| # | Nhóm nút | Lựa chọn (1 chạm) | Thông tin AI nhận được |
|---|---|---|---|
| 1 | Loại asset (đã có sẵn trong flow đăng) | Code / Design / Music / 3D | `asset_type` + bộ keyword U2a + bộ evidence extractor §6B tương ứng |
| 2 | Quy mô | S / M / L | `declared_scope`: scope prior + effort prior + phân khúc comps |
| 3 | Mức hoàn thiện | Snippet–Template / Component–Module / Sản phẩm hoàn chỉnh | `declared_completeness` — tín hiệu giá mạnh nhất nhóm declared |
| 4 | License | Personal / Commercial / Exclusive | `license_type` — hệ số giá hợp lệ (đổi bản chất món hàng, không phải lời khai) |
| 5 | Kèm theo | Chỉ file / +Docs / +Docs & support | `bundle_level` — thành phần dịch vụ đi kèm |

Cách nối vào model:
- Mỗi nút = 1 categorical feature trong schema `marketplace_mode` (`declared_scope`, `declared_completeness`, `license_type`, `bundle_level`). Ở `bootstrap_mode` data proxy không có các cột này → mapping gần đúng qua parser U2a (scope words → declared_scope; "full/complete" → completeness...), ghi rõ giới hạn ở notebook.
- **Prefill = dự đoán U2a/U2b + evidence artifact.** Mỗi lần user SỬA nút là một label correction miễn phí → log lại làm training data cho `marketplace_mode` sau này (rẻ mà quý).
- Phân loại theo §6B: nút 4–5 là **điều khoản bán** — đổi món hàng thì đổi giá, được dịch cả khoảng giá. Nút 2–3 là **lời khai về công việc** — chịu mismatch guard §6B như mọi `declared_*` khác.
- API `schemas.py`: các field này là **optional enum**; thiếu → dùng prefill; response ghi rõ nút nào user chọn vs AI đoán (`declared_by: "user" | "ai_prefill"`).

### U3 — Subcategory: feature + baseline nâng cấp (so sánh công bằng)
- Thêm `subcategory` làm feature (target-encode fit trên train).
- **Baseline mới bắt buộc trong bảng: `median_subcategory_baseline`.** Nếu model chỉ thắng median-category thô nhưng thua median-subcategory thì KHÔNG được tuyên bố thắng — thắng baseline yếu là thắng giả.

---

## 4. BENCHMARK v3 & LUẬT QUYẾT ĐỊNH MỚI

📓 `notebooks/05_benchmark_v3.ipynb` (chạy `nbconvert --execute`, số sinh từ `reports/metrics_v3.json`):

| Model | Ghi chú |
|---|---|
| median_category | baseline cũ |
| **median_subcategory** | baseline mới, mạnh hơn |
| **kNN-comps (k=10)** | chính oracle probe, giờ là model ứng viên |
| Linear(log) | tham chiếu |
| XGBoost v2-features | để thấy delta |
| **XGBoost v3-features** (U1+U2+U3) | ứng viên chính |

- Metric: MAE/RMSE/MAPE/R² thang VND trên test + **Spearman** + **within-category MAE lift** (MAE cải thiện so với median NGAY TRONG từng category — đây mới là bằng chứng "thông minh hơn category").
- Ablation từng nhóm: −U1, −U2, −U3.
- **Quantile calibration (sửa lỗi coverage 38,15% từ Phase D):** conformal calibration trên VAL (scale hai đuôi P25/P75 tới coverage val ≈ 50%), báo coverage test trước/sau. Tầng model KHÔNG được bật lại nếu chưa calibrate.
- **Luật chọn model (chốt trước khi nhìn số):**
  1. XGBoost v3 được serve nếu MAE < median_subcategory ≥10% **và** ≤ MAE của kNN-comps.
  2. Nếu kNN-comps thắng XGBoost → **serve kNN-comps**: đơn giản, giải thích tự nhiên ("dựa trên 10 asset giống nhất, giá trung vị X, khoảng P25–P75"), vẫn là AI dựa trên độ tương đồng nội dung — hoàn toàn chấp nhận được với hội đồng.
  3. Không gì thắng median_subcategory ≥10% → serve median_subcategory + range, README ghi giới hạn: *trong data proxy Fiverr/Upwork, tín hiệu ngoài phân khúc là yếu; kỳ vọng cải thiện khi có data giao dịch thật của FDASmart (marketplace_mode)*. Đây vẫn là kết luận khoa học hợp lệ.
- `top_factors` (SHAP) phải cho thấy feature phức tạp/effort/comps xuất hiện — nếu SHAP toàn category thì thừa nhận model chưa vượt phân khúc.

> 🔴 **CHECKPOINT E1** — DỪNG, Tuấn duyệt bảng + chọn model serve theo luật trên.

---

## 5. FILES MỚI / SỬA

```
src/features/comps.py                 # U1: TF-IDF→SVD, k-NN train-only, LOO
src/features/text_features.py        # U2a: parser deterministic + docstring
src/models/effort_model.py           # U2b: text→effort (nhãn duration/hours thật)
src/features/build_features.py       # nối U1/U2/U3 vào pipeline (giữ 2 mode schema)
src/models/evaluate.py               # thêm Spearman + within-category lift → metrics_v3.json
src/api/service.py                   # nếu serve kNN-comps: trả kèm n_comps + khoảng cách
notebooks/04_signal_audit.ipynb      # 🔴 GATE E0
notebooks/05_benchmark_v3.ipynb      # 🔴 GATE E1
tests/test_comps_no_leakage.py
tests/test_text_features.py
tests/test_effort_model.py           # effort fit trên train only; thiếu cột duration → skip có log
src/features/mismatch.py             # §6B: percentile text vs evidence, ngưỡng từ metadata.json
tests/test_mismatch_guard.py         # §6B: bịa complexity → low confidence + cap theo evidence
src/api/schemas.py (sửa)             # U2c: 4 enum optional + declared_by trong response
tests/test_buttons.py                # U2c: không bấm vẫn ra giá; chặn biên lời-khai; hệ số license/bundle
```

## 6. CẤM (bổ sung v3)
- Cấm thêm field text/form bắt buộc cho user. Input bổ sung DUY NHẤT là 3–5 nút bấm §3 U2c, luôn có prefill — user không bấm gì vẫn ra giá được.
- Cấm gọi embedding/LLM API online trong đường tạo số benchmark (không tái lập được).
- Cấm so sánh chỉ với median-category thô sau khi đã có subcategory — phải thắng baseline mạnh nhất.
- Cấm nhảy qua GATE E0: không viết U1/U2 trước khi có số signal audit.
- Cấm diễn giải "model thua baseline" thành thất bại phải giấu — đó là finding hợp lệ, ghi vào thesis.

---

## 6B. CHỐNG BỊA FEATURE (adversarial seller) — bắt buộc cho service

**Mối đe doạ:** seller viết mô tả phóng đại ("enterprise system, kubernetes, full platform") cho một asset nhỏ để đẩy giá gợi ý lên — hoặc ngược lại. Lưu ý: k-NN comps càng "thông minh" theo text thì càng dính đòn này (mô tả giống dự án lớn → comps là dự án lớn → giá cao). Vì vậy:

**Nguyên tắc: TEXT = LỜI KHAI, ARTIFACT = BẰNG CHỨNG. Không bao giờ tin lời khai một mình khi có bằng chứng.**

1. **Phân 2 lớp feature:**
   - `declared_*`: suy từ title/description + nút bấm U2c — seller kiểm soát được, bịa được.
   - `evidence_*`: trích tự động từ **file upload thật** (marketplace_mode): `file_size_kb`, `n_files`; code → LOC/số module/dependency count; design → số layer/artboard; nhạc → duration/số stems; 3D → polycount. Seller khó bịa vì lấy từ artifact.
2. **Mismatch guard** trong `src/api/service.py` + `src/features/mismatch.py`:
   - Chuẩn hoá `complexity_text` và `complexity_evidence` về percentile trong cùng `asset_type` (thống kê từ train, lưu trong `metadata.json`).
   - Lệch quá ngưỡng (vd |Δpercentile| > 40): (a) `confidence="low"`; (b) nới range; (c) **giá gợi ý bám nhánh evidence** — cap tại P75 của comps tính theo evidence, không theo text; (d) trả `flags:["text_evidence_mismatch"]` trong response JSON.
   - Chiều ngược lại (file lớn, mô tả sơ sài) → KHÔNG kéo giá sập, chỉ nới range + gợi ý seller bổ sung mô tả (thiếu thông tin ≠ gian lận).
3. **Nút bấm bị chặn biên theo loại (khớp U2c):** nút *lời khai công việc* (quy mô, mức hoàn thiện) chỉ được dịch điểm gợi ý **bên trong [P25, P75] đã calibrate**; nút *điều khoản bán* (license, bundle) được dịch cả khoảng giá theo hệ số học từ data hoặc quy tắc công khai trong config — vì chúng thay đổi món hàng, không phải phóng đại nó. Khi có cờ mismatch, KHÔNG nút nào được tạo giá vượt cap evidence.
4. **Sản phẩm (quan trọng nhất):** giá gợi ý chỉ hiển thị cho **seller** lúc đăng asset; CẤM UI dùng nó làm "AI certified price" cho buyer. Bịa để lừa công cụ gợi ý thì chỉ tự hại mình (giá sai → không bán được); bịa để lừa buyer mới là rủi ro thật — chặn ở tầng UI/UX, không phải tầng model.
5. **Vòng phản hồi thị trường tự sửa:** `marketplace_mode` retrain CHỈ trên **giao dịch thành công** (giá chốt), CẤM học từ listing price seller tự đặt (gameable + circular). Asset bịa complexity để treo giá cao → không bán được → không lọt vào training data → hệ thống tự miễn dịch dần.
6. **Test:** `tests/test_mismatch_guard.py` — case "file 3KB + mô tả enterprise microservice" phải ra `confidence=low` + flag + giá bám evidence; case "file lớn + mô tả 1 câu" chỉ nới range, không phạt giá.

> **Giới hạn trung thực:** ở `bootstrap_mode` (proxy Fiverr) không có artifact → chỉ có text → đây là mode dễ bị bịa nhất. Guard đầy đủ chỉ hoạt động ở `marketplace_mode` khi có file thật. Ghi rõ vào README + thesis, đừng over-claim.

---

## 7. ORCHESTRATION PROMPT cho Claude Code (copy dán)

```
Đọc 02_AI_PRICING_v2.md rồi 03_AI_PRICING_v3_UPGRADE.md. Mọi luật v2 (no-leakage, group split,
metric trên data thật, synthetic chỉ demo) vẫn hiệu lực.

Phase E0 · SIGNAL AUDIT:
  notebooks/04_signal_audit.ipynb: variance decomposition category/subcategory,
  oracle TF-IDF kNN probe vs median-category, % giá lượng tử hoá, ablation bỏ similar_assets_avg_price.
  -> nbconvert --execute. DỪNG tại 🔴 GATE E0, báo tôi 4 con số + khuyến nghị.

Phase E1 · UPGRADE (chỉ chạy sau khi tôi duyệt E0):
  U1 comps.py (TF-IDF→SVD256, kNN train-only, LOO) + test_comps_no_leakage.py
  U2 text_features.py (parser deterministic) + effort_model.py (nhãn duration/hours thật) + tests
  U2c schemas.py/service.py: 4 nút enum optional (scope/completeness/license/bundle),
      prefill từ U2a+evidence, trả declared_by, log correction; test_buttons.py xanh
  U3 subcategory feature + median_subcategory_baseline
  Retrain XGBoost v3 (point + quantile), evaluate.py thêm Spearman + within-category lift.
  Mismatch guard §6B: mismatch.py + service.py (flags, cap theo evidence) + test_mismatch_guard.py.
  notebooks/05_benchmark_v3.ipynb đủ bảng 6 model + ablation + SHAP.
  -> nbconvert --execute. DỪNG tại 🔴 GATE E1, tôi chọn model serve theo luật §4.

Karpathy: không thêm gì ngoài spec; feature nào SHAP≈0 thì đề xuất bỏ, đừng giữ vì tiếc.
```

---

### Ghi chú cuối (trung thực)
v3 không hứa "XGBoost chắc chắn thắng". v3 bảo đảm 3 điều: (1) mọi tín hiệu phức tạp/effort/quy mô có trong data đều được khai thác mà user không phải gõ thêm; (2) biết TRƯỚC (GATE E0) tín hiệu có tồn tại không, đỡ tốn công vô ích; (3) dù kết cục là kNN-comps hay subcategory-median thắng, hệ thống serve đều giải thích được và số liệu bảo vệ được trước hội đồng. Khi FDASmart có giao dịch thật, toàn bộ khung này retrain sang marketplace_mode — lúc đó các feature `file_size_kb`, `keyword_complexity_score` mới thực sự tham chiến.
