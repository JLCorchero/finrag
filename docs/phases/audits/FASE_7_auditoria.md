# Auditoría de cierre — Fase 7 (`fase-7-latencia-openrouter`, `review_round 1`)

- **Auditor:** Gemini 4 Neon (`medium`, Staff AI Engineer, banca regulada)
- **Fecha:** 2026-12-21
- **Alcance:** `git diff main..HEAD` y los 16 commits de `git log main..HEAD` (`8b493a0`..`1791b0a`) en la rama `fase-7-latencia-openrouter`.
- **Verificación ejecutada:**
  - `make check` en verde completo: `ruff check` limpio, `ruff format --check` (230 ficheros), `pytest` (**918 passed**, 16 skipped, 13 deselected), `check:api` sin deriva, `tsc --noEmit` limpio, Vitest (**95 passed**, 13 ficheros) y `vite build` limpio (`responses-CYU_yztf.js` en chunk separado).
  - Recálculo independiente de R1, R2 y R3 desde los JSON de `eval/reports/` frente a `eval/dataset/golden_v1.jsonl`.
  - `scripts/deploy_space.sh --dry-run --allow-dirty` en verde (contexto de 2,7 MB con los 13 informes FINAL).

---

## Veredicto: **`APROBADO`**

La Fase 7 cumple con rigor la disciplina TDD, las reglas prerregistradas R1–R3 sin fuga de `test`, el acotamiento de concurrencia en inferencia local, el contrato y aislamiento del cliente `OpenRouterReranker`, la no filtración de secretos ni datos de usuario y el respeto estricto a las rutas protegidas y al contrato OpenAPI. No hay hallazgos bloqueantes ni de alto impacto: **0 `P0`**, **0 `P1`** y **4 `P2`** (2 `aplicable-directo` y 2 `escalar` por tocar `api/`). La rama es segura para fusionar y desplegar en T7.9 incluso mientras el Space siga sirviendo `bge` local.

---

## Verificación por bloque

### 1. TDD por ticket (T7.1 a T7.7) y cambios en tests existentes

| Ticket | Commits (rojo → verde) | Evidencia y valoración |
| :--- | :--- | :--- |
| **T7.0** | `8b493a0` (docs) | Crea `ADR-007`, plan de Fase 7, actualiza `SPEC.md` y enlaza `ADR-007` desde alternativas descartadas de `ADR-004:138` y `ADR-006:71`. Cumple ✅ |
| **T7.1** | `d974694` → `bf4b4e0` | Tests en rojo previos de CA1–CA3 (`test_config.py`, `test_embedder.py`); implementación en `retrieval/config.py`, `embedder.py`, `docker/app.Dockerfile`, `docker-compose.yml` y `.env.example`. Cumple ✅ |
| **T7.2** | `14a7e7b` → `16201f7` | Tests en rojo previos de CA1–CA7 (`test_serialized.py`, `test_factory.py`). Cambios en `test_query.py:127-167` y `test_rate_limit.py:182` expresamente autorizados por H4/T7.2 sin relajar aserciones. Cumple ✅ |
| **T7.3** | `2062573` + `ecf8c65` → `80ad1cd` | 65+ tests en rojo previos (`test_openrouter_reranker.py`, incluyendo bordes de `OverflowError` y `DecodingError`) antes de `openrouter_reranker.py`. Cumple ✅ |
| **T7.4** | `ad042d4` → `2d8ea00` | Tests en rojo previos de CA1–CA6 (`test_factory.py`, `test_default_reranker.py`, `test_served_config.py`, `test_calibrate.py`, `test_run.py`). Tests de defaults locales intactos. Cumple ✅ |
| **T7.5** | `e099830` → `bd1095e` | Tests en rojo previos de CA1–CA5 (`test_calibrate.py`, `test_run.py`) antes de `eval/calibrate.py` y `eval/run.py`. Cumple ✅ |
| **T7.6** | `6e858d2` (evaluación) | Congela `rerank-5-fast_openrouter` en `eval/config/tau.json` y guarda propuestas en `eval/reports/`. Cumple ✅ |
| **T7.7** | `8287047`, `edec9b7` → `1791b0a` | Tests en rojo en `edec9b7` para CA1–CA5. Cambios en tests del frontend (`App.demo.test.tsx:95,107`, `ChatPanel.test.tsx:77,82`, `queryState.test.ts:278`) coinciden línea por línea con los autorizados en T7.7 CA3. Cumple ✅ |

- **Revisión específica de `1791b0a` (`backend/tests/contracts/test_eval_summary.py:85-97`, `test_informes_reales_siguen_validando`):**
  - **Verificado:** el test original exigía `report.reranker_backend is None` para todo `test_*.json`. Al introducir T7.5 (`eval/run.py:1043`) y publicar los informes reales de T7.7 (`8287047`), esa aserción quedó desfasada respecto al nuevo comportamiento.
  - El cambio divide por `PHASE_7_FIRST_REPORT_DATE = date(2026, 12, 21)`: mantiene `assert report.reranker_backend is None` en los informes previos a la Fase 7 y **refuerza** el contrato exigiendo `assert report.reranker_backend is not None` en todo `hybrid_rerank` posterior. **No relaja ninguna aserción** (ver `P2-1` sobre el matiz procedimental).

### 2. Reglas prerregistradas R1, R2 y R3 (recalculadas desde JSON)

- **Congelación de τ y ausencia de fuga (verificado):**
  - `6e858d2` (`feat(T7.6): congelar τ`) se commitea el `2026-12-21T12:35:16Z` (`13:35:16 +0100`).
  - Los informes de `test` (`c15d46`, `966424`, `838555`) tienen `created_at` desde `2026-12-21T12:40:13Z` y registran `git_sha: "6e858d2"` y `tau: 0.15342724138288794`.
  - `eval/config/tau.json:6` conserva `default: "bge-reranker-v2-m3_onnx-int8"`.
- **R1 (`calibration`, 21 casos `in_tau_calibration`, `top_k=10`, `signal="max"`):**
  - `tau_proposal_rerank-5-pro_openrouter.json`: `calibration_f1 = 1.0` (≥ 8/9), `unstable = False`, `mean_recall_by_k["10"] = 0.90625`, `fold_f1s = [1.0, 1.0, 0.6667, 1.0, 1.0]`.
  - `tau_proposal_rerank-5-fast_openrouter.json`: `calibration_f1 = 1.0` (≥ 8/9), `unstable = False`, `mean_recall_by_k["10"] = 0.90625`, `fold_f1s = [1.0, 1.0, 1.0, 1.0, 1.0]`, `tau = 0.15342724138288794`, `tau_logit = -1.7079696930244808`.
  - Empate en `calibration_f1` y en `Recall@5` → desempate por coste (`0,02` vs `0,05 $/M`) → gana **`cohere/rerank-5-fast`**. Exacto ✅
- **R2 (`test`, 56 casos, recalculado desde `per_case` contra `eval/dataset/golden_v1.jsonl`):**

| Nivel | Métrica | Umbral R2 | Recalculado (JSON) | Plan / ADR / `ABLATION.md` | Veredicto |
| :--- | :--- | :---: | :---: | :---: | :--- |
| A (`c15d46`) | Recall@5 (n=40) | ≥ 0,900 | `0.937500` | `0,938` / `0.9375` | Cumple ✅ |
| A (`c15d46`) | Abstention F1 capa 1 | ≥ 0,740 | `0.857143` (TP=12/16, FP=0/40) | `0,857` / `0.8571` | Cumple ✅ |
| B (`838555`) | Citation Recall (n=40) | ≥ 0,800 | `0.837500` | `0,838` / `0.8375` | Cumple ✅ |
| B (`838555`) | Citation Precision (n=37) | ≥ 0,800 | `0.848649` | `0,849` / `0.8486` | Cumple ✅ |
| B (`838555`) | Abstention F1 e2e | ≥ 0,835 | `0.914286` (TP=16/16, FP=3/40) | `0,914` / `0.9143` | Cumple ✅ |
| B (`838555`) | Abstenciones obligatorias | 16 / 16 | `16/16` (`5/5` adv + `11/11` ooc), `0` `provider_error` | `16 de 16` | Cumple ✅ |
| B (`838555`) | Faithfulness | ≥ 0,860 | `0.911981` | `0,912` / `0.9120` | Cumple ✅ |

- **R3 (estabilidad, `c15d46` vs `966424`):** recalculado caso a caso sobre los 56 casos: **0** diferencias en top-5, **0** diferencias en decisión del gate, variación máxima de `max_rerank_score` = `1.300e-07` (coincide con `1,3e-7` en plan, ADR y `ABLATION.md`). Cumple ✅

### 3. Concurrencia (`serialized.py`, `api/factory.py`, `api/app.py`)
- **Lock acotado:** `api/factory.py:76-89` crea un único `threading.Lock()` compartido entre `SerializedEmbedder` y `SerializedReranker`; si `raw_reranker` es `OpenRouterReranker`, **no** se envuelve en el lock. `api/app.py` retira `app.state.query_lock`, dejando Qdrant, rerank remoto y LLM fuera del lock.
- **Liberación ante excepciones:** `retrieval/serialized.py:42-48,66-76` usa siempre `with self._lock:`, garantizando liberación ante cualquier excepción.
- **Precarga y orden de hilos:** `api/factory.py:75,90-91` llama a `configure_torch_determinism(retrieval_settings.torch_threads)` antes de instanciar/precargar; `_preload_local_models` captura excepciones registrando solo `type(exc).__name__` (`api/factory.py:45`).
- **Cierre de clientes:** `_close_deps()` (`api/factory.py:66-72`) usa `try/finally` para cerrar `OpenRouterReranker` y `QdrantClient` aunque uno falle, y también se invoca en el bloque `except Exception:` si falla la construcción de dependencias (`api/factory.py:122-125`).

### 4. Cliente `OpenRouterReranker` (`backend/src/finrag/retrieval/openrouter_reranker.py`)
- **Red y reintentos:** timeouts `connect=2.0`, `read=5.0`, `write=5.0`, `pool=2.0`, `follow_redirects=False`, `trust_env=False` (`L22-25,147-156`); `_MAX_ATTEMPTS = 2`, `_DEFAULT_RETRY_DELAY_S = 0.25`, `_MAX_RETRY_AFTER_S = 2.0` (`L26-28`); reintenta solo en `TimeoutException`, `RequestError` (incluido `DecodingError`) y `{429, 500, 502, 503, 524, 529}` (`L30,194-229`); `Retry-After > 2.0` aborta sin dormir (`L76-78,224-228`).
- **Validación y orden:** `_parse_scores` (`L81-125`) rechaza `NaN`/`Infinity` (`parse_constant`), objetos con `"error"` en HTTP 200, longitudes distintas de `expected_len`, índices `bool`/duplicados/fuera de rango y puntuaciones `bool`/fuera de `[0, 1]` (comprobado antes de `float()` para evitar `OverflowError`); reordena en `scores[idx]`.
- **Proveedor y ZDR:** payload fija `only: [self._provider]`, `allow_fallbacks: False`, `zdr: True`, `data_collection: "deny"` y omite `user`, `session_id` y `trace` (`L174-185`); valida `data["provider"]` con `casefold()` si viene presente (`L91-97`). `load()` no hace red (`L161-163`), `score_logits()` recorta a `[1e-12, 1-1e-12]` (`L128-131,248-252`).

### 5. Secretos, privacidad e higiene pública
- **Sin filtración (verificado):** `OpenRouterRerankError` solo incluye `kind`, `status_code` y `model_name`, sin encadenar excepciones (`openrouter_reranker.py:48-55,241-245`); el log `DEBUG` solo registra modelo, estado, intentos y duración (`L232-238`); el span `stage.rerank` desactiva `record_exception` y `set_status_on_exception` (`pipeline.py:173-182`); `/api/query` solo registra `type(exc).__name__` (`api/app.py:126`).
- **Aviso en la UI (verificado):** `frontend/src/components/ChatPanel.tsx:96,110-112` muestra `"Tu consulta se procesa en proveedores externos. No incluyas datos personales."` en todos los estados y lo enlaza al `<textarea>` mediante `aria-describedby="consulta-proveedores"`.
- **Higiene:** `AGENTS.md` sin cambios, `MEMORY.md` ausente de los 16 commits, y las coincidencias tipo `sk-or-` en el diff corresponden únicamente a claves centinela ficticias en `backend/tests/`.

### 6. Rutas protegidas
- `backend/src/finrag/api/app.py` y `backend/src/finrag/api/factory.py`: diffs estrictamente acotados a la tabla autorizada en `FASE_7_PLAN_TICKETS.md §5`.
- `backend/src/finrag/contracts/`, `docs/api/openapi.json`, `frontend/src/api/schema.d.ts`, `AGENTS.md`: **0 diff**.
- `SPEC.md`, `eval/config/tau.json`, `eval/config/ablation_manifest.yaml`: cambios esperados de Coord. (T7.0, T7.6, T7.7).

### 7. Preparación del despliegue (T7.9) y convivencia con `bge`
- `docker/app.Dockerfile:23-29,43-55` fija `OMP_NUM_THREADS=2`, `ONNX_THREADS=2`, `TORCH_THREADS=2`, `PRELOAD_MODELS=1`, conserva el horneado de `bge-m3` y `bge-reranker-v2-m3` (rollback inmediato sin reconstruir imagen) y copia los 13 informes FINAL (verificado por `test_ca5_run_id_del_manifiesto_tiene_copy_en_dockerfile` y `scripts/deploy_space.sh --dry-run`).
- **¿Algo rompe la demo al fusionar con `bge` todavía servido? No.**
  - Sin variables nuevas en el Space, `RetrievalSettings` sigue sirviendo `BAAI/bge-reranker-v2-m3` (`onnx-int8`) con `tau = 0.1212` de `tau.json`, con los 2 hilos, precarga y lock acotado del Paso 0 activos.
  - Al activar `RERANKER_BACKEND=openrouter` y `RERANKER_MODEL=cohere/rerank-5-fast`, `factory.py:93-97` ignora `RERANK_TAU` del entorno y carga `0.1534` desde `tau.json`; `OpenRouterReranker.load()` no hace llamadas en precarga y `HF_HUB_OFFLINE=1` no afecta a `httpx`.
  - **Matiz operativo conocido (T7.9):** entre el paso 1 (despliegue con `bge` para medir Paso 0) y el paso 2 (variables de `rerank-5-fast`), las «Cifras clave» de la UI (`frontend/src/lib/headline.ts:9-13`) mostrarán ya las métricas de A7/B6 (`Configuración servida`) mientras el backend aún sirve `bge`. Ya está contemplado en el plan para ejecutarse en la misma ventana.

---

## `P0` (Bloqueantes)

- **Ninguno.**

---

## `P1` (Alto impacto)

- **Ninguno.**

---

## `P2` (Mejoras menores / polish)

- **`P2-1` [`aplicable-directo`]** (`backend/tests/contracts/test_eval_summary.py:85-97`, commits `edec9b7` y `1791b0a`): dos detalles menores de higiene de proceso. Primero, la actualización de `test_informes_reales_siguen_validando` no figuraba en el plan y entró en `feat(T7.7)` (`1791b0a`) en lugar de un commit `test(...)` previo (dejando `8287047` y `edec9b7` con ese test en rojo en commits intermedios); además, podría añadirse `else: assert report.reranker_backend is None, path.name` para cubrir explícitamente futuros informes `dense`/`hybrid` de Fase 7+ (hoy ya protegido por `EvalReportSummary`). Segundo, `edec9b7` y `1791b0a` llevan el trailer `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`, a diferencia de los otros 14 commits de la rama. No bloquea el merge.
- **`P2-2` [`escalar`]** (`backend/src/finrag/api/factory.py:35-46`): en `_preload_local_models`, si `embedder.load()` falla, el bucle intenta igualmente `embedder.encode_query(_PRELOAD_WARMUP_QUERY)`, provocando una segunda carga fallida y un segundo aviso en el log. Saltar el calentamiento cuando falla `embedder.load()` evita el reintento redundante (se escala por estar en ruta protegida `api/`).
- **`P2-3` [`escalar`]** (`backend/src/finrag/api/app.py:100`): el docstring de `query()` sigue indicando `"Ejecuta una consulta normativa, serializada para proteger los modelos locales."`, obsoleto tras retirar `query_lock` de `app.py` (se escala por estar en ruta protegida `api/`).
- **`P2-4` [`aplicable-directo`]** (`eval/ablation.py:242` y tabla de nivel B): la columna `Reranker / Backend` de `eval/reports/ABLATION.md` renderiza únicamente `rep.reranker_model` (`cohere/rerank-5-fast`) y omite `rep.reranker_backend` (`openrouter`) aunque los informes de Fase 7 ya lo registran. Mostrar `model (backend)` cuando `reranker_backend` no es `None` haría la columna fiel a su título.
