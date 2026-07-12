"""Cấu hình Module 2 — AI Pricing.

Mọi hằng số phương pháp (seed, tỷ giá, ngưỡng lọc, ngưỡng tầng launch) nằm ở đây
— code khác KHÔNG hardcode. Các quyết định do Tuấn chốt 2026-07-11 (spec §12).
"""

from pathlib import Path

SEED = 42

# §12.1 — tỷ giá cố định, model làm việc hoàn toàn bằng VND.
USD_TO_VND = 26_000
EXCHANGE_RATE_DATE = "2026-07-11"

# §4.2 / §12.3 — ngưỡng chuyển tầng launch: rule_based → bootstrap → marketplace.
MIN_REAL_TX_PER_ASSET_TYPE = 300
# §6 Checkpoint A / §12.5 — dưới ngưỡng này KHÔNG được train, phải báo Tuấn.
MIN_CLEAN_LABELS = 5_000

# Schema FDASmart (chỉ dùng cho synthetic + marketplace_mode).
ASSET_TYPES = ["SOURCE_CODE", "DESIGN", "MUSIC", "MODEL_3D"]

# Checkpoint A (Tuấn duyệt 2026-07-11): label chính = 4 nguồn giá niêm yết (đủ category,
# Fiverr có rating). Contracts có total_paid thật nhưng không category/rating → hạ xuống
# nguồn đối chiếu trong benchmark (§3.1), KHÔNG vào training bootstrap.
LABEL_SOURCES = ["fiverr_gigs", "fiverr_offers", "upwork_2024", "upwork_hashiromer"]

# Serving bootstrap: ánh xạ asset_type FDASmart → phân khúc proxy gần nhất trong data
# train (source, category). Đây là quyết định sản phẩm, chỉnh được; category phải tồn tại
# trong train — train.py sẽ ghi thống kê nhóm vào metadata để service kiểm tra.
PROXY_ANCHORS = {
    "SOURCE_CODE": ("fiverr_offers", "Programming & Tech"),
    "DESIGN": ("upwork_2024", "Graphic Design"),
    "MUSIC": ("fiverr_offers", "Music & Audio"),
    "MODEL_3D": ("upwork_2024", "3D Modeling & Rendering"),
}

# §8: cold-start / OOD → nới khoảng giá quanh [P25, P75] thêm 25% mỗi phía + hạ confidence.
COLDSTART_RANGE_WIDEN = 1.25

# Vòng cải thiện feature sau audit A (thí nghiệm trên VAL 2026-07-11, data đã dedup):
# TF-IDF(1-2gram) title + SVD64 giảm MAE val 1,88% vs median (không title: 1,14%);
# objective MAE-oriented không tốt hơn. Nhận title cho artifact; luật §6.D vẫn áp trên test.
USE_TITLE_TFIDF = True

# --- U2c (v3 §3): 4 nút bấm 1 chạm ---
# Nút "điều khoản bán" (license/bundle) ĐỔI bản chất món hàng → được nhân cả khoảng
# giá. Hệ số là QUY TẮC CÔNG KHAI (chưa có data giao dịch để học) — Tuấn chỉnh được;
# marketplace_mode sẽ học lại từ giá chốt thật.
LICENSE_MULTIPLIERS = {"PERSONAL": 1.0, "COMMERCIAL": 1.5, "EXCLUSIVE": 2.5}
BUNDLE_MULTIPLIERS = {"FILE_ONLY": 1.0, "WITH_DOCS": 1.15, "DOCS_SUPPORT": 1.3}
# Nút "lời khai công việc" (quy mô/mức hoàn thiện) CHỈ dịch điểm gợi ý bên trong
# [P25, P75] đã calibrate: mỗi bậc lệch khỏi trung tính dịch fraction này của quãng
# về phía biên tương ứng (§6B.3 — lời khai không được phá khoảng giá).
DECLARED_SHIFT_FRACTION = 0.5
# §6B.2: |Δ percentile| giữa complexity_text và complexity_evidence vượt ngưỡng này
# → mismatch guard (hạ confidence, nới range, cap giá theo evidence).
MISMATCH_DELTA_PCT = 40.0
# Mỗi lần user SỬA nút prefill = 1 label correction miễn phí → log làm training data
# cho marketplace_mode (v3 §3 U2c).
CORRECTIONS_PATH_NAME = "corrections.jsonl"  # đặt trong DATA_DIR (định nghĩa dưới)

# Lọc label (§6.A.2): giá ≤ 0 loại thẳng; dưới PRICE_MIN_USD coi là rác/spam gig;
# trên percentile PRICE_UPPER_Q (tính riêng từng nguồn) coi là ngoại lai đuôi.
# Giải thích + minh chứng phân phối ở notebooks/01_data_evidence.ipynb.
PRICE_MIN_USD = 1.0
PRICE_UPPER_Q = 0.99

# Split group-aware (§0 bug 1): giữ nguyên nhóm seller (không có thì category).
TEST_FRACTION = 0.15
VAL_FRACTION = 0.15  # tính trên phần còn lại sau khi tách test

# Đường dẫn — tất cả tương đối theo module này.
PRICING_DIR = Path(__file__).resolve().parent
DATA_DIR = PRICING_DIR / "data"
INTERIM_DIR = DATA_DIR / "interim"
SPLITS_DIR = DATA_DIR / "splits"
MODELS_DIR = PRICING_DIR / "models"
REPORTS_DIR = PRICING_DIR / "reports"
CORRECTIONS_PATH = DATA_DIR / CORRECTIONS_PATH_NAME

# Nguồn raw (§3.1) — thư mục đúng như Tuấn đã tải, KHÔNG di chuyển.
# value: (thư mục, file dùng làm nguồn chính)
RAW_SOURCES = {
    "contracts": ("Freelance Contracts", "contracts.csv"),
    "fiverr_gigs": ("Fiverr Data Gigs", "fiverr-data-gigs-cleaned.csv"),
    "fiverr_offers": ("Freelancers' offers on Fiverr", "fiverr_clean.csv"),
    "upwork_2024": (
        "Upwork Job Postings Dataset 2024 (50K Records)",
        "upwork-jobs.csv",
    ),
    "upwork_hashiromer": ("Upwork Jobs (hashiromer)", None),  # nhiều CSV, glob *.csv
}

# Kaggle slugs (§3.1) — chỉ dùng khi cần tái tải bằng src/data/download.py.
KAGGLE_SLUGS = {
    "contracts": "asaniczka/freelance-contracts-dataset-1-3-million-entries",
    "fiverr_gigs": "muhammadadiltalay/fiverr-data-gigs",
    "fiverr_offers": "kirilspiridonov/freelancers-offers-on-fiverr",
    "upwork_2024": "asaniczka/upwork-job-postings-dataset-2024-50k-records",
    "upwork_hashiromer": "hashiromer/upwork-jobs",
}
