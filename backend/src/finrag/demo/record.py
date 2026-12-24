"""Grabación determinista de la demo estática (T6.1).

Ejecuta el motor real sobre una lista fija de prompts y serializa las respuestas y el
resumen de ablation para que la demo estática del frontend los consuma sin backend.
"""

from __future__ import annotations

import json
import os
import re
import tempfile
from collections.abc import Callable, Mapping, Sequence
from datetime import datetime
from pathlib import Path
from typing import Annotated, Any, Literal

from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, StringConstraints, TypeAdapter

from finrag.api.deps import QueryEngine
from finrag.contracts.api import QueryRequest
from finrag.contracts.eval import AblationRow
from finrag.contracts.generation import AbstentionReason, FinRAGResponse
from finrag.generation.config import GenerationSettings
from finrag.retrieval.config import RetrievalSettings

PromptId = Annotated[str, StringConstraints(pattern=r"^[a-z0-9]+(-[a-z0-9]+)*$")]
GitSha = Annotated[str, StringConstraints(pattern=r"^[0-9a-f]{7,40}$")]

SERVED_NOTE = "Configuración servida"
"""Nota del manifiesto del ablation que marca, por nivel, la fila de la configuración servida."""

# Palabras funcionales para distinguir el idioma de una afirmación. No entran las que existen en
# los dos idiomas ("a", "no") ni las ambiguas entre ambos ("me", "he", "has", "son", "use"...).
_ENGLISH_TEXT = """
    the an of and or to in on at by for from with without within under upon between into about
    is are was were be been being it its they them their this that these those which who whose
    when where if than such any all each other not but as including shall must should may will
    would
"""
_ENGLISH_WORDS = frozenset(_ENGLISH_TEXT.split())
_SPANISH_TEXT = """
    el la los las lo un una unos unas de del al en y e o u que se por para con sin sobre entre
    según desde hasta ante tras durante mediante su sus le les es ser está están ha han debe
    deben deberá deberán podrá podrán este esta estos estas ese esa esos esas cual cuales quien
    cuyo cuya como cuando donde si más pero ni también ya
"""
_SPANISH_WORDS = frozenset(_SPANISH_TEXT.split())
# Un compuesto con guion ("third-party") cuenta como una sola palabra.
_WORD = re.compile(r"[^\W\d_]+(?:-[^\W\d_]+)*")


class DemoPrompt(BaseModel):
    """Prompt fijo de la demo estática."""

    model_config = ConfigDict(frozen=True, extra="forbid")

    id: PromptId
    label: Annotated[str, StringConstraints(min_length=1)]
    query: Annotated[str, StringConstraints(min_length=1)]
    marker: Literal["caso trampa", "adversarial"] | None = None


class DemoConfig(BaseModel):
    """Configuración no secreta con la que se grabó la demo."""

    model_config = ConfigDict(frozen=True, extra="forbid")

    reranker_model: str
    reranker_backend: str
    tau: float
    provider_order: list[str] = Field(min_length=1)


class DemoRecording(BaseModel):
    """Grabación completa: respuestas del motor indexadas por ``id`` de prompt."""

    model_config = ConfigDict(frozen=True, extra="forbid")

    generated_at: AwareDatetime
    git_sha: GitSha
    config: DemoConfig
    responses: dict[str, FinRAGResponse]


class DemoRecordingError(RuntimeError):
    """Error al grabar la demo (p. ej. fallo del proveedor LLM en un prompt)."""


def load_prompts(path: Path) -> list[DemoPrompt]:
    """Lee ``prompts.json``; ``ValueError`` si la lista está vacía o hay ``id`` duplicados."""
    raw = json.loads(path.read_text(encoding="utf-8"))
    prompts = TypeAdapter(list[DemoPrompt]).validate_python(raw)
    if not prompts:
        raise ValueError(f"La lista de prompts está vacía: {path}")
    ids = [prompt.id for prompt in prompts]
    duplicated = sorted({pid for pid in ids if ids.count(pid) > 1})
    if duplicated:
        raise ValueError(f"Ids de prompt duplicados: {', '.join(duplicated)}")
    return prompts


class ServedReranker(BaseModel):
    """Reranker y umbral τ de la configuración servida."""

    model_config = ConfigDict(frozen=True, extra="forbid")

    reranker_model: str
    reranker_backend: str
    tau: float


def served_reranker(rows: Sequence[AblationRow], tau_config: Mapping[str, Any]) -> ServedReranker:
    """Modelo, backend y τ del informe de la fila de nivel A anotada con ``SERVED_NOTE``.

    Exige exactamente una fila servida por nivel. Si el informe no registra el backend (informes
    antiguos), se resuelve en ``tau_config["rerankers"]`` por coincidencia única de modelo y τ.
    No usa ``tau_config["default"]``. Lanza ``ValueError`` si algo de lo anterior no se cumple.
    """
    served: dict[str, AblationRow] = {}
    for level in ("A", "B"):
        matches = [row for row in rows if row.nivel == level and row.nota == SERVED_NOTE]
        if len(matches) != 1:
            raise ValueError(
                f"Debe haber exactamente una fila '{SERVED_NOTE}' de nivel {level}; "
                f"hay {len(matches)}"
            )
        served[level] = matches[0]

    row = served["A"]
    report = row.report
    if report is None:
        raise ValueError(f"La fila servida {row.fila} está incompleta: no tiene informe")
    if report.reranker_model is None:
        raise ValueError(f"El informe de la fila servida {row.fila} no registra el modelo")
    if report.tau is None:
        raise ValueError(f"El informe de la fila servida {row.fila} no registra τ")

    backend = report.reranker_backend
    if backend is None:
        backend = _lookup_backend(report.reranker_model, report.tau, tau_config)
    return ServedReranker(
        reranker_model=report.reranker_model, reranker_backend=backend, tau=report.tau
    )


def _lookup_backend(model: str, tau: float, tau_config: Mapping[str, Any]) -> str:
    """Backend de la única entrada de ``tau_config`` con ese modelo y ese τ."""
    backends = [
        entry["reranker_backend"]
        for entry in tau_config["rerankers"].values()
        if entry["reranker_model"] == model and entry["tau"] == tau
    ]
    if len(backends) != 1:
        raise ValueError(
            f"Se esperaba una coincidencia de modelo y τ para resolver el backend de {model}; "
            f"hay {len(backends)}"
        )
    return str(backends[0])


def english_claims(response: FinRAGResponse) -> list[str]:
    """Textos de las afirmaciones con más palabras funcionales inglesas que españolas."""
    return [claim.text for claim in response.claims if _is_english(claim.text)]


def _is_english(text: str) -> bool:
    """Decide por mayoría de palabras funcionales; en empate o sin señal no es inglés."""
    # «IT» en mayúsculas es la sigla (tecnologías de la información), no el pronombre «it».
    words = [word.casefold() for word in _WORD.findall(text) if word != "IT"]
    english = sum(word in _ENGLISH_WORDS for word in words)
    spanish = sum(word in _SPANISH_WORDS for word in words)
    return english > spanish


def build_demo_config(
    retrieval: RetrievalSettings, generation: GenerationSettings, tau: float
) -> DemoConfig:
    """Construye la configuración de la demo con campos no secretos únicamente."""
    return DemoConfig(
        reranker_model=retrieval.reranker_model,
        reranker_backend=retrieval.reranker_backend,
        tau=tau,
        provider_order=list(generation.provider_order),
    )


def record_demo(
    engine: QueryEngine,
    prompts: Sequence[DemoPrompt],
    *,
    config: DemoConfig,
    git_sha: str,
    now: Callable[[], datetime],
) -> DemoRecording:
    """Consulta el motor por cada prompt, en orden, y graba las respuestas."""
    responses: dict[str, FinRAGResponse] = {}
    for prompt in prompts:
        response = engine.answer(QueryRequest(query=prompt.query))
        if response.abstention_reason == AbstentionReason.PROVIDER_ERROR:
            raise DemoRecordingError(
                f"Fallo de proveedor LLM al grabar el prompt '{prompt.id}'; no se publica la demo"
            )
        if english_claims(response):
            raise DemoRecordingError(
                f"Respuesta con afirmaciones en inglés al grabar el prompt '{prompt.id}'; "
                "no se publica la demo"
            )
        responses[prompt.id] = response
    return DemoRecording(
        generated_at=now(),
        git_sha=git_sha,
        config=config,
        responses=responses,
    )


def write_demo(recording: DemoRecording, rows: Sequence[AblationRow], out_dir: Path) -> None:
    """Escribe ``responses.json`` y ``eval_summary.json`` de forma atómica por fichero."""
    if not out_dir.is_dir():
        raise FileNotFoundError(f"No existe el directorio de salida: {out_dir}")
    responses_text = _dump_json(recording.model_dump(mode="json"))
    summary_text = _dump_json(TypeAdapter(list[AblationRow]).dump_python(rows, mode="json"))
    targets = [
        (out_dir / "responses.json", responses_text),
        (out_dir / "eval_summary.json", summary_text),
    ]
    staged: list[tuple[Path, Path]] = []
    try:
        for final_path, text in targets:
            staged.append((_stage(out_dir, final_path.name, text), final_path))
    except BaseException:
        for tmp_path, _ in staged:
            tmp_path.unlink(missing_ok=True)
        raise
    for tmp_path, final_path in staged:
        os.replace(tmp_path, final_path)


def _dump_json(data: object) -> str:
    """Serializa a JSON legible en UTF-8 sin escapar acentos, con salto de línea final."""
    return json.dumps(data, ensure_ascii=False, indent=2) + "\n"


def _stage(out_dir: Path, name: str, text: str) -> Path:
    """Escribe ``text`` en un temporal del mismo directorio y devuelve su ruta."""
    fd, tmp_name = tempfile.mkstemp(dir=out_dir, prefix=f".{name}.", suffix=".tmp")
    with os.fdopen(fd, "w", encoding="utf-8") as handle:
        handle.write(text)
    return Path(tmp_name)
