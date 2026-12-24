# Pre-revisión del plan — Fase 8 (UI fiel a los datos reales)

- **Objeto:** `docs/phases/FASE_8_PLAN_TICKETS.md` (rama `fase-8-ui-datos-reales`)
- **Fecha:** 2026-12-22
- **Veredicto:** **APROBADO CON CONDICIONES** (0 `P0`, 4 `P1`, 3 `P2`)

El plan parte de problemas reales verificados en el código, mantiene intactos los invariantes de coste local a 0 €, contrato público OpenAPI y ausencia de fuga de `test`, y propone un alcance proporcionado. Antes de abrir G1 y pasar a implementación deben cerrarse los cuatro `P1` siguientes: un fallo de diseño en el rollback de T8.1, dos tests existentes que romperán sin figurar en §5 (más un conflicto de `role="status"` en T8.4 CA6), un vacío operativo en la verificación de caché/idioma de T8.2 y T8.5, y un borde de tabla HTML rota (`colSpan={0}`) en T8.6 CA3.

---

## 1. Verificación de comprobaciones 1–7

| Comprobación | Resultado y evidencia |
|---|---|
| **1. Hallazgos H1–H9** | **H1–H8 confirmados; H9 parcialmente impreciso.** H1: `frontend/src/demo/responses.json:4-8` (bge, τ `0.121243…`) vs `eval/config/ablation_manifest.yaml:10,16` y `eval/config/tau.json:37-40` (`cohere/rerank-5-fast`, τ `0.153427…`). H2: `backend/tests/demo/test_demo_files.py:55-65`. H3: `backend/src/finrag/generation/prompt.py:15-30` (sin regla de idioma), `frontend/src/demo/responses.json:1852-1859` (`mica-dora-entidades-credito` en inglés) y `data/cache/llm/*.json` (18/164 contestadas de `openai/gpt-oss-20b`, 11,0 %). H4: `frontend/src/lib/queryState.ts:6-15,60-65` y `eval/reports/latency_space_rerank-5-fast_20261222.json` (`47/56` con `latency_ms < 3000`; `41/56` en `wall_ms`). H5: `SPEC.md:47`, `docs/adr/ADR-002-ui-split-screen-y-api.md:56`, `docs/adr/ADR-005-api-observabilidad-y-frontend-fase-5.md:38`. H6: `frontend/src/components/ChatPanel.tsx:93-212` (sin `scrollIntoView`). H7: `ChatPanel.tsx:171-186,308,326`. H8: `frontend/src/components/MetricsView.tsx:23-24,214-220` vs `eval/reports/ABLATION.md:30`. H9: confirmado salvo el conteo de columnas vacías en Nivel A (**4, no 5**, ver P2-1). |
| **2. T8.2 (prompt, caché, umbrales, fuga)** | `LLMCache.make_key` incluye `prompt_version` y `messages` (`backend/src/finrag/generation/cache.py:43-55`), propagado desde `PROMPT_VERSION` en `providers.py:27,469,503,614` y `eval/run.py:65,218-266`: no hay reutilización de caché `v1`. Nivel A y τ no dependen del LLM. Umbrales exactos a `ADR-007:45-47` y `golden_v1.jsonl` (16 abstenciones esperadas en `test`: 11 `out_of_corpus` + 5 `adversarial`); hoy B4 y B6 los cumplen (`16/16`). Sin fuga de `test` (iteración acotada a `calibration`, única pasada en `test`). Falta definir cómo aislar/verificar las respuestas en español sin mezclarse con la caché `v1` (P1-3) y el efecto de mezclar `v1`/`v2` en Nivel B (P2-1). |
| **3. T8.1 y T8.5 (idioma, rojo-verde, grabación)** | La heurística de palabras funcionales separa bien ES vs EN en los 18 casos observados en caché, pero faltan reglas de borde (P2-2) y T8.1 CA1 rompe en rollback a `A4` (P1-1). El reparto entre T8.1 y T8.5 es pragmático, pero T8.5 commitea tests y ficheros juntos sin commit previo en rojo (P2-3). La regla de grabación evita elegir resultados, pero `FallbackChain` cachea antes de validar idioma y admite fallback a `openrouter` (P1-3). |
| **4. T8.3 y T8.4 (carreras, WCAG 2.2, testabilidad)** | Las garantías de carrera de `useFinRAGQuery.ts:15-80` y `queryState.ts:68-123` se preservan si `elapsedMs` es monótono en el reducer. En accesibilidad hay conflicto entre la región viva persistente de T8.4 CA6, `abstention-card` (`role="status"`), `error-card` (`role="alert"`) y tests existentes (P1-2), más bordes de foco/scroll/resumen sin precisar (P2-2). |
| **5. T8.6 (ocultar columnas y fila servida)** | Ocultar columnas sin datos en Nivel A no induce a error (`Abstention F1` sigue visible), pero falla estructuralmente en niveles con todas las filas pendientes (P1-4). Etiquetar la fila como «Servida en la demo» evita confusión al ejecutar en local (0 €, bge), siempre que no se rompa el acoplamiento con `row.nota === "Configuración servida"` y se aclare el origen de latencias/caché (P2-1). |
| **6. Lista de tests autorizados (§5)** | **Incompleta.** Faltan `backend/tests/generation/test_prompt.py:13` (T8.2) y `frontend/src/hooks/useFinRAGQuery.test.tsx:85-99` (T8.3), además del impacto potencial en `App.demo.test.tsx:67`, `ChatPanel.test.tsx:42` y `App.ui.test.tsx:224-226` (P1-2). |
| **7. Orden, tamaño, enrutamiento y YAGNI** | Enrutamiento acorde a Core v2.3.8 (§6.2): T8.0 y T8.5 en Orquestador; T8.1, T8.2 (ruta crítica) y T8.6 en A2; T8.3 y T8.4 (≥ 4 ficheros de producción) en B. T8.4 es el ticket más denso (8 CA en dos paneles), pero coherente tras T8.3. Recortes/ajustes YAGNI: `demo/__main__.py` en T8.1 si no se usa para caché/fallback, `--no-judge` en `calibration` de T8.2 y no acumular `COPY` obsoletos en `docker/app.Dockerfile` (P1-3, P2-3). |

---

## 2. Hallazgos

### P0 (Bloqueantes)
Ninguno.

### P1 (Deben integrarse en el plan antes de abrir implementación)

#### P1-1 · T8.1 CA1 rompe el rollback a bge porque los informes pre-Fase 7 tienen `reranker_backend: null` (`aplicable-directo`)
- **Evidencia:** `docs/phases/FASE_8_PLAN_TICKETS.md:39` (T8.1 CA1); `eval/reports/test_hybrid_rerank_max_20261203T203742Z_2922ed.json` (fila `A4`: `"reranker_model": "BAAI/bge-reranker-v2-m3"`, `"reranker_backend": null`, `"tau": 0.12124303213975837`); `eval/config/ablation_manifest.yaml:7,26`; `docs/adr/ADR-007-reranker-remoto-demo.md:106`; `backend/src/finrag/demo/record.py:42-48` (`DemoConfig.reranker_backend: str`).
- **Problema:** T8.1 CA1 exige comparar `modelo`, `backend` y `τ` de `responses.json` contra el informe FINAL de la fila de Nivel A anotada «Configuración servida» y afirma que al hacer rollback en el manifiesto el test exigirá volver a grabar. Sin embargo, al hacer rollback a `A4`, ese informe inmutable tiene `reranker_backend: null`, mientras que una grabación nueva con bge escribe `"onnx-int8"`: el test fallaría incluso tras regrabar.
- **Cambio exacto en el plan:** En `docs/phases/FASE_8_PLAN_TICKETS.md:39` (T8.1 CA1), especificar que cuando el informe FINAL servido tiene `reranker_backend is None`, el `backend` esperado se resuelve en `eval/config/tau.json["rerankers"]` por coincidencia única de `(reranker_model, tau)` (que distingue `onnx-int8` de `transformers`, `eval/config/tau.json:17-34`), y añadir ese caso de rollback a los tests unitarios de T8.1.

#### P1-2 · Tabla §5 incompleta (rompen tests no autorizados) y conflicto de `role="status"` en T8.4 CA6 (`aplicable-directo`)
- **Evidencia:**
  - `backend/tests/generation/test_prompt.py:13`: `assert PROMPT_VERSION == "v1"` (rompe en T8.2 CA2).
  - `frontend/src/hooks/useFinRAGQuery.test.tsx:85-99` (líneas `93` y `95`): comprueba `stage: "retrieval"` y `stage: "rerank"` (rompe en T8.3 CA1).
  - `frontend/src/App.demo.test.tsx:67` (`queryByRole("status")` debe ser `null` en `idle`), `frontend/src/components/ChatPanel.test.tsx:42` (`getByRole("status")` en 429) y `frontend/src/App.ui.test.tsx:224-226` (`getByRole("status")` en carga y `findByRole("alert")` en error).
  - `frontend/src/components/ChatPanel.tsx:263` (`abstention-card` ya declara `role="status"`) y `ChatPanel.tsx:306` (`error-card` declara `role="alert"`).
  - Tabla de tests autorizados: `docs/phases/FASE_8_PLAN_TICKETS.md:106-115`; T8.4 CA6: `docs/phases/FASE_8_PLAN_TICKETS.md:74`.
- **Problema:** Dos suites existentes (`test_prompt.py` y `useFinRAGQuery.test.tsx`) romperán de forma segura y no están autorizadas en §5. Además, si la región viva persistente de T8.4 CA6 usa `role="status"` dentro de `ChatPanel` o vuelve a anunciar abstenciones/errores, romperá `App.demo.test.tsx:67`, `ChatPanel.test.tsx:42` y `App.ui.test.tsx:224`, y duplicará anuncios de abstención (porque `ChatPanel.tsx:263` ya tiene `role="status"`) o de error (`ChatPanel.tsx:306` tiene `role="alert"`).
- **Cambio exacto en el plan:**
  1. Añadir a la tabla de `docs/phases/FASE_8_PLAN_TICKETS.md:108-115`:
     - `backend/tests/generation/test_prompt.py` (`PROMPT_VERSION == "v1"` → `"v2"`) — T8.2.
     - `frontend/src/hooks/useFinRAGQuery.test.tsx` (`stage` en el test de carga → tiempo transcurrido) — T8.3.
  2. Precisar T8.4 CA6 (`FASE_8_PLAN_TICKETS.md:74`): la región viva persistente usa `<div aria-live="polite" aria-atomic="true" className="sr-only">` (sin `role="status"`), anuncia `answered` y `abstained` (retirando `role="status"` de `abstention-card` en `ChatPanel.tsx:263`), y deja los errores en `role="alert"` (`ChatPanel.tsx:306`) sin duplicarlos en la región educada.

#### P1-3 · T8.2 carece de método para verificar «0 respuestas en inglés» y T8.5 queda atrapado en caché/fallback al reintentar (`aplicable-directo`)
- **Evidencia:**
  - `backend/src/finrag/contracts/eval.py:100-118`: `EvalCaseResult` no almacena el texto generado; `eval/run.py:799,893` solo lo mantiene en memoria; `eval/config.py:29` fija `DEFAULT_LLM_CACHE_DIR = Path("data/cache/llm")` sin flag CLI en `eval/run.py:1130-1236`.
  - `backend/src/finrag/generation/cache.py:102-104`: cada archivo de caché solo persiste `{"text", "served_model"}` (sin `case_id` ni `prompt_version`), y `data/cache/llm/` ya contiene 242 entradas de `v1`.
  - `backend/src/finrag/generation/providers.py:576-577` y `backend/src/finrag/api/factory.py:99-100`: `FallbackChain.complete` escribe en `LLMCache` antes de que `record_demo` (`backend/src/finrag/demo/record.py:103-109`) valide el idioma. Si una pasada de T8.5 falla por inglés, la respuesta en inglés ya quedó cacheada y el siguiente intento devolverá `CACHE_HIT` en bucle.
  - `docs/phases/FASE_8_PLAN_TICKETS.md:80-81` vs `backend/tests/demo/test_demo_files.py:64-65`: lanzar `python -m finrag.demo` con `PROVIDER_ORDER=groq,openrouter` permite que un 429 de Groq caiga a `openrouter` y escriba `responses.json` con `llm_provider="openrouter"`, incumpliendo el test y la regla de T8.5.
- **Cambio exacto en el plan:**
  1. En T8.2 (`FASE_8_PLAN_TICKETS.md:49-52`), especificar que la corrida de `calibration` se ejecuta con `--no-judge` (ahorra coste del juez RAGAS donde solo se valida idioma) y definir el procedimiento reproducible para contar respuestas en inglés sobre las entradas nuevas de `data/cache/llm/` (p. ej. snapshot previo de claves o directorio de caché dedicado + función heurística de T8.1 y revisión manual de los casos contestados).
  2. En T8.1/T8.5 (`FASE_8_PLAN_TICKETS.md:41,80-81`), especificar que `python -m finrag.demo` se ejecuta con `PROVIDER_ORDER=groq` (o que `record_demo` rechaza `llm_provider != "groq"` cuando `llm_model is not None`) y con un directorio de caché temporal/vacío por intento (p. ej. `LLM_CACHE_DIR=$(mktemp -d)`), evitando quedar bloqueado por un `CACHE_HIT` en inglés.

#### P1-4 · T8.6 CA3 genera tabla HTML inválida (`colSpan={0}`) cuando todas las filas de un nivel están pendientes (`aplicable-directo`)
- **Evidencia:** `docs/phases/FASE_8_PLAN_TICKETS.md:89` (T8.6 CA3); `frontend/src/fixtures/eval_summary.json:49-60` (Nivel B solo tiene una fila y es `status: "incompleta"`, `report: null`); `frontend/src/components/MetricsView.test.tsx:108-113` (CA4 comprueba `colspan` de la fila `pendiente` del Nivel B).
- **Problema:** Si las columnas visibles se filtran estrictamente por «tiene algún valor no nulo en su nivel», en un nivel donde todas las filas están incompletas `visibleColumns` queda vacío (`length === 0`). La tabla renderizaría 2 cabeceras (`Fila`, `Configuración`) y 3 celdas en el cuerpo (`<td colSpan={0}>pendiente</td>`), rompiendo la estructura tabular y la accesibilidad de tabla.
- **Cambio exacto en el plan:** Añadir en T8.6 CA3 (`FASE_8_PLAN_TICKETS.md:89`): «Si ninguna fila del nivel tiene informe (`visibleColumns.length === 0`), se muestran todas las columnas por defecto (o una columna «Métricas» con `colSpan={1}`), de modo que `colSpan` coincida siempre con las cabeceras visibles y sea ≥ 1.»

---

### P2 (Mejoras concretas y limpieza del plan)

#### P2-1 · Inexactitud en H9 (4 columnas vacías, no 5) y transparencia de caché/`prompt v2` en `MetricsView` (`aplicable-directo`)
- **Evidencia:** `docs/phases/FASE_8_PLAN_TICKETS.md:22,90`; `frontend/src/components/MetricsView.tsx:14-25,214-220`; informes reales `eval/reports/test_*` de `A1`–`A7`; `frontend/src/lib/headline.ts:10-13`.
- **Problema:** En Nivel A, `Abstention F1` sí tiene valores en las 7 filas (`0,000` en A1–A2; `0,741`–`0,857` en A3–A7): solo hay **4** columnas vacías (`Faithfulness`, `Answer Relevancy`, `Citation P`, `Citation R`), no 5. Además, T8.6 CA4 atribuye aciertos de caché del LLM a ambas tablas cuando solo aplican al Nivel B, y `MetricsView.tsx` no renderiza las notas globales de `ABLATION.md`, por lo que al pasar solo B4 y B6 a `prompt v2` (T8.2) el usuario de la UI no sabría que B1/B2/B3/B5 se evaluaron con `v1`.
- **Cambio exacto en el plan:** Corregir «cinco» → «cuatro» en H9 (`FASE_8_PLAN_TICKETS.md:22`); en T8.6 CA4 (`FASE_8_PLAN_TICKETS.md:90`) acotar «(en el nivel B, con aciertos de caché del LLM)»; y, si se adopta T8.2, añadir una línea en el pie del Nivel B de `MetricsView` indicando qué filas usan `prompt v2` (manteniendo intacta `row.nota = "Configuración servida"` en B6 para no romper `selectHeadlineMetrics`).

#### P2-2 · Ambigüedades verificables en T8.1 CA3, T8.3 CA1/CA4 y T8.4 CA1/CA2/CA4/CA5/CA7 (`aplicable-directo`)
- **Evidencia:** `docs/phases/FASE_8_PLAN_TICKETS.md:41,60,63,69-75`; `frontend/src/demo/responses.json` (`prompt-injection` contiene el claim real `"ataques internos"`, sin stopwords); `frontend/src/components/ChatPanel.tsx:171-186`; `frontend/src/lib/queryState.ts:116-123`; `frontend/src/App.ui.test.tsx:161-177`; `frontend/src/fixtures/answered.json` (`final.length === 1`).
- **Problema:** Cinco criterios dejan margen de interpretación que puede provocar retrabajo entre tests en rojo e implementación:
  1. **T8.1 CA3:** no indica el resultado esperado para un claim muy corto sin palabras funcionales (p. ej. `"ataques internos"` debe aceptarse por falta de señal, no rechazarse), ni excluye stopwords compartidas (`a`, `no`), ni aclara si una respuesta mixta (varios claims en español y uno entero en inglés) debe rechazarse.
  2. **T8.3 CA1 y CA4:** no fija el formato de segundos (entero «3 s» en carga vs 1 decimal «2,3 s» en «Respondido en X s» como `EvidenceInspector.tsx:228`).
  3. **T8.4 CA1 y CA2:** CA1 no sitúa el banner de respuesta grabada (`ChatPanel.tsx:171-186`, hoy por encima de los ejemplos; debería acompañar a `resultado` para quedar visible tras el scroll); CA2 debe evitar anidar `<Button type="submit">` dentro de `<summary>` (WCAG 4.1.2).
  4. **T8.4 CA4 y CA5:** `PRELOAD` y `SHOW_RECORDED` generan hoy el mismo `QueryState` (`queryState.ts:116-123`), así que el scroll de CA4 requiere una señal explícita de acción del usuario y usar `scrollIntoView({ block: "nearest", behavior })` (en jsdom `getBoundingClientRect()` devuelve ceros y un filtro manual de viewport inhibiría la llamada). En CA5, al desmontarse «Repetir en vivo»/«Reintentar» al entrar en `loading`, `document.activeElement` pasa a `body` antes de `useEffect`: el foco (`tabIndex={-1}` en el contenedor estable del resultado) debe marcarse desde el manejador del clic.
  5. **T8.4 CA7:** en modo `dense`/`hybrid` (`App.ui.test.tsx:161-177`), `max_rerank_score` también es `null`; falta fijar la cadena sin gate (p. ej. «1 fragmento · sin gate τ · 2,5 s») y la concordancia singular/plural (`1 fragmento`, presente en `fixtures/answered.json`).
- **Cambio exacto en el plan:** Añadir estas precisiones de una línea en T8.1 CA3, T8.3 CA1/CA4 y T8.4 CA1/CA2/CA4/CA5/CA7 antes de Entrega 1.

#### P2-3 · Higiene de alcance (YAGNI) y ciclo rojo-verde en T8.0, T8.1, T8.2 y T8.5 (`aplicable-directo`)
- **Evidencia:** `docs/phases/FASE_8_PLAN_TICKETS.md:34,38,56,83`; `backend/src/finrag/demo/__main__.py:1-84`; `docker/app.Dockerfile:43-55`; `scripts/deploy_space.sh:50-56`; `docs/adr/ADR-002-ui-split-screen-y-api.md:27-30`; protocolo Core v2.3.8 §6.4.
- **Problema:**
  - T8.1 lista `backend/src/finrag/demo/__main__.py` aunque ninguno de sus CA lo necesita (salvo que se añada soporte de caché/proveedor para P1-3).
  - T8.2 indica «añadir» los nuevos informes a `docker/app.Dockerfile`; como `scripts/deploy_space.sh:50-56` empaqueta todos los `COPY eval/reports/*.json`, no sustituir los antiguos B4 y B6 dejaría informes huérfanos en la imagen del Space.
  - T8.5 commitea los tests CA1 y CA4 junto con los ficheros regrabados en un solo paso, sin demostrar en un commit `test(T8.5)` previo que ambos tests fallan en rojo sobre el `responses.json` actual.
  - T8.0 revisa `ADR-002` por el indicador de carga y el orden del chat, pero omite el plegado de la tabla de la traza en `<details>` (T8.4 CA7), cuya visibilidad se describe en `ADR-002:27-30`.
- **Cambio exacto en el plan:** Retirar `demo/__main__.py` de T8.1 salvo que implemente la salvaguarda de P1-3; cambiar en T8.2 «se añaden» por «sustituyen a los anteriores B4 y B6 en los `COPY` de `docker/app.Dockerfile`»; dividir T8.5 en dos commits (`test` en rojo sobre el fichero actual → `feat` con los ficheros grabados); y mencionar el `<details>` de la traza en T8.0 (`ADR-002`).

---

## 3. Preguntas de desafío

1. **Comparabilidad en Nivel B tras T8.2:** Al reevaluar con `prompt v2` solo B4 (local) y B6 (demo) y dejar B1, B2, B3 y B5 con `v1`, las filas de la tabla de Nivel B dejan de ser estrictamente comparables entre sí si `v2` altera Citation Recall o Faithfulness. ¿Es aceptable documentar esa asimetría como limitación conocida (para ahorrar cuota y coste de juez), o conviene incluir también B5 (`bge fp32`) para preservar la comparativa `int8` vs `fp32` bajo el mismo prompt?
2. **Orden de T8.4 («Respuesta primero») en pantallas pequeñas:** H6 identifica que el usuario debe desplazarse más de 1.100 px para ver la respuesta, pero T8.4 CA1 sigue manteniendo las seis preguntas de ejemplo encima del resultado y depende del desplazamiento automático (CA4). ¿Se ha valorado colocar el resultado inmediatamente debajo del formulario y desplazar los ejemplos debajo del resultado (o en una barra colapsable) para que la respuesta sea visible en el primer pantallazo sin scroll?
3. **Acoplamiento frágil a `row.nota === "Configuración servida"`:** T8.1 CA1, T8.6 CA1 y `frontend/src/lib/headline.ts:10-13` convierten una nota descriptiva en clave lógica por igualdad exacta de cadena. Cualquier edición futura de esa nota (p. ej. añadir «prompt v2») rompería silenciosamente «Cifras clave» y el resaltado. ¿Se asume mantener esa cadena congelada (protegida por T8.1 CA2 y un comentario explícito en `ablation_manifest.yaml`) para no tocar el contrato OpenAPI de `AblationRow`?
