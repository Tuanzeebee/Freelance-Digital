"""U2a (v3 §3): parser deterministic — mỗi regex/list từ khoá có test riêng."""

import pandas as pd

from app.pricing.src.features.text_features import (
    FEATURE_NAMES,
    declared_completeness_proxy,
    declared_scope_proxy,
    extract_features,
    has_numbers,
    map_declared_proxies,
    n_bullet_points,
    n_deliverables,
    n_tokens,
    scope_score,
    tech_term_count,
)


def test_n_deliverables_sums_quantities():
    assert n_deliverables("I will design 5 pages and 3 concepts") == 8.0


def test_n_deliverables_ignores_non_product_numbers():
    # "24 hours" / "100% satisfaction" không phải deliverable
    assert n_deliverables("delivery in 24 hours with 100% satisfaction") == 0.0


def test_n_deliverables_singular_and_plural():
    assert n_deliverables("1 logo + 2 banners") == 3.0


def test_scope_score_large_minus_small():
    assert scope_score("complete enterprise platform") == 3.0
    assert scope_score("simple basic fix") == -2.0
    assert scope_score("a full redesign of a small widget") == 0.0  # 1 lớn − 1 nhỏ


def test_scope_score_phrase_boundaries():
    # "singleton" không được đếm là "single"
    assert scope_score("singleton pattern refactor") == 0.0


def test_tech_term_count_by_asset_type():
    text = "kubernetes microservice with mastering"
    assert tech_term_count(text, "SOURCE_CODE") == 2.0  # kubernetes + microservice
    assert tech_term_count(text, "MUSIC") == 1.0  # mastering
    assert tech_term_count(text) == 3.0  # union cả 4 list


def test_n_tokens_and_has_numbers():
    assert n_tokens("three word title") == 3.0
    assert has_numbers("v2 api") == 1.0
    assert has_numbers("no digits here") == 0.0


def test_n_bullet_points_multiline():
    text = "features:\n- fast\n- responsive\n* documented\nplain line"
    assert n_bullet_points(text) == 3.0


def test_extract_features_title_only_dataframe():
    """Nguồn không có description (Fiverr): desc_len_tokens = 0, không crash."""
    df = pd.DataFrame({"title": ["I will build 2 landing pages", None]})
    feats = extract_features(df)
    assert list(feats.columns) == FEATURE_NAMES
    assert feats.loc[0, "n_deliverables"] == 2.0
    assert feats.loc[0, "desc_len_tokens"] == 0.0
    assert feats.loc[1, "title_len_tokens"] == 0.0  # NaN title → rỗng, không crash


def test_extract_features_uses_description_when_present():
    df = pd.DataFrame(
        {"title": ["logo design"], "description": ["complete branding system\n- 3 concepts"]}
    )
    feats = extract_features(df)
    assert feats.loc[0, "desc_len_tokens"] == 6.0  # kể cả token "-" của bullet
    assert feats.loc[0, "scope_score"] == 2.0  # complete + system
    assert feats.loc[0, "n_deliverables"] == 3.0
    assert feats.loc[0, "n_bullet_points"] == 1.0


def test_declared_scope_proxy_thresholds():
    assert declared_scope_proxy(-1.0) == "S"
    assert declared_scope_proxy(0.0) == "M"
    assert declared_scope_proxy(2.0) == "L"


def test_declared_completeness_proxy_keywords():
    assert declared_completeness_proxy("complete ecommerce store") == "FULL_PRODUCT"
    assert declared_completeness_proxy("react component snippet") == "SNIPPET_TEMPLATE"
    assert declared_completeness_proxy("logo design") == "COMPONENT_MODULE"


def test_map_declared_proxies_columns():
    df = pd.DataFrame({"title": ["simple basic template", "full enterprise platform system"]})
    out = map_declared_proxies(df)
    assert out.loc[0, "declared_scope"] == "S"
    assert out.loc[0, "declared_completeness"] == "SNIPPET_TEMPLATE"
    assert out.loc[1, "declared_scope"] == "L"
    assert out.loc[1, "declared_completeness"] == "FULL_PRODUCT"
