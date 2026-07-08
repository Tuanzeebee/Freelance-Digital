"""Build the Stage-1 index over the whole corpus ("kho") — spec §5.

Every doc is fully preprocessed at BUILD time so /check never re-parses a
candidate: normalized token ids, per-token line spans, and AST structure ids
are stored compactly (shared vocab + array module). Raw text is NOT kept in
the index — Stage 2 works entirely on the precomputed streams.

Outputs (data/index/):
  lsh.pkl  — FingerprintLSH (MinHash-LSH + inverted index + per-doc fp sets)
  docs.pkl — {"vocab": [norm...], "svocab": [node_type...],
              "docs": {id: {lang, path, dataset, tok, ls, le, st}}}
             tok/st = array('I') ids into vocab/svocab; ls/le = line arrays.

Deterministic: sorted-id insertion order; MinHash seeded (§9).
NOTE: pickle artifacts are trusted internal files — only load ones this
pipeline produced (never user uploads).
"""
from __future__ import annotations

import pickle
import sys
import time
from array import array

from src import config
from src.core.ast_sim import structure_sequence
from src.core.lsh import FingerprintLSH
from src.core.winnow import fingerprint_set, winnow
from src.frontend.normalize import normalize
from src.pipeline.ingest import load_jsonl


def build_index() -> tuple[FingerprintLSH, dict]:
    files = (
        load_jsonl(config.INTERIM_DIR / "files.jsonl")
        + load_jsonl(config.INTERIM_DIR / "files_codenet.jsonl")
        + load_jsonl(config.INTERIM_DIR / "files_corpus_extra.jsonl")  # Tier-2 langs
    )
    if not files:
        raise SystemExit("no interim files — run ingest + build_negatives first")

    index = FingerprintLSH()
    vocab: dict[str, int] = {}
    svocab: dict[str, int] = {}
    docs: dict[str, dict] = {}
    skipped = 0

    for f in sorted(files, key=lambda x: x["id"]):
        if f["id"] in docs:
            continue
        tokens, _ = normalize(f["text"], f["lang"])
        fps = fingerprint_set(winnow(tokens))
        if not fps:
            skipped += 1
            continue
        index.add(f["id"], fps)

        tok = array("I", (vocab.setdefault(t.norm, len(vocab)) for t in tokens))
        struct = structure_sequence(f["text"], f["lang"])
        docs[f["id"]] = {
            "lang": f["lang"],
            "path": f["path"],
            "dataset": f["dataset"],
            "tok": tok,
            "ls": array("I", (t.line_start for t in tokens)),
            "le": array("I", (t.line_end for t in tokens)),
            "st": array("I", (svocab.setdefault(s, len(svocab)) for s in struct)) if struct else None,
        }

    if skipped:
        print(f"[index_build] skipped {skipped} empty/unfingerprintable files")
    vocab_list = [None] * len(vocab)
    for norm, i in vocab.items():
        vocab_list[i] = norm
    svocab_list = [None] * len(svocab)
    for s, i in svocab.items():
        svocab_list[i] = s
    return index, {"vocab": vocab_list, "svocab": svocab_list, "docs": docs}


def main() -> int:
    t0 = time.time()
    index, payload = build_index()
    config.INDEX_DIR.mkdir(parents=True, exist_ok=True)
    index.save(config.INDEX_DIR / "lsh.pkl")
    with open(config.INDEX_DIR / "docs.pkl", "wb") as fh:
        pickle.dump(payload, fh, protocol=pickle.HIGHEST_PROTOCOL)
    n_tok = sum(len(d["tok"]) for d in payload["docs"].values())
    print(
        f"[index_build] indexed {len(index)} docs ({n_tok:,} tokens, "
        f"vocab={len(payload['vocab'])}, svocab={len(payload['svocab'])}) "
        f"in {time.time() - t0:.1f}s -> {config.INDEX_DIR}"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
