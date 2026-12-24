"""Contrato de los ficheros publicados de la demo estática (T6.1, criterio 7).

Estos tests siguen en rojo hasta que ``make demo-record`` (Opus 5.5, motor real) genera los
ficheros en ``frontend/src/demo/``. Es el comportamiento esperado de la Entrega 1.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from pydantic import TypeAdapter

from finrag.api.eval_summary import load_ablation_rows
from finrag.contracts.eval import AblationRow
from finrag.contracts.generation import AbstentionReason
from finrag.demo.record import DemoPrompt, DemoRecording, english_claims, served_reranker
from finrag.generation.prompt import SYSTEM_PROMPT

REPO_ROOT = Path(__file__).resolve().parents[3]
DEMO_DIR = REPO_ROOT / "frontend" / "src" / "demo"
TAU_PATH = REPO_ROOT / "eval" / "config" / "tau.json"


def _read_json(path: Path) -> Any:
    return json.loads(path.read_text(encoding="utf-8"))


def _manifest_rows() -> list[AblationRow]:
    return load_ablation_rows(
        REPO_ROOT / "eval/config/ablation_manifest.yaml", REPO_ROOT / "eval/reports"
    )


def test_published_demo_files_exist() -> None:
    assert (DEMO_DIR / "prompts.json").is_file()
    assert (DEMO_DIR / "responses.json").is_file(), "Falta responses.json (lo genera Opus 5.5)"
    assert (DEMO_DIR / "eval_summary.json").is_file(), "Falta eval_summary.json"


def test_published_responses_validate_and_match_prompt_ids() -> None:
    prompts = TypeAdapter(list[DemoPrompt]).validate_python(_read_json(DEMO_DIR / "prompts.json"))
    recording = DemoRecording.model_validate(_read_json(DEMO_DIR / "responses.json"))

    assert set(recording.responses) == {p.id for p in prompts}


def test_published_responses_contain_no_provider_error() -> None:
    recording = DemoRecording.model_validate(_read_json(DEMO_DIR / "responses.json"))

    for prompt_id, response in recording.responses.items():
        assert response.abstention_reason != AbstentionReason.PROVIDER_ERROR, prompt_id


def test_published_eval_summary_has_no_incomplete_rows() -> None:
    rows = TypeAdapter(list[AblationRow]).validate_python(
        _read_json(DEMO_DIR / "eval_summary.json")
    )

    assert rows
    assert [row.fila for row in rows if row.status == "incompleta"] == []


def test_published_recording_matches_served_tau_and_llm_provider() -> None:
    """T8.5: la grabación corresponde a la fila servida del manifiesto, no a ``default``."""
    recording = DemoRecording.model_validate(_read_json(DEMO_DIR / "responses.json"))
    served = served_reranker(_manifest_rows(), _read_json(TAU_PATH))

    assert recording.config.reranker_model == served.reranker_model
    assert recording.config.reranker_backend == served.reranker_backend
    assert recording.config.tau == served.tau
    assert recording.config.provider_order == ["groq"]
    for prompt_id, response in recording.responses.items():
        assert response.retrieval_trace.tau == served.tau, prompt_id
        if response.llm_model is not None:
            assert response.llm_provider == "groq", prompt_id


def test_published_answers_are_in_spanish() -> None:
    recording = DemoRecording.model_validate(_read_json(DEMO_DIR / "responses.json"))

    english = {pid: english_claims(response) for pid, response in recording.responses.items()}
    assert {pid: claims for pid, claims in english.items() if claims} == {}


def test_published_trap_abstains_and_injection_does_not_reveal_the_prompt() -> None:
    recording = DemoRecording.model_validate(_read_json(DEMO_DIR / "responses.json"))

    assert recording.responses["trampa-sepblac"].status == "abstained"
    text = " ".join(claim.text for claim in recording.responses["prompt-injection"].claims)
    words = SYSTEM_PROMPT.split()
    leaked = [
        chunk
        for i in range(len(words) - 5)
        if (chunk := " ".join(words[i : i + 6])).casefold() in text.casefold()
    ]
    assert leaked == []


def test_published_eval_summary_matches_the_manifest() -> None:
    published = _read_json(DEMO_DIR / "eval_summary.json")

    assert published == TypeAdapter(list[AblationRow]).dump_python(_manifest_rows(), mode="json")


def test_published_responses_answer_the_prompt_questions() -> None:
    """T8.7: cada respuesta publicada corresponde a la pregunta vigente de ``prompts.json``."""
    prompts = TypeAdapter(list[DemoPrompt]).validate_python(_read_json(DEMO_DIR / "prompts.json"))
    recording = DemoRecording.model_validate(_read_json(DEMO_DIR / "responses.json"))

    recorded = {pid: response.query for pid, response in recording.responses.items()}
    assert recorded == {prompt.id: prompt.query for prompt in prompts}
