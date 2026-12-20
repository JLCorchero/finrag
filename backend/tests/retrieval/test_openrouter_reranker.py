"""Pruebas del cliente ``OpenRouterReranker`` (T7.3, Entrega 1 en rojo, CA1-CA10).

Sin red, sin claves reales y sin ``sleep`` real: se usa ``httpx.MockTransport`` y
funciones ``sleep``/``clock`` inyectadas.
"""

from __future__ import annotations

import json
import logging
import math
import random
import traceback
from typing import Any

import httpx
import pytest
from pydantic import SecretStr

RERANK_URL = "https://openrouter.ai/api/v1/rerank"
DEFAULT_MODEL = "cohere/rerank-5-pro"
TEST_API_KEY = "sk-or-test-key-no-real"
CLIP_EPS = 1e-12


def _load_openrouter_symbols() -> tuple[type[Any], type[Exception]]:
    """Importa ``OpenRouterReranker`` y ``OpenRouterRerankError`` o falla por aserción."""
    try:
        from finrag.retrieval import openrouter_reranker
    except ImportError as exc:
        raise AssertionError(
            "finrag.retrieval.openrouter_reranker todavía no está implementado"
        ) from exc
    return (
        openrouter_reranker.OpenRouterReranker,
        openrouter_reranker.OpenRouterRerankError,
    )


def _ok_payload(
    scores: list[float],
    *,
    order: list[int] | None = None,
    model: str = DEFAULT_MODEL,
    provider: str | None = "Cohere",
    include_provider: bool = True,
) -> dict[str, Any]:
    """Construye una respuesta JSON válida de ``POST /api/v1/rerank``."""
    indices = order if order is not None else list(range(len(scores)))
    payload: dict[str, Any] = {
        "model": model,
        "results": [
            {
                "index": idx,
                "relevance_score": scores[idx],
                "document": f"pasaje {idx}",
            }
            for idx in indices
        ],
    }
    if include_provider and provider is not None:
        payload["provider"] = provider
    return payload


def _make_reranker(
    handler: Any,
    *,
    model_name: str = DEFAULT_MODEL,
    api_key: str = TEST_API_KEY,
    provider: str = "cohere",
    sleeps: list[float] | None = None,
) -> tuple[Any, type[Exception], list[float]]:
    """Instancia ``OpenRouterReranker`` con ``MockTransport`` y ``sleep`` registrador."""
    reranker_cls, error_cls = _load_openrouter_symbols()
    recorded_sleeps = sleeps if sleeps is not None else []
    ticks = iter(float(i) for i in range(100))

    reranker = reranker_cls(
        model_name,
        api_key=SecretStr(api_key),
        provider=provider,
        transport=httpx.MockTransport(handler),
        sleep=recorded_sleeps.append,
        clock=lambda: next(ticks),
    )
    return reranker, error_cls, recorded_sleeps


def _sigmoid(logit: float) -> float:
    """Sigmoide numéricamente estable para comprobar la inversa de ``score_logits``."""
    if logit >= 0.0:
        return 1.0 / (1.0 + math.exp(-logit))
    exp_x = math.exp(logit)
    return exp_x / (1.0 + exp_x)


def test_ca1_peticion_coincide_exactamente_con_contrato_y_timeouts() -> None:
    """CA1: método, URL, cabecera Authorization, cuerpo exacto (§3) y timeouts 2s/5s."""
    captured: list[httpx.Request] = []
    passages = ["Art. 19 DORA sobre incidentes", "Art. 5 MiCA sobre oferta"]

    def handler(request: httpx.Request) -> httpx.Response:
        captured.append(request)
        return httpx.Response(200, json=_ok_payload([0.85, 0.25]))

    reranker, _, _ = _make_reranker(handler)
    try:
        scores = reranker.score("notificación incidentes", passages)
    finally:
        reranker.close()

    assert scores == pytest.approx([0.85, 0.25])
    assert len(captured) == 1
    req = captured[0]

    assert req.method == "POST"
    assert str(req.url) == RERANK_URL
    assert req.headers["authorization"] == f"Bearer {TEST_API_KEY}"

    body = json.loads(req.content)
    assert body == {
        "model": DEFAULT_MODEL,
        "query": "notificación incidentes",
        "documents": passages,
        "top_n": len(passages),
        "provider": {
            "only": ["cohere"],
            "allow_fallbacks": False,
            "zdr": True,
            "data_collection": "deny",
        },
    }
    assert "user" not in body
    assert "session_id" not in body
    assert "trace" not in body

    timeout = req.extensions["timeout"]
    assert timeout["connect"] == pytest.approx(2.0)
    assert timeout["read"] == pytest.approx(5.0)


def test_ca2_reordena_resultados_desordenados_al_orden_original() -> None:
    """CA2: con ``results`` desordenados (≥ 4 pasajes), devuelve el orden original."""
    expected = [0.72, 0.15, 0.91, 0.43]

    def handler(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json=_ok_payload(expected, order=[2, 0, 3, 1]))

    reranker, _, _ = _make_reranker(handler)
    try:
        result = reranker.score("consulta", ["p0", "p1", "p2", "p3"])
    finally:
        reranker.close()

    assert result == pytest.approx(expected)


def test_ca3_pasajes_vacios_no_hacen_peticiones() -> None:
    """CA3: pasajes vacíos devuelven ``[]`` en ``score`` y ``score_logits`` con 0 peticiones."""
    calls = 0

    def handler(_request: httpx.Request) -> httpx.Response:
        nonlocal calls
        calls += 1
        return httpx.Response(500, json={"error": "no debería llamarse"})

    reranker, _, sleeps = _make_reranker(handler)
    try:
        assert reranker.score("consulta", []) == []
        assert reranker.score_logits("consulta", []) == []
    finally:
        reranker.close()

    assert calls == 0
    assert sleeps == []


_RETRYABLE_CASES = [
    ("connect_timeout", httpx.ConnectTimeout("timeout connect"), "timeout", None),
    ("read_timeout", httpx.ReadTimeout("timeout read"), "timeout", None),
    ("connect_error", httpx.ConnectError("sin red"), "transport", None),
    ("http_429", 429, "http", 429),
    ("http_500", 500, "http", 500),
    ("http_502", 502, "http", 502),
    ("http_503", 503, "http", 503),
    ("http_524", 524, "http", 524),
    ("http_529", 529, "http", 529),
]


def _reply_failure(failure: Exception | int, request: httpx.Request) -> httpx.Response:
    """Devuelve respuesta HTTP de error o lanza la excepción de transporte indicada."""
    if isinstance(failure, Exception):
        raise failure
    return httpx.Response(failure, json={"error": {"message": "fallo temporal"}}, request=request)


@pytest.mark.parametrize(
    ("case_id", "failure", "expected_kind", "expected_status"),
    _RETRYABLE_CASES,
    ids=[case[0] for case in _RETRYABLE_CASES],
)
def test_ca4a_reintento_seguido_de_exito(
    case_id: str,
    failure: Exception | int,
    expected_kind: str,
    expected_status: int | None,
) -> None:
    """CA4(a): ante error transitorio seguido de éxito, devuelve resultado con 2 intentos."""
    _ = (case_id, expected_kind, expected_status)
    attempts = 0

    def handler(request: httpx.Request) -> httpx.Response:
        nonlocal attempts
        attempts += 1
        if attempts == 1:
            return _reply_failure(failure, request)
        return httpx.Response(200, json=_ok_payload([0.6, 0.2]))

    reranker, _, sleeps = _make_reranker(handler)
    try:
        result = reranker.score("consulta", ["p0", "p1"])
    finally:
        reranker.close()

    assert result == pytest.approx([0.6, 0.2])
    assert attempts == 2
    assert sleeps == pytest.approx([0.25])


@pytest.mark.parametrize(
    ("case_id", "failure", "expected_kind", "expected_status"),
    _RETRYABLE_CASES,
    ids=[case[0] for case in _RETRYABLE_CASES],
)
def test_ca4b_fallo_transitorio_persistente_maximo_dos_intentos(
    case_id: str,
    failure: Exception | int,
    expected_kind: str,
    expected_status: int | None,
) -> None:
    """CA4(b): fallo persistente lanza ``OpenRouterRerankError`` tras exactamente 2 peticiones."""
    _ = case_id
    attempts = 0

    def handler(request: httpx.Request) -> httpx.Response:
        nonlocal attempts
        attempts += 1
        return _reply_failure(failure, request)

    reranker, error_cls, sleeps = _make_reranker(handler)
    try:
        with pytest.raises(error_cls) as exc_info:
            reranker.score("consulta", ["p0", "p1"])
    finally:
        reranker.close()

    err: Any = exc_info.value
    assert err.kind == expected_kind
    assert err.status_code == expected_status
    assert attempts == 2
    assert sleeps == pytest.approx([0.25])


@pytest.mark.parametrize("status_code", [400, 401, 402, 403, 404, 413])
def test_ca4c_errores_http_no_reintentables_solo_una_peticion(status_code: int) -> None:
    """CA4(c): 400, 401, 402, 403, 404 y 413 fallan en 1 petición y sin esperar."""
    attempts = 0

    def handler(request: httpx.Request) -> httpx.Response:
        nonlocal attempts
        attempts += 1
        return httpx.Response(status_code, json={"error": {"message": "error"}}, request=request)

    reranker, error_cls, sleeps = _make_reranker(handler)
    try:
        with pytest.raises(error_cls) as exc_info:
            reranker.score("consulta", ["p0"])
    finally:
        reranker.close()

    err: Any = exc_info.value
    assert err.kind == "http"
    assert err.status_code == status_code
    assert attempts == 1
    assert sleeps == []


def test_ca5_retry_after_2_se_respeta_y_reintenta() -> None:
    """CA5: ``Retry-After: 2`` espera 2 segundos y reintenta."""
    attempts = 0

    def handler(_request: httpx.Request) -> httpx.Response:
        nonlocal attempts
        attempts += 1
        if attempts == 1:
            return httpx.Response(429, headers={"Retry-After": "2"}, json={"error": "rate"})
        return httpx.Response(200, json=_ok_payload([0.75]))

    reranker, _, sleeps = _make_reranker(handler)
    try:
        result = reranker.score("consulta", ["p0"])
    finally:
        reranker.close()

    assert result == pytest.approx([0.75])
    assert attempts == 2
    assert sleeps == pytest.approx([2.0])


def test_ca5_retry_after_3_falla_sin_reintentar_ni_esperar() -> None:
    """CA5: ``Retry-After: 3`` supera el tope de 2 s y falla con 1 petición y 0 esperas."""
    attempts = 0

    def handler(_request: httpx.Request) -> httpx.Response:
        nonlocal attempts
        attempts += 1
        return httpx.Response(429, headers={"Retry-After": "3"}, json={"error": "rate"})

    reranker, error_cls, sleeps = _make_reranker(handler)
    try:
        with pytest.raises(error_cls) as exc_info:
            reranker.score("consulta", ["p0"])
    finally:
        reranker.close()

    err: Any = exc_info.value
    assert err.kind == "http"
    assert err.status_code == 429
    assert attempts == 1
    assert sleeps == []


@pytest.mark.parametrize("retry_after_value", ["no-numerico", "-1", "-0.5", "", "nan"])
def test_ca5_retry_after_invalido_o_negativo_usa_espera_por_defecto(
    retry_after_value: str,
) -> None:
    """CA5: un ``Retry-After`` no numérico o negativo recurre a 0,25 s."""
    attempts = 0

    def handler(_request: httpx.Request) -> httpx.Response:
        nonlocal attempts
        attempts += 1
        if attempts == 1:
            return httpx.Response(
                503,
                headers={"Retry-After": retry_after_value},
                json={"error": "busy"},
            )
        return httpx.Response(200, json=_ok_payload([0.5]))

    reranker, _, sleeps = _make_reranker(handler)
    try:
        result = reranker.score("consulta", ["p0"])
    finally:
        reranker.close()

    assert result == pytest.approx([0.5])
    assert attempts == 2
    assert sleeps == pytest.approx([0.25])


_INVALID_RESPONSES: list[tuple[str, bytes]] = [
    (
        "indice_repetido",
        json.dumps(
            {
                "model": DEFAULT_MODEL,
                "results": [
                    {"index": 0, "relevance_score": 0.4, "document": "p0"},
                    {"index": 0, "relevance_score": 0.6, "document": "p0"},
                ],
            }
        ).encode(),
    ),
    (
        "indice_ausente",
        json.dumps(
            {
                "model": DEFAULT_MODEL,
                "results": [
                    {"index": 0, "relevance_score": 0.4, "document": "p0"},
                ],
            }
        ).encode(),
    ),
    (
        "indice_negativo",
        json.dumps(
            {
                "model": DEFAULT_MODEL,
                "results": [
                    {"index": -1, "relevance_score": 0.4, "document": "p0"},
                    {"index": 0, "relevance_score": 0.6, "document": "p1"},
                ],
            }
        ).encode(),
    ),
    (
        "indice_fuera_de_rango",
        json.dumps(
            {
                "model": DEFAULT_MODEL,
                "results": [
                    {"index": 0, "relevance_score": 0.4, "document": "p0"},
                    {"index": 2, "relevance_score": 0.6, "document": "p1"},
                ],
            }
        ).encode(),
    ),
    (
        "indice_bool_true",
        json.dumps(
            {
                "model": DEFAULT_MODEL,
                "results": [
                    {"index": 0, "relevance_score": 0.4, "document": "p0"},
                    {"index": True, "relevance_score": 0.6, "document": "p1"},
                ],
            }
        ).encode(),
    ),
    (
        "indice_float",
        json.dumps(
            {
                "model": DEFAULT_MODEL,
                "results": [
                    {"index": 0.0, "relevance_score": 0.4, "document": "p0"},
                    {"index": 1, "relevance_score": 0.6, "document": "p1"},
                ],
            }
        ).encode(),
    ),
    (
        "indice_cadena",
        json.dumps(
            {
                "model": DEFAULT_MODEL,
                "results": [
                    {"index": "0", "relevance_score": 0.4, "document": "p0"},
                    {"index": 1, "relevance_score": 0.6, "document": "p1"},
                ],
            }
        ).encode(),
    ),
    (
        "score_negativo",
        json.dumps(
            {
                "model": DEFAULT_MODEL,
                "results": [
                    {"index": 0, "relevance_score": -0.01, "document": "p0"},
                    {"index": 1, "relevance_score": 0.5, "document": "p1"},
                ],
            }
        ).encode(),
    ),
    (
        "score_mayor_que_uno",
        json.dumps(
            {
                "model": DEFAULT_MODEL,
                "results": [
                    {"index": 0, "relevance_score": 1.01, "document": "p0"},
                    {"index": 1, "relevance_score": 0.5, "document": "p1"},
                ],
            }
        ).encode(),
    ),
    (
        "score_nan",
        (
            b'{"model":"cohere/rerank-5-pro","results":['
            b'{"index":0,"relevance_score":NaN,"document":"p0"},'
            b'{"index":1,"relevance_score":0.5,"document":"p1"}]}'
        ),
    ),
    (
        "score_infinity",
        (
            b'{"model":"cohere/rerank-5-pro","results":['
            b'{"index":0,"relevance_score":Infinity,"document":"p0"},'
            b'{"index":1,"relevance_score":0.5,"document":"p1"}]}'
        ),
    ),
    (
        "score_cadena",
        json.dumps(
            {
                "model": DEFAULT_MODEL,
                "results": [
                    {"index": 0, "relevance_score": "0.5", "document": "p0"},
                    {"index": 1, "relevance_score": 0.5, "document": "p1"},
                ],
            }
        ).encode(),
    ),
    (
        "score_null",
        json.dumps(
            {
                "model": DEFAULT_MODEL,
                "results": [
                    {"index": 0, "relevance_score": None, "document": "p0"},
                    {"index": 1, "relevance_score": 0.5, "document": "p1"},
                ],
            }
        ).encode(),
    ),
    ("json_invalido", b"{no es json valido"),
    (
        "score_entero_enorme",
        b'{"model":"cohere/rerank-5-pro","results":[{"index":0,"relevance_score":1'
        + b"0" * 400
        + b'},{"index":1,"relevance_score":0.5}]}',
    ),
    ("json_no_objeto", b"[]"),
    ("results_null", b'{"model":"cohere/rerank-5-pro","results":null}'),
    ("resultado_no_objeto", b'{"model":"cohere/rerank-5-pro","results":[0,1]}'),
    ("resultado_sin_score", b'{"model":"cohere/rerank-5-pro","results":[{"index":0},{"index":1}]}'),
    (
        "http_200_con_error",
        json.dumps({"error": {"message": "fallo interno"}}).encode(),
    ),
    (
        "http_200_sin_results",
        json.dumps({"model": DEFAULT_MODEL}).encode(),
    ),
]


@pytest.mark.parametrize(
    ("case_id", "raw_body"),
    _INVALID_RESPONSES,
    ids=[case[0] for case in _INVALID_RESPONSES],
)
def test_ca6_respuestas_invalidas_se_rechazan_sin_reintentar(
    case_id: str,
    raw_body: bytes,
) -> None:
    """CA6: respuestas malformadas o con error en 200 lanzan ``invalid_response`` sin reintento."""
    _ = case_id
    attempts = 0

    def handler(_request: httpx.Request) -> httpx.Response:
        nonlocal attempts
        attempts += 1
        return httpx.Response(
            200,
            headers={"content-type": "application/json"},
            content=raw_body,
        )

    reranker, error_cls, sleeps = _make_reranker(handler)
    try:
        with pytest.raises(error_cls) as exc_info:
            reranker.score("consulta", ["p0", "p1"])
    finally:
        reranker.close()

    err: Any = exc_info.value
    assert err.kind == "invalid_response"
    assert err.status_code == 200
    assert attempts == 1
    assert sleeps == []


def test_ca6_respuesta_comprimida_corrupta_da_error_tipado() -> None:
    """CA6: un cuerpo que no se puede descomprimir no escapa como excepción de ``httpx``."""

    def handler(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            headers={"content-encoding": "gzip"},
            stream=httpx.ByteStream(b"esto no es gzip"),
        )

    reranker, error_cls, _ = _make_reranker(handler)
    try:
        with pytest.raises(error_cls):
            reranker.score("consulta", ["p0"])
    finally:
        reranker.close()


def test_ca6_frontera_positiva_acepta_0_y_1() -> None:
    """CA6: las puntuaciones exactas ``0.0`` y ``1.0`` se aceptan."""

    def handler(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json=_ok_payload([0.0, 1.0]))

    reranker, _, _ = _make_reranker(handler)
    try:
        result = reranker.score("consulta", ["p0", "p1"])
    finally:
        reranker.close()

    assert result == [0.0, 1.0]


@pytest.mark.parametrize(
    ("include_provider", "response_provider"),
    [
        (True, "Cohere"),
        (True, "cohere"),
        (False, None),
    ],
    ids=["Cohere", "cohere", "ausente"],
)
def test_ca7_provider_coincidente_o_ausente_se_acepta(
    include_provider: bool,
    response_provider: str | None,
) -> None:
    """CA7: ``provider`` igual al fijado sin distinguir mayúsculas o ausente es válido."""

    def handler(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            json=_ok_payload(
                [0.8],
                provider=response_provider,
                include_provider=include_provider,
            ),
        )

    reranker, _, _ = _make_reranker(handler, provider="cohere")
    try:
        assert reranker.score("consulta", ["p0"]) == pytest.approx([0.8])
    finally:
        reranker.close()


def test_ca7_provider_distinto_se_rechaza_sin_reintentar() -> None:
    """CA7: si la respuesta indica otro proveedor (``Azure``), se rechaza."""
    attempts = 0

    def handler(_request: httpx.Request) -> httpx.Response:
        nonlocal attempts
        attempts += 1
        return httpx.Response(200, json=_ok_payload([0.8], provider="Azure"))

    reranker, error_cls, sleeps = _make_reranker(handler, provider="cohere")
    try:
        with pytest.raises(error_cls) as exc_info:
            reranker.score("consulta", ["p0"])
    finally:
        reranker.close()

    err: Any = exc_info.value
    assert err.kind == "invalid_response"
    assert err.status_code == 200
    assert attempts == 1
    assert sleeps == []


def test_ca7_provider_constructor_se_refleja_en_provider_only() -> None:
    """CA7: pasar ``provider='deepinfra'`` al constructor lo envía en ``provider.only``."""
    captured: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        captured.append(request)
        return httpx.Response(200, json=_ok_payload([0.42], provider="DeepInfra"))

    reranker, _, _ = _make_reranker(handler, provider="deepinfra")
    try:
        assert reranker.score("consulta", ["p0"]) == pytest.approx([0.42])
    finally:
        reranker.close()

    body = json.loads(captured[0].content)
    assert body["provider"]["only"] == ["deepinfra"]


def test_ca8_score_logits_propiedades_monotonicidad_finitud_y_recorte() -> None:
    """CA8: con semilla fija, ``score_logits`` es finito, monótono, recorta e invierte sigmoide."""
    rng = random.Random(2027)
    raw_scores = [0.0, 1e-15, 1e-12, 1.0 - 1e-12, 1.0 - 1e-15, 1.0]
    raw_scores.extend(rng.random() for _ in range(24))
    passages = [f"pasaje {i}" for i in range(len(raw_scores))]

    def handler(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json=_ok_payload(raw_scores))

    reranker, _, _ = _make_reranker(handler)
    try:
        logits = reranker.score_logits("consulta", passages)
    finally:
        reranker.close()

    assert len(logits) == len(raw_scores)
    for score, logit in zip(raw_scores, logits, strict=True):
        assert math.isfinite(logit)
        assert _sigmoid(logit) == pytest.approx(score, abs=1e-9)

    # En el extremo alto, 1 - p pierde precisión: ln(p / (1 - p)) se desvía unos 1e-4.
    expected_low = math.log(CLIP_EPS / (1.0 - CLIP_EPS))
    expected_high = math.log((1.0 - CLIP_EPS) / CLIP_EPS)
    assert logits[0] == pytest.approx(expected_low, rel=1e-9)
    assert logits[1] == pytest.approx(expected_low, rel=1e-9)
    assert logits[2] == pytest.approx(expected_low, rel=1e-9)
    assert logits[3] == pytest.approx(expected_high, abs=1e-3)
    assert logits[4] == pytest.approx(expected_high, abs=1e-3)
    assert logits[5] == pytest.approx(expected_high, abs=1e-3)

    clipped = [min(max(score, CLIP_EPS), 1.0 - CLIP_EPS) for score in raw_scores]
    for i in range(len(clipped)):
        for j in range(i + 1, len(clipped)):
            if clipped[i] < clipped[j]:
                assert logits[i] < logits[j]
            elif clipped[i] > clipped[j]:
                assert logits[i] > logits[j]
            else:
                assert logits[i] == logits[j]


@pytest.mark.parametrize("scenario", ["http_error", "transport_error", "invalid_json"])
def test_ca9_centinelas_no_se_filtran_en_excepciones_traza_repr_ni_logs(
    scenario: str,
    caplog: pytest.LogCaptureFixture,
) -> None:
    """CA9: clave, consulta, pasaje y cuerpo no se filtran en errores, trazas, repr ni DEBUG."""
    sentinel_key = "sk-or-sentinel-clave-987654"
    sentinel_query = "CONSULTA_CENTINELA_424242"
    sentinel_passage = "PASAJE_CENTINELA_535353"
    sentinel_body = "CUERPO_CENTINELA_646464"
    sentinels = (sentinel_key, sentinel_query, sentinel_passage, sentinel_body)
    joined_secret_msg = " ".join(sentinels)

    def handler(request: httpx.Request) -> httpx.Response:
        if scenario == "http_error":
            return httpx.Response(
                401,
                json={"error": {"message": joined_secret_msg}},
                request=request,
            )
        if scenario == "transport_error":
            raise httpx.ConnectError(joined_secret_msg, request=request)
        return httpx.Response(
            200,
            headers={"content-type": "application/json"},
            content=f"{{json roto {joined_secret_msg}".encode(),
            request=request,
        )

    caplog.set_level(logging.DEBUG)
    caplog.set_level(logging.DEBUG, logger="httpx")
    caplog.set_level(logging.DEBUG, logger="httpcore")

    reranker, error_cls, _ = _make_reranker(handler, api_key=sentinel_key)
    try:
        with pytest.raises(error_cls) as exc_info:
            reranker.score(sentinel_query, [sentinel_passage])
    finally:
        reranker.close()

    exc = exc_info.value
    formatted_tb = "".join(traceback.format_exception(type(exc), exc, exc.__traceback__))
    reranker_repr = repr(reranker)
    log_text = caplog.text

    for sentinel in sentinels:
        assert sentinel not in str(exc)
        assert sentinel not in repr(exc)
        assert sentinel not in formatted_tb
        assert sentinel not in reranker_repr
        assert sentinel not in log_text


class _ObservableCloseTransport(httpx.BaseTransport):
    """Transporte de prueba que cuenta invocaciones a ``handle_request`` y ``close``."""

    def __init__(self) -> None:
        self.request_calls = 0
        self.close_calls = 0

    def handle_request(self, request: httpx.Request) -> httpx.Response:
        self.request_calls += 1
        return httpx.Response(200, json=_ok_payload([0.5]), request=request)

    def close(self) -> None:
        self.close_calls += 1


def test_ca10_load_no_hace_peticiones_y_close_es_idempotente() -> None:
    """CA10: ``load()`` no realiza llamadas HTTP y ``close()`` cierra el transporte dos veces."""
    reranker_cls, _ = _load_openrouter_symbols()
    transport = _ObservableCloseTransport()
    reranker = reranker_cls(
        DEFAULT_MODEL,
        api_key=SecretStr(TEST_API_KEY),
        transport=transport,
        sleep=lambda _s: None,
        clock=lambda: 0.0,
    )

    reranker.load()
    assert transport.request_calls == 0

    reranker.close()
    assert transport.close_calls == 1

    reranker.close()
    assert transport.close_calls >= 1
