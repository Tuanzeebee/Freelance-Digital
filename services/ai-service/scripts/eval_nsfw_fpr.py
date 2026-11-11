"""False-positive rate of the NSFW classifier on images known to be safe
(ADR-035 D12): screenshots, logos, mockups, product shots of the platform.

    NSFW_MODEL_DIR=<dir> python scripts/eval_nsfw_fpr.py <safe image dir> [--nsfw <dir>]

Every image under the safe dir counts as safe; with --nsfw, every image under
that dir counts as NSFW and recall is printed too. Images go through the same
path as production: Pillow thumbnail at 480 wide, JPEG, then the classifier.
Never commit the image sets.
"""
from __future__ import annotations

import argparse
import io
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.moderation.classifier import NsfwClassifier

THRESHOLDS = (0.5, 0.7, 0.8, 0.9)
EXTS = {".png", ".jpg", ".jpeg", ".webp"}


def as_thumb(path: Path) -> bytes:
    """Mirror go-imaging Gallery thumb: 480 wide, over white, JPEG q85."""
    from PIL import Image

    with Image.open(path) as img:
        img = img.convert("RGBA")
        if img.width > 480:
            img = img.resize((480, max(1, round(img.height * 480 / img.width))), Image.BICUBIC)
        flat = Image.new("RGB", img.size, "white")
        flat.paste(img, mask=img.split()[3])
        buf = io.BytesIO()
        flat.save(buf, format="JPEG", quality=85)
        return buf.getvalue()


def scores(clf: NsfwClassifier, root: Path) -> list[tuple[float, Path]]:
    out = []
    for p in sorted(root.rglob("*")):
        if p.suffix.lower() in EXTS and p.is_file():
            try:
                out.append((clf.score(as_thumb(p)), p))
            except Exception as exc:  # noqa: BLE001 — unreadable file: report, do not count
                print(f"skip {p}: {type(exc).__name__}", file=sys.stderr)
    return out


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("safe", type=Path)
    ap.add_argument("--nsfw", type=Path)
    args = ap.parse_args()

    clf = NsfwClassifier()
    safe = scores(clf, args.safe)
    if not safe:
        sys.exit("no images under the safe dir")
    vals = sorted(s for s, _ in safe)

    def pct(q: float) -> float:
        return vals[min(len(vals) - 1, int(q * len(vals)))]

    print(f"safe images: {len(vals)}  min {vals[0]:.4f}  p50 {pct(0.5):.4f}  p95 {pct(0.95):.4f}  max {vals[-1]:.4f}")
    nsfw = scores(clf, args.nsfw) if args.nsfw else []
    for t in THRESHOLDS:
        fp = sum(s >= t for s in vals)
        line = f"threshold {t:.1f}: false positives {fp}/{len(vals)} ({100 * fp / len(vals):.1f}%)"
        if nsfw:
            tp = sum(s >= t for s, _ in nsfw)
            line += f"  recall {tp}/{len(nsfw)} ({100 * tp / len(nsfw):.1f}%)"
        print(line)
    print("highest-scoring safe images:")
    for s, p in sorted(safe, reverse=True)[:5]:
        print(f"  {s:.4f}  {p.name}")


if __name__ == "__main__":
    main()
