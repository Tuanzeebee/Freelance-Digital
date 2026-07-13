"""v3.1 §C.3 — nhãn effort THẬT (hours/duration/total_paid) không bao giờ là feature giá.

3 assert bắt buộc theo spec:
1. "hours"/"duration"/"total_paid" không có trong feature names (effort model lẫn
   pipeline model giá).
2. Feature lúc serve ⊆ feature lúc train (không cột nào chỉ tồn tại lúc train).
3. predicted_effort của record ngoài train được tạo bởi model fit trên train,
   không phải tra nhãn thật.
"""

import numpy as np
import pandas as pd

from app.pricing.src.features.build_features import build_feature_pipeline
from app.pricing.src.models.effort_model import DURATION_ORDER, EffortModel

FORBIDDEN = ("hours", "duration", "total_paid", "hourly_rate", "engagement")


def _fit_effort() -> EffortModel:
    durations = list(DURATION_ORDER.keys())
    df = pd.DataFrame(
        {
            "source": "upwork_hashiromer",
            "title": [f"project number {i} scope work" for i in range(200)],
            "duration": [durations[i % 4] for i in range(200)],
            "engagement": None,
            "total_hours": [float(i + 1) for i in range(200)],
            "total_paid": [float((i + 1) * 25) for i in range(200)],
            "hourly_rate": 25.0,
        }
    )
    return EffortModel().fit(df)


def test_forbidden_labels_not_in_effort_feature_names():
    """§C.3: tên nhãn THÔ không được là feature — chỉ dạng predicted_effort_* được phép."""
    em = _fit_effort()
    for name in em.feature_names_:
        assert name not in FORBIDDEN, f"nhãn thô {name} lọt vào feature names"
        assert name.startswith("predicted_effort_")
    assert em.feature_names_ == ["predicted_effort_duration", "predicted_effort_loghours"]


def test_forbidden_labels_not_in_price_pipeline():
    """Pipeline model giá (mọi biến thể v2/v3) không chứa cột nhãn effort thật."""
    train = pd.DataFrame(
        {
            "source": ["fiverr_offers"] * 40,
            "category": ["Programming & Tech"] * 40,
            "subcategory": [f"Sub {i % 3}" for i in range(40)],
            "title": [f"gig title {i}" for i in range(40)],
            "description_length": np.linspace(20, 200, 40),
            "seller_rating": 4.5,
            "seller_reviews_count": 10.0,
        }
    )
    y = np.log1p(np.linspace(1e5, 5e6, 40))
    # include_title=False: nhánh TF-IDF SVD64 cần vocab cỡ thật (test data 40 title
    # quá nhỏ); nhánh title đã được test trên data thật ở test_features v2.
    pipe = build_feature_pipeline("bootstrap", include_subcategory=True)
    pipe.fit(train, y)
    for feat in pipe.get_feature_names_out():
        for bad in FORBIDDEN:
            assert bad not in str(feat).lower(), f"nhãn effort thật lọt vào feature: {feat}"


def test_serve_features_subset_of_train_features():
    """Request serve (thiếu cột) phải ra ĐÚNG số cột như lúc train — không hơn không kém."""
    train = pd.DataFrame(
        {
            "source": ["fiverr_offers"] * 40,
            "category": ["Music & Audio"] * 40,
            "subcategory": [f"Sub {i % 3}" for i in range(40)],
            "title": [f"gig title {i}" for i in range(40)],
            "description_length": np.linspace(20, 200, 40),
            "seller_rating": 4.5,
            "seller_reviews_count": 10.0,
        }
    )
    y = np.log1p(np.linspace(1e5, 5e6, 40))
    pipe = build_feature_pipeline("bootstrap", include_subcategory=True)
    x_train = pipe.fit_transform(train, y)

    request = pd.DataFrame(
        [{"source": "fiverr_offers", "category": "Music & Audio", "description_length": 50.0}]
    )
    x_serve = pipe.transform(request)
    assert x_serve.shape[1] == x_train.shape[1]


def test_predicted_effort_is_model_output_not_actual_label():
    """Record mới KHÔNG có nhãn — predict vẫn ra giá trị (từ model), và predict không
    được phép đọc bất kỳ cột nhãn nào (df đầu vào không có các cột đó)."""
    em = _fit_effort()
    new = pd.DataFrame({"title": ["a completely new job never seen before"]})
    assert not any(c in new.columns for c in FORBIDDEN)
    pred = em.predict(new)
    assert np.isfinite(pred.to_numpy()).all()

    # đổi title → prediction đổi ⇒ giá trị đến từ model (hàm của text), không phải tra bảng nhãn
    other = em.predict(pd.DataFrame({"title": ["project number 3 scope work"]}))
    assert not np.allclose(pred.to_numpy(), other.to_numpy())
