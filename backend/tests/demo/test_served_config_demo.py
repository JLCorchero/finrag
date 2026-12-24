"""La demo grabada corresponde a la configuración servida y está en español (T8.1)."""

from __future__ import annotations

import json
from collections.abc import Sequence
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import pytest
from pydantic import ValidationError

from finrag.api.eval_summary import load_ablation_rows
from finrag.contracts.api import QueryRequest
from finrag.contracts.eval import AblationRow
from finrag.contracts.generation import Claim, FinRAGResponse, render_answer
from finrag.demo.record import (
    SERVED_NOTE,
    DemoConfig,
    DemoPrompt,
    DemoRecording,
    DemoRecordingError,
    ServedReranker,
    english_claims,
    record_demo,
    served_reranker,
)

REPO_ROOT = Path(__file__).resolve().parents[3]
FIXTURES_DIR = REPO_ROOT / "frontend" / "src" / "fixtures"

BGE_MODEL = "BAAI/bge-reranker-v2-m3"


def _real_rows() -> list[AblationRow]:
    return load_ablation_rows(
        REPO_ROOT / "eval/config/ablation_manifest.yaml", REPO_ROOT / "eval/reports"
    )


def _tau_config() -> dict[str, Any]:
    return json.loads((REPO_ROOT / "eval/config/tau.json").read_text(encoding="utf-8"))


def _serve(rows: Sequence[AblationRow], *filas: str) -> list[AblationRow]:
    """Deja anotadas como servidas exactamente las filas indicadas."""
    result = []
    for row in rows:
        if row.fila in filas:
            row = row.model_copy(update={"nota": SERVED_NOTE})
        elif row.nota == SERVED_NOTE:
            row = row.model_copy(update={"nota": "Otra nota"})
        result.append(row)
    return result


def _with_report(rows: Sequence[AblationRow], fila: str, **update: Any) -> list[AblationRow]:
    """Altera campos del informe de una fila, sin revalidar (simula un informe defectuoso)."""
    result = []
    for row in rows:
        if row.fila == fila:
            assert row.report is not None
            row = row.model_copy(update={"report": row.report.model_copy(update=update)})
        result.append(row)
    return result


def _expected_from_report(row: AblationRow, backend: str) -> ServedReranker:
    assert row.report is not None
    assert row.report.reranker_model is not None
    assert row.report.tau is not None
    return ServedReranker(
        reranker_model=row.report.reranker_model, reranker_backend=backend, tau=row.report.tau
    )


def _row(rows: Sequence[AblationRow], fila: str) -> AblationRow:
    return next(row for row in rows if row.fila == fila)


# --- CA1: modelo, backend y τ salen del informe de la fila servida de nivel A -------------


def test_served_note_is_the_frozen_logical_key() -> None:
    assert SERVED_NOTE == "Configuración servida"


def test_served_reranker_is_frozen_and_forbids_extra_fields() -> None:
    served = ServedReranker(reranker_model="m", reranker_backend="b", tau=0.5)

    with pytest.raises(ValidationError):
        served.tau = 0.1  # type: ignore[misc]
    with pytest.raises(ValidationError):
        ServedReranker(reranker_model="m", reranker_backend="b", tau=0.5, extra=1)  # type: ignore[call-arg]


def test_served_reranker_matches_report_of_served_row_in_real_manifest() -> None:
    rows = _real_rows()
    served_row = next(r for r in rows if r.nivel == "A" and r.nota == SERVED_NOTE)
    assert served_row.report is not None

    served = served_reranker(rows, _tau_config())

    # Tras un rollback a bge el informe no registra el backend: ese caso tiene su propio test.
    backend = served_row.report.reranker_backend or served.reranker_backend
    assert served == _expected_from_report(served_row, backend)


@pytest.mark.parametrize("default", [None, "bge-reranker-v2-m3_onnx-int8", "no-existe"])
def test_served_reranker_ignores_tau_config_default(default: str | None) -> None:
    rows = _serve(_real_rows(), "A7", "B6")
    tau_config = _tau_config()
    if default is None:
        del tau_config["default"]
    else:
        tau_config["default"] = default

    served = served_reranker(rows, tau_config)

    assert served == _expected_from_report(_row(rows, "A7"), "openrouter")


def test_served_reranker_prefers_report_backend_over_tau_config() -> None:
    rows = _serve(_real_rows(), "A7", "B6")

    served = served_reranker(rows, {"rerankers": {}})

    assert served == _expected_from_report(_row(rows, "A7"), "openrouter")


@pytest.mark.parametrize(
    ("fila_a", "fila_b", "backend"),
    [("A4", "B4", "onnx-int8"), ("A5", "B5", "transformers")],
)
def test_served_reranker_resolves_missing_backend_on_rollback(
    fila_a: str, fila_b: str, backend: str
) -> None:
    rows = _serve(_real_rows(), fila_a, fila_b)
    report = _row(rows, fila_a).report
    assert report is not None
    assert report.reranker_backend is None

    served = served_reranker(rows, _tau_config())

    assert served == _expected_from_report(_row(rows, fila_a), backend)


def _entry(model: str, backend: str, tau: float) -> dict[str, Any]:
    return {"reranker_model": model, "reranker_backend": backend, "tau": tau}


@pytest.mark.parametrize(
    "case",
    ["sin_entradas", "solo_modelo", "solo_tau", "dos_entradas"],
)
def test_served_reranker_rejects_backend_without_unique_match(case: str) -> None:
    rows = _serve(_real_rows(), "A4", "B4")
    report = _row(rows, "A4").report
    assert report is not None
    assert report.tau is not None
    entries = {
        "sin_entradas": [],
        "solo_modelo": [_entry(BGE_MODEL, "onnx-int8", report.tau + 0.01)],
        "solo_tau": [_entry("otro/modelo", "onnx-int8", report.tau)],
        "dos_entradas": [
            _entry(BGE_MODEL, "onnx-int8", report.tau),
            _entry(BGE_MODEL, "transformers", report.tau),
        ],
    }[case]
    tau_config = {"rerankers": {f"r{i}": entry for i, entry in enumerate(entries)}}

    with pytest.raises(ValueError, match="coincidencia"):
        served_reranker(rows, tau_config)


# --- CA2: exactamente una fila servida por nivel, completa y con datos --------------------


@pytest.mark.parametrize(
    "filas",
    [
        (),
        ("B6",),
        ("A7",),
        ("A4", "A7", "B6"),
        ("A7", "B4", "B6"),
    ],
    ids=["ninguna", "sin_nivel_a", "sin_nivel_b", "dos_en_a", "dos_en_b"],
)
def test_served_reranker_requires_exactly_one_served_row_per_level(
    filas: tuple[str, ...],
) -> None:
    rows = _serve(_real_rows(), *filas)

    with pytest.raises(ValueError, match="exactamente"):
        served_reranker(rows, _tau_config())


@pytest.mark.parametrize(
    "nota",
    [
        "configuración servida",
        "Configuración servida (rollback)",
        " Configuración servida",
        "Configuracion servida",
    ],
)
def test_served_reranker_does_not_accept_similar_notes(nota: str) -> None:
    rows = [
        row.model_copy(update={"nota": nota}) if row.fila == "A7" else row
        for row in _serve(_real_rows(), "B6")
    ]

    with pytest.raises(ValueError, match="exactamente"):
        served_reranker(rows, _tau_config())


def test_served_reranker_rejects_incomplete_level_a_row() -> None:
    rows = [
        row.model_copy(update={"status": "incompleta", "report": None}) if row.fila == "A7" else row
        for row in _serve(_real_rows(), "A7", "B6")
    ]

    with pytest.raises(ValueError, match="incompleta"):
        served_reranker(rows, _tau_config())


def test_served_reranker_accepts_incomplete_level_b_row() -> None:
    rows = [
        row.model_copy(update={"status": "incompleta", "report": None}) if row.fila == "B6" else row
        for row in _serve(_real_rows(), "A7", "B6")
    ]

    served = served_reranker(rows, _tau_config())

    assert served == _expected_from_report(_row(rows, "A7"), "openrouter")


@pytest.mark.parametrize(("field", "match"), [("reranker_model", "modelo"), ("tau", "τ")])
def test_served_reranker_rejects_report_without_model_or_tau(field: str, match: str) -> None:
    rows = _with_report(_serve(_real_rows(), "A7", "B6"), "A7", **{field: None})

    with pytest.raises(ValueError, match=match):
        served_reranker(rows, _tau_config())


# --- CA3: detección de afirmaciones en inglés ---------------------------------------------

SPANISH = "Las entidades financieras notificarán los incidentes graves relacionados con las TIC."
ENGLISH = "DORA applies to entities of credit, including those that provide crypto services."
ENGLISH_2 = "The entity shall report the incident to the competent authority."


def _answered(*texts: str) -> FinRAGResponse:
    data = json.loads((FIXTURES_DIR / "answered.json").read_text(encoding="utf-8"))
    claims = [Claim(text=text, citation_ids=["C1"]) for text in texts]
    data["claims"] = [claim.model_dump(mode="json") for claim in claims]
    data["answer"] = render_answer(claims)
    return FinRAGResponse.model_validate(data)


@pytest.mark.parametrize(
    "text",
    [
        SPANISH,
        "Las pruebas TLPT del outsourcing incluyen a los proveedores third-party de la entidad.",
        "Ataques internos",
        "Principle of the proporcionalidad en la norma",
        "Acceso a datos críticos",
        "No procede",
    ],
    ids=["espanol", "siglas_y_anglicismos", "sin_senal", "empate", "compartida_a", "compartida_no"],
)
def test_english_claims_does_not_flag_non_english_claim(text: str) -> None:
    assert english_claims(_answered(text)) == []


@pytest.mark.parametrize(
    "text",
    [
        ENGLISH,
        ENGLISH_2,
        "A summary of a breach and a remedy",
        "No fee and no penalty of no kind",
        "The entity shall report the incident to la autoridad.",
    ],
    ids=["ejemplo", "segundo", "compartida_a", "compartida_no", "mayoria_inglesa"],
)
def test_english_claims_flags_english_claim(text: str) -> None:
    assert english_claims(_answered(text)) == [text]


def test_english_claims_returns_only_english_claims_in_order() -> None:
    response = _answered(ENGLISH, SPANISH, ENGLISH_2)

    assert english_claims(response) == [ENGLISH, ENGLISH_2]


def test_english_claims_evaluates_each_claim_separately() -> None:
    long_spanish = (
        "El informe de la entidad sobre los riesgos de las TIC se remite a la autoridad "
        "en el plazo que fija el reglamento para los incidentes."
    )

    assert english_claims(_answered(long_spanish, ENGLISH_2)) == [ENGLISH_2]


@pytest.mark.parametrize(
    "name",
    [
        "abstained_low_retrieval_score",
        "abstained_llm_declined",
        "abstained_citation_verification_failed",
        "abstained_provider_error",
    ],
)
def test_english_claims_is_empty_for_abstention(name: str) -> None:
    data = json.loads((FIXTURES_DIR / f"{name}.json").read_text(encoding="utf-8"))

    assert english_claims(FinRAGResponse.model_validate(data)) == []


class _FakeEngine:
    def __init__(self, responses: list[FinRAGResponse]) -> None:
        self._responses = iter(responses)

    def answer(self, request: QueryRequest) -> FinRAGResponse:
        return next(self._responses)


def _record(*responses: tuple[str, FinRAGResponse]) -> DemoRecording:
    return record_demo(
        _FakeEngine([response for _, response in responses]),
        [DemoPrompt(id=pid, label=pid, query="¿Pregunta?") for pid, _ in responses],
        config=DemoConfig(
            reranker_model="m", reranker_backend="b", tau=0.5, provider_order=["groq"]
        ),
        git_sha="abcdef1",
        now=lambda: datetime(2026, 12, 7, 10, 0, tzinfo=UTC),
    )


@pytest.mark.parametrize(
    "texts",
    [(ENGLISH,), (SPANISH, ENGLISH_2)],
    ids=["todo_en_ingles", "mixto"],
)
def test_record_demo_rejects_answered_response_with_english_claim(
    texts: tuple[str, ...],
) -> None:
    with pytest.raises(DemoRecordingError, match="prompt-rechazado"):
        _record(("prompt-valido", _answered(SPANISH)), ("prompt-rechazado", _answered(*texts)))


def test_record_demo_records_answered_response_fully_in_spanish() -> None:
    response = _answered(SPANISH, "Ataques internos")

    recording = _record(("prompt-valido", response))

    assert recording.responses == {"prompt-valido": response}


# --- T8.7 C3: la sigla «IT» no es la palabra inglesa «it» ---------------------------------


def test_english_claims_does_not_count_the_acronym_it_as_english() -> None:
    assert english_claims(_answered("Proveedores IT externos")) == []

    for text in ("it is required by the entity", "It is required by the entity"):
        assert english_claims(_answered(text)) == [text]
