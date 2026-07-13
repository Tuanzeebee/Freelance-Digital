# Module 2 — AI Pricing (FDASmart) — **v3.1**
## Delta spec: FEATURE UTILITY AUDIT + sửa 3 lỗi nội bộ của v3
### Đọc SAU `02_AI_PRICING_v2.md` và `03_AI_PRICING_v3_UPGRADE.md`. Mọi luật v2 + v3 vẫn hiệu lực trừ chỗ v3.1 ghi đè.

> **v3.1 làm 4 việc:**
> 1. **Thêm GATE E0.5 — FEATURE UTILITY AUDIT**: bắt AI trả lời bằng số *"feature nào thực sự có ích cho gợi ý giá, feature nào vứt đi"* — theo tiêu chí **lift BÊN TRONG phân khúc**, không phải tương quan thô.
> 2. **Ghi đè metric quyết định** (sửa mâu thuẫn §2.7 vs §4 của v3).
> 3. **Ghi đè nguồn benchmark chính** = Fiverr gigs (Tuấn đã chốt).
> 4. **Chia Phase E1 thành 3 sub-gate** để làm hết U1→§6B mà không sụp dây chuyền + **bịt lỗ leak `hours`** của U2b.

---

## §A. GHI ĐÈ v3 — 3 QUYẾT ĐỊNH ĐÃ CHỐT (bắt buộc tuân thủ)

### A1. Metric quyết định (ghi đè v3 §4 — chấm dứt mâu thuẫn với v3 §2.7)
v3 §2.7 nói metric chính là MedAE/MAPE/Spearman/lift, nhưng v3 §4 lại ra luật bằng **MAE ≥10%**. Hai chỗ đá nhau. **Chốt:**

| Vai trò | Metric | Ghi chú |
|---|---|---|
| **QUYẾT ĐỊNH** | **MedAE** (test, thang VND) + **within-subcategory MedAE lift** | ngưỡng thắng ≥ **10%** |
| **GATE chặn** | **Spearman** ≥ baseline **và** coverage[P25,P75] sau conformal ∈ **[45%, 55%]** | không đạt → KHÔNG được serve tầng model dù MedAE đẹp |
| Tham chiếu | MAE, RMSE, MAPE, R² | báo cáo, **không** dùng ra luật |

**Lý do (ghi vào notebook):** Phase D cho R² âm cho *cả baseline* + MAE ~7,3 triệu → MAE bị đuôi dài chi phối, dùng nó ra luật là tự phá kết luận. MedAE bền với đuôi dài, phản ánh seller điển hình. Within-subcategory lift là bằng chứng DUY NHẤT cho "thông minh hơn phân khúc".

### A2. Nguồn benchmark chính = **Fiverr gigs** (ghi đè v3 §2.5)
- Bảng benchmark chính (§4 v3, notebook 05) đo **CHỈ trên Fiverr gigs** — nguồn nhất quán nhất với bài toán "định giá một gói/sản phẩm".
- Pooled 4 nguồn + Upwork/contracts → **bảng phụ**, dán kèm để chứng minh vì sao tách nguồn (đó là finding, không phải giấu).
- Toàn bộ split/train/eval của bảng chính chạy lại trên tập Fiverr-gigs (group-aware như cũ). Nếu số record Fiverr-gigs sạch **< 3.000** → DỪNG, báo Tuấn trước khi train (ngưỡng hạ từ 5.000 vì đây là single-source).
- Upwork/contracts **vẫn dùng** làm nguồn nhãn cho **effort model U2b** (nơi cần `duration`/`hours` thật) — nhưng số benchmark giá không lấy từ đó.

### A3. Phạm vi E1 = làm hết v3 (U1, U2a, U2b, U2c, U3, §6B, conformal) — nhưng **chia 3 sub-gate**
Tuấn chọn "làm hết". Chấp nhận, với điều kiện chống scope creep: mỗi sub-gate phải xanh mới đi tiếp, và **feature nào trượt Feature Utility Audit thì BỎ, không kéo sang bước sau vì tiếc**.

```
E0    Signal audit (v3 §2)                          🔴 GATE
E0.5  FEATURE UTILITY AUDIT (v3.1 §B)  ← MỚI        🔴 GATE
E1a   U1 comps + U3 subcategory + conformal          ✅ verify: benchmark lõi + coverage
E1b   U2a parser + U2b effort model                  ✅ verify: FUA lại cho feature mới + test chống leak hours
E1c   U2c nút bấm + §6B mismatch guard               ✅ verify: test_buttons + test_mismatch_guard
E2    Benchmark v3 tổng (notebook 05)               🔴 GATE
```

---

## §B. GATE E0.5 — **FEATURE UTILITY AUDIT** (phần trung tâm của v3.1)
📓 `notebooks/04b_feature_utility.ipynb` → xuất `reports/feature_utility.json`

**Câu hỏi phải trả lời:** *"Trong data thật, feature nào thực sự giúp gợi ý giá — và feature nào chỉ là category viết cách khác?"*

### B0. NGUYÊN LÝ CỐT LÕI (đọc kỹ, đây là bài học từ `similar_assets_avg_price`)
> **Một feature CHỈ có ích nếu nó thêm thông tin BÊN TRONG cùng một subcategory.**
> Baseline đã biết category rồi. Feature nào chỉ tương quan với giá *vì* nó tương quan với category → **giá trị gia tăng bằng 0**, dù tương quan thô có đẹp đến đâu. Đúng thứ đã xảy ra với `similar_assets_avg_price` (ablation bỏ nó MAE còn tốt hơn: 7,21M < 7,35M).

⇒ Mọi phép đo dưới đây làm trên **residual đã khử phân khúc**:
```python
# fit CHỈ trên train
sub_median = train.groupby("subcategory")["log_price"].median()   # fallback category nếu thiếu
y_resid = log_price - sub_median[subcategory]     # phần giá KHÔNG giải thích được bằng phân khúc
```
Đo feature ↔ `y_resid` mới là đo giá trị gia tăng thật.

### B1. Bảng chấm điểm — mỗi feature ứng viên một dòng
Chạy trên **train fit / val evaluate**. **CẤM đụng test** ở gate này.

| Cột | Cách tính | Ý nghĩa |
|---|---|---|
| `fill_rate` | % non-null (theo từng nguồn) | thiếu quá nhiều → vô dụng thực tế |
| `spearman_raw` | Spearman(feature, log_price) | tương quan thô — **dễ đánh lừa** |
| **`spearman_resid`** ⭐ | Spearman(feature, `y_resid`) | **giá trị gia tăng ngoài phân khúc** |
| **`mi_resid`** ⭐ | mutual_info_regression(feature, `y_resid`) | bắt cả quan hệ phi tuyến |
| **`drop_col_ΔMedAE`** ⭐⭐ | retrain XGBoost bỏ đúng feature đó → ΔMedAE trên val | **bằng chứng mạnh nhất**. Δ ≤ 0 (bỏ đi mà tốt lên) → feature GÂY HẠI |
| `perm_importance` | permutation importance trên val | rẻ, kiểm chéo drop-column |
| `shap_mean_abs` | mean\|SHAP\| | để giải thích với hội đồng |
| `redundancy` | \|corr\| lớn nhất với feature khác (cụm r>0.9) | trùng lặp → giữ cái rẻ hơn / khó bịa hơn |
| `gameable` | `declared` / `evidence` / `neutral` (tag tay theo §6B v3) | seller bịa được không |
| `serve_available` | có ở thời điểm seller đăng asset không? | feature không có lúc serve = vô dụng dù đẹp lúc train |

### B2. LEAK SCREEN (chạy TRƯỚC khi tin bất kỳ điểm nào)
Cờ đỏ, mỗi cái phải điều tra chứ không được bỏ qua:
- `spearman_resid` > **0.8** → gần như chắc chắn leak. Feature "biết đáp án".
- `drop_col_ΔMedAE` > **50%** (bỏ một feature mà model sụp) → model là one-feature model, điều tra.
- ⚠️ **`hours` / `total_paid` / `rate` của Contracts 1.3M:** nếu `total_paid ≈ hours × rate` thì `hours` **chính là giá viết cách khác** → **CẤM TUYỆT ĐỐI** dùng `hours` thật làm feature giá. Chỉ được dùng `predicted_effort` (suy từ text). Notebook phải in ra `corr(hours, total_paid)` để chứng minh mình hiểu rủi ro này.
- Bất kỳ feature nào derive từ `price` (kể cả gián tiếp qua groupby) → BLOCKED.

### B3. VERDICT — luật chốt trước khi nhìn số
Mỗi feature nhận đúng một verdict:

| Verdict | Điều kiện |
|---|---|
| **KEEP** | `drop_col_ΔMedAE` ≥ **+2%** (bỏ nó thì tệ đi ≥2%) **và** `serve_available` = true **và** không BLOCKED |
| **WATCH** | ΔMedAE ∈ (0%, 2%) — giữ tạm, review lại ở E2; nếu SHAP ≈ 0 thì bỏ |
| **DROP** | ΔMedAE ≤ 0 (vô dụng hoặc gây hại) **hoặc** `serve_available` = false **hoặc** redundancy r>0.9 với feature tốt hơn |
| **BLOCKED** | dính LEAK SCREEN §B2 |

**Feature `DROP`/`BLOCKED` KHÔNG được đưa vào XGBoost v3.** Karpathy: SHAP≈0 thì bỏ, đừng giữ vì tiếc.

### B4. Ứng viên bắt buộc phải chấm (tối thiểu)
Nhóm v2: `category`, `subcategory`, `description_length`, `seller_rating`, `seller_reviews_count`, `similar_assets_avg_price` *(kỳ vọng DROP — xác nhận lại bằng số)*.
Nhóm U1: `comps_median_price`, `comps_p25`, `comps_p75`, `comps_mean_distance`, `n_comps_close`.
Nhóm U2a: `n_deliverables`, `tech_term_count`, `scope_score`, `title_len_tokens`, `desc_len_tokens`, `has_numbers`, `n_bullet_points`.
Nhóm U2b: `predicted_effort` *(và CHỈ predicted — xem §B2)*.
Nhóm U2c: `declared_scope`, `declared_completeness`, `license_type`, `bundle_level` — **lưu ý:** bootstrap data KHÔNG có 4 cột này; chỉ chấm được bản **mapping gần đúng từ parser U2a**. Ghi rõ đây là proxy-of-proxy, độ tin cậy thấp, không over-claim.

### B5. Output bắt buộc
- `reports/feature_utility.json`: mảng bản ghi đầy đủ các cột §B1 + verdict.
- Notebook in: **bảng xếp hạng theo `drop_col_ΔMedAE` giảm dần** + **scatter `spearman_raw` vs `spearman_resid`** (chỉ ra feature nào "đẹp giả" — cao raw, thấp resid — đây là hình đắt giá nhất để bảo vệ trước hội đồng).
- Một markdown cell **KẾT LUẬN THẲNG**: top-5 feature đáng giữ, danh sách vứt bỏ, và feature nào bất ngờ vô dụng.

> 🔴 **GATE E0.5** — DỪNG. Báo Tuấn: bảng verdict + top-5 + danh sách DROP + cờ đỏ leak. Chờ duyệt mới sang E1a.

---

## §C. SỬA LỖI v3 — U2b không được rò rỉ `hours`

`src/models/effort_model.py` bắt buộc:
1. Nhãn effort (`duration`/`workload` Upwork, `hours` Contracts) chỉ dùng làm **target của effort model**, **không bao giờ** là feature của model giá.
2. Effort model fit trên **train split của chính fold đó**; predict ra `predicted_effort` cho val/test.
3. `tests/test_no_actual_effort_leak.py` (MỚI, bắt buộc):
   - assert `"hours" not in model.feature_names_` và `"duration" not in ...` và `"total_paid" not in ...`
   - assert feature list lúc serve ⊆ feature list lúc train (không có cột nào chỉ tồn tại lúc train)
   - assert `predicted_effort` của một record test được tạo bởi effort model fit trên train, không phải nhãn thật.
4. Nếu cột `duration`/`hours` không tồn tại trong data đã tải → **skip U2b có log rõ ràng**, không bịa nhãn.

---

## §D. ORCHESTRATION PROMPT (copy dán vào Claude Code)

```
Đọc theo thứ tự: 02_AI_PRICING_v2.md → 03_AI_PRICING_v3_UPGRADE.md → 04_AI_PRICING_v3.1_FEATURE_AUDIT.md.
v3.1 GHI ĐÈ v3 ở 3 chỗ: metric quyết định (§A1), nguồn benchmark chính (§A2), chia sub-gate (§A3).
Mọi luật no-leakage của v2/v3 vẫn hiệu lực. Metric chính CHỈ trên data thật. Synthetic không vào bảng metric.

BƯỚC 0: đọc hết, in kế hoạch E0 → E2 dạng "bước → cách verify" + mọi giả định + mọi chỗ mơ hồ.
Chỗ nào mơ hồ ảnh hưởng phương pháp → DỪNG, hỏi tôi. Không tự đoán.

E0 · SIGNAL AUDIT (v3 §2): notebook 04. Bổ sung theo v3.1 §A2: per-source breakdown và
   dựng lại tập benchmark CHỈ TỪ FIVERR GIGS. Fiverr-gigs sạch <3.000 record → DỪNG báo tôi.
   -> nbconvert --execute. DỪNG tại 🔴 GATE E0.

E0.5 · FEATURE UTILITY AUDIT (v3.1 §B): notebook 04b + reports/feature_utility.json.
   Bắt buộc: residualize theo subcategory (§B0); chấm đủ 10 cột §B1; chạy LEAK SCREEN §B2
   (in corr(hours, total_paid)); ra verdict KEEP/WATCH/DROP/BLOCKED theo §B3 cho toàn bộ ứng viên §B4;
   vẽ scatter spearman_raw vs spearman_resid.
   -> DỪNG tại 🔴 GATE E0.5. Báo tôi bảng verdict + top-5 + danh sách DROP + cờ đỏ.

E1a: U1 comps.py (TF-IDF→SVD256, kNN train-only, LOO) + U3 subcategory + median_subcategory_baseline
     + conformal calibration (coverage val ≈50%). Chỉ dùng feature có verdict KEEP/WATCH.
     -> pytest test_comps_no_leakage xanh; in coverage test trước/sau conformal.
E1b: U2a text_features.py + U2b effort_model.py. Chạy LẠI Feature Utility Audit cho feature mới,
     bỏ ngay feature DROP. -> pytest test_text_features, test_effort_model, test_no_actual_effort_leak (§C) xanh.
E1c: U2c 4 nút enum optional + prefill + declared_by; §6B mismatch.py + cap theo evidence + flags.
     -> pytest test_buttons, test_mismatch_guard xanh. Không bấm nút nào vẫn phải ra giá.

E2 · BENCHMARK v3 (notebook 05): bảng 6 model TRÊN FIVERR GIGS (bảng phụ: pooled + per-source).
   Metric quyết định = MedAE + within-subcategory MedAE lift (≥10%); GATE chặn = Spearman ≥ baseline
   và coverage ∈ [45%,55%]. Ablation −U1/−U2/−U3. SHAP top_factors.
   -> nbconvert --execute. DỪNG tại 🔴 GATE E2, tôi chọn model serve theo luật §4 v3 (đã sửa metric theo §A1).

Karpathy: không thêm gì ngoài spec; feature DROP thì bỏ hẳn, đừng giữ vì tiếc; không sửa module khác.
Báo cáo mỗi checkpoint theo format: đã tạo gì / số liệu chính / quyết định cần tôi / cờ đỏ.
```

---

## §E. CẤM (bổ sung v3.1)
- Cấm đưa feature verdict **DROP/BLOCKED** vào model v3.
- Cấm dùng `hours`/`duration`/`total_paid` thật làm feature giá (chỉ `predicted_effort`).
- Cấm chấm feature bằng **tương quan thô** — phải đo trên residual đã khử subcategory (§B0).
- Cấm dùng test set ở GATE E0.5 (audit chạy train-fit / val-eval).
- Cấm ra luật chọn model bằng MAE/R² (đã chứng minh hỏng vì đuôi dài).
- Cấm tuyên bố thắng khi chỉ thắng `median_category` mà thua `median_subcategory`.

---

### Ghi chú cuối
Feature Utility Audit là thứ lẽ ra phải có **trước** v2. Nó biến câu hỏi mơ hồ *"model có thông minh không"* thành câu hỏi trả lời được bằng số: *"feature nào tạo ra giá trị gia tăng ngoài phân khúc, và bao nhiêu phần trăm."* Kể cả khi kết luận cuối là "không feature nào thắng subcategory-median" — đó vẫn là kết quả khoa học bảo vệ được, và nó chỉ đúng hướng đi tiếp: **chờ data giao dịch thật của FDASmart (marketplace_mode)**, nơi `evidence_*` từ artifact thật mới thực sự tham chiến.
