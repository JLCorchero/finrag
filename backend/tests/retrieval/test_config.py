"""Tests de ``RetrievalSettings`` para hilos y precarga de modelos (Fase 7, T7.1 CA1-CA2).

Se instancia con ``_env_file=None`` para no leer un ``.env`` local y depender del
entorno de la máquina que ejecuta los tests.
"""

from __future__ import annotations

import pytest
from pydantic import ValidationError

from finrag.retrieval.config import RetrievalSettings


@pytest.mark.parametrize("variable", ["ONNX_THREADS", "TORCH_THREADS"])
def test_hilos_vacios_se_normalizan_a_none(monkeypatch: pytest.MonkeyPatch, variable: str) -> None:
    """CA1: una cadena vacía en ``ONNX_THREADS`` o ``TORCH_THREADS`` equivale a ``None``."""
    monkeypatch.setenv(variable, "")

    ajustes = RetrievalSettings(_env_file=None)

    campo = "onnx_threads" if variable == "ONNX_THREADS" else "torch_threads"
    assert getattr(ajustes, campo) is None


def test_onnx_threads_con_valor_entero_se_parsea(monkeypatch: pytest.MonkeyPatch) -> None:
    """CA1: ``ONNX_THREADS=2`` produce el entero 2."""
    monkeypatch.setenv("ONNX_THREADS", "2")

    ajustes = RetrievalSettings(_env_file=None)

    assert ajustes.onnx_threads == 2


def test_onnx_threads_cero_es_error_de_validacion(monkeypatch: pytest.MonkeyPatch) -> None:
    """CA1: ``ONNX_THREADS=0`` se rechaza con ``ValidationError`` (ge=1)."""
    monkeypatch.setenv("ONNX_THREADS", "0")

    with pytest.raises(ValidationError):
        RetrievalSettings(_env_file=None)


def test_preload_models_es_falso_por_defecto() -> None:
    """CA2: sin ``PRELOAD_MODELS`` la precarga queda desactivada."""
    ajustes = RetrievalSettings(_env_file=None)

    assert ajustes.preload_models is False


def test_preload_models_se_activa_con_uno(monkeypatch: pytest.MonkeyPatch) -> None:
    """CA2: ``PRELOAD_MODELS=1`` activa la precarga."""
    monkeypatch.setenv("PRELOAD_MODELS", "1")

    ajustes = RetrievalSettings(_env_file=None)

    assert ajustes.preload_models is True
