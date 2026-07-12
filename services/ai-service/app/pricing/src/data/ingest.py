"""Ingest 5 nguồn raw → schema chung → label sạch (fixed-price, VND).

Schema chung (spec §6.A.2, mở rộng v3):
    source, category, subcategory, title, description, description_length,
    seller_rating, seller_reviews_count, price_usd, price_type, seller_id, group_id

Mở rộng v3 (03/04 spec — GIỮ NGUYÊN logic lọc/dedup/seed, chỉ thêm cột):
- `subcategory`: chỉ fiverr_offers có (cột Subcat) — nguồn khác NaN.
- `description`: full text cho U1/U2 (upwork_2024, hashiromer-2025); nguồn khác NaN
  (Fiverr chỉ có title — giới hạn ghi ở notebook 04).
- `data/interim/effort_labels.parquet` (TÁCH khỏi price labels): nhãn effort thật cho
  U2b — duration/engagement (hashiromer-2023) + total_hours (contracts hourly, vốn bị
  LOẠI khỏi price label nên không trùng). total_paid/hourly_rate giữ lại CHỈ để in
  corr leak-screen (v3.1 §B2), CẤM làm feature.

- `price_type`: "fixed" | "hourly" | "unknown". CHỈ "fixed" được vào label (§0.1b).
- `group_id`: khoá chống rò rỉ khi split — seller_id nếu có (contracts: freelancer_id,
  fiverr_gigs: username từ URL), hashiromer dùng client_company_org_uid (buyer lặp lại
  nhiều job → cùng logic rò rỉ). Nguồn không có nhóm nào (fiverr_offers, upwork_2024)
  → NaN, split sẽ stratify theo category (§6.A.3).
- Lọc giá: ≤ 0 loại; < PRICE_MIN_USD coi là rác; > P99 từng nguồn coi là ngoại lai
  (ngưỡng từ config, minh chứng phân phối ở notebooks/01).
- Quy đổi USD→VND theo config.USD_TO_VND (+ ngày) — ghi vào log.

Chạy từ root ai-service:
    python -m app.pricing.src.data.ingest
Ghi ra: data/interim/labels.parquet + reports/ingest_log.json
"""

import json
import re

import numpy as np
import pandas as pd

from app.pricing import config

FINAL_COLS = [
    "source",
    "category",
    "subcategory",
    "title",
    "description",
    "description_length",
    "seller_rating",
    "seller_reviews_count",
    "price_usd",
    "price_type",
    "seller_id",
    "group_id",
]


def _raw_path(name: str):
    folder, main_file = config.RAW_SOURCES[name]
    return config.DATA_DIR / folder / main_file if main_file else config.DATA_DIR / folder


def _parse_count(s: pd.Series) -> pd.Series:
    """'1k+' → 1000, '56' → 56, 'nul' → NaN."""
    s = s.astype(str).str.strip().str.lower()
    k = s.str.endswith(("k+", "k"))
    num = pd.to_numeric(s.str.replace(r"[k+,]", "", regex=True), errors="coerce")
    return num.where(~k, num * 1000)


def _frame(n: int, **cols) -> pd.DataFrame:
    df = pd.DataFrame(index=range(n))
    for c in FINAL_COLS:
        df[c] = cols.get(c, np.nan)
    return df


def load_contracts() -> pd.DataFrame:
    """Contracts 1.3M — giá chốt thật (total_paid). Fixed-price nhận diện bằng:
    không có hourly_rate VÀ total_hours == 0 VÀ total_paid > 0 (hợp đồng trọn gói,
    trả theo milestone). Có rate hoặc có giờ → hourly, loại khỏi label."""
    c = pd.read_csv(_raw_path("contracts"), dtype={"job_id": str, "freelancer_id": str})
    paid = pd.to_numeric(c["total_paid"], errors="coerce")
    rate = pd.to_numeric(c["hourly_rate"], errors="coerce")
    hours = pd.to_numeric(c["total_hours"], errors="coerce").fillna(0)

    price_type = np.where(
        rate.notna() | (hours > 0),
        "hourly",
        np.where(paid > 0, "fixed", "unknown"),
    )
    title = c["job_title"].astype(str)
    return _frame(
        len(c),
        source="contracts",
        title=title.values,
        description_length=title.str.len().values,
        price_usd=paid.values,
        price_type=price_type,
        seller_id=c["freelancer_id"].values,
        group_id=c["freelancer_id"].values,
    )


def load_fiverr_gigs() -> pd.DataFrame:
    """Fiverr gigs 1.3K — giá gói (bản cleaned đã quy PKR→USD bởi tác giả dataset).
    seller username lấy từ Title_URL của bản raw (cùng thứ tự dòng — có verify)."""
    folder, _ = config.RAW_SOURCES["fiverr_gigs"]
    clean = pd.read_csv(config.DATA_DIR / folder / "fiverr-data-gigs-cleaned.csv")
    raw = pd.read_csv(config.DATA_DIR / folder / "fiverr-data-gigs.csv")

    seller = pd.Series(np.nan, index=clean.index, dtype=object)
    if len(raw) == len(clean) and (
        raw["Title"].astype(str).str.strip() == clean["Title"].astype(str).str.strip()
    ).all():
        seller = raw["Title_URL"].astype(str).str.extract(r"fiverr\.com/([^/]+)/")[0]

    title = clean["Title"].astype(str)
    return _frame(
        len(clean),
        source="fiverr_gigs",
        title=title.values,
        description_length=title.str.len().values,
        seller_rating=pd.to_numeric(clean["Average Rating"], errors="coerce").values,
        seller_reviews_count=_parse_count(clean["Number of Reviewers"]).values,
        price_usd=pd.to_numeric(clean["Price (USD)"], errors="coerce").values,
        price_type="fixed",
        seller_id=seller.values,
        group_id=seller.values,
    )


def load_fiverr_offers() -> pd.DataFrame:
    """Fiverr offers 6.2K — giá niêm yết gói (USD đã quy đổi bởi tác giả dataset),
    có category 7 nhóm + stars/votes ('nul' → NaN)."""
    o = pd.read_csv(_raw_path("fiverr_offers"), encoding="latin-1")
    o.columns = ["idx", "category", "subcat", "name", "price", "stars", "votes"]
    title = o["name"].astype(str)
    return _frame(
        len(o),
        source="fiverr_offers",
        category=o["category"].astype(str).values,
        subcategory=o["subcat"].astype(str).values,
        title=title.values,
        description_length=title.str.len().values,
        seller_rating=pd.to_numeric(
            o["stars"].replace("nul", np.nan), errors="coerce"
        ).values,
        seller_reviews_count=_parse_count(o["votes"]).values,
        price_usd=pd.to_numeric(o["price"], errors="coerce").values,
        price_type="fixed",
    )


_UPWORK_CAT_RE = re.compile(r"Category:\s*([^\n]+?)(?=Skills:|Posted On:|Country:|$)")


def load_upwork_2024() -> pd.DataFrame:
    """Upwork 50K — budget fixed-price của job posting (buyer-side, không có seller).
    Category nhúng trong description ('Category: X') — extract regex, coverage ~100%."""
    u = pd.read_csv(_raw_path("upwork_2024"))
    desc = u["description"].astype(str)
    price_type = np.select(
        [u["is_hourly"] == True, u["is_hourly"] == False],  # noqa: E712 — cột có NaN
        ["hourly", "fixed"],
        default="unknown",
    )
    return _frame(
        len(u),
        source="upwork_2024",
        category=desc.str.extract(_UPWORK_CAT_RE)[0].str.strip().values,
        title=u["title"].astype(str).values,
        description=desc.values,
        description_length=desc.str.len().values,
        price_usd=pd.to_numeric(u["budget"], errors="coerce").values,
        price_type=price_type,
    )


def load_upwork_hashiromer() -> pd.DataFrame:
    """Hashiromer — 3 file 2023 (schema type/amount_amount, có category + buyer org uid
    làm group) + 1 file 2025 (schema khác: job_type/job_fixed_price, có description)."""
    folder = _raw_path("upwork_hashiromer")
    parts = []
    for f in sorted(folder.glob("*.csv")):
        h = pd.read_csv(f, low_memory=False)
        if "amount_amount" in h.columns:  # schema 2023
            title = h["title"].astype(str)
            parts.append(
                _frame(
                    len(h),
                    source="upwork_hashiromer",
                    category=h["occupations_category_pref_label"].values,
                    title=title.values,
                    description_length=title.str.len().values,
                    price_usd=pd.to_numeric(h["amount_amount"], errors="coerce").values,
                    price_type=np.where(h["type"] == "fixed_budget", "fixed", "hourly"),
                    group_id=h["client_company_org_uid"].astype(str).values,
                )
            )
        elif "job_fixed_price" in h.columns:  # schema 2025
            desc = h["description"].astype(str)
            parts.append(
                _frame(
                    len(h),
                    source="upwork_hashiromer",
                    title=h["title"].astype(str).values,
                    description=desc.values,
                    description_length=desc.str.len().values,
                    price_usd=pd.to_numeric(h["job_fixed_price"], errors="coerce").values,
                    price_type=np.where(h["job_type"] == "FIXED", "fixed", "hourly"),
                )
            )
    return pd.concat(parts, ignore_index=True)


LOADERS = {
    "contracts": load_contracts,
    "fiverr_gigs": load_fiverr_gigs,
    "fiverr_offers": load_fiverr_offers,
    "upwork_2024": load_upwork_2024,
    "upwork_hashiromer": load_upwork_hashiromer,
}


def build_labels() -> tuple[pd.DataFrame, dict]:
    """Chuẩn hoá mọi nguồn, lọc label fixed-price sạch, quy VND. Trả (labels, log)."""
    kept_parts, log = [], {
        "exchange_rate": config.USD_TO_VND,
        "exchange_rate_date": config.EXCHANGE_RATE_DATE,
        "price_min_usd": config.PRICE_MIN_USD,
        "price_upper_quantile": config.PRICE_UPPER_Q,
        "sources": {},
    }
    for name, loader in LOADERS.items():
        df = loader()
        n_raw = len(df)
        n_hourly = int((df["price_type"] == "hourly").sum())
        n_unknown = int((df["price_type"] == "unknown").sum())

        fixed = df[df["price_type"] == "fixed"].copy()
        valid = fixed[fixed["price_usd"] > 0]
        n_nonpos = len(fixed) - len(valid)
        above_min = valid[valid["price_usd"] >= config.PRICE_MIN_USD]
        n_below_min = len(valid) - len(above_min)
        p99 = float(above_min["price_usd"].quantile(config.PRICE_UPPER_Q))
        kept = above_min[above_min["price_usd"] <= p99]
        n_outlier = len(above_min) - len(kept)

        # khử trùng lặp (audit Phase A): cùng gig/job bị scrape nhiều lần có thể nằm
        # vắt qua 2 split → rò rỉ. Khoá = title chuẩn hoá + giá (+ group_id nếu có,
        # để không xoá nhầm 2 giao dịch thật khác seller trùng tên+giá).
        dup_key = (
            kept["title"].astype(str).str.strip().str.lower()
            + "|"
            + kept["price_usd"].astype(str)
            + "|"
            + kept["group_id"].fillna("").astype(str)
        )
        n_dup = int(dup_key.duplicated().sum())
        kept = kept[~dup_key.duplicated().to_numpy()]

        log["sources"][name] = {
            "raw": n_raw,
            "dropped_hourly": n_hourly,
            "pct_hourly": round(100 * n_hourly / n_raw, 2),
            "dropped_unknown_type": n_unknown,
            "dropped_price_nonpositive_or_nan": n_nonpos,
            "dropped_below_min_usd": n_below_min,
            "p99_threshold_usd": round(p99, 2),
            "dropped_outlier_above_p99": n_outlier,
            "dropped_duplicates": n_dup,
            "kept": len(kept),
        }
        kept_parts.append(kept)

    labels = pd.concat(kept_parts, ignore_index=True)
    labels["price_vnd"] = labels["price_usd"] * config.USD_TO_VND
    log["total_clean_labels"] = len(labels)
    log["meets_min_threshold"] = bool(len(labels) >= config.MIN_CLEAN_LABELS)
    return labels, log


def build_effort_labels() -> pd.DataFrame:
    """Nhãn effort THẬT cho U2b (v3 §3, v3.1 §C) — file riêng, không đụng price labels.

    - hashiromer-2023: `duration` (4 lớp thứ tự: <1 tháng … >6 tháng) + `engagement`
      (workload/tuần, ~44% NaN). Upwork 2024 KHÔNG có 2 cột này (đã verify 2026-07-12,
      trái giả định v3 §1 — ghi nhận, không bịa).
    - contracts: `total_hours` > 0 (hợp đồng hourly — các row này bị LOẠI khỏi price
      label nên không giao với benchmark giá). total_paid/hourly_rate giữ CHỈ cho
      leak-screen corr(hours, total_paid) ở notebook 04b, CẤM làm feature (§B2).
    Dedup theo (source, title chuẩn hoá, nhãn) để cùng một job scrape lặp không vắt
    qua 2 phía split của effort model.
    """
    parts = []

    folder = _raw_path("upwork_hashiromer")
    for f in sorted(folder.glob("*.csv")):
        h = pd.read_csv(f, low_memory=False)
        if "duration" in h.columns and "title" in h.columns:
            parts.append(
                pd.DataFrame(
                    {
                        "source": "upwork_hashiromer",
                        "title": h["title"].astype(str),
                        "duration": h["duration"],
                        "engagement": h["engagement"],
                        "total_hours": np.nan,
                        "total_paid": np.nan,
                        "hourly_rate": np.nan,
                    }
                )
            )

    c = pd.read_csv(_raw_path("contracts"), dtype={"job_id": str})
    hours = pd.to_numeric(c["total_hours"], errors="coerce")
    hourly = c[hours > 0]
    parts.append(
        pd.DataFrame(
            {
                "source": "contracts",
                "title": hourly["job_title"].astype(str),
                "duration": np.nan,
                "engagement": np.nan,
                "total_hours": hours[hours > 0],
                "total_paid": pd.to_numeric(hourly["total_paid"], errors="coerce"),
                "hourly_rate": pd.to_numeric(hourly["hourly_rate"], errors="coerce"),
            }
        )
    )

    effort = pd.concat(parts, ignore_index=True)
    # pandas 3: astype(str) GIỮ NaN (không thành "nan") → phải fillna trước khi ghép key,
    # nếu không cả key thành NaN và duplicated() xoá sạch.
    dup_key = (
        effort["source"]
        + "|"
        + effort["title"].fillna("").str.strip().str.lower()
        + "|"
        + effort["duration"].fillna("").astype(str)
        + "|"
        + effort["total_hours"].fillna(-1.0).astype(str)
    )
    return effort[~dup_key.duplicated().to_numpy()].reset_index(drop=True)


def make_splits(labels: pd.DataFrame) -> dict[str, pd.DataFrame]:
    """Split train/val/test group-aware (§0 bug 1, §6.A.3).

    - Row có group_id (contracts, fiverr_gigs, hashiromer-2023): GroupShuffleSplit —
      một seller/org KHÔNG bao giờ xuất hiện ở 2 split (chặn rò rỉ seller history).
    - Row không có group (fiverr_offers, upwork_2024, hashiromer-2025): mỗi row là
      một seller/job độc lập → stratified theo source|category để giữ phân phối;
      strata hiếm (< 10 row) gộp thành '<source>|rare'.
    Tỷ lệ: test = TEST_FRACTION, val = VAL_FRACTION (tính trên toàn bộ), còn lại train.
    """
    from sklearn.model_selection import GroupShuffleSplit, train_test_split

    labels = labels.reset_index(drop=True)
    labels["row_id"] = labels.index
    val_of_rem = config.VAL_FRACTION / (1 - config.TEST_FRACTION)

    has_group = labels[labels["group_id"].notna()].copy()
    no_group = labels[labels["group_id"].isna()].copy()
    parts: dict[str, list[pd.DataFrame]] = {"train": [], "val": [], "test": []}

    if len(has_group):
        # tránh trùng id giữa các nguồn (freelancer_id vs username vs org uid)
        groups = has_group["source"] + ":" + has_group["group_id"].astype(str)
        gss = GroupShuffleSplit(
            n_splits=1, test_size=config.TEST_FRACTION, random_state=config.SEED
        )
        rem_idx, test_idx = next(gss.split(has_group, groups=groups))
        rem, test = has_group.iloc[rem_idx], has_group.iloc[test_idx]
        gss2 = GroupShuffleSplit(
            n_splits=1, test_size=val_of_rem, random_state=config.SEED
        )
        tr_idx, val_idx = next(gss2.split(rem, groups=groups.iloc[rem_idx]))
        parts["train"].append(rem.iloc[tr_idx])
        parts["val"].append(rem.iloc[val_idx])
        parts["test"].append(test)

    if len(no_group):
        strata = no_group["source"] + "|" + no_group["category"].fillna("na")
        rare = strata.map(strata.value_counts()) < 10
        strata = strata.where(~rare, no_group["source"] + "|rare")
        rem, test = train_test_split(
            no_group,
            test_size=config.TEST_FRACTION,
            stratify=strata,
            random_state=config.SEED,
        )
        tr, val = train_test_split(
            rem,
            test_size=val_of_rem,
            stratify=strata.loc[rem.index],
            random_state=config.SEED,
        )
        parts["train"].append(tr)
        parts["val"].append(val)
        parts["test"].append(test)

    return {k: pd.concat(v, ignore_index=True) for k, v in parts.items()}


def main() -> None:
    labels, log = build_labels()
    config.INTERIM_DIR.mkdir(parents=True, exist_ok=True)
    config.SPLITS_DIR.mkdir(parents=True, exist_ok=True)
    config.REPORTS_DIR.mkdir(parents=True, exist_ok=True)
    labels.to_parquet(config.INTERIM_DIR / "labels.parquet", index=False)

    effort = build_effort_labels()
    effort.to_parquet(config.INTERIM_DIR / "effort_labels.parquet", index=False)
    log["effort_labels"] = {
        "rows": len(effort),
        "with_duration": int(effort["duration"].notna().sum()),
        "with_hours": int(effort["total_hours"].notna().sum()),
    }

    splits = make_splits(labels)
    log["splits"] = {}
    for name, df in splits.items():
        df.to_parquet(config.SPLITS_DIR / f"{name}.parquet", index=False)
        log["splits"][name] = {
            "rows": len(df),
            "per_source": df["source"].value_counts().to_dict(),
        }

    (config.REPORTS_DIR / "ingest_log.json").write_text(
        json.dumps(log, indent=2, ensure_ascii=False)
    )
    print(json.dumps(log, indent=2, ensure_ascii=False))
    print(f"\nGhi {len(labels)} label sạch → {config.INTERIM_DIR / 'labels.parquet'}")
    print(f"Splits → {config.SPLITS_DIR}")


if __name__ == "__main__":
    main()
