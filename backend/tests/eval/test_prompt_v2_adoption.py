"""Adopción del prompt v2 en el ablation publicado (T8.2, ADR-003, revisión de la Fase 8)."""

from __future__ import annotations

from pathlib import Path

import pytest

from finrag.api.eval_summary import load_ablation_rows
from finrag.contracts.eval import AblationRow, EvalReport
from finrag.contracts.generation import AbstentionReason

REPO_ROOT = Path(__file__).resolve().parents[3]
SERVED = "Configuración servida"
LOCAL = "Configuración local por defecto (0 €)"
V1_NOTE = "Prompt v1 (hasta la Fase 7)"


@pytest.fixture(scope="module")
def rows() -> dict[str, AblationRow]:
    loaded = load_ablation_rows(
        REPO_ROOT / "eval/config/ablation_manifest.yaml", REPO_ROOT / "eval/reports"
    )
    return {row.fila: row for row in loaded}


def _report(rows: dict[str, AblationRow], fila: str) -> EvalReport:
    assert fila in rows, f"falta la fila {fila}"
    summary = rows[fila].report
    assert summary is not None, f"la fila {fila} no tiene informe FINAL"
    # El resumen de la API no incluye los casos: se lee el informe completo.
    path = REPO_ROOT / "eval/reports" / f"{summary.run_id}.json"
    return EvalReport.model_validate_json(path.read_text(encoding="utf-8"))


def test_notes_identify_one_served_and_one_local_row_per_level(
    rows: dict[str, AblationRow],
) -> None:
    by_note = {
        note: [fila for fila, row in rows.items() if row.nota == note]
        for note in (SERVED, LOCAL, V1_NOTE)
    }
    assert by_note == {SERVED: ["A7", "B7"], LOCAL: ["A4", "B8"], V1_NOTE: ["B4", "B6"]}


@pytest.mark.parametrize(("v2", "v1", "level_a"), [("B7", "B6", "A7"), ("B8", "B4", "A4")])
def test_v2_row_only_changes_the_prompt(
    rows: dict[str, AblationRow], v2: str, v1: str, level_a: str
) -> None:
    new, old, gate = (_report(rows, fila) for fila in (v2, v1, level_a))
    for field in ("dataset_version", "split", "mode", "reranker_model", "tau", "n_cases"):
        assert getattr(new, field) == getattr(old, field) == getattr(gate, field), field
    assert (new.llm_model, new.judge_llm_model) == (old.llm_model, old.judge_llm_model)
    assert "prompt v2" in rows[v2].etiqueta


@pytest.mark.parametrize(("fila", "backend"), [("B7", "openrouter"), ("B8", "onnx-int8")])
def test_v2_row_meets_every_preregistered_threshold(
    rows: dict[str, AblationRow], fila: str, backend: str
) -> None:
    report = _report(rows, fila)
    assert report.reranker_backend == backend
    assert report.generation is not None
    assert report.abstention is not None
    assert report.generation.citation_recall is not None
    assert report.generation.citation_precision is not None
    assert report.generation.faithfulness is not None
    assert report.generation.citation_recall >= 0.800
    assert report.generation.citation_precision >= 0.800
    assert report.generation.faithfulness >= 0.860
    assert report.abstention.f1 >= 0.835
    assert sum(case.abstained and case.correct_behavior for case in report.per_case) == 16
    assert report.generator_provider == "groq"
    assert report.llm_model == "openai/gpt-oss-20b"
    assert report.judge_provider == "anthropic"
    assert report.judge_llm_model == "claude-haiku-5-5"
    assert report.deterministic_generation_failures == []
    assert all(
        case.abstention_reason != AbstentionReason.PROVIDER_ERROR for case in report.per_case
    )
