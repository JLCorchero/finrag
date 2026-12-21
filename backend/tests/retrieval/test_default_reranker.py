"""Tests de aceptación para T4.8c: reranker por defecto ``bge-reranker-v2-m3`` ``onnx-int8``."""

from __future__ import annotations

from pathlib import Path
from unittest.mock import MagicMock

import httpx
import pytest
from eval.config import load_tau_from_file
from pydantic import SecretStr

from finrag.contracts.retrieval import RetrievalMode
from finrag.retrieval import reranker as reranker_module
from finrag.retrieval.config import RetrievalSettings
from finrag.retrieval.openrouter_reranker import OpenRouterReranker
from finrag.retrieval.pipeline import Retriever
from finrag.retrieval.reranker import OnnxInt8Reranker, TransformersReranker, build_reranker

_REPO_ROOT = Path(__file__).resolve().parents[3]


def test_ca1_retrieval_settings_defaults_bge_onnx_int8() -> None:
    """CA1: ``RetrievalSettings`` usa ``bge-reranker-v2-m3`` ``onnx-int8`` y valores B4."""
    settings = RetrievalSettings(_env_file=None)

    assert settings.reranker_model == "BAAI/bge-reranker-v2-m3"
    assert settings.reranker_backend == "onnx-int8"
    assert settings.top_k_candidates == 10
    assert settings.rerank_batch_size == 2
    assert settings.rerank_max_length == 512
    assert settings.top_k_final == 5

    reranker = build_reranker(settings)
    assert isinstance(reranker, OnnxInt8Reranker)
    assert reranker.model_name == "BAAI/bge-reranker-v2-m3"
    assert reranker.batch_size == 2
    assert reranker.max_length == 512
    assert str(reranker.cache_dir).endswith("bge-reranker-v2-m3-int8")


def test_ca2_perfil_rapido_minilm_desde_env(monkeypatch: pytest.MonkeyPatch) -> None:
    """CA2: con variables de entorno del perfil rápido se sirve MiniLM fp32."""
    monkeypatch.setenv("RERANKER_MODEL", "cross-encoder/mmarco-mMiniLMv2-L12-H384-v1")
    monkeypatch.setenv("RERANKER_BACKEND", "transformers")

    settings = RetrievalSettings(_env_file=None)
    assert settings.reranker_model == "cross-encoder/mmarco-mMiniLMv2-L12-H384-v1"
    assert settings.reranker_backend == "transformers"

    reranker = build_reranker(settings)
    assert isinstance(reranker, TransformersReranker)
    assert reranker.model_name == "cross-encoder/mmarco-mMiniLMv2-L12-H384-v1"


def test_ca2_env_example_documenta_perfiles_y_tau() -> None:
    """CA2: ``.env.example`` documenta ambos perfiles, sus τ y ``eval/config/tau.json``."""
    env_text = (_REPO_ROOT / ".env.example").read_text(encoding="utf-8")

    assert "RERANKER_MODEL=BAAI/bge-reranker-v2-m3" in env_text
    assert "RERANKER_BACKEND=onnx-int8" in env_text
    assert "TOP_K_CANDIDATES=10" in env_text
    assert "RERANK_TAU=0.1212" in env_text
    assert "cross-encoder/mmarco-mMiniLMv2-L12-H384-v1" in env_text
    assert "0.2765" in env_text
    assert "eval/config/tau.json" in env_text


def test_ca3_makefile_y_env_example_tau_coherente() -> None:
    """CA3: ``Makefile`` y ``.env.example`` fijan τ = 0.1212 para el reranker por defecto."""
    makefile_text = (_REPO_ROOT / "Makefile").read_text(encoding="utf-8")
    env_text = (_REPO_ROOT / ".env.example").read_text(encoding="utf-8")

    assert "TAU ?= 0.1212" in makefile_text
    assert "TAU ?= 0.1\n" not in makefile_text
    assert "RERANK_TAU=0.1212" in env_text


def test_ca3_negativo_tau_json_sin_entrada_o_sin_tau_falla(tmp_path: Path) -> None:
    """CA3 (negativo): sin entrada en ``tau.json`` o sin ``tau`` explícito, falla sin fallback."""
    tau_json = _REPO_ROOT / "eval/config/tau.json"

    with pytest.raises(ValueError, match="modelo/inexistente"):
        load_tau_from_file(
            tau_json,
            reranker_model="modelo/inexistente",
            reranker_backend="onnx-int8",
        )

    with pytest.raises(FileNotFoundError):
        load_tau_from_file(
            tmp_path / "inexistente.json",
            reranker_model="BAAI/bge-reranker-v2-m3",
            reranker_backend="onnx-int8",
        )

    settings = RetrievalSettings(_env_file=None, rerank_tau=None)
    retriever = Retriever(MagicMock(), MagicMock(), settings)
    with pytest.raises(ValueError, match="umbral tau explícito"):
        retriever.retrieve("¿Qué exige DORA?", mode=RetrievalMode.HYBRID_RERANK, tau=None)


def test_t74_ca1_openrouter_api_key_sola_no_cambia_reranker_por_defecto(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """CA1 (guarda): ``OPENROUTER_API_KEY`` por sí sola no activa el reranker remoto."""
    monkeypatch.delenv("RERANKER_BACKEND", raising=False)
    monkeypatch.delenv("RERANKER_MODEL", raising=False)
    monkeypatch.setenv("OPENROUTER_API_KEY", "sk-or-test-key-not-used")

    settings = RetrievalSettings(_env_file=None)
    reranker = build_reranker(settings)

    assert settings.reranker_backend == "onnx-int8"
    assert isinstance(reranker, OnnxInt8Reranker)


@pytest.mark.parametrize("raw_key", ["", "   "])
def test_t74_ca3_settings_openrouter_api_key_vacia_o_espacios_es_none(
    monkeypatch: pytest.MonkeyPatch,
    raw_key: str,
) -> None:
    """CA3: ``OPENROUTER_API_KEY`` vacía o de solo espacios se normaliza a ``None``."""
    monkeypatch.setenv("OPENROUTER_API_KEY", raw_key)
    settings = RetrievalSettings(_env_file=None)

    assert hasattr(settings, "openrouter_api_key"), (
        "Falta el campo openrouter_api_key en RetrievalSettings"
    )
    assert settings.openrouter_api_key is None


def test_t74_ca3_settings_repr_no_filtra_openrouter_api_key(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """CA3: ``repr(settings)`` no expone la clave ``OPENROUTER_API_KEY``."""
    sentinel = "sk-or-centinela-secreto-t74-9876"
    monkeypatch.setenv("OPENROUTER_API_KEY", sentinel)
    settings = RetrievalSettings(_env_file=None)

    assert hasattr(settings, "openrouter_api_key"), (
        "Falta el campo openrouter_api_key en RetrievalSettings"
    )
    assert sentinel not in repr(settings)
    assert sentinel not in str(settings)


def test_t74_ca2_build_reranker_openrouter_por_env_y_por_argumentos(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """CA2: ``build_reranker`` construye ``OpenRouterReranker`` por env y por argumentos."""
    sentinel = "sk-or-centinela-build-t74-1122"
    monkeypatch.setenv("OPENROUTER_API_KEY", sentinel)
    monkeypatch.setenv("RERANKER_BACKEND", "openrouter")
    monkeypatch.setenv("RERANKER_MODEL", "cohere/rerank-5-pro")

    captured_calls: list[tuple[tuple[object, ...], dict[str, object]]] = []

    def _spy_openrouter(*args: object, **kwargs: object) -> OpenRouterReranker:
        captured_calls.append((args, kwargs))
        return OpenRouterReranker(*args, **kwargs)  # type: ignore[arg-type]

    monkeypatch.setattr(reranker_module, "OpenRouterReranker", _spy_openrouter, raising=False)

    settings_env = RetrievalSettings(_env_file=None)
    remote_env = build_reranker(settings_env)
    try:
        assert isinstance(remote_env, OpenRouterReranker)
        assert remote_env.model_name == "cohere/rerank-5-pro"
        assert sentinel not in repr(remote_env)
    finally:
        if isinstance(remote_env, OpenRouterReranker):
            remote_env.close()

    monkeypatch.delenv("RERANKER_BACKEND", raising=False)
    monkeypatch.delenv("RERANKER_MODEL", raising=False)
    settings_local = RetrievalSettings(_env_file=None)
    remote_arg = build_reranker(
        settings_local,
        backend="openrouter",
        model_name="cohere/rerank-5-fast",
    )
    try:
        assert isinstance(remote_arg, OpenRouterReranker)
        assert remote_arg.model_name == "cohere/rerank-5-fast"
        assert sentinel not in repr(remote_arg)
    finally:
        if isinstance(remote_arg, OpenRouterReranker):
            remote_arg.close()

    assert len(captured_calls) == 2


@pytest.mark.parametrize("raw_key", [None, "", "   "])
def test_t74_ca3_build_reranker_openrouter_sin_clave_falla_nombrando_variable(
    monkeypatch: pytest.MonkeyPatch,
    raw_key: str | None,
) -> None:
    """CA3: ``build_reranker`` sin clave en ``openrouter`` nombra ``OPENROUTER_API_KEY``."""
    monkeypatch.delenv("RERANKER_BACKEND", raising=False)
    monkeypatch.delenv("RERANKER_MODEL", raising=False)
    if raw_key is None:
        monkeypatch.delenv("OPENROUTER_API_KEY", raising=False)
    else:
        monkeypatch.setenv("OPENROUTER_API_KEY", raw_key)

    settings = RetrievalSettings(_env_file=None)
    with pytest.raises(ValueError, match="OPENROUTER_API_KEY"):
        build_reranker(settings, backend="openrouter", model_name="cohere/rerank-5-pro")


def test_t74_ca6_openrouter_score_funciona_con_hf_hub_offline(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """CA6 (guarda): ``HF_HUB_OFFLINE=1`` no impide ``score`` con ``MockTransport``."""
    monkeypatch.setenv("HF_HUB_OFFLINE", "1")
    transport = httpx.MockTransport(
        lambda request: httpx.Response(
            200,
            json={
                "model": "cohere/rerank-5-pro",
                "provider": "Cohere",
                "results": [
                    {"index": 1, "relevance_score": 0.9},
                    {"index": 0, "relevance_score": 0.2},
                ],
            },
        )
    )
    reranker = OpenRouterReranker(
        "cohere/rerank-5-pro",
        api_key=SecretStr("sk-or-offline-test"),
        transport=transport,
    )
    try:
        scores = reranker.score("consulta normativa", ["pasaje a", "pasaje b"])
    finally:
        reranker.close()

    assert scores == pytest.approx([0.2, 0.9])
