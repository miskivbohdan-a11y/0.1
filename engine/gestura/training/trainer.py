"""Trains and honestly tests a model for a fixed list of messages.

People are kept apart: in every round some signers are left out of training, and the result is
measured on them. A model that has only been tested on people it already knew looks far better
than it is, so without a second signer there is no result and the model cannot be switched on.
"""

from __future__ import annotations

from collections import Counter
from collections.abc import Callable
from dataclasses import dataclass

import numpy as np
from numpy.typing import NDArray

from ..contracts import EngineError, Model
from .features import FEATURES, Clips, describe
from .network import F32, Adam, Network, Weights, batches, loss_gradient, softmax

MIN_CLIPS = 4
"""Fewer examples of one message teach nothing reliable."""
MAX_ROUNDS = 5
MIN_TESTED = 20
"""Fewer test clips than this say nothing about quality."""
TARGET_PRECISION = 0.9
"""Of the messages shown to people, at least this share must have been right in the test."""

HIDDEN = 128
BATCH = 64
RATE = 3e-3
DECAY = 0.05
SMOOTHING = 0.1
TRAIN_STEPS = 2400
MIN_EPOCHS, MAX_EPOCHS = 40, 200

REJECT = "-"
"""Internal label for signing outside the list and for movement without signing."""

Progress = Callable[[float], None]


class Stopped(Exception):
    """The person cancelled the training."""


class LabelResult(Model):
    id: str
    clips: int
    signers: int
    tested: int
    """Test clips from signers who were not in training."""
    found: int
    """How many of them were recognised as this message, with any confidence."""


class Report(Model):
    signers: int
    clips: int
    messages: int
    """Messages the model knows."""
    left_out: list[str]
    """Messages with too few clips."""
    tested: int
    accuracy: float | None
    """Share of test clips whose best guess was right. None without unseen signers."""
    answered: float | None
    """Share of test clips where the model was sure enough to answer."""
    precision: float | None
    """Share of these answers that were right."""
    false_alarms: float | None
    """Share of clips outside the list that still got an answer. None when there were none."""
    threshold: float | None
    """Confidence needed for an answer. None when no safe value exists."""
    labels: list[LabelResult]

    @property
    def usable(self) -> bool:
        return self.threshold is not None


@dataclass(frozen=True, slots=True)
class Member:
    """One trained network with the numbers that scale its input."""

    network: Network
    mean: F32
    scale: F32

    def scores(self, clips: Clips) -> F32:
        x = ((describe(clips) - self.mean) / self.scale).astype(np.float32)
        return softmax(self.network(x))


@dataclass(frozen=True, slots=True)
class Trained:
    labels: list[str]
    members: list[Member]
    report: Report

    def predict(self, clips: Clips) -> F32:
        return np.asarray(np.mean([m.scores(clips) for m in self.members], axis=0), np.float32)


def fit(
    clips: Clips,
    targets: NDArray[np.int64],
    labels: int,
    *,
    seed: int,
    progress: Progress = lambda _: None,
    steps: int = TRAIN_STEPS,
) -> Member:
    rng = np.random.default_rng(seed)
    plain = describe(clips)
    mean, scale = plain.mean(axis=(0, 1)), plain.std(axis=(0, 1)) + 0.05
    network = Network.create(FEATURES, HIDDEN, labels, rng)
    per_epoch = int(np.ceil(len(clips) / BATCH))
    epochs = int(np.clip(steps // per_epoch, MIN_EPOCHS, MAX_EPOCHS))
    optimiser = Adam(network.weights, RATE, DECAY, epochs * per_epoch)
    wanted = np.eye(labels, dtype=np.float32)[targets] * (1 - SMOOTHING) + SMOOTHING / labels
    # Rare messages count as much as frequent ones.
    counts = np.bincount(targets, minlength=labels)
    weight = (1 / np.sqrt(np.maximum(counts, 1)))[targets].astype(np.float32)
    for epoch in range(epochs):
        for index in batches(len(clips), BATCH, rng):
            x = ((describe(clips.take(index), rng) - mean) / scale).astype(np.float32)
            scores, tape = network.forward(x, rng)
            _, gradient = loss_gradient(scores, wanted[index], weight[index])
            optimiser.step(network.backward(gradient, tape))
        progress((epoch + 1) / epochs)
    return Member(network, mean, scale)


def split_signers(signers: list[str], rounds: int) -> list[set[str]]:
    """Groups signers so that every round leaves out a similar number of clips."""
    counts = Counter(signers)
    groups: list[set[str]] = [set() for _ in range(rounds)]
    sizes = [0] * rounds
    for signer, count in counts.most_common():
        smallest = sizes.index(min(sizes))
        groups[smallest].add(signer)
        sizes[smallest] += count
    return groups


def train(
    clips: Clips,
    labels: list[str],
    signers: list[str],
    *,
    progress: Progress = lambda _: None,
    steps: int = TRAIN_STEPS,
) -> Trained:
    counts = Counter(labels)
    known = sorted(label for label, n in counts.items() if n >= MIN_CLIPS and label != REJECT)
    left_out = sorted(label for label, n in counts.items() if n < MIN_CLIPS and label != REJECT)
    if len(known) < 2:
        raise EngineError(
            "too_little_data", f"At least two messages need {MIN_CLIPS} clips each.", 409
        )
    if counts[REJECT] >= MIN_CLIPS:
        known.append(REJECT)
    place = {label: i for i, label in enumerate(known)}
    keep = np.array([i for i, label in enumerate(labels) if label in place], np.int64)
    clips = clips.take(keep)
    targets = np.array([place[labels[i]] for i in keep], np.int64)
    who = np.array([signers[i] for i in keep])

    people = len(set(who.tolist()))
    members: list[Member] = []
    scores = np.zeros((len(keep), len(known)), np.float32)
    tested = np.zeros(len(keep), np.bool_)
    if people < 2:
        members.append(fit(clips, targets, len(known), seed=0, progress=progress, steps=steps))
    else:
        groups = split_signers(who.tolist(), min(MAX_ROUNDS, people))
        for number, group in enumerate(groups):
            out = np.isin(who, list(group))
            inside, outside = np.flatnonzero(~out), np.flatnonzero(out)
            member = fit(
                clips.take(inside),
                targets[inside],
                len(known),
                seed=number,
                progress=lambda share, n=number: progress((n + share) / len(groups)),  # type: ignore[misc]
                steps=steps,
            )
            members.append(member)
            scores[outside] = member.scores(clips.take(outside))
            # A message that only the left-out people signed could not be learned in this round.
            learned = np.isin(targets[outside], targets[inside])
            tested[outside[learned]] = True
    report = _measure(known, targets, who, scores, tested, left_out)
    return Trained(known, members, report)


def _measure(
    known: list[str],
    targets: NDArray[np.int64],
    who: NDArray[np.str_],
    scores: F32,
    tested: NDArray[np.bool_],
    left_out: list[str],
) -> Report:
    best, sure = scores.argmax(axis=1), scores.max(axis=1)
    right = best == targets
    rejects = np.array([label == REJECT for label in known])
    listed = ~rejects[targets]
    results = [
        LabelResult(
            id=label,
            clips=int((targets == i).sum()),
            signers=len(set(who[targets == i].tolist())),
            tested=int((tested & (targets == i)).sum()),
            found=int((tested & right & (targets == i)).sum()),
        )
        for i, label in enumerate(known)
        if label != REJECT
    ]
    accuracy = answered = precision = false_alarms = threshold = None
    in_list = tested & listed
    if in_list.any():
        accuracy = float(right[in_list].mean())
    if int(in_list.sum()) >= MIN_TESTED:
        speaks = tested & ~rejects[best]
        threshold = _threshold(sure[speaks], right[speaks])
        if threshold is not None:
            answers = speaks & (sure >= threshold)
            answered = float(answers[in_list].mean())
            precision = float(right[answers].mean())
            outside = tested & ~listed
            if outside.any():
                false_alarms = float(answers[outside].mean())
    return Report(
        signers=len(set(who.tolist())),
        clips=len(targets),
        messages=len(results),
        left_out=left_out,
        tested=int(in_list.sum()),
        accuracy=accuracy,
        answered=answered,
        precision=precision,
        false_alarms=false_alarms,
        threshold=threshold,
        labels=results,
    )


def _threshold(sure: F32, right: NDArray[np.bool_]) -> float | None:
    """The lowest confidence at which enough answers were right. Never below one half."""
    order = np.argsort(-sure)
    share = np.cumsum(right[order]) / np.arange(1, len(order) + 1)
    good = np.flatnonzero((share >= TARGET_PRECISION) & (sure[order] >= 0.5))
    if len(good) == 0 or good[-1] + 1 < MIN_TESTED // 2:
        return None
    return round(float(sure[order][good[-1]]) - 5e-4, 3)


def weights_of(members: list[Member]) -> Weights:
    out: Weights = {}
    for i, member in enumerate(members):
        out |= {f"{i}/{name}": value for name, value in member.network.weights.items()}
        out |= {f"{i}/mean": member.mean, f"{i}/scale": member.scale}
    return out


def members_from(weights: Weights) -> list[Member]:
    count = 1 + max(int(name.split("/")[0]) for name in weights)
    members = []
    for i in range(count):
        own = {k.split("/")[1]: v for k, v in weights.items() if k.startswith(f"{i}/")}
        mean, scale = own.pop("mean"), own.pop("scale")
        members.append(Member(Network(own), mean, scale))
    return members
