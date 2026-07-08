"""Tiny in-process job queue for async ZIP scans (202 Accepted + polling).

Deliberately dependency-free: a ThreadPoolExecutor plus a dict of Job records
with TTL eviction. Good for a standalone module service. At platform scale the
same contract maps 1:1 onto the FDASmart architecture: publish the job to
RabbitMQ, keep status/result in Redis (TTL), notify via notification-service —
without changing the HTTP surface (POST -> job_id, GET -> status/result).
"""
from __future__ import annotations

import threading
import time
import uuid
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field
from typing import Callable

ProgressCb = Callable[[int, int], None]


@dataclass
class Job:
    id: str
    status: str = "queued"  # queued -> running -> done | failed
    created: float = field(default_factory=time.time)
    done: int = 0
    total: int = 0
    result: dict | None = None
    error: str | None = None

    def to_public(self) -> dict:
        out = {
            "job_id": self.id,
            "status": self.status,
            "progress": {"done": self.done, "total": self.total},
        }
        if self.status == "done":
            out["result"] = self.result
        if self.status == "failed":
            out["error"] = self.error
        return out


class JobManager:
    def __init__(self, workers: int, ttl_s: int, max_jobs: int = 100) -> None:
        self._pool = ThreadPoolExecutor(max_workers=workers, thread_name_prefix="zipjob")
        self._jobs: dict[str, Job] = {}
        self._lock = threading.Lock()
        self._ttl = ttl_s
        self._max = max_jobs

    def submit(self, fn: Callable[[ProgressCb], dict]) -> Job:
        """fn receives a progress(done, total) callback and returns the result."""
        with self._lock:
            self._evict_locked()
            if len(self._jobs) >= self._max:
                raise RuntimeError("job queue full — retry later")
            job = Job(id=uuid.uuid4().hex[:16])
            self._jobs[job.id] = job

        def _run() -> None:
            job.status = "running"
            try:
                job.result = fn(lambda done, total: self._progress(job, done, total))
                job.status = "done"
            except Exception as exc:  # surfaced to the client via GET
                job.error = str(exc)
                job.status = "failed"

        self._pool.submit(_run)
        return job

    def get(self, job_id: str) -> Job | None:
        with self._lock:
            self._evict_locked()
            return self._jobs.get(job_id)

    @staticmethod
    def _progress(job: Job, done: int, total: int) -> None:
        job.done, job.total = done, total

    def _evict_locked(self) -> None:
        now = time.time()
        for jid in [
            j.id
            for j in self._jobs.values()
            if j.status in ("done", "failed") and now - j.created > self._ttl
        ]:
            del self._jobs[jid]
