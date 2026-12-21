"""Envoltorios sincronizados para serializar la inferencia local en CPU (T7.2)."""

from __future__ import annotations

import threading
from collections.abc import Sequence
from typing import Literal

from finrag.retrieval.embedder import EmbeddedText, Embedder
from finrag.retrieval.reranker import Reranker


class SerializedEmbedder:
    """Serializa las llamadas de inferencia de un ``Embedder`` bajo un lock compartido."""

    def __init__(self, inner: Embedder, lock: threading.Lock) -> None:
        self._inner = inner
        self._lock = lock

    @property
    def model_name(self) -> str:
        """Nombre del modelo de embeddings subyacente."""
        return self._inner.model_name

    @property
    def dim(self) -> int:
        """Dimensión del vector denso del embedder subyacente."""
        return self._inner.dim

    @property
    def precision(self) -> Literal["fp32", "fp16"]:
        """Precisión declarada del embedder subyacente."""
        return self._inner.precision

    @property
    def doc_max_length(self) -> int:
        """Longitud máxima de documento del embedder subyacente."""
        return self._inner.doc_max_length

    def encode_query(self, text: str) -> EmbeddedText:
        """Codifica una consulta adquiriendo el lock compartido."""
        with self._lock:
            return self._inner.encode_query(text)

    def encode_documents(self, texts: Sequence[str]) -> list[EmbeddedText]:
        """Codifica documentos adquiriendo el lock compartido."""
        with self._lock:
            return self._inner.encode_documents(texts)


class SerializedReranker:
    """Serializa carga e inferencia de un ``Reranker`` local bajo un lock compartido."""

    def __init__(self, inner: Reranker, lock: threading.Lock) -> None:
        self._inner = inner
        self._lock = lock

    @property
    def model_name(self) -> str:
        """Nombre del modelo reranker subyacente."""
        return self._inner.model_name

    def load(self) -> None:
        """Carga el modelo subyacente adquiriendo el lock compartido."""
        with self._lock:
            return self._inner.load()

    def score(self, query: str, passages: Sequence[str]) -> list[float]:
        """Puntúa pasajes en ``[0, 1]`` adquiriendo el lock compartido."""
        with self._lock:
            return self._inner.score(query, passages)

    def score_logits(self, query: str, passages: Sequence[str]) -> list[float]:
        """Calcula logits crudos adquiriendo el lock compartido."""
        with self._lock:
            return self._inner.score_logits(query, passages)


__all__ = ["SerializedEmbedder", "SerializedReranker"]
