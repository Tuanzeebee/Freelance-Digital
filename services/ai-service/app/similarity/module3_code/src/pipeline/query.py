"""Query pipeline: one file vs the whole indexed corpus (spec §1, §5).

Stage 1: hybrid retrieval -> top-K candidates (logged, §5).
Stage 2: verification on PRECOMPUTED candidate streams (no re-parsing):
  - exact winnow scores from per-doc fingerprint sets stored in the index;
  - token alignment on int-id streams with SequenceMatcher upper-bound pruning
    (real_quick_ratio/quick_ratio) — a candidate that cannot beat the current
    best is never fully aligned;
  - AST structural ratio on precomputed node-type id streams;
  - a soft time budget (config.VERIFY_BUDGET_MS) caps worst-case latency and
    `meta.budget_exhausted` reports when it cut verification short.

Huge uploads (> LARGE_QUERY_TOKENS) switch to WINDOW MODE:
  - the FULL token stream is fingerprinted (never truncated below
    MAX_QUERY_TOKENS — a copied block at the END of a 10MB file must be seen);
  - `winnow_select` works on plain arrays (no per-k-gram objects) and the
    MinHash pass is skipped (whole-file Jaccard ~ 0 by construction);
  - each candidate is aligned only against the query regions sharing
    fingerprints with it; winnow score = containment, AST tier is skipped.

Serving uses the weights + threshold TUNED ON VALIDATION (reports/eval_tier1.json)
so the flag decision matches the evaluated operating point.

Output schema (§1): { score, matched_source, matched_spans[], tier, is_suspect }
`is_suspect` is a SUSPICION FLAG, never a violation verdict (§0.2, §13).
"""
from __future__ import annotations

import argparse
import json
import pickle
import sys
import time
from difflib import SequenceMatcher
from pathlib import Path

from src import config
from src.core.lsh import FingerprintLSH
from src.core.spans import matched_spans
from src.core.winnow import Fingerprint, fingerprint_set, winnow, winnow_select
from src.frontend.normalize import Token, normalize
from src.frontend.registry import lang_for_path

MAX_INTERVALS_PER_HASH = 32  # bound q_intervals memory on pathological inputs


class QueryEngine:
    def __init__(self, index_dir: Path = config.INDEX_DIR) -> None:
        self.index = FingerprintLSH.load(index_dir / "lsh.pkl")
        with open(index_dir / "docs.pkl", "rb") as fh:
            payload = pickle.load(fh)
        self.vocab: list[str] = payload["vocab"]
        self.svocab: list[str] = payload["svocab"]
        self.docs: dict[str, dict] = payload["docs"]
        self.norm2id = {n: i for i, n in enumerate(self.vocab)}
        self.snorm2id = {s: i for i, s in enumerate(self.svocab)}
        # document frequency of fingerprints that could count as "common code";
        # only hashes at/above the smallest candidate cutoff are kept (small map)
        min_df = min((c for c in config.BOILERPLATE_DF_CANDIDATES if c), default=5)
        self.common_df: dict[int, int] = {
            h: len(docs) for h, docs in self.index.posting.items() if len(docs) >= min_df
        }

    def _rare(self, hashes, cutoff: int | None) -> set[int]:
        """Fingerprints below the common-code DF cutoff (business-logic signal)."""
        if cutoff is None:
            return set(hashes)
        df = self.common_df
        return {h for h in hashes if df.get(h, 0) < cutoff}

    # -- helpers ------------------------------------------------------------
    def _ids(self, norms: list[str], base: dict[str, int], overlay: dict[str, int]) -> list[int]:
        """Map strings to ids; unseen strings get fresh ids in the request-local
        overlay so repeated slices of one query stay consistent (thread-safe)."""
        out = []
        for n in norms:
            i = base.get(n)
            if i is None:
                i = overlay.get(n)
                if i is None:
                    i = len(base) + len(overlay)
                    overlay[n] = i
            out.append(i)
        return out

    def _rehydrate_tokens(self, doc: dict) -> list[Token]:
        vocab = self.vocab
        return [
            Token(vocab[t], ls, le)
            for t, ls, le in zip(doc["tok"], doc["ls"], doc["le"])
        ]

    @staticmethod
    def _fuse(wn: float, tok: float, ast: float | None, w: dict) -> tuple[float, int]:
        if ast is not None:
            return w["ast"] * ast + w["token"] * tok + w["winnow"] * wn, 3
        denom = w["token"] + w["winnow"]
        return (w["token"] * tok + w["winnow"] * wn) / denom, 2

    @staticmethod
    def _query_windows(
        shared: frozenset[int] | set[int],
        q_intervals: dict[int, list[tuple[int, int]]],
        n_tokens: int,
    ) -> list[tuple[int, int]]:
        """Merged query token intervals around fingerprints shared with a candidate."""
        raw = sorted(
            (max(0, s - config.WINDOW_MARGIN), min(n_tokens - 1, e + config.WINDOW_MARGIN))
            for h in shared
            for s, e in q_intervals.get(h, ())
        )
        merged: list[tuple[int, int]] = []
        total = 0
        for s, e in raw:
            if merged and s <= merged[-1][1] + 1:
                grow = e - merged[-1][1]
                if grow > 0:
                    merged[-1] = (merged[-1][0], e)
                    total += grow
            else:
                merged.append((s, e))
                total += e - s + 1
            if total >= config.WINDOW_MAX_TOKENS:
                break
        return merged

    # -- main entry ----------------------------------------------------------
    def check(self, text: str, lang: str, exclude_id: str | None = None) -> dict:
        t0 = time.perf_counter()
        weights = config.fusion_weights()
        threshold = config.decision_threshold()

        tokens, frontend_tier = normalize(text, lang)
        truncated = len(tokens) > config.MAX_QUERY_TOKENS
        if truncated:
            tokens = tokens[: config.MAX_QUERY_TOKENS]
        norms = [t.norm for t in tokens]
        n_tokens = len(tokens)
        window_mode = n_tokens > config.LARGE_QUERY_TOKENS
        k = config.WINNOW_K

        # fingerprint the FULL stream; window mode avoids per-k-gram objects
        fps_list: list[Fingerprint] | None = None
        if window_mode:
            sel_idx, sel_hashes = winnow_select(norms)
            fset = set(sel_hashes)
        else:
            fps_list = winnow(tokens)
            fset = fingerprint_set(fps_list)

        candidates = [
            (cid, r)
            for cid, r in self.index.query(fset, exclude=exclude_id, use_lsh=not window_mode)
            if self.docs[cid]["lang"] == lang
        ]

        # cheap exact winnow score for ALL candidates (set ops, no parsing),
        # computed on RARE fingerprints only: common-code fingerprints (df >=
        # cutoff — getters, imports leftovers, CRUD/contest idioms) carry no
        # copying evidence and are excluded from similarity (FP reduction).
        # window mode: containment (|∩|/|cand|) — whole-file Jaccard tends to 0
        # for a huge upload even when the candidate is fully copied inside it.
        cutoff = config.boilerplate_cutoff()
        fset_rare = self._rare(fset, cutoff)
        rare_c: dict[str, set[int]] = {}
        wn_exact: dict[str, float] = {}
        for cid, _ in candidates:
            cf_rare = self._rare(self.index.fps[cid], cutoff)
            rare_c[cid] = cf_rare
            if not fset_rare or not cf_rare:
                wn_exact[cid] = 0.0
            elif window_mode:
                wn_exact[cid] = len(fset_rare & cf_rare) / len(cf_rare)
            else:
                wn_exact[cid] = len(fset_rare & cf_rare) / len(fset_rare | cf_rare)
        order = sorted(candidates, key=lambda x: (-max(x[1], wn_exact[x[0]]), x[0]))

        from src.core.ast_sim import structure_sequence

        overlay: dict[str, int] = {}  # request-local ids for unseen norms
        q_ids: list[int] | None = None
        q_struct_ids = None
        q_intervals: dict[int, list[tuple[int, int]]] = {}
        if window_mode:
            for i, h in zip(sel_idx, sel_hashes):
                iv = q_intervals.setdefault(h, [])
                if len(iv) < MAX_INTERVALS_PER_HASH:
                    iv.append((i, min(i + k - 1, n_tokens - 1)))
        else:
            q_ids = self._ids(norms, self.norm2id, overlay)
            q_struct = structure_sequence(text, lang)  # AST tier: whole-file only
            q_struct_ids = self._ids(q_struct, self.snorm2id, {}) if q_struct else None

        sm = SequenceMatcher(autojunk=False)
        if not window_mode:
            sm.set_seq2(q_ids)  # query cached across candidates
        sm_ast = SequenceMatcher(autojunk=False)
        if q_struct_ids is not None:
            sm_ast.set_seq2(q_struct_ids)

        best_id: str | None = None
        best = (-1.0, 0.0, 0.0, None, 2)  # fused, wn, tok, ast, tier
        best_windows: list[tuple[int, int]] = []
        verified = pruned = 0
        budget_exhausted = False
        budget_s = config.VERIFY_BUDGET_MS / 1000

        for cid, _ in order:
            if verified >= config.VERIFY_MIN_FULL and time.perf_counter() - t0 > budget_s:
                budget_exhausted = True
                break
            doc = self.docs[cid]
            wn = wn_exact[cid]
            has_ast = q_struct_ids is not None and doc["st"] is not None

            # bound 0 (free): even with token=ast=1 this can't win
            ub, _ = self._fuse(wn, 1.0, 1.0 if has_ast else None, weights)
            if ub <= best[0]:
                pruned += 1
                continue

            windows: list[tuple[int, int]] = []
            if window_mode:
                shared = fset & self.index.fps[cid]
                if not shared:
                    pruned += 1
                    continue
                windows = self._query_windows(shared, q_intervals, n_tokens)
                w_ids: list[int] = []
                for s, e in windows:
                    w_ids.extend(self._ids(norms[s : e + 1], self.norm2id, overlay))
                sm.set_seq2(w_ids)
            sm.set_seq1(list(doc["tok"]))

            # bound 1: token upper bounds (O(n+m)), cheapest first
            skip = False
            ub_token = 1.0
            for ub_token in (sm.real_quick_ratio(), sm.quick_ratio()):
                ub, _ = self._fuse(wn, ub_token, 1.0 if has_ast else None, weights)
                if ub <= best[0]:
                    skip = True
                    break
            if skip:
                pruned += 1
                continue

            # bound 2: cheap AST upper bound, then exact AST (struct is shorter)
            ast = None
            if has_ast:
                sm_ast.set_seq1(list(doc["st"]))
                ub, _ = self._fuse(wn, ub_token, sm_ast.quick_ratio(), weights)
                if ub <= best[0]:
                    pruned += 1
                    continue
                ast = sm_ast.ratio()
                ub, _ = self._fuse(wn, ub_token, ast, weights)
                if ub <= best[0]:
                    pruned += 1
                    continue

            tok = sm.ratio()  # the expensive full alignment, only when it can win
            fused, tier = self._fuse(wn, tok, ast, weights)
            verified += 1
            if fused > best[0]:
                best_id = cid
                best = (fused, wn, tok, ast, tier)
                best_windows = windows

        meta = {
            "stage1_candidates": len(candidates),
            "verified_full": verified,
            "pruned_by_bound": pruned,
            "budget_exhausted": budget_exhausted,
            "truncated_input": truncated,
            "window_mode": window_mode,
            "frontend_tier": frontend_tier,
            "lang": lang,
            "decision_threshold": threshold,
            "fusion_weights": weights,
            "boilerplate_cutoff": cutoff,
        }

        if best_id is None:
            meta["elapsed_ms"] = round((time.perf_counter() - t0) * 1000)
            return {
                "score": 0.0,
                "level": "safe",
                "matched_source": None,
                "matched_spans": [],
                "tier": 2 if frontend_tier == "regex" else 3,
                "is_suspect": False,
                "meta": meta,
            }

        # evidence only for the single best match: one extra alignment pass
        best_doc = self.docs[best_id]
        best_tokens = self._rehydrate_tokens(best_doc)
        if window_mode:
            # window index -> original query token index, split at joints
            wmap: list[int] = []
            for s, e in best_windows:
                wmap.extend(range(s, e + 1))
            w_ids = self._ids([norms[i] for i in wmap], self.norm2id, overlay)
            sm.set_seq2(w_ids)
            # query-side fingerprints for Stage-1 spans: only those shared with
            # the best candidate (lazy — never materialized for the full stream)
            shared_best = fset & self.index.fps[best_id]
            fps_for_spans = [
                Fingerprint(
                    h,
                    tokens[i].line_start,
                    tokens[min(i + k - 1, n_tokens - 1)].line_end,
                    i,
                    min(i + k - 1, n_tokens - 1),
                )
                for i, h in zip(sel_idx, sel_hashes)
                if h in shared_best
            ]
        else:
            fps_for_spans = fps_list
        sm.set_seq1(list(best_doc["tok"]))
        blocks = []
        for i, j, n in sm.get_matching_blocks():  # i=candidate, j=query/window
            if n == 0:
                continue
            if not window_mode:
                blocks.append((j, i, n))
                continue
            # split blocks crossing non-contiguous window joints
            run_q, run_c, run_n = wmap[j], i, 1
            for off in range(1, n):
                if wmap[j + off] == wmap[j + off - 1] + 1:
                    run_n += 1
                else:
                    blocks.append((run_q, run_c, run_n))
                    run_q, run_c, run_n = wmap[j + off], i + off, 1
            blocks.append((run_q, run_c, run_n))
        spans = matched_spans(blocks, tokens, best_tokens, fps_for_spans, winnow(best_tokens))

        fused, wn, tok, ast, tier = best
        # evidence gate: a flag must rest on RARE shared fingerprints — a score
        # assembled purely from common idioms (boilerplate) cannot raise it
        rare_shared = len(fset_rare & rare_c[best_id])
        is_suspect = fused >= threshold and rare_shared >= config.MIN_RARE_SHARED
        meta["scores"] = {
            "winnow": round(wn, 4),
            "token": round(tok, 4),
            "ast": round(ast, 4) if ast is not None else None,
        }
        meta["rare_shared"] = rare_shared
        meta["elapsed_ms"] = round((time.perf_counter() - t0) * 1000)
        return {
            "score": round(fused, 4),
            "level": config.similarity_level(fused, threshold),
            "matched_source": {
                "id": best_id,
                "path": best_doc["path"],
                "dataset": best_doc["dataset"],
            },
            "matched_spans": spans,
            "tier": tier,
            "is_suspect": is_suspect,
            "meta": meta,
        }


def main() -> int:
    ap = argparse.ArgumentParser(description="Check one file against the indexed corpus")
    ap.add_argument("--file", required=True, type=Path)
    ap.add_argument("--lang", default=None, help="override language (default: from extension)")
    ap.add_argument(
        "--exclude-self",
        action="store_true",
        help="if the file is part of the indexed corpus, exclude its own entry",
    )
    args = ap.parse_args()

    lang = args.lang or lang_for_path(args.file)
    if lang is None:
        print(f"cannot infer language for {args.file}; pass --lang", file=sys.stderr)
        return 2
    engine = QueryEngine()
    exclude_id = None
    if args.exclude_self:
        try:
            rel = str(args.file.resolve().relative_to(config.ROOT)).replace("\\", "/")
            exclude_id = next((i for i, d in engine.docs.items() if d["path"] == rel), None)
        except ValueError:
            pass
    result = engine.check(
        args.file.read_text(encoding="utf-8", errors="replace"), lang, exclude_id=exclude_id
    )
    print(json.dumps(result, indent=2, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main())
