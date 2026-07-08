"""Central configuration for Module 3 (source code similarity).

All tunable parameters live here (spec §9). Values marked INIT are starting
points that must be re-tuned on the validation split only (spec §6) — never on
test. The tuned values end up in reports/eval_tier1.json, not hard-coded here.
"""
from pathlib import Path

# ---------------------------------------------------------------------------
# Paths
# ---------------------------------------------------------------------------
ROOT = Path(__file__).resolve().parent.parent  # module3_code/

DATA_DIR = ROOT / "data"
INTERIM_DIR = DATA_DIR / "interim"
SPLITS_DIR = DATA_DIR / "splits"
REPORTS_DIR = ROOT / "reports"
INDEX_DIR = DATA_DIR / "index"

# Datasets were downloaded ahead of time to these locations. They are NOT
# moved under data/raw/ (CodeNet is too large to copy); ingest reads in place.
DATASET_PATHS = {
    "irplag": DATA_DIR / "IR-Plag" / "IR-Plag-Dataset" / "IR-Plag-Dataset",
    "conplag": DATA_DIR / "ConPlag" / "conplag" / "versions",
    "soco_train": DATA_DIR
    / "fire14_dataset"
    / "fire14-source-code-training-dataset"
    / "fire14-source-code-training-dataset",
    "soco_test": DATA_DIR
    / "fire14_dataset"
    / "fire14-source-code-test-dataset"
    / "fire14-source-code-test-dataset",
    "codenet": ROOT / "CodeNet_subset" / "Project_CodeNet",
    "gcj": ROOT / "CodeNet_subset" / "gcj-dataset-master",  # reserve, not used in v1 pass
}

# ---------------------------------------------------------------------------
# Reproducibility (§9)
# ---------------------------------------------------------------------------
RANDOM_SEED = 42

# ---------------------------------------------------------------------------
# Winnowing (§9)
# ---------------------------------------------------------------------------
WINNOW_K = 5  # k-gram over normalized tokens; guarantees matches >= k+w-1 = 8 tokens
WINNOW_W = 4  # winnowing window
FINGERPRINT_DIGEST_SIZE = 8  # blake2b digest bytes (64-bit fingerprints)

# ---------------------------------------------------------------------------
# MinHash-LSH — Stage 1 retrieval (§9)
# ---------------------------------------------------------------------------
MINHASH_NUM_PERM = 128
MINHASH_SEED = RANDOM_SEED  # fixed permutations -> reproducible LSH
# Stage-1 knobs tuned on TRAIN positives only (test untouched, §6):
# spec-init threshold=0.4/top_K=20 gave recall@K 0.69 — jaccard-LSH misses
# partial reuse (SOCO) and crowded corpora (IR-Plag ~65 variants/case).
# Hybrid retrieval (LSH ∪ inverted fingerprint index w/ containment, §5)
# at threshold=0.2, top_K=100 reaches 0.976 on train (ceiling 0.989: 10 pairs
# share zero fingerprints at k=5,w=4).
LSH_THRESHOLD = 0.2  # recall-oriented: better to over-retrieve candidates
TOP_K = 100  # candidates passed to Stage 2 (2.4ms/query at corpus 3.5k docs)
LSH_RECALL_TARGET = 0.95  # test_lsh_recall gate: recall@TOP_K on known positives

# ---------------------------------------------------------------------------
# Score fusion — Stage 2 (§9). INIT values, tune on validation only.
# ---------------------------------------------------------------------------
FUSION_WITH_AST = {"ast": 0.4, "token": 0.3, "winnow": 0.3}
FUSION_NO_AST = {"token": 0.5, "winnow": 0.5}
DECISION_THRESHOLD_INIT = 0.57  # INIT only; final value tuned on val (§6)
HIGH_PRECISION_THRESHOLD = 0.8  # for precision@high-threshold reporting


# ---------------------------------------------------------------------------
# Stage-2 verification budget (worst-case latency guard for huge uploads)
# ---------------------------------------------------------------------------
VERIFY_BUDGET_MS = 3000  # soft cap on total Stage-2 verify time per request
VERIFY_MIN_FULL = 3  # always fully verify at least this many candidates
MAX_TEXT_BYTES = 10 * 1024 * 1024  # API upload cap (10MB)
# Safety valve only — sized ABOVE any MAX_TEXT_BYTES upload (~2.3M tokens/10MB
# java) so real uploads are never truncated: a copied block at the END of the
# file must stay visible. meta.truncated_input reports if it ever triggers.
MAX_QUERY_TOKENS = 4_000_000

# ---------------------------------------------------------------------------
# ZIP upload (POST /check/zip) — one archive per request, scanned in memory
# ---------------------------------------------------------------------------
ZIP_MAX_BYTES = 100 * 1024 * 1024  # compressed upload cap (100MB)
ZIP_MAX_UNCOMPRESSED_BYTES = 500 * 1024 * 1024  # zip-bomb guard (declared sizes)
ZIP_MAX_MEMBER_BYTES = MAX_TEXT_BYTES  # per-file cap, same as single /check
ZIP_MAX_FILES = 2_000  # source files scanned per archive
ZIP_TOTAL_BUDGET_MS = 600_000  # soft cap per job (10 min) -> partial result
ZIP_JOB_TTL_S = 3600  # finished job results kept 1h for polling
ZIP_JOB_WORKERS = 2  # concurrent zip jobs (CPU-bound engine underneath)

# Huge-upload handling: above this many query tokens, Stage 2 switches to
# WINDOW MODE — align each candidate only against the query regions that share
# winnowing fingerprints with it (partial-reuse semantics: containment instead
# of whole-file Jaccard, which tends to 0 as the upload grows).
LARGE_QUERY_TOKENS = 20_000
WINDOW_MARGIN = 50  # tokens of context around each shared-fingerprint region
WINDOW_MAX_TOKENS = 8_000  # cap on the assembled window per candidate
MAX_SPANS = 100  # evidence spans returned per match (longest kept)
MAX_STAGE1_RAW_SPANS = 20_000  # guard against span explosion on huge inputs


# ---------------------------------------------------------------------------
# False-positive reduction (boilerplate/common-code suppression)
# ---------------------------------------------------------------------------
# A fingerprint appearing in >= cutoff DISTINCT corpus docs is treated as
# common code (getters, CRUD skeletons, framework scaffolding, contest I/O
# idioms...) and excluded from the winnow similarity. IDF logic without a
# hand-maintained whitelist; the candidate list is tuned on validation (§6).
BOILERPLATE_DF_CANDIDATES = (None, 20, 10, 5)  # None = no suppression
# Evidence gate: a suspect flag additionally requires at least this many RARE
# shared fingerprints — a score built purely from common idioms cannot flag.
MIN_RARE_SHARED = 3


def boilerplate_cutoff() -> int | None:
    """DF cutoff tuned on validation (reports/eval_tier1.json), default 10."""
    import json

    report = REPORTS_DIR / "eval_tier1.json"
    if report.is_file():
        try:
            data = json.loads(report.read_text(encoding="utf-8"))
            if "boilerplate_df_cutoff" in data:
                value = data["boilerplate_df_cutoff"]
                return int(value) if value is not None else None
        except (json.JSONDecodeError, OSError, TypeError, ValueError):
            pass
    return 10


# ---------------------------------------------------------------------------
# Similarity levels (scoring strategy for downstream consumers)
# ---------------------------------------------------------------------------
# Bands are anchored on the validation-tuned decision threshold t:
#   safe      < 0.7*t   — no meaningful overlap
#   low       < t       — some overlap, below the tuned operating point
#   medium    < t+0.15  — flagged; needs human/jury review
#   high      < 0.80    — strong overlap
#   very_high >= 0.80   — measured precision@0.8 ~ 0.97 on test: strong
#                          evidence to open a dispute (never auto-verdict, §13)
def similarity_level(score: float, threshold: float | None = None) -> str:
    t = decision_threshold() if threshold is None else threshold
    if score >= 0.80:
        return "very_high"
    if score >= min(t + 0.15, 0.80):
        return "high"
    if score >= t:
        return "medium"
    if score >= 0.7 * t:
        return "low"
    return "safe"


def fusion_weights() -> dict:
    """Tuned-on-validation fusion weights from reports/eval_tier1.json, else INIT.

    Keeping serving weights in sync with the tuned decision threshold matters:
    the threshold was chosen for THESE weights, not for the init ones.
    """
    import json

    report = REPORTS_DIR / "eval_tier1.json"
    if report.is_file():
        try:
            tw = json.loads(report.read_text(encoding="utf-8")).get("tuned_weights")
            if (
                isinstance(tw, dict)
                and all(isinstance(tw.get(k), (int, float)) for k in ("ast", "token", "winnow"))
                and abs(sum(tw[k] for k in ("ast", "token", "winnow")) - 1.0) < 1e-6
            ):
                return {k: float(tw[k]) for k in ("ast", "token", "winnow")}
        except (json.JSONDecodeError, OSError):
            pass
    return dict(FUSION_WITH_AST)


def decision_threshold() -> float:
    """Tuned-on-validation threshold from reports/eval_tier1.json, else INIT."""
    import json

    report = REPORTS_DIR / "eval_tier1.json"
    if report.is_file():
        try:
            value = json.loads(report.read_text(encoding="utf-8")).get("tuned_threshold")
            if isinstance(value, (int, float)) and 0.0 < value < 1.0:
                return float(value)
        except (json.JSONDecodeError, OSError):
            pass
    return DECISION_THRESHOLD_INIT

# ---------------------------------------------------------------------------
# Split (pair-level, leakage-free)
# ---------------------------------------------------------------------------
SPLIT_FRACTIONS = {"train": 0.70, "val": 0.15, "test": 0.15}

# ---------------------------------------------------------------------------
# Ingest / negative-building knobs (§11)
# ---------------------------------------------------------------------------
# Negative sampling in Tier-1 datasets: unrelated pairs sampled 1:1 with the
# dataset's positive count (bounded below by available files).
SOCO_TEST_UNRELATED_RATIO = 1.0

# CodeNet coincidental recipe (§11)
CODENET_LANGUAGES = {"Java": "java", "C": "c", "C++": "cpp", "Python": "python"}
CODENET_MAX_PROBLEMS = 200  # problems scanned (deterministic order)
CODENET_PAIRS_PER_PROBLEM = 10  # cap so no single problem dominates
CODENET_MAX_FILE_BYTES = 50_000  # skip pathological submissions
CODENET_UNRELATED_PAIRS = 400  # cross-problem easy negatives

# Corpus-only extra languages (detection support; NO labeled pairs -> not in
# eval metrics, Tier-2 "kiểm chứng gián tiếp" per spec §7). Dir name in
# CodeNet -> our lang code. Only languages with data on disk are listed.
CODENET_EXTRA_LANGUAGES = {
    "Go": "go",
    "JavaScript": "javascript",
    "Ruby": "ruby",
    "C#": "csharp",
    "Rust": "rust",
    "Haskell": "haskell",
    "Kotlin": "kotlin",
    "PHP": "php",
    "D": "d",
    "Scala": "scala",
    "OCaml": "ocaml",
}
CODENET_EXTRA_PER_PROBLEM = 3  # Accepted submissions taken per problem
CODENET_EXTRA_MAX_FILES = 800  # per language

# Languages supported by the tokenizer front-end (Phase B)
EXT_LANG = {
    ".py": "python",
    ".java": "java",
    ".c": "c",
    ".h": "c",
    ".cc": "cpp",
    ".cpp": "cpp",
    ".cxx": "cpp",
    ".hpp": "cpp",
    ".js": "javascript",
    ".go": "go",
    ".rb": "ruby",
    ".cs": "csharp",  # no tree-sitter grammar in the pack -> regex tier 2
    ".rs": "rust",
    ".hs": "haskell",
    ".kt": "kotlin",
    ".kts": "kotlin",
    ".php": "php",
    ".d": "d",
    ".scala": "scala",
    ".ml": "ocaml",
    ".mli": "ocaml",
}
