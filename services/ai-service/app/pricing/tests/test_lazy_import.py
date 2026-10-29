"""Router import must not pull pandas/sklearn/xgboost (~150MB resident); only the
startup warmup or the first pricing call does, and PRICING_WARMUP=0 skips the warmup."""

import subprocess
import sys
from pathlib import Path

from app.pricing import router as pricing_router

_SERVICE_ROOT = Path(__file__).resolve().parents[3]
_HEAVY = ("pandas", "sklearn", "xgboost")


def test_router_import_does_not_load_heavy_libs():
    # Fresh interpreter: this test process has already imported them elsewhere.
    code = (
        "import sys, app.pricing.router; "
        f"print(','.join(m for m in {_HEAVY!r} if m in sys.modules) or 'none')"
    )
    out = subprocess.run(
        [sys.executable, "-c", code], cwd=_SERVICE_ROOT, capture_output=True, text=True, check=True
    )
    assert out.stdout.strip() == "none"


def test_warmup_skipped_when_disabled(monkeypatch):
    calls = []
    monkeypatch.setattr(pricing_router, "get_service", lambda: calls.append(1))
    monkeypatch.setenv("PRICING_WARMUP", "0")
    pricing_router._warmup()
    assert calls == []
    monkeypatch.setenv("PRICING_WARMUP", "1")
    pricing_router._warmup()
    assert calls == [1]
