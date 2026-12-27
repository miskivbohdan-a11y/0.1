"""A small temporal network written with NumPy.

It is small on purpose: people will have tens of examples per message, not thousands. NumPy keeps
training available in every installed copy of Gestura, without a separate gigabyte of PyTorch.
Larger models can be trained elsewhere and connected through sign_recognition/base.py.
"""

from __future__ import annotations

from collections.abc import Iterator

import numpy as np
from numpy.typing import NDArray

F32 = NDArray[np.float32]
Weights = dict[str, F32]
KERNEL = 5


class Network:
    """Two temporal convolutions, pooling over time, one decision layer."""

    def __init__(self, weights: Weights) -> None:
        self.weights = weights

    @classmethod
    def create(cls, features: int, hidden: int, labels: int, rng: np.random.Generator) -> Network:
        def init(rows: int, columns: int) -> F32:
            return rng.normal(0, np.sqrt(2 / rows), (rows, columns)).astype(np.float32)

        return cls(
            {
                "in_w": init(features, hidden),
                "in_b": np.zeros(hidden, np.float32),
                "c1_w": init(KERNEL * hidden, hidden),
                "c1_b": np.zeros(hidden, np.float32),
                "c1_g": np.ones(hidden, np.float32),
                "c2_w": init(KERNEL * hidden, hidden),
                "c2_b": np.zeros(hidden, np.float32),
                "c2_g": np.ones(hidden, np.float32),
                "out_w": init(2 * hidden, labels) * 0.1,
                "out_b": np.zeros(labels, np.float32),
            }
        )

    def __call__(self, x: F32) -> F32:
        return self.forward(x)[0]

    def forward(
        self, x: F32, rng: np.random.Generator | None = None
    ) -> tuple[F32, list[tuple[F32, ...]]]:
        w = self.weights
        tape: list[tuple[F32, ...]] = []
        x, keep_in = _dropout(x, 0.1, rng)
        h = x @ w["in_w"] + w["in_b"]
        tape.append((x, keep_in))
        for name in ("c1", "c2"):
            unit, scale = _normalise(h)
            active = np.maximum(unit * w[f"{name}_g"], 0)
            dropped, keep = _dropout(active, 0.3, rng)
            windows = _windows(dropped)
            h_next = h + windows @ w[f"{name}_w"] + w[f"{name}_b"]
            tape.append((h, unit, scale, active, keep, windows))
            h = h_next
        pooled = np.concatenate([h.mean(axis=1), h.max(axis=1)], axis=1)
        dropped, keep = _dropout(pooled, 0.5, rng)
        tape.append((h, dropped, keep))
        return dropped @ w["out_w"] + w["out_b"], tape

    def backward(self, grad: F32, tape: list[tuple[F32, ...]]) -> Weights:
        """Gradients of every weight, given the gradient at the output."""
        w = self.weights
        out: Weights = {}
        h, dropped, keep = tape[-1]
        out["out_w"], out["out_b"] = dropped.T @ grad, grad.sum(axis=0)
        pooled = (grad @ w["out_w"].T) * keep
        hidden = h.shape[2]
        g = np.repeat(pooled[:, None, :hidden] / h.shape[1], h.shape[1], axis=1)
        rows, columns = np.ogrid[: len(h), :hidden]
        g[rows, h.argmax(axis=1), columns] += pooled[:, hidden:]
        for name, saved in (("c2", tape[2]), ("c1", tape[1])):
            _, unit, scale, active, keep, windows = saved
            flat = g.reshape(-1, hidden)
            out[f"{name}_w"] = windows.reshape(len(flat), -1).T @ flat
            out[f"{name}_b"] = flat.sum(axis=0)
            inner = _fold(g @ w[f"{name}_w"].T, hidden) * keep * (active > 0)
            out[f"{name}_g"] = (inner * unit).sum(axis=(0, 1))
            g = g + _normalise_back(inner * w[f"{name}_g"], unit, scale)
        x, _ = tape[0]
        flat = g.reshape(-1, hidden)
        out["in_w"], out["in_b"] = x.reshape(len(flat), -1).T @ flat, flat.sum(axis=0)
        return out


def _dropout(x: F32, rate: float, rng: np.random.Generator | None) -> tuple[F32, F32]:
    if rng is None:
        return x, np.ones((), np.float32)
    # One mask for the whole clip: neighbouring moments would give the missing value away.
    shape = (x.shape[0], 1, x.shape[2]) if x.ndim == 3 else x.shape
    keep = ((rng.random(shape) >= rate) / (1 - rate)).astype(np.float32)
    return x * keep, keep


def _normalise(h: F32) -> tuple[F32, F32]:
    mean = h.mean(axis=2, keepdims=True)
    scale = np.sqrt(h.var(axis=2, keepdims=True) + 1e-5)
    return (h - mean) / scale, scale


def _normalise_back(grad: F32, unit: F32, scale: F32) -> F32:
    centred = grad - grad.mean(axis=2, keepdims=True)
    return np.asarray((centred - unit * (grad * unit).mean(axis=2, keepdims=True)) / scale)


def _windows(h: F32) -> F32:
    """Each moment together with its neighbours: (clips, time, KERNEL * hidden)."""
    half = KERNEL // 2
    padded = np.pad(h, ((0, 0), (half, half), (0, 0)))
    steps = h.shape[1]
    return np.concatenate([padded[:, k : k + steps] for k in range(KERNEL)], axis=2)


def _fold(g: F32, hidden: int) -> F32:
    """The reverse of `_windows`: adds every neighbour's share back to its own moment."""
    half = KERNEL // 2
    clips, steps, _ = g.shape
    padded = np.zeros((clips, steps + 2 * half, hidden), g.dtype)
    for k in range(KERNEL):
        padded[:, k : k + steps] += g[:, :, k * hidden : (k + 1) * hidden]
    return padded[:, half : half + steps]


def softmax(scores: F32) -> F32:
    shifted = np.exp(scores - scores.max(axis=1, keepdims=True))
    return np.asarray(shifted / shifted.sum(axis=1, keepdims=True), scores.dtype)


def loss_gradient(scores: F32, targets: F32, weight: F32) -> tuple[float, F32]:
    """Weighted cross-entropy and its gradient."""
    p = softmax(scores)
    total = float(weight.sum())
    loss = -float((weight[:, None] * targets * np.log(p + 1e-9)).sum()) / total
    return loss, np.asarray((p - targets) * weight[:, None] / total, scores.dtype)


class Adam:
    """AdamW with a warm-up and a cosine decay."""

    def __init__(self, weights: Weights, rate: float, decay: float, steps: int) -> None:
        self._weights, self._rate, self._decay, self._steps = weights, rate, decay, steps
        self._m = {k: np.zeros_like(v) for k, v in weights.items()}
        self._v = {k: np.zeros_like(v) for k, v in weights.items()}
        self._t = 0

    def step(self, gradients: Weights) -> None:
        self._t += 1
        t = self._t
        warm = min(1.0, t / max(1, self._steps // 20))
        rate = self._rate * warm * 0.5 * (1 + np.cos(np.pi * min(1.0, t / self._steps)))
        norm = np.sqrt(sum(float((g**2).sum()) for g in gradients.values()))
        clip = min(1.0, 1.0 / (norm + 1e-9))
        for name, weight in self._weights.items():
            g = gradients[name] * clip
            self._m[name] = 0.9 * self._m[name] + 0.1 * g
            self._v[name] = 0.999 * self._v[name] + 0.001 * g**2
            m = self._m[name] / (1 - 0.9**t)
            v = self._v[name] / (1 - 0.999**t)
            if name.endswith("_w"):
                weight *= 1 - rate * self._decay
            weight -= (rate * m / (np.sqrt(v) + 1e-8)).astype(np.float32)


def batches(count: int, size: int, rng: np.random.Generator) -> Iterator[NDArray[np.int64]]:
    order = rng.permutation(count)
    for start in range(0, count, size):
        yield order[start : start + size]
