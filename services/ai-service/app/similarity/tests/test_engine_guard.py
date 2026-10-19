"""The index holds tree-sitter tokens: without the grammars an exact copy of an
indexed file scored "safe" in the production image. The engine must refuse to
start instead, and the service environment must ship the grammars."""
import pytest

from app.similarity.detection import engine


def test_engine_refuses_to_start_without_tree_sitter(monkeypatch):
    engine._bootstrap()
    from src.frontend import registry

    monkeypatch.setattr(registry, "get_parser", lambda lang: None)
    with pytest.raises(RuntimeError, match="tree-sitter"):
        engine.DetectionEngine()


def test_tree_sitter_grammars_are_installed():
    engine._bootstrap()
    from src.frontend.registry import get_parser

    assert get_parser("java") is not None, "run: pip install -r requirements.txt"
