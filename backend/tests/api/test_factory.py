"""Pruebas de precarga, hilos y lock acotado en ``build_production_deps`` (T7.2, CA1, CA5 y CA6)."""

from __future__ import annotations

import json
import logging
import threading
import traceback
from collections.abc import Sequence
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Literal

import httpx
import pytest
from fastapi.testclient import TestClient

from finrag.api import app as app_module
from finrag.api import factory as factory_module
from finrag.api.app import create_app
from finrag.contracts.api import QueryRequest
from finrag.contracts.generation import AnswerStatus, LLMStructuredAnswer
from finrag.generation.providers import ChainResult
from finrag.retrieval import config as retrieval_config
from finrag.retrieval import reranker as reranker_module
from finrag.retrieval.embedder import EmbeddedText
from finrag.retrieval.openrouter_reranker import OpenRouterReranker
from tests.contracts.factories import make_chunk
from tests.retrieval.fakes import FakeEmbedder, FakeReranker


@pytest.fixture(autouse=True)
def _aislar_env_factory(monkeypatch: pytest.MonkeyPatch) -> None:
    for var in (
        "PRELOAD_MODELS",
        "TORCH_THREADS",
        "ONNX_THREADS",
        "QDRANT_URL",
        "QDRANT_API_KEY",
        "RERANKER_BACKEND",
        "RERANKER_MODEL",
        "OPENROUTER_API_KEY",
    ):
        monkeypatch.delenv(var, raising=False)


class _SpyEmbedder:
    """Doble de ``BgeM3Embedder`` que registra el orden de carga y calentamiento."""

    def __init__(
        self,
        events: list[tuple[str, object]],
        *,
        load_error: Exception | None = None,
        encode_error: Exception | None = None,
        on_encode: threading.Event | None = None,
        on_encode_done: threading.Event | None = None,
        encode_gate: threading.Event | None = None,
    ) -> None:
        self._inner = FakeEmbedder()
        self.model_name = self._inner.model_name
        self.dim = self._inner.dim
        self.precision: Literal["fp32", "fp16"] = self._inner.precision
        self.doc_max_length = self._inner.doc_max_length
        self._events = events
        self._load_error = load_error
        self._encode_error = encode_error
        self._on_encode = on_encode
        self._on_encode_done = on_encode_done
        self._encode_gate = encode_gate
        self.load_calls = 0

    def load(self) -> None:
        self.load_calls += 1
        self._events.append(("embedder.load", self.load_calls))
        if self._load_error is not None:
            raise self._load_error

    def encode_query(self, text: str) -> EmbeddedText:
        self._events.append(("embedder.encode_query", text))
        if self._on_encode is not None:
            self._on_encode.set()
        if self._encode_gate is not None:
            self._encode_gate.wait(timeout=1.0)
        if self._encode_error is not None:
            error = self._encode_error
            self._encode_error = None
            raise error
        result = self._inner.encode_query(text)
        if self._on_encode_done is not None:
            self._on_encode_done.set()
        return result

    def encode_documents(self, texts: Sequence[str]) -> list[EmbeddedText]:
        return self._inner.encode_documents(texts)


class _SpyReranker:
    """Doble de reranker local que registra ``load`` y permite medir exclusión mutua."""

    def __init__(
        self,
        events: list[tuple[str, object]],
        *,
        load_error: Exception | None = None,
        on_score: threading.Event | None = None,
    ) -> None:
        self._inner = FakeReranker()
        self.model_name = self._inner.model_name
        self._events = events
        self._load_error = load_error
        self._on_score = on_score
        self.load_calls = 0

    def load(self) -> None:
        self.load_calls += 1
        self._events.append(("reranker.load", self.load_calls))
        if self._load_error is not None:
            raise self._load_error

    def score(self, query: str, passages: Sequence[str]) -> list[float]:
        self._events.append(("reranker.score", query))
        if self._on_score is not None:
            self._on_score.set()
        return self._inner.score(query, passages)

    def score_logits(self, query: str, passages: Sequence[str]) -> list[float]:
        return self._inner.score_logits(query, passages)


class _FakeQdrantClient:
    def __init__(self, **kwargs) -> None:
        self.kwargs = kwargs
        self.closed = False

    def get_collection(self, collection_name: str):
        return type("CollectionInfo", (), {"points_count": 42})()

    def close(self) -> None:
        self.closed = True


class _FakeChain:
    def complete(self, messages, schema=LLMStructuredAnswer) -> ChainResult:
        del messages, schema
        return ChainResult(
            parsed=LLMStructuredAnswer(status=AnswerStatus.ABSTAINED, claims=[]),
            attempts=[],
            provider="fake",
            model="fake-model",
        )


def _make_qdrant_responses(payload: dict[str, object]) -> list[object]:
    """Construye la respuesta de ``query_batch_points`` (denso, disperso y RRF)."""
    point = type("ScoredPoint", (), {"id": "chunk-1", "score": 0.9, "payload": payload})()
    branch = type("QueryResponse", (), {"points": [point]})()
    return [branch, branch, branch]


def _patch_factory_deps(
    monkeypatch: pytest.MonkeyPatch,
    events: list[tuple[str, object]],
    embedder: _SpyEmbedder,
    reranker: _SpyReranker,
    *,
    qdrant_factory=None,
    chain_factory=None,
    tau_value: float = 0.5,
) -> None:
    def spy_torch(num_threads: int | None = None) -> None:
        events.append(("configure_torch_determinism", num_threads))

    monkeypatch.setattr(retrieval_config, "configure_torch_determinism", spy_torch)
    monkeypatch.setattr(factory_module, "configure_torch_determinism", spy_torch, raising=False)
    monkeypatch.setattr(factory_module, "QdrantClient", qdrant_factory or _FakeQdrantClient)
    monkeypatch.setattr(factory_module, "BgeM3Embedder", lambda **kwargs: embedder)
    monkeypatch.setattr(factory_module, "build_reranker", lambda settings: reranker)
    monkeypatch.setattr(
        factory_module,
        "build_provider_chain",
        chain_factory or (lambda settings, cache: _FakeChain()),
    )
    monkeypatch.setattr(factory_module, "load_served_tau", lambda path, model, backend: tau_value)


def test_precarga_activa_fija_hilos_antes_de_cargar_cada_modelo_una_vez(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    """CA5: con PRELOAD_MODELS=1, fija hilos de torch antes de load() y calentamiento."""
    monkeypatch.setenv("PRELOAD_MODELS", "1")
    monkeypatch.setenv("TORCH_THREADS", "2")
    events: list[tuple[str, object]] = []
    embedder = _SpyEmbedder(events)
    reranker = _SpyReranker(events)
    _patch_factory_deps(monkeypatch, events, embedder, reranker)

    _, close = factory_module.build_production_deps(tmp_path)
    close()

    event_names = [name for name, _ in events]
    assert ("configure_torch_determinism", 2) in events
    assert embedder.load_calls == 1
    assert reranker.load_calls == 1
    assert "embedder.encode_query" in event_names

    torch_idx = event_names.index("configure_torch_determinism")
    embed_load_idx = event_names.index("embedder.load")
    warmup_idx = event_names.index("embedder.encode_query")
    rerank_load_idx = event_names.index("reranker.load")
    assert torch_idx < embed_load_idx
    assert embed_load_idx < warmup_idx
    assert torch_idx < rerank_load_idx


def test_precarga_inactiva_no_carga_modelos_pero_fija_hilos(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    """CA5: con PRELOAD_MODELS=0, no llama a load() ni calienta, pero sí configura torch."""
    monkeypatch.setenv("PRELOAD_MODELS", "0")
    monkeypatch.setenv("TORCH_THREADS", "2")
    events: list[tuple[str, object]] = []
    embedder = _SpyEmbedder(events)
    reranker = _SpyReranker(events)
    _patch_factory_deps(monkeypatch, events, embedder, reranker)

    _, close = factory_module.build_production_deps(tmp_path)
    close()

    assert ("configure_torch_determinism", 2) in events
    assert embedder.load_calls == 0
    assert reranker.load_calls == 0
    assert "embedder.encode_query" not in [name for name, _ in events]


@pytest.mark.parametrize(
    "failing_step",
    ["embedder.load", "embedder.encode_query", "reranker.load"],
)
def test_fallo_en_precarga_no_impide_arrancar_y_registra_solo_tipo_de_excepcion(
    failing_step: str,
    monkeypatch: pytest.MonkeyPatch,
    tmp_path: Path,
    caplog: pytest.LogCaptureFixture,
) -> None:
    """CA6: si la precarga falla en cualquier paso, /api/health responde y omite el mensaje."""
    monkeypatch.setenv("PRELOAD_MODELS", "1")
    events: list[tuple[str, object]] = []
    secret_detail = "ruta-sensible-y-mensaje-interno-9941"
    error = RuntimeError(secret_detail)
    embedder = _SpyEmbedder(
        events,
        load_error=error if failing_step == "embedder.load" else None,
        encode_error=error if failing_step == "embedder.encode_query" else None,
    )
    reranker = _SpyReranker(
        events,
        load_error=error if failing_step == "reranker.load" else None,
    )
    _patch_factory_deps(monkeypatch, events, embedder, reranker)

    original_build = factory_module.build_production_deps
    monkeypatch.setattr(
        app_module,
        "build_production_deps",
        lambda _repo_root, tracer_provider=None: original_build(
            tmp_path, tracer_provider=tracer_provider
        ),
    )

    caplog.set_level(logging.WARNING)
    with TestClient(create_app()) as client:
        response = client.get("/api/health")

    assert response.status_code == 200
    assert "RuntimeError" in caplog.text
    assert secret_detail not in caplog.text


def test_fallo_al_cargar_embedder_omite_calentamiento_y_carga_reranker(
    monkeypatch: pytest.MonkeyPatch,
    tmp_path: Path,
    caplog: pytest.LogCaptureFixture,
) -> None:
    """Si falla la carga del embedder, no se reintenta al calentar y el reranker se precarga."""
    monkeypatch.setenv("PRELOAD_MODELS", "1")
    events: list[tuple[str, object]] = []
    embedder = _SpyEmbedder(events, load_error=RuntimeError("fallo de carga"))
    reranker = _SpyReranker(events)
    _patch_factory_deps(monkeypatch, events, embedder, reranker)

    caplog.set_level(logging.WARNING)
    _, close = factory_module.build_production_deps(tmp_path)
    close()

    assert "embedder.encode_query" not in [name for name, _ in events]
    assert reranker.load_calls == 1
    assert caplog.text.count("Fallo en precarga") == 1


@pytest.mark.parametrize("blocked_stage", ["qdrant", "llm"])
def test_engine_answer_no_bloquea_embedding_mientras_otra_espera_fuera_de_inferencia(
    blocked_stage: str,
    monkeypatch: pytest.MonkeyPatch,
    tmp_path: Path,
) -> None:
    """CA2: con build_production_deps y el motor real, Qdrant o LLM no bloquean encode_query."""
    monkeypatch.setenv("PRELOAD_MODELS", "0")
    events: list[tuple[str, object]] = []
    chunk_payload = make_chunk().model_dump(mode="json")
    blocked_entered = threading.Event()
    release_blocked = threading.Event()
    second_embed_done = threading.Event()
    stage_lock = threading.Lock()
    first_blocked = False

    class _TrackingThreadEmbedder(_SpyEmbedder):
        def encode_query(self, text: str) -> EmbeddedText:
            result = super().encode_query(text)
            if text == "consulta concurrente":
                second_embed_done.set()
            return result

    class _BlockingQdrantClient(_FakeQdrantClient):
        def query_batch_points(self, **kwargs):
            nonlocal first_blocked
            del kwargs
            should_block = False
            if blocked_stage == "qdrant":
                with stage_lock:
                    if not first_blocked:
                        first_blocked = True
                        should_block = True
            if should_block:
                blocked_entered.set()
                release_blocked.wait(timeout=2.0)
            return _make_qdrant_responses(chunk_payload)

    class _BlockingChain(_FakeChain):
        def complete(self, messages, schema=LLMStructuredAnswer) -> ChainResult:
            nonlocal first_blocked
            should_block = False
            if blocked_stage == "llm":
                with stage_lock:
                    if not first_blocked:
                        first_blocked = True
                        should_block = True
            if should_block:
                blocked_entered.set()
                release_blocked.wait(timeout=2.0)
            return super().complete(messages, schema)

    embedder = _TrackingThreadEmbedder(events)
    reranker = _SpyReranker(events)
    _patch_factory_deps(
        monkeypatch,
        events,
        embedder,
        reranker,
        qdrant_factory=_BlockingQdrantClient,
        chain_factory=lambda settings, cache: _BlockingChain(),
        tau_value=0.0,
    )

    deps, close = factory_module.build_production_deps(tmp_path)
    try:
        with ThreadPoolExecutor(max_workers=2) as pool:
            first_future = pool.submit(deps.engine.answer, QueryRequest(query="consulta bloqueada"))
            assert blocked_entered.wait(timeout=1.0), f"La consulta 1 no llegó a {blocked_stage}"
            second_future = pool.submit(
                deps.engine.answer, QueryRequest(query="consulta concurrente")
            )
            try:
                assert second_embed_done.wait(timeout=0.5), (
                    f"La consulta 2 no completó encode_query mientras la 1 esperaba en "
                    f"{blocked_stage}"
                )
            finally:
                release_blocked.set()
            first_response = first_future.result(timeout=2.0)
            second_response = second_future.result(timeout=2.0)

        assert first_response.query == "consulta bloqueada"
        assert second_response.query == "consulta concurrente"
    finally:
        close()


def test_factory_comparte_un_unico_lock_entre_embedder_y_reranker_local(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    """CA1: el embedder y el reranker construidos por la factoría comparten el mismo lock."""
    monkeypatch.setenv("PRELOAD_MODELS", "0")
    events: list[tuple[str, object]] = []
    embed_entered = threading.Event()
    release_embed = threading.Event()
    rerank_entered = threading.Event()
    embedder = _SpyEmbedder(events, on_encode=embed_entered, encode_gate=release_embed)
    reranker = _SpyReranker(events, on_score=rerank_entered)
    _patch_factory_deps(monkeypatch, events, embedder, reranker)

    deps, close = factory_module.build_production_deps(tmp_path)
    try:
        retriever = deps.engine._retriever
        wrapped_embedder = retriever._searcher._embedder
        wrapped_reranker = retriever._reranker

        embed_thread = threading.Thread(
            target=lambda: wrapped_embedder.encode_query("consulta"),
            daemon=True,
        )
        rerank_thread = threading.Thread(
            target=lambda: wrapped_reranker.score("consulta", ["pasaje"]),
            daemon=True,
        )
        embed_thread.start()
        assert embed_entered.wait(timeout=1.0)
        rerank_thread.start()
        try:
            assert rerank_entered.wait(timeout=0.1) is False, (
                "El reranker local entró mientras el embedder tenía el lock"
            )
        finally:
            release_embed.set()
            embed_thread.join(timeout=2.0)
            rerank_thread.join(timeout=2.0)
    finally:
        close()


def _write_temp_tau_json(
    repo_root: Path,
    entries: list[tuple[str, str, float]],
    *,
    default_index: int = 0,
) -> Path:
    """Crea un ``eval/config/tau.json`` temporal sin tocar el del repositorio."""
    tau_dir = repo_root / "eval/config"
    tau_dir.mkdir(parents=True, exist_ok=True)
    rerankers = {
        f"entry-{idx}": {
            "reranker_model": model,
            "reranker_backend": backend,
            "tau": tau,
        }
        for idx, (model, backend, tau) in enumerate(entries)
    }
    tau_path = tau_dir / "tau.json"
    tau_path.write_text(
        json.dumps({"default": f"entry-{default_index}", "rerankers": rerankers}),
        encoding="utf-8",
    )
    return tau_path


def _patch_factory_without_reranker_stub(
    monkeypatch: pytest.MonkeyPatch,
    embedder: _SpyEmbedder,
    *,
    qdrant_factory=None,
    chain_factory=None,
) -> None:
    """Parchea infraestructura externa manteniendo ``build_reranker`` y ``load_served_tau``."""
    monkeypatch.setattr(retrieval_config, "configure_torch_determinism", lambda _n=None: None)
    monkeypatch.setattr(
        factory_module, "configure_torch_determinism", lambda _n=None: None, raising=False
    )
    monkeypatch.setattr(factory_module, "QdrantClient", qdrant_factory or _FakeQdrantClient)
    monkeypatch.setattr(factory_module, "BgeM3Embedder", lambda **kwargs: embedder)
    monkeypatch.setattr(
        factory_module,
        "build_provider_chain",
        chain_factory or (lambda settings, cache: _FakeChain()),
    )


def test_t74_ca2_reranker_remoto_no_se_bloquea_con_lock_de_embedding(
    monkeypatch: pytest.MonkeyPatch,
    tmp_path: Path,
) -> None:
    """CA2: con el lock de inferencia retenido por un embedding, ``score`` remoto termina."""
    monkeypatch.chdir(tmp_path)
    _write_temp_tau_json(tmp_path, [("cohere/rerank-5-pro", "openrouter", 0.5)])
    monkeypatch.setenv("PRELOAD_MODELS", "0")
    monkeypatch.setenv("RERANKER_BACKEND", "openrouter")
    monkeypatch.setenv("RERANKER_MODEL", "cohere/rerank-5-pro")
    monkeypatch.setenv("OPENROUTER_API_KEY", "sk-or-test-ca2")

    transport = httpx.MockTransport(
        lambda request: httpx.Response(
            200,
            json={
                "model": "cohere/rerank-5-pro",
                "provider": "Cohere",
                "results": [{"index": 0, "relevance_score": 0.85}],
            },
        )
    )
    monkeypatch.setattr(
        reranker_module,
        "OpenRouterReranker",
        lambda *args, **kwargs: OpenRouterReranker(*args, transport=transport, **kwargs),
        raising=False,
    )

    events: list[tuple[str, object]] = []
    embed_entered = threading.Event()
    release_embed = threading.Event()
    score_done = threading.Event()
    score_result: list[list[float]] = []

    embedder = _SpyEmbedder(events, on_encode=embed_entered, encode_gate=release_embed)
    _patch_factory_without_reranker_stub(monkeypatch, embedder)

    deps, close = factory_module.build_production_deps(tmp_path)
    try:
        retriever = deps.engine._retriever
        wrapped_embedder = retriever._searcher._embedder
        reranker = retriever._reranker

        embed_thread = threading.Thread(
            target=lambda: wrapped_embedder.encode_query("consulta bloqueante"),
            daemon=True,
        )

        def _run_remote_score() -> None:
            score_result.append(reranker.score("consulta remota", ["pasaje"]))
            score_done.set()

        score_thread = threading.Thread(target=_run_remote_score, daemon=True)
        embed_thread.start()
        assert embed_entered.wait(timeout=1.0)
        score_thread.start()
        try:
            assert score_done.wait(timeout=1.0), (
                "El reranker remoto quedó bloqueado por el lock de inferencia local"
            )
            assert score_result == [[0.85]]
        finally:
            release_embed.set()
            embed_thread.join(timeout=2.0)
            score_thread.join(timeout=2.0)
    finally:
        close()


@pytest.mark.parametrize("raw_key", [None, "", "   "])
def test_t74_ca3_openrouter_sin_clave_falla_sin_secretos_y_cierra_qdrant(
    monkeypatch: pytest.MonkeyPatch,
    tmp_path: Path,
    raw_key: str | None,
) -> None:
    """CA3: sin clave válida para ``openrouter``, falla y cierra Qdrant."""
    monkeypatch.chdir(tmp_path)
    _write_temp_tau_json(tmp_path, [("cohere/rerank-5-pro", "openrouter", 0.5)])
    monkeypatch.setenv("PRELOAD_MODELS", "0")
    monkeypatch.setenv("RERANKER_BACKEND", "openrouter")
    monkeypatch.setenv("RERANKER_MODEL", "cohere/rerank-5-pro")
    if raw_key is None:
        monkeypatch.delenv("OPENROUTER_API_KEY", raising=False)
    else:
        monkeypatch.setenv("OPENROUTER_API_KEY", raw_key)

    created_clients: list[_FakeQdrantClient] = []

    def _qdrant_factory(**kwargs):
        client = _FakeQdrantClient(**kwargs)
        created_clients.append(client)
        return client

    events: list[tuple[str, object]] = []
    _patch_factory_without_reranker_stub(
        monkeypatch,
        _SpyEmbedder(events),
        qdrant_factory=_qdrant_factory,
    )

    with pytest.raises(ValueError, match="OPENROUTER_API_KEY"):
        factory_module.build_production_deps(tmp_path)

    assert len(created_clients) == 1
    assert created_clients[0].closed is True


def test_t74_ca3_sin_tau_falla_cierra_qdrant_y_reranker_sin_filtrar_clave(
    monkeypatch: pytest.MonkeyPatch,
    tmp_path: Path,
) -> None:
    """CA3: sin τ para ``openrouter``, falla, cierra Qdrant y cliente HTTP, y no filtra la clave."""
    sentinel_key = "sk-or-centinela-t74-traza-5541"
    monkeypatch.chdir(tmp_path)
    _write_temp_tau_json(tmp_path, [("BAAI/bge-reranker-v2-m3", "onnx-int8", 0.1212)])
    monkeypatch.setenv("PRELOAD_MODELS", "0")
    monkeypatch.setenv("RERANKER_BACKEND", "openrouter")
    monkeypatch.setenv("RERANKER_MODEL", "cohere/rerank-5-pro")
    monkeypatch.setenv("OPENROUTER_API_KEY", sentinel_key)

    created_clients: list[_FakeQdrantClient] = []
    remote_close_calls: list[bool] = []

    def _qdrant_factory(**kwargs):
        client = _FakeQdrantClient(**kwargs)
        created_clients.append(client)
        return client

    class _SpyRemoteReranker(OpenRouterReranker):
        def close(self) -> None:
            remote_close_calls.append(True)
            super().close()

    transport = httpx.MockTransport(lambda request: httpx.Response(500))
    monkeypatch.setattr(
        reranker_module,
        "OpenRouterReranker",
        lambda *args, **kwargs: _SpyRemoteReranker(*args, transport=transport, **kwargs),
        raising=False,
    )
    events: list[tuple[str, object]] = []
    _patch_factory_without_reranker_stub(
        monkeypatch,
        _SpyEmbedder(events),
        qdrant_factory=_qdrant_factory,
    )

    with pytest.raises(ValueError) as exc_info:
        factory_module.build_production_deps(tmp_path)

    formatted_tb = "".join(traceback.format_exception(exc_info.value))
    assert sentinel_key not in formatted_tb
    assert len(created_clients) == 1
    assert created_clients[0].closed is True
    assert remote_close_calls == [True]


def test_t74_ca3_backend_local_con_clave_openrouter_vacia_arranca(
    monkeypatch: pytest.MonkeyPatch,
    tmp_path: Path,
) -> None:
    """CA3 (guarda): con backend local y ``OPENROUTER_API_KEY`` vacía, la factoría arranca."""
    monkeypatch.chdir(tmp_path)
    _write_temp_tau_json(tmp_path, [("BAAI/bge-reranker-v2-m3", "onnx-int8", 0.1212)])
    monkeypatch.setenv("PRELOAD_MODELS", "0")
    monkeypatch.setenv("OPENROUTER_API_KEY", "")

    created_clients: list[_FakeQdrantClient] = []

    def _qdrant_factory(**kwargs):
        client = _FakeQdrantClient(**kwargs)
        created_clients.append(client)
        return client

    events: list[tuple[str, object]] = []
    _patch_factory_without_reranker_stub(
        monkeypatch,
        _SpyEmbedder(events),
        qdrant_factory=_qdrant_factory,
    )

    deps, close = factory_module.build_production_deps(tmp_path)
    assert deps is not None
    close()
    assert len(created_clients) == 1
    assert created_clients[0].closed is True


@pytest.mark.parametrize("failure_mode", ["ok", "reranker_fails", "qdrant_fails"])
def test_t74_ca4_close_cierra_reranker_y_qdrant_aunque_uno_falle(
    monkeypatch: pytest.MonkeyPatch,
    tmp_path: Path,
    failure_mode: str,
) -> None:
    """CA4: ``close()`` cierra tanto el reranker remoto como Qdrant aunque uno falle."""
    monkeypatch.chdir(tmp_path)
    _write_temp_tau_json(tmp_path, [("cohere/rerank-5-pro", "openrouter", 0.5)])
    monkeypatch.setenv("PRELOAD_MODELS", "0")
    monkeypatch.setenv("RERANKER_BACKEND", "openrouter")
    monkeypatch.setenv("RERANKER_MODEL", "cohere/rerank-5-pro")
    monkeypatch.setenv("OPENROUTER_API_KEY", "sk-or-test-ca4")

    close_calls: list[str] = []

    class _RecordingQdrant(_FakeQdrantClient):
        def close(self) -> None:
            close_calls.append("qdrant")
            super().close()
            if failure_mode == "qdrant_fails":
                raise RuntimeError("fallo qdrant")

    class _RecordingRemoteReranker(OpenRouterReranker):
        def close(self) -> None:
            close_calls.append("reranker")
            super().close()
            if failure_mode == "reranker_fails":
                raise RuntimeError("fallo reranker")

    transport = httpx.MockTransport(lambda request: httpx.Response(500))
    monkeypatch.setattr(
        reranker_module,
        "OpenRouterReranker",
        lambda *args, **kwargs: _RecordingRemoteReranker(*args, transport=transport, **kwargs),
        raising=False,
    )
    events: list[tuple[str, object]] = []
    _patch_factory_without_reranker_stub(
        monkeypatch,
        _SpyEmbedder(events),
        qdrant_factory=_RecordingQdrant,
    )

    _, close = factory_module.build_production_deps(tmp_path)

    if failure_mode == "ok":
        close()
    elif failure_mode == "reranker_fails":
        with pytest.raises(RuntimeError, match="fallo reranker"):
            close()
    else:
        with pytest.raises(RuntimeError, match="fallo qdrant"):
            close()

    assert set(close_calls) == {"qdrant", "reranker"}


def test_t74_ca5_fallo_remoto_devuelve_503_sin_filtrar_datos_ni_fallback_local(
    monkeypatch: pytest.MonkeyPatch,
    tmp_path: Path,
    caplog: pytest.LogCaptureFixture,
) -> None:
    """CA5: un 500 del reranker remoto devuelve 503 sin secretos ni fallback local."""
    sentinel_key = "sk-or-centinela-503-key"
    sentinel_query = "¿Pregunta privada centinela sobre DORA 7712?"
    sentinel_passage = "Pasaje confidencial centinela 8843 del articulo 19"

    monkeypatch.chdir(tmp_path)
    _write_temp_tau_json(tmp_path, [("cohere/rerank-5-pro", "openrouter", 0.5)])
    monkeypatch.setenv("PRELOAD_MODELS", "0")
    monkeypatch.setenv("RERANKER_BACKEND", "openrouter")
    monkeypatch.setenv("RERANKER_MODEL", "cohere/rerank-5-pro")
    monkeypatch.setenv("OPENROUTER_API_KEY", sentinel_key)

    chunk_payload = make_chunk(text=sentinel_passage).model_dump(mode="json")

    class _PayloadQdrant(_FakeQdrantClient):
        def query_batch_points(self, **kwargs):
            del kwargs
            return _make_qdrant_responses(chunk_payload)

    def _forbidden_local(*args, **kwargs):
        raise AssertionError("No se debe construir ni llamar a un reranker local")

    monkeypatch.setattr(reranker_module, "OnnxInt8Reranker", _forbidden_local)
    monkeypatch.setattr(reranker_module, "TransformersReranker", _forbidden_local)
    monkeypatch.setattr(reranker_module, "BgeReranker", _forbidden_local)

    remote_requests: list[httpx.Request] = []

    def _remote_failure(request: httpx.Request) -> httpx.Response:
        remote_requests.append(request)
        return httpx.Response(
            500,
            json={"error": {"message": f"error remoto {sentinel_query} {sentinel_passage}"}},
        )

    transport = httpx.MockTransport(_remote_failure)
    monkeypatch.setattr(
        reranker_module,
        "OpenRouterReranker",
        lambda *args, **kwargs: OpenRouterReranker(
            *args, transport=transport, sleep=lambda _s: None, **kwargs
        ),
        raising=False,
    )

    events: list[tuple[str, object]] = []
    _patch_factory_without_reranker_stub(
        monkeypatch,
        _SpyEmbedder(events),
        qdrant_factory=_PayloadQdrant,
    )

    original_build = factory_module.build_production_deps
    monkeypatch.setattr(
        app_module,
        "build_production_deps",
        lambda _repo_root, tracer_provider=None: original_build(
            tmp_path, tracer_provider=tracer_provider
        ),
    )

    caplog.set_level(logging.DEBUG)
    with TestClient(create_app()) as client:
        response = client.post("/api/query", json={"query": sentinel_query})

    assert response.status_code == 503
    assert response.json() == {"detail": app_module._QUERY_SERVICE_UNAVAILABLE}
    # Cualquier excepción da 503: se comprueba que la causa es el reranker remoto.
    assert len(remote_requests) == 2
    assert "OpenRouterRerankError" in caplog.text
    for secret in (sentinel_key, sentinel_query, sentinel_passage):
        assert secret not in response.text
        assert secret not in caplog.text
