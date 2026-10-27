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
COPY . .
EXPOSE 8084
CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8084"]
