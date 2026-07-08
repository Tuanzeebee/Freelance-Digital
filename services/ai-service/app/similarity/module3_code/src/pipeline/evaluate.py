"""Leakage-free evaluation protocol (spec §6) on Tier-1 labeled pairs.

1. Component scores (winnow/token/ast) are computed per labeled pair.
   The winnow component is computed for every BOILERPLATE_DF_CANDIDATES cutoff:
   fingerprints appearing in >= cutoff distinct corpus docs are "common code"
   (framework scaffolding, getters, contest I/O idioms) and excluded — the
   IDF-style false-positive reduction. The cutoff is TUNED ON VALIDATION like
   every other knob, never chosen by looking at test.
2. Fusion weights + decision threshold + df-cutoff are tuned on VAL ONLY
   (max F1) with the serving-time evidence gate applied: a positive prediction
   needs >= MIN_RARE_SHARED rare shared fingerprints.
3. Metrics are reported on TEST ONLY, including per-group flag rates and a
   similarity-level band table (safe/low/medium/high/very_high precision).
4. F1 ≈ 1.0 is flagged as a red flag (§6.5). Self-generated pairs never enter
   these metrics (ablation.py, §6.6).

Outputs:
  reports/eval_tier1.json — metrics + full parameter/seed dump (§9)
  reports/pair_scores.csv — per-pair components for the Phase D notebook
"""
from __future__ import annotations

import csv
import json
import sys
import time
from collections import defaultdict
from datetime import datetime, timezone

from src import config
from src.core.ast_sim import structure_sequence
from src.core.lsh import FingerprintLSH
from src.core.token_sim import token_similarity
from src.core.winnow import fingerprint_set, winnow
from src.frontend.normalize import normalize
from src.pipeline.ingest import load_jsonl

THRESHOLD_GRID = [round(0.05 + 0.005 * i, 3) for i in range(181)]  # 0.05 .. 0.95
# weight simplex (ast, token, winnow) in 0.1 steps, ast >= 0.2 when present
WEIGHT_GRID = [
    (a / 10, t / 10, w / 10)
    for a in range(2, 7)
    for t in range(1, 9 - a)
    for w in [10 - a - t]
    if w >= 1
]
CUTOFFS = config.BOILERPLATE_DF_CANDIDATES


def _load_common_df() -> dict[int, int]:
    """Corpus document frequency for potentially-common fingerprints."""
    index = FingerprintLSH.load(config.INDEX_DIR / "lsh.pkl")
    min_df = min((c for c in CUTOFFS if c), default=5)
    return {h: len(d) for h, d in index.posting.items() if len(d) >= min_df}


def _component_scores(pairs: list[dict], files: dict[str, dict], common_df: dict[int, int]) -> list[dict]:
    """Attach token/ast + per-cutoff winnow/shared components to each pair."""
    from difflib import SequenceMatcher

    tokens_c: dict[str, list] = {}
    rare_c: dict[str, dict[str, set]] = {}  # fid -> cutoff-key -> rare fp set
    struct_c: dict[str, list | None] = {}

    def rare_sets(fps: set[int]) -> dict[str, set]:
        out = {}
        for c in CUTOFFS:
            out[str(c)] = fps if c is None else {h for h in fps if common_df.get(h, 0) < c}
        return out

    def prep(fid: str) -> bool:
        if fid in tokens_c:
            return True
        f = files.get(fid)
        if f is None:
            return False
        toks, _ = normalize(f["text"], f["lang"])
        tokens_c[fid] = toks
        rare_c[fid] = rare_sets(fingerprint_set(winnow(toks)))
        struct_c[fid] = structure_sequence(f["text"], f["lang"])
        return True

    out = []
    for p in pairs:
        a, b = p["id_a"], p["id_b"]
        if not (prep(a) and prep(b)):
            continue
        wn, shared = {}, {}
        for c in CUTOFFS:
            key = str(c)
            sa, sb = rare_c[a][key], rare_c[b][key]
            inter = len(sa & sb)
            shared[key] = inter
            wn[key] = inter / len(sa | sb) if sa and sb else 0.0
        tok, _ = token_similarity(tokens_c[a], tokens_c[b])
        ast = None
        if struct_c[a] is not None and struct_c[b] is not None:
            ast = SequenceMatcher(None, struct_c[a], struct_c[b], autojunk=False).ratio()
        out.append({**p, "wn": wn, "shared": shared, "token": tok, "ast": ast})
    return out


def _fuse(row: dict, weights: tuple[float, float, float], cutoff_key: str) -> float:
    wa, wt, ww = weights
    wn = row["wn"][cutoff_key]
    if row["ast"] is not None:
        return wa * row["ast"] + wt * row["token"] + ww * wn
    total = wt + ww
    return (wt * row["token"] + ww * wn) / total


def _flag(fused: float, shared: int, t: float) -> bool:
    """Serving-time prediction rule: score + rare-evidence gate."""
    return fused >= t and shared >= config.MIN_RARE_SHARED


def tune_on_val(val_rows: list[dict]):
    best_combo, best_f1 = None, -1.0
    for c in CUTOFFS:
        key = str(c)
        for weights in WEIGHT_GRID:
            scored = [(_fuse(r, weights, key), r["shared"][key], r["label"]) for r in val_rows]
            for t in THRESHOLD_GRID:
                tp = fp = fn = 0
                for s, sh, y in scored:
                    pred = _flag(s, sh, t)
                    if pred and y == 1:
                        tp += 1
                    elif pred:
                        fp += 1
                    elif y == 1:
                        fn += 1
                p = tp / (tp + fp) if tp + fp else 0.0
                rc = tp / (tp + fn) if tp + fn else 0.0
                f1 = 2 * p * rc / (p + rc) if p + rc else 0.0
                if f1 > best_f1:
                    best_combo, best_f1 = (c, weights, t), f1
    return best_combo, best_f1


def evaluate_test(test_rows: list[dict], cutoff, weights, threshold) -> dict:
    key = str(cutoff)
    tp = fp = tn = fn = 0
    group_stats: dict[str, dict] = defaultdict(lambda: {"n": 0, "flagged": 0, "sum": 0.0, "scores": []})
    bands: dict[str, dict] = defaultdict(lambda: {"n": 0, "pos": 0})
    for r in test_rows:
        s = _fuse(r, weights, key)
        flagged = _flag(s, r["shared"][key], threshold)
        g = group_stats[r["group"]]
        g["n"] += 1
        g["flagged"] += int(flagged)
        g["sum"] += s
        g["scores"].append(s)
        band = bands[config.similarity_level(s, threshold)]
        band["n"] += 1
        band["pos"] += int(r["label"] == 1)
        if r["label"] == 1:
            tp += int(flagged); fn += int(not flagged)
        else:
            fp += int(flagged); tn += int(not flagged)

    precision = tp / (tp + fp) if tp + fp else 0.0
    recall = tp / (tp + fn) if tp + fn else 0.0
    f1 = 2 * precision * recall / (precision + recall) if precision + recall else 0.0

    ht = config.HIGH_PRECISION_THRESHOLD
    tp_h = sum(1 for r in test_rows if _fuse(r, weights, key) >= ht and r["label"] == 1)
    fp_h = sum(1 for r in test_rows if _fuse(r, weights, key) >= ht and r["label"] == 0)
    prec_high = tp_h / (tp_h + fp_h) if tp_h + fp_h else None

    per_group = {}
    for name, g in sorted(group_stats.items()):
        scores = sorted(g["scores"])
        entry = {
            "n": g["n"],
            "mean_score": round(g["sum"] / g["n"], 4),
            "median_score": round(scores[len(scores) // 2], 4),
            "flag_rate": round(g["flagged"] / g["n"], 4),
        }
        if name in ("obfuscated", "reimplemented"):
            entry["recall"] = entry.pop("flag_rate")
        per_group[name] = entry

    level_bands = {}
    for name in ("safe", "low", "medium", "high", "very_high"):
        b = bands.get(name)
        if b:
            level_bands[name] = {
                "n": b["n"],
                "true_positive_share": round(b["pos"] / b["n"], 4),
            }

    return {
        "precision": round(precision, 4),
        "recall": round(recall, 4),
        "f1": round(f1, 4),
        f"precision@{ht}": round(prec_high, 4) if prec_high is not None else None,
        f"flagged@{ht}": tp_h + fp_h,
        "confusion_matrix": {"tp": tp, "fp": fp, "tn": tn, "fn": fn},
        "per_group": per_group,
        "level_bands": level_bands,
    }


def main() -> int:
    t0 = time.time()
    files_list = load_jsonl(config.INTERIM_DIR / "files.jsonl") + load_jsonl(
        config.INTERIM_DIR / "files_codenet.jsonl"
    )
    files = {f["id"]: f for f in files_list}
    val = load_jsonl(config.SPLITS_DIR / "val.jsonl")
    test = load_jsonl(config.SPLITS_DIR / "test.jsonl")
    if not val or not test:
        raise SystemExit("splits missing — run the Phase A pipeline first")

    print("[evaluate] loading corpus document frequencies (common-code map) ...")
    common_df = _load_common_df()
    print(f"[evaluate] scoring {len(val)} val + {len(test)} test pairs ...")
    val_rows = _component_scores(val, files, common_df)
    test_rows = _component_scores(test, files, common_df)

    print("[evaluate] tuning df-cutoff + weights + threshold on VAL only (§6.1) ...")
    (cutoff, weights, threshold), val_f1 = tune_on_val(val_rows)
    print(
        f"[evaluate] tuned: df_cutoff={cutoff} weights(ast,token,winnow)={weights} "
        f"threshold={threshold} val_F1={val_f1:.4f}"
    )

    results = evaluate_test(test_rows, cutoff, weights, threshold)

    red_flags = []
    if results["f1"] >= 0.98:
        red_flags.append(
            "F1 >= 0.98 on test: per §6.5 treat as a data-too-easy warning — "
            "inspect the coincidental group before trusting this number."
        )
    coin = results["per_group"].get("coincidental")
    if coin and coin["flag_rate"] > 0.2:
        red_flags.append(
            f"coincidental flag_rate={coin['flag_rate']}: >20% of independent same-problem "
            "solutions get flagged — expect false accusations; threshold/policy review needed."
        )

    report = {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "protocol": "spec v2 §6 — tuned on val only, reported on test only",
        "seed": config.RANDOM_SEED,
        "parameters": {
            "winnow_k": config.WINNOW_K,
            "winnow_w": config.WINNOW_W,
            "minhash_num_perm": config.MINHASH_NUM_PERM,
            "minhash_seed": config.MINHASH_SEED,
            "lsh_threshold": config.LSH_THRESHOLD,
            "top_k": config.TOP_K,
            "fusion_weights_init": config.FUSION_WITH_AST,
            "high_precision_threshold": config.HIGH_PRECISION_THRESHOLD,
            "boilerplate_df_candidates": list(CUTOFFS),
            "min_rare_shared": config.MIN_RARE_SHARED,
            "imports_stripped_in_normalize": True,
        },
        "tuned_weights": {"ast": weights[0], "token": weights[1], "winnow": weights[2]},
        "tuned_threshold": threshold,
        "boilerplate_df_cutoff": cutoff,
        "val_f1": round(val_f1, 4),
        "n_pairs": {"val": len(val_rows), "test": len(test_rows)},
        "test_results": results,
        "red_flags": red_flags,
        "notes": [
            "winnow similarity excludes fingerprints with corpus df >= cutoff "
            "(common code carries no copying evidence); a suspect flag further "
            f"requires >= {config.MIN_RARE_SHARED} rare shared fingerprints.",
            "coincidental/unrelated are negatives by construction; a flagged coincidental "
            "pair is a false positive, i.e. a would-be false accusation (§11.6).",
            "is_suspect != is_violation — violation is decided upstream with on-chain "
            "evidence + dispute flow (§13).",
        ],
    }
    config.REPORTS_DIR.mkdir(exist_ok=True)
    (config.REPORTS_DIR / "eval_tier1.json").write_text(
        json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8"
    )

    key = str(cutoff)
    with open(config.REPORTS_DIR / "pair_scores.csv", "w", newline="", encoding="utf-8") as fh:
        wr = csv.writer(fh)
        wr.writerow(["split", "dataset", "group", "label", "winnow", "token", "ast",
                     "rare_shared", "fused", "level"])
        for split, rows in (("val", val_rows), ("test", test_rows)):
            for r in rows:
                fused = _fuse(r, weights, key)
                wr.writerow(
                    [split, r["dataset"], r["group"], r["label"],
                     round(r["wn"][key], 4), round(r["token"], 4),
                     round(r["ast"], 4) if r["ast"] is not None else "",
                     r["shared"][key], round(fused, 4),
                     config.similarity_level(fused, threshold)]
                )

    print(json.dumps({"test_results": results, "red_flags": red_flags}, indent=2, ensure_ascii=False))
    print(f"[evaluate] done in {time.time() - t0:.1f}s -> reports/eval_tier1.json, reports/pair_scores.csv")
    return 0


if __name__ == "__main__":
    sys.exit(main())
