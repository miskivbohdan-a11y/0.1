"""Rolling performance figures. Kept in memory only, and never containing user content."""

from __future__ import annotations

import os
import threading
from collections import defaultdict, deque

import psutil

from .contracts import Model


class LatencySummary(Model):
    count: int
    median_ms: float
    p95_ms: float


class EngineMetrics(Model):
    cpu_percent: float
    memory_bytes: int
    latency: dict[str, LatencySummary]


class Metrics:
    def __init__(self) -> None:
        self._samples: defaultdict[str, deque[float]] = defaultdict(lambda: deque(maxlen=200))
        self._lock = threading.Lock()
        self._process = psutil.Process(os.getpid())
        self._process.cpu_percent()

    def record(self, name: str, milliseconds: float) -> None:
        with self._lock:
            self._samples[name].append(milliseconds)

    def snapshot(self) -> EngineMetrics:
        with self._lock:
            data = {name: sorted(values) for name, values in self._samples.items()}
        return EngineMetrics(
            cpu_percent=self._process.cpu_percent(),
            memory_bytes=self._process.memory_info().rss,
            latency={
                name: LatencySummary(
                    count=len(values),
                    median_ms=round(values[len(values) // 2], 1),
                    p95_ms=round(values[min(len(values) - 1, int(len(values) * 0.95))], 1),
                )
                for name, values in data.items()
            },
        )
