"""Cliente HTTP para reranking remoto mediante OpenRouter (``POST /api/v1/rerank``).

Implementa el protocolo ``Reranker`` con una política estricta de timeouts,
reintentos acotados, validación de respuesta y no filtración de datos sensibles.
"""

from __future__ import annotations

import json
import logging
import math
import time
from collections.abc import Callable, Sequence
from typing import Any, Literal

import httpx
from pydantic import SecretStr

logger = logging.getLogger(__name__)

_RERANK_URL = "https://openrouter.ai/api/v1/rerank"
_CONNECT_TIMEOUT_S = 2.0
_READ_TIMEOUT_S = 5.0
_WRITE_TIMEOUT_S = 5.0
_POOL_TIMEOUT_S = 2.0
_MAX_ATTEMPTS = 2
_DEFAULT_RETRY_DELAY_S = 0.25
_MAX_RETRY_AFTER_S = 2.0
_CLIP_EPS = 1e-12
_RETRYABLE_STATUS_CODES = frozenset({429, 500, 502, 503, 524, 529})

ErrorKind = Literal["timeout", "transport", "http", "invalid_response"]


class OpenRouterRerankError(RuntimeError):
    """Error tipado del reranker remoto sin contenido de usuario ni cuerpo remoto."""

    def __init__(
        self,
        kind: ErrorKind,
        model_name: str,
        *,
        status_code: int | None = None,
    ) -> None:
        self.kind: ErrorKind = kind
        self.model_name = model_name
        self.status_code = status_code
        if status_code is not None:
            message = (
                f"Fallo del rerank remoto: tipo={kind} estado={status_code} modelo={model_name}"
            )
        else:
            message = f"Fallo del rerank remoto: tipo={kind} modelo={model_name}"
        super().__init__(message)


def _reject_json_constant(_value: str) -> Any:
    """Rechaza constantes JSON no estándar como ``NaN`` o ``Infinity``."""
    raise ValueError("constante JSON no finita")


def _parse_retry_after(header_value: str | None) -> float | None:
    """Devuelve segundos de espera, o ``None`` si supera el tope y no debe reintentarse."""
    if header_value is None:
        return _DEFAULT_RETRY_DELAY_S
    text = header_value.strip()
    if not text:
        return _DEFAULT_RETRY_DELAY_S
    try:
        delay = float(text)
    except ValueError:
        return _DEFAULT_RETRY_DELAY_S
    if not math.isfinite(delay) or delay < 0.0:
        return _DEFAULT_RETRY_DELAY_S
    if delay > _MAX_RETRY_AFTER_S:
        return None
    return delay


def _parse_scores(content: bytes, expected_len: int, expected_provider: str) -> list[float] | None:
    """Valida una respuesta HTTP 200 y reordena las puntuaciones al orden original."""
    try:
        data = json.loads(content, parse_constant=_reject_json_constant)
    except (UnicodeDecodeError, ValueError):
        return None

    if not isinstance(data, dict) or "error" in data:
        return None

    if "provider" in data:
        resp_provider = data["provider"]
        if (
            not isinstance(resp_provider, str)
            or resp_provider.casefold() != expected_provider.casefold()
        ):
            return None

    results = data.get("results")
    if not isinstance(results, list) or len(results) != expected_len:
        return None

    scores: list[float] = [0.0] * expected_len
    seen: set[int] = set()
    for item in results:
        if not isinstance(item, dict):
            return None

        idx = item.get("index")
        if not isinstance(idx, int) or isinstance(idx, bool):
            return None
        if not (0 <= idx < expected_len) or idx in seen:
            return None

        raw_score = item.get("relevance_score")
        if not isinstance(raw_score, (int, float)) or isinstance(raw_score, bool):
            return None
        # Se compara antes de convertir: también descarta NaN y enteros enormes.
        if not (0 <= raw_score <= 1):
            return None

        seen.add(idx)
        scores[idx] = float(raw_score)

    return scores


def _score_to_logit(score: float) -> float:
    """Convierte una probabilidad en ``[0, 1]`` a logit recortando extremos."""
    clipped = min(max(score, _CLIP_EPS), 1.0 - _CLIP_EPS)
    return math.log(clipped / (1.0 - clipped))


class OpenRouterReranker:
    """Reranker remoto sobre ``POST https://openrouter.ai/api/v1/rerank``."""

    def __init__(
        self,
        model_name: str,
        *,
        api_key: SecretStr,
        provider: str = "cohere",
        transport: httpx.BaseTransport | None = None,
        sleep: Callable[[float], None] = time.sleep,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        self.model_name = model_name
        self._api_key = api_key
        self._provider = provider
        self._sleep = sleep
        self._clock = clock
        self._client = httpx.Client(
            timeout=httpx.Timeout(
                connect=_CONNECT_TIMEOUT_S,
                read=_READ_TIMEOUT_S,
                write=_WRITE_TIMEOUT_S,
                pool=_POOL_TIMEOUT_S,
            ),
            follow_redirects=False,
            trust_env=False,
            transport=transport,
        )

    def __repr__(self) -> str:
        return f"OpenRouterReranker(model_name={self.model_name!r}, provider={self._provider!r})"

    def load(self) -> None:
        """No realiza ninguna acción ni llamada de red."""
        return None

    def close(self) -> None:
        """Cierra el cliente HTTP compartido (idempotente)."""
        self._client.close()

    def score(self, query: str, passages: Sequence[str]) -> list[float]:
        """Puntúa cada pasaje respecto a ``query`` en ``[0, 1]`` en el orden original."""
        if not passages:
            return []

        payload = {
            "model": self.model_name,
            "query": query,
            "documents": list(passages),
            "top_n": len(passages),
            "provider": {
                "only": [self._provider],
                "allow_fallbacks": False,
                "zdr": True,
                "data_collection": "deny",
            },
        }
        headers = {"Authorization": f"Bearer {self._api_key.get_secret_value()}"}

        start = self._clock()
        attempts = 0
        error_kind: ErrorKind | None = None
        status_code: int | None = None
        scores: list[float] | None = None

        for attempt in range(1, _MAX_ATTEMPTS + 1):
            attempts = attempt
            response: httpx.Response | None = None
            caught_kind: ErrorKind | None = None

            try:
                response = self._client.post(_RERANK_URL, json=payload, headers=headers)
            except httpx.TimeoutException:
                caught_kind = "timeout"
            except httpx.RequestError:
                caught_kind = "transport"

            if caught_kind is not None:
                error_kind = caught_kind
                status_code = None
                if attempt < _MAX_ATTEMPTS:
                    self._sleep(_DEFAULT_RETRY_DELAY_S)
                    continue
                break

            assert response is not None
            status_code = response.status_code

            if status_code == 200:
                parsed = _parse_scores(response.content, len(passages), self._provider)
                if parsed is not None:
                    scores = parsed
                    error_kind = None
                else:
                    error_kind = "invalid_response"
                break

            error_kind = "http"
            if status_code in _RETRYABLE_STATUS_CODES and attempt < _MAX_ATTEMPTS:
                delay = _parse_retry_after(response.headers.get("Retry-After"))
                if delay is None:
                    break
                self._sleep(delay)
                continue
            break

        duration = self._clock() - start
        logger.debug(
            "Rerank remoto: modelo=%s estado=%s intentos=%d duracion_s=%.4f",
            self.model_name,
            status_code,
            attempts,
            duration,
        )

        if error_kind is not None or scores is None:
            raise OpenRouterRerankError(
                error_kind or "invalid_response",
                self.model_name,
                status_code=status_code,
            )
        return scores

    def score_logits(self, query: str, passages: Sequence[str]) -> list[float]:
        """Convierte las puntuaciones remotas a logits recortados a ``[1e-12, 1 - 1e-12]``."""
        if not passages:
            return []
        return [_score_to_logit(score) for score in self.score(query, passages)]
