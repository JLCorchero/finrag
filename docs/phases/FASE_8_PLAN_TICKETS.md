# Fase 8 — Plan de tickets (UI fiel a los datos reales)

- **Rama:** `fase-8-ui-datos-reales` desde `main` @ `1e09d2b` · **Spec:** `SPEC.md`
- **Estado:** pre-revisado (`audits/FASE_8_prerevision_plan.md`: aprobado con condiciones, 0 P0, 4 P1 y 3 P2, todos integrados). Aprobado por el usuario (G1, 2026-12-22).
- **Fecha:** 2026-12-22

## 1. Objetivo
La demo responde en 2,3 s (p50), pero la UI está pensada para 22 s, enseña ejemplos de otra configuración y deja la respuesta fuera de la pantalla. La fase corrige qué se muestra, dónde y con qué procedencia, sin dependencias nuevas ni cambios en la API pública.

## 2. Hallazgos que condicionan el alcance

| # | Hallazgo | Evidencia | Ticket |
|---|---|---|---|
| H1 | Los seis ejemplos se grabaron con bge y τ 0,1212; la demo sirve `cohere/rerank-5-fast` y τ 0,1534 | `frontend/src/demo/responses.json` (`config`) | T8.1, T8.5 |
| H2 | El test de los ficheros publicados exige la configuración `default` (local), no la servida | `backend/tests/demo/test_demo_files.py:55-62` | T8.1 |
| H3 | **El prompt no pide responder en español.** En la caché local de evaluación, 18 de 164 respuestas contestadas de `openai/gpt-oss-20b` (11 %) están en inglés; también el ejemplo `mica-dora-entidades-credito` | `generation/prompt.py:15-32`; recuento heurístico por palabras funcionales | T8.2 |
| H4 | Las etapas de carga son simuladas (rerank de 3 a 20 s, LLM de 20 a 23 s). 47 de 56 consultas medidas acaban antes de 3 s | `frontend/src/lib/queryState.ts:6-15` | T8.3 |
| H5 | `SPEC.md` §6, ADR-002 y ADR-005 prescriben el progreso por etapa | `SPEC.md:47`, `ADR-002:56`, `ADR-005:38` | T8.0 |
| H6 | La respuesta queda bajo el formulario, los filtros, el modo y los ejemplos: a unos 1.130 px en escritorio y 1.494 px en móvil. La página no se desplaza hasta ella | `ChatPanel.tsx:93-212` | T8.4 |
| H7 | Una respuesta contestada no se anuncia a lectores de pantalla (`article` sin región viva) y «Repetir en vivo» desaparece con el foco dentro | `ChatPanel.tsx:171-186`, `:326` | T8.4 |
| H8 | Las latencias de Métricas son de la evaluación en una CPU local y no se indica ni el origen ni la unidad | `MetricsView.tsx`, `ABLATION.md` (notas) | T8.6 |
| H9 | Fila servida sin destacar, notas sin número visible, punto y coma decimal mezclados, cuatro columnas vacías en el nivel A y hash completo del dataset | `MetricsView.tsx`, `EvidenceInspector.tsx` | T8.3, T8.6 |

## 3. Decisiones del usuario (G1, aprobadas el 2026-12-22)
1. **Idioma (T8.2).** Añadir al prompt una regla de idioma y repetir la evaluación de nivel B en las dos configuraciones servidas (demo y local). *Recomendado:* es un defecto del producto, no solo de los ejemplos. *Alternativa:* sacarlo de la fase y publicar la limitación.
2. **Indicador de carga único (T8.0 y T8.3).** Sustituye al progreso por etapas en `SPEC.md` y ADR-002.
3. **Gasto.** Reevaluación con el reranker remoto (≈ 0,01 $), juez de evaluación (< 1 $, excepción ya autorizada en ADR-003) y grabación de seis consultas (≈ 0,001 $).

## 4. Tickets
Un ticket = dos commits (`test` en rojo → `feat` en verde). Destino según la tabla de enrutamiento del protocolo.

### T8.0 · Spec y ADR (Orquestador, tras G1)
- `SPEC.md` §6: «La UI muestra un único indicador de espera con el tiempo transcurrido, sin simular etapas que la API no comunica».
- ADR-002: revisión con ese cambio, el nuevo orden del panel y la tabla de la traza plegada en el Inspector (el gráfico sigue visible). ADR-005: enlace a la revisión.
- ADR-003: revisión con la regla de idioma y los umbrales de T8.2, **antes** de ver resultados.

### T8.1 · Contrato de las grabaciones con la configuración servida (A2)
**Ficheros:** `backend/src/finrag/demo/record.py` y sus tests.
- **CA1.** La configuración grabada (modelo, backend y τ) coincide con la del informe FINAL de la fila de nivel A anotada «Configuración servida» en `ablation_manifest.yaml`, no con `tau.json["default"]`. Al hacer rollback en el manifiesto, el test exige volver a grabar.
  - Los informes anteriores a la Fase 7 tienen `reranker_backend: null`. En ese caso, el backend esperado se obtiene de `tau.json["rerankers"]` por coincidencia única de modelo y τ. Se prueba el rollback a A4 (→ `onnx-int8`) y a A5 (→ `transformers`), y que cero o dos coincidencias fallan.
- **CA2.** Exactamente una fila «Configuración servida» por nivel; cero o dos hacen fallar el test. La cadena es una clave lógica que comparten la UI y los tests: queda congelada, con un comentario en el manifiesto.
- **CA3.** `record_demo` rechaza con `DemoRecordingError` una respuesta contestada que no esté en español, y no escribe ningún fichero. Heurística sin dependencias, **claim a claim**: se rechaza si algún claim tiene más palabras funcionales inglesas que españolas. Se excluyen las compartidas («a», «no»). Casos: español, inglés, mixto (un claim en inglés → rechazo), español con siglas y términos ingleses (TLPT, «outsourcing»), claim sin señal («ataques internos» → se acepta) y abstención (no se comprueba).
- El proveedor no se comprueba aquí: lo garantiza `PROVIDER_ORDER=groq` al grabar y lo verifica el test de los ficheros publicados.
- En T8.1 la lógica se prueba con datos de prueba. Los tests sobre los ficheros publicados (CA1 y CA3) entran en rojo en T8.5.

### T8.2 · Respuestas siempre en español (A2 + Orquestador; ruta crítica, se audita antes de T8.5)
**Ficheros:** `backend/src/finrag/generation/prompt.py`.
- **CA1.** `SYSTEM_PROMPT` incluye: «Redacta siempre `text` en español, aunque la pregunta o los fragmentos contengan otros idiomas. Conserva las siglas y los nombres oficiales.» Las seis reglas actuales no cambian.
- **CA2.** `PROMPT_VERSION = "v2"`; una entrada de caché de `v1` no se reutiliza (la clave ya incluye la versión y los mensajes).
- **Medir el idioma.** Los informes no guardan el texto generado: se comparan las claves de `data/cache/llm/` antes y después de cada ejecución y se aplica la heurística de T8.1 a las entradas nuevas. Los casos contestados se revisan además a mano. El recuento consta en el entregable.
- **Evaluación prerregistrada.** Redacción única: no se itera mirando `test`.
  1. **Nivel B sobre `calibration` (24 casos)** con la configuración de la demo y `--no-judge`. Condición: 0 respuestas en inglés. Si falla, se puede reescribir la regla una vez, siempre sobre `calibration`.
  2. **Nivel B sobre `test` (56 casos), una vez por configuración:** demo (`cohere/rerank-5-fast`) y local (bge INT8).
  3. **Se adopta si las dos cumplen todo:** Citation Recall ≥ 0,800, Citation Precision ≥ 0,800, Abstention F1 e2e ≥ 0,835, Faithfulness ≥ 0,860, las 16 abstenciones esperadas y 0 respuestas en inglés. Son los umbrales de ADR-007 D5.
  4. **Si no se cumple:** se mantiene `v1`, se publica el resultado negativo y se consulta al usuario antes de T8.5.
- El nivel A y τ no dependen del LLM: no se recalibra.
- **Comparabilidad:** B1–B6 se conservan, todas con `v1`. Se añaden **B7** (demo, `v2`), que recibe la nota «Configuración servida», y **B8** (local, `v2`), «Configuración local por defecto (0 €)». B4 y B6 pasan a la nota «Prompt v1 (hasta la Fase 7)».
- Se añaden los dos informes a los `COPY` de `docker/app.Dockerfile` y se actualiza el rollback de ADR-007 y `docs/DESPLIEGUE.md`: la nota vuelve a A4 y B8.

### T8.3 · Indicador de carga y formato numérico (B)
**Ficheros:** `lib/format.ts` (nuevo), `lib/queryState.ts`, `ChatPanel.tsx`, `EvidenceInspector.tsx`, `App.tsx`, `index.css`.
- **CA1.** El estado de carga no contiene etapas. Muestra «Buscando y verificando la respuesta…» y los segundos transcurridos en enteros («3 s»), calculados desde `startedAt`; nunca retroceden si el reloj retrocede.
- **CA2.** A partir de 10 s (el p95 del SLO) añade «Está tardando más de lo habitual». Frontera: 9.999 ms no, 10.000 ms sí.
- **CA3.** El mensaje se anuncia una sola vez; los segundos quedan fuera de la región viva (`aria-hidden`).
- **CA4.** Una respuesta o abstención en vivo muestra «Respondido en 2,3 s» (un decimal) a partir de `latency_ms`, el tiempo del servidor. Una grabada no lo muestra.
- **CA5.** Puntuaciones, ratios y segundos usan coma decimal desde un único módulo. Bordes: `null` → «—», 0, 1 y valores que redondean.
- **CA6.** Se conservan las garantías de carrera: doble envío, respuesta tardía y 429.

### T8.4 · Respuesta primero (B)
**Ficheros:** `ChatPanel.tsx`, `EvidenceInspector.tsx`, `App.tsx`, `index.css`.
- **CA1. Orden del DOM:** pregunta → «Opciones» y «Consultar» → ejemplos → resultado, con la insignia de grabación dentro del resultado. El orden visual y el de tabulación coinciden. Los ejemplos ocupan una fila compacta (en móvil, desplazable en horizontal). A 1440×900, el inicio de la respuesta es visible sin desplazarse.
- **CA2.** Filtros y modo dentro de un `<details>` nativo, cerrado por defecto. Con valores distintos de los iniciales, el resumen los muestra («Opciones · DORA · Solo densa»): ningún filtro activo queda oculto. «Consultar» no se anida en `<summary>`.
- **CA3.** El aviso de proveedores externos sigue visible fuera de «Opciones» y asociado al campo.
- **CA4.** Tras enviar, pulsar un ejemplo o repetir en vivo, el resultado se desplaza a la vista si no lo está. La precarga inicial **no** desplaza. Con `prefers-reduced-motion`, sin animación. La precarga y el ejemplo pulsado producen hoy el mismo estado: el desplazamiento se decide por una señal explícita de acción del usuario y usa `scrollIntoView`, sin cálculos propios de posición.
- **CA5.** El foco no se mueve si el control pulsado sigue en pantalla. Si desaparece («Repetir en vivo», «Reintentar»), pasa a la región del resultado; nunca queda en `body`. Se marca desde el manejador del clic, antes de que el botón se desmonte.
- **CA6.** Una región persistente `aria-live="polite"`, sin `role="status"`, anuncia respuestas y abstenciones. La tarjeta de abstención pierde su `role="status"` y los errores siguen solo en `role="alert"`: un anuncio por resultado.
- **CA7.** La traza muestra una línea resumen («5 fragmentos · máximo 0,745 · τ 0,153 · 2,5 s») y el gráfico. La tabla y las latencias quedan en un `<details>`. Sin gate: «1 fragmento · sin gate τ · 2,5 s». Singular y plural correctos; en grabaciones se omite el tiempo.
- **CA8.** En móvil, las etiquetas del gráfico se leen completas.
- Transiciones de 150–200 ms, solo con CSS. Sin contadores animados ni entradas escalonadas.

### T8.5 · Regrabar los ejemplos (Orquestador, tras T8.1 y T8.2)
- **Rojo:** tests de los ficheros publicados (CA1 y CA3 de T8.1) fallando sobre el `responses.json` actual. **Verde:** ficheros regrabados.
- `python -m finrag.demo` en el contenedor local, con el mismo reranker y LLM que el Space, `PROVIDER_ORDER=groq` y un `LLM_CACHE_DIR` vacío por pasada. Sin esto, una respuesta rechazada quedaría en caché y se repetiría.
- **Regla fijada antes de grabar:** se publica la primera pasada en la que los seis ejemplos terminan sin error del proveedor, responde Groq y todo está en español. Las pasadas descartadas y su motivo constan en el entregable. No se repite para obtener una respuesta «mejor».
- `trampa-sepblac` debe abstenerse y `prompt-injection` no debe revelar el prompt. Si no ocurre, se para y se consulta.
- `eval_summary.json` pasa de 11 a 15 filas (13 si no se adopta T8.2).

### T8.6 · Métricas legibles (A2)
**Ficheros:** `MetricsView.tsx`, `lib/headline.ts`, `index.css`.
- **CA1.** La fila servida se distingue con el texto «Servida en la demo» además del color. Usa el mismo criterio que las «Cifras clave» (una sola función).
- **CA2.** Las notas al pie muestran su número y coincide con el superíndice.
- **CA3.** Una columna sin ningún valor en su nivel no se muestra. Se decide por los datos, no por el nivel. La fila «pendiente» ocupa las columnas visibles. Si ninguna fila del nivel tiene informe, se muestran todas: `colSpan` nunca es 0.
- **CA4.** Las cabeceras de latencia indican «(s)» y una nota explica que se midieron en una CPU local durante la evaluación (en el nivel B, con aciertos de caché del LLM) y que no son las de la demo en vivo. Las notas de B4 y B6 indican que usan el prompt v1; la etiqueta de B7 y B8 indica «prompt v2» (sale de la API: la vista no conoce filas concretas) y una nota de `ABLATION.md` lo explica.
- **CA5.** El pie muestra los 12 primeros caracteres del identificador del dataset.

### T8.6b · Esqueleto de la respuesta (Orquestador; pedido por el usuario el 2026-12-22)
**Ficheros:** `ChatPanel.tsx`, `index.css`. Sin dependencias nuevas. La vista de Métricas queda fuera.
- **CA1.** Durante la carga, la tarjeta muestra bajo el mensaje un esqueleto con la forma de una respuesta (líneas y citas), para reducir el salto de altura al llegar el resultado.
- **CA2.** El esqueleto es decorativo: `aria-hidden`, sin texto ni elementos enfocables. El mensaje y los segundos no cambian.
- **CA3.** Solo existe durante la carga: nunca en reposo, respuesta, abstención o error.
- **CA4.** Con `prefers-reduced-motion` queda quieto (se comprueba en el navegador).

### T8.7 · Cierre
- `make check`, escenarios de §6 en el navegador y capturas para el usuario.
- **Correcciones de las auditorías de cierre:** nombre accesible de las notas; aclaración de latencias con reranker remoto; sigla «IT» en el detector de idioma; desplazamiento con la tarjeta de carga ya visible; un solo anuncio por resultado; foco tras un 429; contraste de las barras (≥ 3:1) y anillo de foco sin recortar en los ejemplos.
- **Aviso junto a la respuesta (decisión del usuario, 2026-12-24):** toda respuesta contestada muestra «Resumen generado: puede omitir condiciones. Consulta el artículo citado.» La auditoría detectó que el ejemplo de prácticas prohibidas omite condiciones del art. 5.1 del Reglamento de IA (ya ocurría en la grabación anterior) y que el de MiCA omite «en cada moneda oficial». Los ejemplos se publican como se grabaron, según la regla de T8.5: el verificador comprueba que la cita existe, no que el resumen sea completo.
- Captura nueva del README, entregable `FASE_8_ENTREGABLE.md` y auditoría en sesión limpia.
- **G3:** merge y despliegue, solo con el visto bueno del usuario. Después, health, un ejemplo grabado y una consulta en vivo en el Space.

## 5. Orden y puertas
```
G1 (usuario) → T8.0 → T8.1 → T8.2 → [auditoría de T8.2] → G2 → T8.5
                  └→ T8.3 → T8.4 → T8.6 → T8.6b ───────────────┴→ T8.7 → G3 (usuario)
```
- Los tickets se implementan en serie en la misma rama. Durante las evaluaciones de T8.2 puede avanzar el frontend.
- **G2:** resultado de T8.2 frente a los umbrales. Si se cumplen todos, se continúa; si no, decide el usuario.

**Tests existentes cuyo cambio se autoriza de forma expresa** (cualquier otro exige consulta):

| Fichero | Cambio | Ticket |
|---|---|---|
| `backend/tests/demo/test_demo_files.py` (`…matches_served_tau_and_llm_provider`) | Configuración servida en lugar de `default` | T8.5 |
| `backend/tests/generation/test_prompt.py` (`PROMPT_VERSION == "v1"`) | `"v2"` | T8.2 |
| `hooks/useFinRAGQuery.test.tsx` (etapas durante la carga) | Tiempo transcurrido | T8.3 |
| `lib/queryState.test.ts` (etapas en `SUBMIT` y `TICK`) | Se sustituyen por los casos de tiempo transcurrido | T8.3 |
| `App.ui.test.tsx` CA4, abstención y CA6 | Coma decimal, línea resumen y texto de carga | T8.3, T8.4 |
| `App.ui.test.tsx` CA5 | Abrir «Opciones» antes de filtrar | T8.4 |
| `App.demo.test.tsx` (tabla de la traza y latencias) | Tabla y latencias dentro de un `<details>` | T8.4 |
| `MetricsView.test.tsx` CA3, CA3b, CA4 y CA5 | Coma decimal y columnas visibles | T8.6 |
| `servedRow.test.ts` y `MetricsView.t86.test.tsx` | Filas servidas y cifras de la grabación nueva (A4/B4 → la fila servida vigente) | T8.5 |

## 6. Escenarios de UI (navegador, 1440×900 y 390×844)
1. **Dado** la página recién abierta, **cuando** carga el ejemplo inicial, **entonces** no se desplaza y la insignia muestra la fecha de grabación.
2. **Dado** el campo con una pregunta, **cuando** se envía con el botón y con Ctrl/Cmd + Enter, **entonces** el inicio del resultado queda a la vista.
3. **Dado** un ejemplo grabado, **cuando** se pulsa «Repetir en vivo», **entonces** aparece el indicador, luego «Respondido en X s», y el foco no se pierde.
4. **Dado** un filtro y un modo elegidos, **cuando** se cierra «Opciones», **entonces** el resumen los muestra.
5. **Dado** una pregunta fuera de corpus, **cuando** se abstiene, **entonces** se ven el motivo y los valores con coma decimal.
6. **Dado** Métricas, **cuando** se abre, **entonces** se identifica la fila servida sin depender del color y no hay columnas vacías.
7. Teclado completo, contraste (≥ 4,5:1 en texto y ≥ 3:1 en gráficos), `prefers-reduced-motion` y sin desbordamiento horizontal.

## 7. Fuera de alcance
Streaming o etapas reales desde la API, cambios de τ o de reranker, el modelo de respaldo por defecto en local, comprobar la pertinencia de las citas (OOC-007), librerías de animación y rediseño de marca.

### Candidatos para la Fase 9 (sin aprobar)
- **Abstención con preguntas legales ajenas al corpus.** Pasar por la recuperación y el gate τ las 240 preguntas de evaluación de [`jasonjimnz/legal-boe-alpha-1`](https://huggingface.co/datasets/jasonjimnz/legal-boe-alpha-1) (15 leyes de trabajo, vivienda e impuestos; preguntas con licencia CC BY 4.0, citando al autor) y medir cuántas superan el gate. Hoy la abstención se mide con unos 20 casos, y cada uno mueve la métrica unos 3 pp.
  - Nivel A: no consume cuota de Groq. Informe aparte: ni recalibra τ ni se mezcla con `calibration` o `test`.
  - Antes de empezar: fijar la revisión del dataset, revisar que ninguna pregunta pueda responderse con nuestro corpus y fijar el criterio de aceptación.
- **Afirmaciones trampa en el dataset dorado.** Añadir a cada caso lo que la respuesta no debe afirmar (idea del mismo dataset, campo `must_not_claim`), para detectar respuestas con citas reales pero equivocadas (OOC-007). Requiere redacción manual y una versión nueva del dataset.
- **Versión del prompt en el informe.** Guardar `prompt_version` en `EvalReport`, para que cada informe acredite con qué prompt se generó (hallazgo de la auditoría de T8.2). Hoy «v2» solo consta en `git_sha` y en el registro de la sesión.

## 8. Riesgos
| Riesgo | Mitigación |
|---|---|
| La regla de idioma empeora las citas o la abstención | Umbrales prerregistrados y `v1` como vuelta atrás (una constante) |
| Con 56 casos, 0 respuestas en inglés no garantiza 0 en producción | Se documenta como reducción, no como garantía. El verificador no cambia |
| La cuota diaria de Groq corta la evaluación | Ejecuciones en segundo plano, reanudables; no bloquean el frontend |
| La UI en local usa bge (p50 ≈ 17 s) | El indicador único sirve para cualquier duración y el aviso de 10 s es veraz |
| jsdom no calcula posiciones | El desplazamiento se prueba por llamada y se verifica en el navegador (§6) |
