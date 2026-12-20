"""Pruebas de serialización acotada de inferencia local (T7.2, CA1, CA3 y CA4)."""

from __future__ import annotations

import threading
from collections.abc import Sequence
from concurrent.futures import ThreadPoolExecutor
from typing import Literal

import pytest

from finrag.retrieval.embedder import EmbeddedText
from tests.retrieval.fakes import FakeEmbedder, FakeReranker


def _load_serialized_classes():
    """Importa los envoltorios de ``serialized.py`` o falla en aserción en fase RED."""
    try:
        from finrag.retrieval import serialized
    except ImportError as exc:
        raise AssertionError("finrag.retrieval.serialized todavía no está implementado") from exc
    return serialized.SerializedEmbedder, serialized.SerializedReranker


class _TrackingEmbedder:
    """Doble de embedder que registra concurrencia y puede bloquearse o fallar."""

    def __init__(
        self,
        *,
        on_enter: threading.Event | None = None,
        gate: threading.Event | None = None,
        error: Exception | None = None,
        tracker: _ConcurrencyTracker | None = None,
    ) -> None:
        self._inner = FakeEmbedder()
        self.model_name = self._inner.model_name
        self.dim = self._inner.dim
        self.precision: Literal["fp32", "fp16"] = self._inner.precision
        self.doc_max_length = self._inner.doc_max_length
        self._on_enter = on_enter
        self._gate = gate
        self._error = error
        self._tracker = tracker

    def _run(self, fn):
        if self._tracker is not None:
            self._tracker.enter()
        try:
            if self._on_enter is not None:
                self._on_enter.set()
            if self._gate is not None:
                self._gate.wait(timeout=1.0)
            if self._error is not None:
                raise self._error
            return fn()
        finally:
            if self._tracker is not None:
                self._tracker.leave()

    def encode_query(self, text: str) -> EmbeddedText:
        return self._run(lambda: self._inner.encode_query(text))

    def encode_documents(self, texts: Sequence[str]) -> list[EmbeddedText]:
        return self._run(lambda: self._inner.encode_documents(texts))


class _TrackingReranker:
    """Doble de reranker que registra concurrencia y puede bloquearse o fallar."""

    def __init__(
        self,
        *,
        on_enter: threading.Event | None = None,
        gate: threading.Event | None = None,
        error: Exception | None = None,
        tracker: _ConcurrencyTracker | None = None,
    ) -> None:
        self._inner = FakeReranker()
        self.model_name = self._inner.model_name
        self._on_enter = on_enter
        self._gate = gate
        self._error = error
        self._tracker = tracker
        self.load_calls = 0

    def _run(self, fn):
        if self._tracker is not None:
            self._tracker.enter()
        try:
            if self._on_enter is not None:
                self._on_enter.set()
            if self._gate is not None:
                self._gate.wait(timeout=1.0)
            if self._error is not None:
                raise self._error
            return fn()
        finally:
            if self._tracker is not None:
                self._tracker.leave()

    def load(self) -> None:
        self._run(self._increment_load)

    def _increment_load(self) -> None:
        self.load_calls += 1

    def score(self, query: str, passages: Sequence[str]) -> list[float]:
        return self._run(lambda: self._inner.score(query, passages))

    def score_logits(self, query: str, passages: Sequence[str]) -> list[float]:
        return self._run(lambda: self._inner.score_logits(query, passages))


class _ConcurrencyTracker:
    """Mide el número máximo de inferencias simultáneas activas."""

    def __init__(self) -> None:
        self._guard = threading.Lock()
        self.active = 0
        self.max_active = 0

    def enter(self) -> None:
        with self._guard:
            self.active += 1
            self.max_active = max(self.max_active, self.active)

    def leave(self) -> None:
        with self._guard:
            self.active -= 1


@pytest.mark.parametrize("holder", ["embedder", "reranker"])
def test_inferencia_local_nunca_ejecuta_en_paralelo_entre_embedder_y_reranker(
    holder: str,
) -> None:
    """CA1: con 4 hilos y un lock compartido, nunca hay más de una inferencia activa."""
    serialized_embedder_cls, serialized_reranker_cls = _load_serialized_classes()
    lock = threading.Lock()
    tracker = _ConcurrencyTracker()
    holder_entered = threading.Event()
    allow_holder_exit = threading.Event()
    other_entered = threading.Event()

    if holder == "embedder":
        raw_embedder = _TrackingEmbedder(
            on_enter=holder_entered,
            gate=allow_holder_exit,
            tracker=tracker,
        )
        raw_reranker = _TrackingReranker(on_enter=other_entered, tracker=tracker)
    else:
        raw_embedder = _TrackingEmbedder(on_enter=other_entered, tracker=tracker)
        raw_reranker = _TrackingReranker(
            on_enter=holder_entered,
            gate=allow_holder_exit,
            tracker=tracker,
        )

    embedder = serialized_embedder_cls(raw_embedder, lock)
    reranker = serialized_reranker_cls(raw_reranker, lock)

    def hold_call() -> None:
        if holder == "embedder":
            embedder.encode_query("consulta principal")
        else:
            reranker.score("consulta principal", ["pasaje A"])

    other_ops = (
        [
            lambda: reranker.score("q1", ["p1"]),
            lambda: reranker.score_logits("q2", ["p2"]),
            lambda: reranker.load(),
        ]
        if holder == "embedder"
        else [
            lambda: embedder.encode_query("q1"),
            lambda: embedder.encode_documents(["d1"]),
            lambda: embedder.encode_query("q2"),
        ]
    )

    with ThreadPoolExecutor(max_workers=4) as pool:
        holder_future = pool.submit(hold_call)
        assert holder_entered.wait(timeout=1.0), "La llamada principal no entró"
        other_futures = [pool.submit(op) for op in other_ops]
        try:
            # Si falta el lock en cualquiera de los dos envoltorios, otro hilo entrará aquí.
            assert other_entered.wait(timeout=0.1) is False, (
                "Otra inferencia entró mientras el lock estaba ocupado"
            )
        finally:
            allow_holder_exit.set()
        holder_future.result(timeout=2.0)
        for future in other_futures:
            future.result(timeout=2.0)

    assert tracker.max_active == 1


@pytest.mark.parametrize(
    ("target", "method"),
    [
        ("embedder", "encode_query"),
        ("embedder", "encode_documents"),
        ("reranker", "score"),
        ("reranker", "score_logits"),
        ("reranker", "load"),
    ],
)
def test_excepcion_en_inferencia_libera_el_lock(target: str, method: str) -> None:
    """CA3: si la inferencia lanza una excepción, el lock queda libre inmediatamente."""
    serialized_embedder_cls, serialized_reranker_cls = _load_serialized_classes()
    lock = threading.Lock()
    error = RuntimeError("fallo de inferencia")

    if target == "embedder":
        wrapper = serialized_embedder_cls(_TrackingEmbedder(error=error), lock)
        args = ("consulta",) if method == "encode_query" else (["doc"],)
    else:
        wrapper = serialized_reranker_cls(_TrackingReranker(error=error), lock)
        args = () if method == "load" else ("consulta", ["pasaje"])

    with pytest.raises(RuntimeError, match="fallo de inferencia"):
        getattr(wrapper, method)(*args)

    acquired = lock.acquire(blocking=False)
    try:
        assert acquired is True, "El lock no se liberó tras la excepción"
    finally:
        if acquired:
            lock.release()


def test_serialized_embedder_conserva_atributos_y_resultados() -> None:
    """CA4: SerializedEmbedder preserva metadatos y salida exacta del embedder base."""
    serialized_embedder_cls, _ = _load_serialized_classes()
    inner = FakeEmbedder(dim=16)
    wrapper = serialized_embedder_cls(inner, threading.Lock())

    assert wrapper.model_name == inner.model_name
    assert wrapper.dim == inner.dim
    assert wrapper.precision == inner.precision
    assert wrapper.doc_max_length == inner.doc_max_length
    assert wrapper.encode_query("DORA art. 19") == inner.encode_query("DORA art. 19")
    docs = ["primer documento", "segundo documento"]
    assert wrapper.encode_documents(docs) == inner.encode_documents(docs)


def test_serialized_reranker_conserva_atributos_y_resultados() -> None:
    """CA4: SerializedReranker preserva model_name, load y salidas exactas del reranker base."""
    _, serialized_reranker_cls = _load_serialized_classes()
    inner = _TrackingReranker()
    reference = FakeReranker()
    wrapper = serialized_reranker_cls(inner, threading.Lock())

    assert wrapper.model_name == reference.model_name
    wrapper.load()
    assert inner.load_calls == 1
    passages = ["DORA exige notificación", "texto ajeno"]
    assert wrapper.score("DORA notificación", passages) == reference.score(
        "DORA notificación", passages
    )
    assert wrapper.score_logits("DORA notificación", passages) == reference.score_logits(
        "DORA notificación", passages
    )
