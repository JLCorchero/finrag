# Fase 7 — Plan de tickets (latencia de la demo y reranker remoto)

- **Rama:** `fase-7-latencia-openrouter` desde `main` @ `6d6b282` · **Spec:** `SPEC.md` · **ADR:** [ADR-007](../adr/ADR-007-reranker-remoto-demo.md)
- **Estado:** aprobado por el usuario (G1, 2026-12-20) tras la pre-revisión.
- **Datos externos verificados:** 2026-12-20.

## 0. Decisiones y hallazgos previos

**Decisiones del usuario (2026-12-20):**
1. **Modelos candidatos:** `cohere/rerank-5-pro` y `cohere/rerank-5-fast`.
2. **Tope de gasto:** clave de OpenRouter exclusiva para FinRAG con límite de **2 $/mes**, que suma el rerank y el LLM de respaldo.
3. **Si falla el proveedor:** 503 limpio, sin cambiar en caliente a bge.
4. **Privacidad:** *guardrail* **ZDR only** asignado solo a la clave de FinRAG y aviso en la UI.
5. **LLM de respaldo del Space:** `openai/gpt-oss-20b` servido por Groq a través de OpenRouter.

OpenRouter no publica la latencia de estos modelos: el objetivo de R4 no está respaldado por ninguna medida hasta la sonda de T7.6.

**Hallazgos del código que condicionan el alcance:**

| # | Hallazgo | Evidencia | Efecto en el plan |
|---|---|---|---|
| H1 | `TORCH_THREADS` no tiene efecto en la API: `configure_torch_determinism` solo se llama en `eval.run` y en la CLI de retrieval | `eval/run.py:678`, `retrieval/__main__.py:716`; ausente en `api/factory.py` | Fijar la variable en el Dockerfile no basta; T7.2 añade la llamada |
| H2 | `ONNX_THREADS=` (vacía) no se normaliza a `None`, a diferencia de `TORCH_THREADS` | `retrieval/config.py:59-61` | Se corrige en T7.1 |
| H3 | `query_lock` envuelve todo `engine.answer`, incluidos Qdrant y el LLM. `app.py` no ve las etapas | `api/app.py:124-126` | El lock baja a envoltorios del embedder y del reranker local, creados en `factory.py` |
| H4 | Dos tests fijan el comportamiento antiguo del lock | `tests/api/test_query.py` (`…serializa_llamadas_concurrentes…`), `tests/api/test_rate_limit.py:182` | Cambio de tests autorizado de forma explícita en T7.2 |
| H5 | La calibración puntúa 20 candidatos (`max(candidate_ks)`), pero se sirven 10 | `eval/calibrate.py` (`calibrate_from_retriever`), `retrieval/config.py` (`top_k_candidates=10`) | T7.5 permite calibrar con el top-k servido |
| H6 | La calibración puede elegir la señal `mean_top2`, que el gate de producción no implementa | `select_gate_signal` frente a `retrieval/pipeline.py` (solo `max`) | T7.5 permite fijar `max` |
| H7 | `EvalReport.reranker_backend` existe, pero `eval.run` no lo rellena | `eval/run.py:1033-1055` | T7.5 lo rellena |
| H8 | `RERANK_TAU` del entorno tiene prioridad sobre `tau.json` en `eval.run`; `.env.example` trae 0.1212 | `eval/config.py` (`resolve_tau`) | Evaluar siempre con `--tau-file eval/config/tau.json` |
| H9 | La UI elige las «Cifras clave» por la nota exacta `"Configuración servida"` del manifiesto | `frontend/src/lib/headline.ts:10-13` | La nota cambia de fila solo al adoptar C1 (T7.7) |
| H10 | Los informes FINAL se copian uno a uno en la imagen | `docker/app.Dockerfile` (`COPY eval/reports/…`) | Sin las líneas nuevas, `/api/eval/summary` marcaría filas incompletas |
| H11 | El CI en push solo cubre `main` y `fase-*`; una rama con prefijo no coincide | `.github/workflows/check.yml` | La rama es `fase-7-latencia-openrouter`, sin prefijo |

## 1. Objetivo y baseline

Bajar la latencia de la demo sin perder calidad de citas ni de abstención.

| Métrica | Baseline | Fuente |
|---|---|---|
| Latencia en el Space (56 casos) | p50 21,9 s · p95 24,9 s | `latency_space_bge-int8_k10_20261207.json` |
| Capa 1 (embedding + Qdrant + rerank) | p50 20,8 s · p95 23,8 s | mismo informe |
| LLM (Groq) | p50 1,2 s · p95 2,8 s | mismo informe |
| Recall@5 / MRR / NDCG@5 (A4) | 0,925 / 0,963 / 0,902 | `…203742Z_2922ed` |
| Abstention F1, capa 1 (A4) | 0,769 (10 de 16 abstenciones esperadas; 0 de 40 contestables abstenidas) | mismo informe |
| Citation Recall / Precision (B4) | 0,825 / 0,847 | `…065709Z_1614ae` |
| Abstention F1 e2e (B4) | 0,865 (16 de 16; 5 de 40 contestables abstenidas) | mismo informe |
| Faithfulness (B4) | 0,907 | mismo informe |

El informe del Space no separa embedding, Qdrant y rerank. Que el rerank domina sale de ADR-004 (19–22 s en 2 vCPU).

## 2. Alcance

### (a) Paso 0: arranque, hilos y lock
- **Precarga** en `build_production_deps`, que ya se ejecuta en el `lifespan`: `BgeM3Embedder.load()` (método público nuevo), una codificación de calentamiento y `reranker.load()`.
  - Se activa con `PRELOAD_MODELS`: `false` en código, `1` en la imagen y `0` por defecto en `docker-compose.yml`. Así el primer arranque local no bloquea la UI mientras descarga modelos.
  - Si falla, registra solo el tipo de excepción y vuelve a la carga perezosa actual. No impide arrancar.
  - Con reranker remoto, `load()` no hace ninguna llamada de pago.
- **Hilos:** `ENV OMP_NUM_THREADS=2 ONNX_THREADS=2 TORCH_THREADS=2` en `docker/app.Dockerfile`. Se sobrescriben con variables del Space, `-e` o `.env`. `factory.py` llama a `configure_torch_determinism(settings.torch_threads)` antes de cargar modelos (H1).
- **Lock:** se retira de `app.py`. Un único `threading.Lock`, creado en `factory.py`, protege `encode_query` y, solo si el reranker es local, `score`/`score_logits`. Qdrant, el rerank remoto y el LLM quedan fuera.
  - **Cambio de significado:** `embed_ms`, `rerank_ms` y `latency_ms` pasan a incluir la espera por CPU. Antes, la cola quedaba fuera de `latency_ms`. Se documenta en el ADR.

### (b) C1: `OpenRouterReranker`
- Módulo nuevo `retrieval/openrouter_reranker.py`, que cumple `Reranker(Protocol)`. Usa `httpx`, que ya es dependencia directa. El proveedor es un argumento del constructor, con `"cohere"` por defecto.
- **Selección:** `RERANKER_BACKEND=openrouter` + `RERANKER_MODEL=<modelo>`. Los valores por defecto no cambian.
- **Clave:** `OPENROUTER_API_KEY` como `SecretStr`; una cadena vacía cuenta como ausente (`.env.example` la trae vacía). Con backend `openrouter` y sin clave, el arranque falla con un mensaje sin valores.
- **`score`** devuelve `relevance_score` en el orden original. **`score_logits`** devuelve `ln(p/(1−p))` con `p` recortado a `[1e-12, 1−1e-12]`, para reutilizar la calibración exacta en logits.
- **Docker:** `HF_HUB_OFFLINE=1` solo afecta a Hugging Face, no a `httpx`. `BAKE_MODELS=1` sigue horneando bge-m3 (necesario) y bge-reranker (rollback sin reconstruir). El reranker remoto ignora `RERANKER_REVISION`, `RERANK_MAX_LENGTH` y `RERANK_BATCH_SIZE`.

### (c) Recalibración y evaluación (EDD)
- τ se calibra **solo en `calibration`**. De sus 24 casos se usan **21**: los 3 adversariales están excluidos por `in_tau_calibration` (ADR-003).
- `test` (56 casos) se ejecuta con una única configuración ya congelada.
- Se actualizan `tau.json` (entrada nueva; `default` no cambia), `ablation_manifest.yaml` y `ABLATION.md` (filas A7 y B6).

### Fuera de alcance
VPS Hetzner, streaming, caché de rerank, cambio de top-k, cambio del LLM principal, fallback automático entre rerankers, recalibrar los τ locales y cambios en el contrato OpenAPI.

## 3. Contrato verificado de `POST /api/v1/rerank`

**Fuentes:** `openrouter.ai/openapi.json`, `/api/v1/models?output_modalities=rerank`, `/api/v1/models/<id>/endpoints`, `/api/v1/endpoints/zdr` y documentación de OpenRouter y Cohere. No se ha usado ninguna clave; sin autenticar, el endpoint devuelve 401. **Pendiente de una llamada real (T7.6):** latencia, `usage.cost`, formato de `model` y estabilidad de las puntuaciones.

```http
POST https://openrouter.ai/api/v1/rerank
Authorization: Bearer <OPENROUTER_API_KEY>
Content-Type: application/json

{"model": "cohere/rerank-5-pro", "query": "…", "documents": ["…", "…"], "top_n": 10,
 "provider": {"only": ["cohere"], "allow_fallbacks": false, "zdr": true, "data_collection": "deny"}}
```

| Parte | Contrato |
|---|---|
| Petición obligatoria | `model`, `query`, `documents` (≥ 1; cadenas u objetos `{text, image}`) |
| Petición opcional | `top_n` (≥ 1), `provider`, `user`, `session_id`, `trace`. No se envían los tres últimos |
| Respuesta obligatoria | `model` y `results[]` con `index`, `relevance_score` y `document` |
| Respuesta opcional | `id`, `provider`, `usage {cost, search_units, total_tokens}` |
| Orden | Por relevancia: hay que reordenar con `index` |
| Errores | 400, 401, 402 (sin crédito), 403 (límite de presupuesto), 404, 413, 429, 500, 502, 503, 524, 529 |

| Modelo | Precio | Endpoints ZDR | Contexto | Coste por consulta² |
|---|---|---|---|---|
| **`cohere/rerank-5-pro`** (candidato) | 0,05 $/M tokens | Cohere | 32k | ~0,00018 $ |
| **`cohere/rerank-5-fast`** (candidato) | 0,02 $/M tokens | Cohere | 32k | ~0,00007 $ |
| `cohere/rerank-v3.5` | 0,001 $/petición (Cohere) · 0,002 $ (Bedrock) | Cohere, Bedrock `eu-central-1` y `us-east-1` | 4k | 0,001–0,002 $ |
| `cohere/rerank-4-fast` / `4-pro` | 0,0020–0,0022 $ / 0,0025–0,00275 $ por petición | Cohere, Azure `eu` | 32k | 0,002–0,00275 $ |
| `qwen/qwen3-reranker-8b` | 0,20 $/M tokens | Fireworks, PrimeIntellect | 32–40k | ~0,0007 $ |
| `nvidia/nemotron-3.5-rerank-8b` | 0,05 $/M (hay variante `:free`) | DeepInfra (versión de pago) | 32k | ~0,00018 $ |
| `mongodb/rerank-3` | 0,05 $/M tokens | **Ninguno en la lista ZDR** | 32k | descartado |
| `amazon/rerank-v1` | 0,001 $/petición | Bedrock `eu-central-1` | **512** | descartado por contexto |

² 10 documentos × (324 tokens de chunk p50 + 42 de consulta) ≈ 3.700 tokens. Supone que la consulta se factura con cada documento; se contrasta con `usage.cost` en T7.6.

**Matices de la retención cero, que el ADR no debe ocultar:**
- `provider.zdr: true` hereda el ajuste de la cuenta. En cuentas self-serve el valor por defecto **admite endpoints con *Safety Retention***. Para excluirlos hay que marcar **ZDR only** en los ajustes de privacidad o en un *guardrail*. A 2026-12-20, los endpoints de Cohere para `rerank-5-pro` y `rerank-5-fast` figuran como ZDR **sin** *Safety Retention* (`safety_retention: false`).
- OpenRouter analiza todo el tráfico, también el ZDR, en busca de CSAM y puede conservar lo marcado. También guarda metadatos y categoriza una muestra anónima de prompts.
- El enrutado garantizado en la UE (`eu.openrouter.ai`) exige plan Business. **No se puede afirmar residencia europea del dato.**

### ZDR only solo en la clave de FinRAG

**Mecanismo.** Un *guardrail* de OpenRouter se puede asignar a una clave concreta y solo restringe esa clave. Se combina con los ajustes de la cuenta y gana el más estricto. No hace nada hasta que se asigna. Configuración para la clave de FinRAG:

| Ajuste | Valor |
|---|---|
| Zero Data Retention | Activado para los grupos OpenAI y «otros modelos» |
| Safety Retention (otros modelos) | **ZDR only** (`allow_safety_retention_other: false`) |
| Modelos permitidos | El reranker candidato o adoptado y `openai/gpt-oss-20b` |
| Proveedores permitidos | Cohere y Groq |
| Límite | 2 $/mes |

**Comprobado** contra `GET /api/v1/endpoints/zdr` (2026-12-20):
- Los modelos de los demás proyectos de la cuenta tienen endpoint ZDR, pero no se ven afectados en ningún caso. Activar ZDR only en toda la cuenta los ataría a esa lista sin necesidad, así que se descarta.
- El respaldo LLM del Space, `baidu/ernie-5.5-flash-preview:free`, **no tiene ningún endpoint** y ya no sale en el catálogo. Es una conclusión de los datos públicos, sin probar con la clave del Space: hoy, un 429 de Groq en la demo acabaría en `provider_error`.
- **Arreglo (decisión 5):** en el Space, `OPENROUTER_MODEL=openai/gpt-oss-20b`, `OPENROUTER_SCHEMA_MODE=json_schema_strict` y `OPENROUTER_DISABLE_REASONING=false`. La lista de proveedores del *guardrail* fija la ruta a Groq sin cambiar código. Se valida con una llamada real en T7.6; si falla, se usa `PROVIDER_ORDER=groq`.
- **Si el *guardrail* por clave no estuviera disponible o no se aplicara a `/rerank`** (la documentación no lo menciona de forma expresa; se comprueba en T7.6), se para y se consulta entre: (a) una cuenta de OpenRouter separada para FinRAG, recomendada, o (b) solo `zdr: true` por petición con proveedor fijo. Hoy (b) ya llega a un endpoint sin *Safety Retention*, pero no impediría que eso cambiara.

**Riesgo de calibración:** Cohere advierte de que la puntuación depende de la consulta y recomienda 30–50 consultas para fijar un umbral. Aquí hay 21. Por eso decide `test`, no la calibración.

## 4. Reglas prerregistradas (antes de ver números)

**R1 · Selección en `calibration`.** Candidatos: `rerank-5-pro` y `rerank-5-fast`, con top-k 10 y señal `max`.
- **Medida única:** `calibration_f1`, el F1 sobre los 21 casos con el τ que se va a congelar (mediana de los pliegues). Es el mismo campo que ya guarda `tau.json`. No se usan `global_f1` ni la media de `fold_f1s`.
- **Umbral:** `calibration_f1 ≥ 8/9`, el valor de bge INT8 (4 aciertos, 0 falsos positivos, 1 falso negativo). Se compara sin redondear, con tolerancia 1e-12. **Un empate exacto pasa.**
- Se descarta el que no llegue al umbral o salga `unstable`.
- Gana el de mayor `calibration_f1`. Desempates: mayor Recall@5 y, después, menor coste.
- Si se descartan los dos, se para y se consulta. No se añaden candidatos sobre la marcha.

**R2 · Adopción en `test`.** El ganador debe cumplir **todo**:

| Nivel | Métrica | Umbral | Baseline |
|---|---|---|---|
| A | Recall@5 | ≥ 0,900 | 0,925 |
| A | Abstention F1, capa 1 | ≥ 0,740 | 0,769 |
| B | **Citation Recall** | ≥ 0,800 | 0,825 |
| B | Citation Precision | ≥ 0,800 | 0,847 |
| B | **Abstention F1 e2e** | ≥ 0,835 | 0,865 |
| B | Casos que exigen abstención y se abstienen | 16 de 16 (ver zona de consulta) | 16 de 16 |
| B | Faithfulness | ≥ 0,860 | 0,907 |

Salvo el recuento 16/16, que es nuevo, los umbrales son los de ADR-004 (rev. Fase 6) y ADR-006 D1.
- **Zona de consulta (15 de 16).** Si el único fallo es uno de los 5 adversariales, los 11 `out_of_corpus` se abstienen y el resto de la tabla se cumple, no hay adopción automática: decide el usuario. Con un fallo en `out_of_corpus`, o con 14 o menos, C1 se rechaza.
- Si falla el nivel A, no se ejecuta el B. Si falla el B, C1 no se adopta: el Paso 0 sigue adelante y el resultado negativo se publica en `ABLATION.md`.
- No se prueba el segundo candidato en `test` ni se repite la ejecución para buscar otro resultado. Solo se reanuda si hay `provider_error` transitorio.
- Con 16 casos de abstención, un caso mueve unos 3 pp. Los IC95 se publican junto a las métricas.

**R3 · Estabilidad.** Dos pasadas de nivel A. Se comparan el top-5 y la decisión del gate por caso, y se publican las diferencias. Si cambia alguna decisión del gate, se consulta antes de adoptar.

**R4 · Latencia en el Space** (56 casos en serie, mismo script que el baseline).
- **SLO propuesto:** p50 ≤ 5 s y p95 ≤ 10 s.
- Si se incumple pero el p50 baja al menos a la mitad (≤ 10,9 s), decide el usuario. En otro caso, rollback.
- Es un objetivo, no una previsión medida: OpenRouter no publica latencia para estos modelos (`latency_last_30m: null`).

## 5. Tickets

**A** y **B** son los implementadores; **Coord.** coordina, integra y hace los commits. Los tests no usan red, modelos ni claves (`httpx.MockTransport` y dobles).

**Autorización acotada de rutas protegidas.** Al aprobar G1 (2026-12-20), el usuario autorizó a B a editar solo esto dentro de `backend/src/finrag/api/`:

| Ticket | Archivo | Cambio permitido |
|---|---|---|
| T7.2 | `api/factory.py` | Crear el lock, envolver embedder y reranker local, fijar hilos y precargar |
| T7.2 | `api/app.py` | Retirar `query_lock` de la ruta de consulta |
| T7.4 | `api/factory.py` | Construir y cerrar el reranker remoto |

No se tocan los modelos de petición y respuesta, las rutas, los códigos de estado, `contracts/` ni `docs/api/openapi.json`. `test_openapi.py` lo vigila. Cualquier otra necesidad en `api/` se devuelve a Coord. Cada spec copia esta tabla.

| # | Objetivo | Asignación | Depende de | Carril |
|---|---|---|---|---|
| T7.0 | Rama, ADR-007, SPEC y plan en el repo | Coord. | G1 | docs (rutas protegidas) |
| T7.1 | Ajustes de hilos y precarga + `load()` del embedder | **A** | T7.0 | completo, TDD |
| T7.2 | Precarga y lock acotado en la API | **B** | T7.1 | completo, TDD |
| T7.3 | Cliente `OpenRouterReranker` | **B** | T7.0 | completo, TDD |
| T7.4 | Selección por configuración e integración | **B** | T7.2, T7.3 | completo, TDD |
| T7.5 | Calibrar con la configuración servida y registrar el backend | **A** | T7.4 | completo, TDD |
| T7.6 | Calibración real y congelación de τ | Coord. | T7.5, G2 | evaluación |
| T7.7 | Evaluación en `test`, manifiesto, informe y aviso en la UI | Coord. + **A** | T7.6, G3 | evaluación + TDD |
| T7.8 | Auditoría de cierre e higiene pública | Auditoría + Coord. | T7.7 | cierre |
| T7.9 | Merge, despliegue, medición y documentación | Coord. + usuario | T7.8, G4 | exento de TDD; smoke real |

T7.1 y T7.3 tocan ficheros distintos, pero se ejecutan en serie en el mismo worktree.

### T7.0 · Preparación
- **Archivos:** `docs/adr/ADR-007-reranker-remoto-demo.md`; notas de revisión en ADR-004 y ADR-006; `SPEC.md` (§2.3, §5, §6, §9); `docs/phases/FASE_7_PLAN_TICKETS.md`.
- **Criterio:** `make check` en verde; las alternativas descartadas en ADR-004 y ADR-006 (API de rerank externa) enlazan a ADR-007.

### T7.1 · Ajustes de hilos y precarga (A)
- **Archivos:** `backend/src/finrag/retrieval/config.py`, `backend/src/finrag/retrieval/embedder.py`, `docker/app.Dockerfile`. Tests: `retrieval/test_filters.py` (o un `test_config.py` nuevo), `retrieval/test_embedder.py`, `retrieval/conftest.py`. Coord. añade las variables a `.env.example` y `docker-compose.yml` (`PRELOAD_MODELS: ${PRELOAD_MODELS:-0}`, para poder activarla sin editar el fichero).
- **Criterios y tests:**
  - CA1: `ONNX_THREADS=""` y `TORCH_THREADS=""` → `None`; `"2"` → 2; `"0"` → error de validación.
  - CA2: `preload_models` es `False` por defecto; `PRELOAD_MODELS=1` lo activa.
  - CA3: `BgeM3Embedder.load()` carga una sola vez aunque se llame dos veces o después se codifique.
  - CA4 (smoke de Coord.): `docker run` muestra `2` en las tres variables y `-e ONNX_THREADS=4` lo cambia.

### T7.2 · Precarga y lock acotado (B)
- **Archivos:** `backend/src/finrag/retrieval/serialized.py` (nuevo: `SerializedEmbedder` y `SerializedReranker`), `backend/src/finrag/api/factory.py`, `backend/src/finrag/api/app.py`. Tests: `retrieval/test_serialized.py` y `api/test_factory.py` (nuevos), `api/test_query.py`, `api/test_rate_limit.py`.
- **Criterios y tests:**
  - CA1: con 4 hilos, nunca hay más de una inferencia local activa entre embedder y reranker (mismo lock). El test cae si se quita el lock de cualquiera de los dos.
  - CA2: mientras una petición está bloqueada en Qdrant o en el LLM (doble con `threading.Event`), otra completa su embedding. Sin `sleep` como sincronización.
  - CA3: si la inferencia lanza una excepción, el lock se libera.
  - CA4: los envoltorios conservan `model_name`, `dim`, `precision` y `doc_max_length`, y no alteran los resultados.
  - CA5: con precarga activa, `configure_torch_determinism(torch_threads)` se llama **antes** de las cargas y cada modelo se carga una vez. Con precarga inactiva, no se carga nada.
  - CA6: si la precarga falla, la app arranca, `/api/health` responde y el log contiene solo el tipo de excepción.
  - CA7: un 429 sigue devolviéndose sin esperar a la inferencia.
  - CA8: `test_openapi.py` pasa sin cambios y `docs/api/openapi.json` no tiene diff.
- **Cambio de tests autorizado (H4):** el test de serialización del motor se sustituye por CA1 y CA2. El del rate limit conserva su aserción («429 sin esperar») con un motor bloqueado en lugar de `app.state.query_lock`.
- **Smoke:** contenedor con bge local; dos consultas simultáneas correctas y tiempo de la primera consulta antes y después.

### T7.3 · Cliente `OpenRouterReranker` (B)
- **Archivos:** `backend/src/finrag/retrieval/openrouter_reranker.py` (nuevo, ~200 líneas) y `backend/tests/retrieval/test_openrouter_reranker.py` (nuevo).
- **Política de red:** conexión 2 s, lectura 5 s, **2 intentos como máximo**. Espera 0,25 s entre intentos o `Retry-After` si es ≤ 2 s; si es mayor, falla sin reintentar. Reloj y `sleep` inyectables.
- **Criterios y tests:**
  - CA1: la petición coincide exactamente con §3 (`only`, `allow_fallbacks: false`, `zdr: true`, `data_collection: "deny"`, `top_n = len(passages)`) y no envía `user`, `session_id` ni `trace`.
  - CA2: con resultados desordenados, `score` devuelve el orden original.
  - CA3: pasajes vacíos → `[]` sin llamada HTTP.
  - CA4: se reintenta ante timeout, error de transporte, 429, 500, 502, 503, 524 y 529. **No** se reintenta con 400, 401, 402, 403, 404 ni 413. Tras dos fallos, error tipado; nunca hay un tercer intento.
  - CA5: `Retry-After: 2` se respeta; `Retry-After: 3` falla sin esperar.
  - CA6: se rechazan índices repetidos, ausentes o fuera de rango, puntuaciones fuera de `[0, 1]` o no finitas, JSON inválido y respuestas 200 con cuerpo de error.
  - CA7: si la respuesta informa de un `provider` distinto del fijado, se rechaza. La comparación usa `casefold()`: se envía `cohere` y `Cohere` es válido; `Azure` se rechaza. Si el campo falta (es opcional), se acepta. Otro proveedor pasado al constructor se refleja en `provider.only`.
  - CA8: `score_logits` es monótono y finito con 0,0 y 1,0, y `sigmoid(logit) ≈ score` (propiedades con `random.Random(2027)`).
  - CA9: ni la clave, ni la consulta, ni los pasajes, ni el cuerpo de la respuesta aparecen en excepciones o logs (valores centinela inyectados).
  - CA10: `load()` no hace llamadas y `close()` cierra el cliente.

### T7.4 · Selección e integración (B)
- **Archivos:** `retrieval/config.py`, `retrieval/reranker.py` (`build_reranker`), `api/factory.py`, `eval/config.py`, `eval/run.py` y `eval/calibrate.py` (opción `openrouter` en tipos y CLI). Tests: `retrieval/test_default_reranker.py`, `api/test_factory.py`, `api/test_served_config.py`, `eval/test_run.py`, `eval/test_calibrate.py`.
- **Criterios y tests:**
  - CA1: sin variables, `build_reranker` sigue devolviendo `OnnxInt8Reranker`. Los tests de valores por defecto existentes no se modifican.
  - CA2: `RERANKER_BACKEND=openrouter` + modelo + clave construye el cliente remoto **sin** lock. Los backends locales siguen con lock.
  - CA3: sin clave, con `OPENROUTER_API_KEY=""` o solo espacios (se añade `openrouter_api_key` a `RetrievalSettings._blank_to_none`), o sin entrada de τ para ese modelo y backend, el arranque falla con un mensaje sin secretos. Con backend local, la clave vacía no afecta.
  - CA4: al cerrar la app se cierran Qdrant y el cliente HTTP, aunque uno de los dos falle.
  - CA5: un fallo del reranker remoto da el 503 actual, sin datos del usuario. No hay cambio silencioso a otro reranker.
  - CA6: `HF_HUB_OFFLINE=1` no impide la llamada (con `MockTransport`).
  - CA7: `docs/api/openapi.json` y `schema.d.ts` no cambian.

### T7.5 · Calibración fiel a lo servido (A)
- **Archivos:** `eval/calibrate.py`, `eval/run.py`. Tests: `eval/test_calibrate.py`, `eval/test_run.py`.
- **Criterios y tests:**
  - CA1: `--top-k 10` recupera y puntúa 10 candidatos, informa Recall@5 para k=10 y propone `top_k=10`. Para ello, `build_tau_proposal` recibe `candidate_ks` y pasa `reference_k=max(candidate_ks)` a `select_top_k_candidates`; hoy usa el valor fijo 20 y lanzaría `ValueError: falta reference_k=20`. Sin la opción, el resultado es idéntico al actual.
  - CA2: `--signal max` usa el τ de `max` aunque `mean_top2` tenga mejor F1 (fixture donde eso ocurre).
  - CA3: `eval.run` guarda `reranker_backend` en `hybrid_rerank` y `None` en los demás modos. Los informes antiguos siguen siendo válidos.
  - CA4 (regresión): la guarda existente `validate_calibration_cases` sigue rechazando casos de `test` y adversariales con las opciones nuevas.
  - CA5: `TauProposal` expone `calibration_f1` (F1 con `tau_logit` sobre los casos de calibración y la señal elegida), también en el Markdown. Fixture con mediana de pliegues distinta del τ global, para demostrar que no es `global_f1`. Las propuestas antiguas, sin el campo, siguen siendo válidas.

### T7.6 · Calibración real (Coord., tras G2)
- **Preparación:** el worktree no tiene `.env` ni los datos procesados. Se usan los del checkout principal sin copiar secretos (`--env-file`, montajes de `data/` y el mismo proyecto de Compose para reutilizar volúmenes). Antes se comprueba a qué Qdrant apunta `QDRANT_URL` y que hay 1.523 puntos.
- **Sonda de contrato:** una llamada real con texto del corpus. Se anotan `provider`, `model`, `usage` y tiempo, sin guardar la clave.
- **Sonda del *guardrail*:** con la misma clave, una petición de rerank a un modelo no permitido debe rechazarse. Si se acepta, se para (§3). Una llamada a `openai/gpt-oss-20b` con el esquema JSON real debe validar.
- **Archivos:** `eval/reports/tau_proposal_rerank-5-{pro,fast}_openrouter.{json,md}` y `eval/config/tau.json` (**ruta protegida**: requiere el visto bueno del usuario).
- **Criterio:** R1 aplicada y documentada con el valor completo de `calibration_f1`; entrada nueva con modelo, backend, τ, logit, señal, top-k, `dataset_version`, fecha y commit; `default` intacto; `test_config_consistency.py` en verde. **El τ se commitea antes de ejecutar `test`.**

### T7.7 · Evaluación en `test` (Coord.) y publicación (A)
- **Coord.:** nivel A dos veces (R3) y, si pasa, nivel B con Groq `openai/gpt-oss-20b` y juez Claude Haiku 5.5. Siempre con `--tau-file eval/config/tau.json` y backend explícito. Segundo plano, reanudable; la cuota de Groq (200.000 tokens/día) puede obligar a repartirlo en varios días.
- **Archivos (Coord.):** informes FINAL, `eval/config/ablation_manifest.yaml` (A7, B6 y la nota que dice que «EvalReport no registra el backend del reranker», ya obsoleta: pasa a limitarse a los informes anteriores a la Fase 7), `eval/reports/ABLATION.md` con `make ablation`, `docker/app.Dockerfile` (líneas `COPY`).
- **Archivos (A), en dos encargos:** UI (`frontend/src/components/ChatPanel.tsx`, `frontend/src/lib/queryState.ts` y sus tests) y `backend/tests/eval/test_config_consistency.py`.
  - CA1: el botón dice `Repetir en vivo`, sin duración.
  - CA2: la etapa `rerank` dice `Reordenando candidatos…`, sin «local», «CPU» ni segundos. Los umbrales de etapa (3.000, 20.000 y 23.000 ms) no cambian: son estimaciones y también sirven para bge local. Con C1, la etapa mostrada puede ir por detrás de la real.
  - CA3: **aserciones que se autoriza cambiar, solo en el texto:** `App.demo.test.tsx:95,107`, `ChatPanel.test.tsx:77,82` y `queryState.test.ts:278`. El resto de tests del frontend no se modifica.
  - CA4: la UI avisa de que la consulta se procesa en proveedores externos y pide no incluir datos personales.
  - CA5: todo `run_id` del manifiesto tiene su línea `COPY` en el Dockerfile (test nuevo).
  - CA1–CA4 se publican aunque C1 no se adopte: los textos valen para los dos rerankers y el LLM ya es externo.
- **Criterio:** tabla R2 completa con veredicto por fila. Si se adopta, A7 y B6 llevan la nota exacta `Configuración servida`, y A4 y B4 pasan a `Configuración local por defecto (0 €)`. Si no, A4 y B4 la conservan. `make check` en verde y `/api/eval/summary` sin filas incompletas en la imagen.

**Resultado (2026-12-21): `rerank-5-fast` cumple R2 y R3. Adoptado para la demo por decisión del usuario.**

| Nivel | Métrica | Umbral | bge INT8 (A4/B4) | `rerank-5-fast` (A7/B6) | Veredicto |
|---|---|---|---|---|---|
| A | Recall@5 | ≥ 0,900 | 0,925 | 0,938 | Cumple |
| A | Abstention F1, capa 1 | ≥ 0,740 | 0,769 | 0,857 | Cumple |
| B | Citation Recall | ≥ 0,800 | 0,825 | 0,838 | Cumple |
| B | Citation Precision | ≥ 0,800 | 0,847 | 0,849 | Cumple |
| B | Abstention F1 e2e | ≥ 0,835 | 0,865 | 0,914 | Cumple |
| B | Abstenciones esperadas | 16 de 16 | 16 de 16 | 16 de 16 | Cumple |
| B | Faithfulness | ≥ 0,860 | 0,907 | 0,912 | Cumple |

- **R3:** las dos pasadas de nivel A (`…124013Z_c15d46` y `…124205Z_966424`) dan el mismo top-5 y la misma decisión del gate en los 56 casos. La puntuación máxima varía como mucho 1,3e-7.
- **Lectura prudente:** las diferencias equivalen a uno o pocos casos y los IC95 son amplios. El resultado indica que no se pierde calidad, no que el modelo sea mejor.
- **Latencia:** la de estos informes se midió en local. R4 se decide con la medición en el Space (T7.9).

### T7.8 · Auditoría e higiene
- Auditoría independiente, distinta de la pre-revisión: verificación TDD por ticket, R1–R3, secretos, privacidad y concurrencia. Una ronda (dos si hay P0).
- **Higiene pública:** gitleaks sobre la rama; `AGENTS.md` público sin cambios y `MEMORY.md` ausente de todos los commits de la rama; mensajes de commit limpios.

### T7.9 · Despliegue y medición (tras G4)
1. Merge a `main` y `make deploy-space`, con el Space aún en bge local. Smoke y medición: **efecto aislado del Paso 0**.
2. El usuario configura en el Space la clave con tope y *guardrail*, las variables `RERANKER_BACKEND` y `RERANKER_MODEL` y las del LLM de respaldo (decisión 5). Segunda medición: **efecto de C1** (R4).
3. Smoke: `/api/health` muestra el reranker remoto y 1.523 puntos; una pregunta de DORA con cita; una fuera de corpus abstenida; dos consultas simultáneas; log sin textos ni claves.
4. `README.md` (arquitectura, latencia y limitaciones), `docs/DESPLIEGUE.md` (variables, *guardrail* y LLM de respaldo) y ADR-007 con las cifras medidas. Obsidian solo tras el visto bueno.

Entre los pasos 1 y 2, las «Cifras clave» mostrarían C1 con bge aún servido. Se hacen en la misma ventana; si R4 falla, se aplica el rollback completo del ADR.

**Resultado (2026-12-22): R4 superada, sin rollback.**

| 56 casos de `test` en el Space | bge, 7 dic | bge + Paso 0, 21 dic | `rerank-5-fast`, 22 dic |
|---|---|---|---|
| Total p50 / p95 | 21,9 s / 24,9 s | 10,0 s / 12,1 s | **2,3 s / 3,6 s** |
| Capa 1 p50 / p95 | 20,8 s / 23,8 s | 8,9 s / 10,4 s | 1,1 s / 1,4 s |
| LLM p50 / p95 | 1,2 s / 2,8 s | 1,0 s / 2,4 s | 1,4 s / 2,6 s |
| `provider_error` | 1 | 12 | 0 |

- **Smoke:** salud correcta, 1.523 puntos, DORA con cita, fuera de corpus abstenida, dos consultas simultáneas correctas y logs sin textos ni claves. Tras cambiar las variables, el Space volvió a responder en alrededor de 1 minuto (pasó brevemente por `RUNNING_BUILDING`).
- **Incidencia:** 1 de 16 abstenciones esperadas falló en el Space (OOC-007, contestada por el LLM). Detalle en la revisión de ADR-007.

## 6. FinOps

**Supuestos:** 3.700 tokens por consulta típica; 10.000 en el peor caso (consulta de 2.000 caracteres y chunks máximos); máximo de la demo, 150 consultas/día × 30 = 4.500 al mes.

| Operación mensual | Típico | Con tokens del peor caso |
|---|---|---|
| **`rerank-5-pro`**, 4.500 consultas | 0,83 $ | 2,25 $ → lo corta el tope de 2 $ |
| `rerank-5-fast`, 4.500 consultas | 0,33 $ | 0,90 $ |
| `rerank-v3.5` (Cohere / Bedrock), 4.500 consultas | 4,50 $ / 9,00 $ | igual (precio por petición) |

| Gasto único del bloque | Volumen | Coste |
|---|---|---|
| Calibración (2 modelos + repetición del ganador) | 63 llamadas | ~0,01 $ |
| `test`: nivel A × 2 + nivel B | 168 llamadas | ~0,03 $ |
| Sonda, smoke y medición en el Space | ~75 llamadas | ~0,01 $ |
| Juez RAGAS (una fila B) | 56 casos | < 1 $ (toda la Fase 4 costó < 1 $) |
| **Total** | | **< 1,1 $** |

- Desarrollo, `make check` y CI: **0 €**.
- **Demo:** HF PRO (~9–10 €/mes, ya activo y compartido) + ≤ 2 $ de rerank, dentro de los 15 €/mes de ADR-006.
- **El tope corta de verdad:** al agotarse, OpenRouter responde 402 o 403 y la demo da 503. El límite es por clave: no afecta a otros proyectos, que usan claves propias.
- **El respaldo LLM comparte el tope.** Con `openai/gpt-oss-20b` en Groq (0,17 $/M de entrada y 0,36 $/M de salida) y unos 3.000 + 600 tokens supuestos, cada uso cuesta ~0,0007 $. Si un 10 % de las 4.500 consultas lo usara, serían ~0,33 $: con `rerank-5-pro`, ~1,16 $ al mes en total. Si se agota el tope, caen a la vez el rerank y el respaldo.

## 7. Ramas y puertas

- **Rama:** `fase-7-latencia-openrouter` desde `main` (H11). Commits solo de Coord.: `test(T7.x)` en rojo y `feat(T7.x)` en verde.

| Puerta | Qué se aprueba | Quién |
|---|---|---|
| G1 | Plan + ADR-007 tras la pre-revisión | Usuario · **aprobada el 2026-12-20** |
| G2 | Gasto de evaluación; clave exclusiva con tope de 2 $/mes; *guardrail* **ZDR only** asignado solo a esa clave; ajustes de privacidad de la cuenta **sin cambios** | Usuario |
| G3 | Entrada nueva en `tau.json`, antes de tocar `test` | Usuario |
| G4 | Push, merge, despliegue y Obsidian, cada uno de forma explícita | Usuario |

Cualquier P0 abierto o un veredicto `BLOQUEADO` detiene el avance.

## 8. Riesgos

| Riesgo | Mitigación |
|---|---|
| 21 casos dan un τ poco fiable | Decide `test` con umbrales fijados; `unstable` obliga a consultar |
| El proveedor cambia el modelo bajo el mismo nombre | Proveedor fijado, dos pasadas (R3) y repetición del nivel A antes de cada redespliegue (~0,01 $) |
| *Guardrail* creado pero sin asignar, o asignado a otra clave | Sonda negativa en T7.6, antes de calibrar; G2 exige revisar la asignación |
| Un proveedor sale de la lista ZDR | Solo afecta a FinRAG: la petición falla y la API da 503, sin enviar datos a un endpoint con retención |
| El LLM de respaldo del Space no tiene endpoints | Decisión 5; si la prueba real falla, `PROVIDER_ORDER=groq` para no simular un respaldo |
| Falso `unstable`: el umbral es de 2 logits y con puntuaciones calibradas pasar de 0,001 a 0,01 ya son 2,3 | Se publican los τ de cada pliegue. La regla no se relaja tras ver los números: si caen los dos candidatos, se consulta |
| Un solo proveedor para Rerank 5 | 503 limpio y rollback por variables |
| Más concurrencia hacia Groq al acortar el lock | Se mantienen 4/min por IP y 150/día; la cadena de fallback no cambia |
| Respuestas grabadas con bge mientras la demo usa C1 | Ya llevan la insignia «Respuesta grabada»; se documenta y no se regraban en este bloque |
| `OMP_NUM_THREADS=2` frena equipos locales con más núcleos | Se sobrescribe en `.env` |

## 9. Cuestiones de la pre-revisión, resueltas
1. **503 sin cambio de reranker:** correcto. Se mantiene.
2. **16/16:** se mantiene para la adopción automática, con la zona de consulta de R2 escrita antes de ejecutar `test`.
3. **Atributo propio para la espera por CPU:** no se añade. Basta con documentar el nuevo significado de las latencias.
