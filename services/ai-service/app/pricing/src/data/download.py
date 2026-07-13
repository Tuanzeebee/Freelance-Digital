"""Tải dataset Kaggle (§3.1) hoặc kiểm tra data local đã đủ chưa.

Data đã được Tuấn tải sẵn vào app/pricing/data/ — mặc định script này chỉ CHECK.
Tái tải cần ~/.kaggle/kaggle.json + mạng: `python -m app.pricing.src.data.download --fetch`.
KHÔNG bao giờ tự sinh data thay thế khi thiếu (spec §3.1).

Chạy từ root ai-service:
    python -m app.pricing.src.data.download --check
"""

import argparse
import subprocess
import sys

from app.pricing import config


def check_local() -> bool:
    """In trạng thái từng nguồn; True nếu đủ cả 5."""
    ok = True
    for name, (folder, main_file) in config.RAW_SOURCES.items():
        src_dir = config.DATA_DIR / folder
        if main_file is not None:
            found = (src_dir / main_file).exists()
            detail = main_file
        else:
            csvs = list(src_dir.glob("*.csv")) if src_dir.exists() else []
            found = len(csvs) > 0
            detail = f"{len(csvs)} file *.csv"
        print(f"{'OK  ' if found else 'MISS'} {name:<18} {folder}/{detail}")
        ok = ok and found
    return ok


def fetch(names: list[str]) -> None:
    for name in names:
        slug = config.KAGGLE_SLUGS[name]
        folder, _ = config.RAW_SOURCES[name]
        dest = config.DATA_DIR / folder
        dest.mkdir(parents=True, exist_ok=True)
        subprocess.run(
            ["kaggle", "datasets", "download", "-d", slug, "-p", str(dest), "--unzip"],
            check=True,
        )


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="chỉ kiểm tra data local")
    parser.add_argument("--fetch", action="store_true", help="tải từ Kaggle (cần key)")
    parser.add_argument(
        "--only", nargs="*", choices=list(config.KAGGLE_SLUGS), help="giới hạn nguồn"
    )
    args = parser.parse_args()

    if args.fetch:
        fetch(args.only or list(config.KAGGLE_SLUGS))
    if not check_local():
        print(
            "\nTHIẾU DATA — bỏ file vào app/pricing/data/ đúng thư mục ở trên "
            "hoặc chạy --fetch (cần ~/.kaggle/kaggle.json). KHÔNG sinh data thay thế.",
            file=sys.stderr,
        )
        sys.exit(1)


if __name__ == "__main__":
    main()
