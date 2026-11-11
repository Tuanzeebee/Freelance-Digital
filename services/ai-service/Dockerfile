# syntax=docker/dockerfile:1.7
FROM python:3.12-slim AS base
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
WORKDIR /app
COPY requirements.txt constraints.txt ./
# CPU-only torch first (default PyPI wheel pulls ~4GB of CUDA libs); the
# requirements install then sees torch as already satisfied. constraints.txt pins
# every package (torch==x+cpu only matches the CPU index), so rebuilds are repeatable.
RUN --mount=type=cache,target=/root/.cache/pip \
    pip install -c constraints.txt torch --index-url https://download.pytorch.org/whl/cpu \
        --extra-index-url https://pypi.org/simple \
    && pip install -c constraints.txt -r requirements.txt
# Runtime artifacts come only from the "ai-artifacts" build context (scripts/ai-artifacts.sh
# fetch: the release named in artifacts.lock), never from the working copy (.dockerignore).
# The build fails unless every file matches the lock of this commit and nothing else is there.
# Without the context, COPY --from=ai-artifacts looks for an image of that name and fails.
COPY artifacts.lock ./
COPY --from=ai-artifacts / /opt/ai-artifacts/
RUN cd /opt/ai-artifacts \
    && test "$(find . -type f | wc -l)" = "$(grep -v '^#' /app/artifacts.lock | grep -c .)" \
    && grep -v '^#' /app/artifacts.lock | sha256sum -c --strict --quiet -
# SBERT_MODEL_DIR: Vietnamese matching core (ADR-042). Bundles before ai-artifacts-v3 lack it and
# the service loads the Hugging Face copy instead (sbert_fallback.model_source).
ENV TRANSLATOR_MODEL_DIR=/opt/ai-artifacts/translator/opus-mt-vi-en \
    NSFW_MODEL_DIR=/opt/ai-artifacts/moderation/nsfw \
    SBERT_MODEL_DIR=/opt/ai-artifacts/matching/sbert-multilingual
COPY . .
RUN mkdir -p app/similarity/module3_code/data \
    && ln -s /opt/ai-artifacts/similarity/index app/similarity/module3_code/data/index \
    && ln -s /opt/ai-artifacts/pricing/models app/pricing/models
EXPOSE 8084
CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8084"]
