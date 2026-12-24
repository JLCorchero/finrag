# ADR-007 — Reranker remoto opcional para la demo, con retención cero y local a 0 €

- **Estado:** Aceptado (2026-12-20, decisión del usuario). Revisado el 2026-12-21: se adopta `cohere/rerank-5-fast` para la demo tras cumplir D5. El SLO de D7 se cumple en el Space (2026-12-22).
- **Decisores:** Usuario
- **Implementación:** Fase 7 (`docs/phases/FASE_7_PLAN_TICKETS.md`)
- **Revisa:** ADR-004 («APIs de rerank externas») y ADR-006 («Reranker por API de pago»), solo para la demo pública

## Contexto
- La demo tarda **21,9 s de p50 y 24,9 s de p95** en un Space `cpu-basic` de 2 vCPU. La capa 1 (embedding, Qdrant y rerank) supone 20,8 s de p50; el LLM, 1,2 s (`eval/reports/latency_space_bge-int8_k10_20261207.json`).
- El reranker local, `BAAI/bge-reranker-v2-m3` en ONNX INT8, domina ese tiempo (19–22 s en 2 vCPU, ADR-004). Aporta calidad: Recall@5 0,925, Citation Recall 0,825 y Abstention F1 extremo a extremo 0,865. La alternativa local rápida (MiniLM) pierde 16 pp de Citation Recall.
- Hay ineficiencias ajenas al modelo: los pesos se cargan en la primera consulta, los hilos no están fijados y un lock serializa la petición completa, incluidas las esperas de red.
- ADR-004 y ADR-006 descartaron los rerankers por API porque envían datos a un tercero, añaden dependencia externa y cambian la configuración evaluada. Esas objeciones siguen siendo válidas para un cliente. En la demo pesan menos: **el corpus es público** y la consulta y cinco fragmentos ya se envían a un proveedor LLM externo.
- `POST https://openrouter.ai/api/v1/rerank` ofrece modelos multilingües con endpoints de retención cero (verificado el 2026-12-20).

## Decisión

### D1 · Excepción acotada a la demo pública
- La demo puede usar un reranker remoto. **El valor por defecto del código, los tests, el CI y la ejecución local siguen con bge ONNX INT8 a 0 €.**
- La excepción cubre un corpus público y consultas de demostración. No autoriza a enviar datos de clientes.

### D2 · Misma interfaz, otra implementación
- `OpenRouterReranker` implementa `Reranker(Protocol)` y se activa con `RERANKER_BACKEND=openrouter` y `RERANKER_MODEL`.
- Modelos candidatos: `cohere/rerank-5-pro` y `cohere/rerank-5-fast`. Elegido según D5: `cohere/rerank-5-fast` (ver «Revisión 2026-12-21»).
- `rerank_score` contiene la relevancia en `[0, 1]` que devuelve el proveedor, no una sigmoide calculada en local.

### D3 · Privacidad
- Cada petición fija proveedor y exige `zdr: true`, `data_collection: "deny"` y `allow_fallbacks: false`. `zdr: true` por sí solo puede admitir endpoints con retención por seguridad.
- Para excluirlos, la clave de la demo lleva un *guardrail* **ZDR only** con listas de modelos y proveedores permitidos. **Se aplica solo a esa clave**: los ajustes de la cuenta, compartida con otros proyectos, no cambian.
- El LLM de respaldo usa la misma clave y queda sujeto a la misma restricción. En el Space pasa a ser `openai/gpt-oss-20b` servido por Groq a través de OpenRouter: el mismo modelo que el principal, con endpoint ZDR. El anterior, `baidu/ernie-5.5-flash-preview:free`, no tenía ningún endpoint activo a 2026-12-20. Solo cambian variables del Space; los valores por defecto del código no.
- Se envían la consulta y 10 fragmentos del corpus. No se envían IP, identificadores de usuario ni de sesión.
- Ni la consulta ni los fragmentos aparecen en logs, trazas o errores. La UI avisa del tratamiento por terceros y pide no incluir datos personales.
- **Límites de esta garantía:** OpenRouter conserva metadatos, analiza el tráfico en busca de CSAM y puede retener lo marcado, y categoriza de forma anónima una muestra de prompts. No se garantiza el tratamiento dentro de la UE.

### D4 · Fallos y gasto
- Conexión 2 s, lectura 5 s y dos intentos como máximo, solo ante errores transitorios.
- Si el proveedor falla o se agota el crédito, la API responde 503. **No cambia en silencio a otro reranker:** cada uno tiene su τ y la respuesta dejaría de corresponder a la configuración evaluada.
- Clave exclusiva con límite de **2 $/mes**, que suma el rerank y el LLM de respaldo. Si se agota, fallan los dos. El tope total de la demo sigue en 15 €/mes (ADR-006).

### D5 · Calibración y adopción con reglas prerregistradas
- τ se calibra solo en `calibration` (21 casos no adversariales de 24), con top-k 10 y señal `max`, y se congela antes de ejecutar `test`.
- La medida es `calibration_f1`: el F1 sobre esos 21 casos con el τ que se congela. Se elige el candidato con el valor más alto; desempatan Recall@5 y coste. Debe ser **≥ 8/9**, el valor de bge INT8, sin redondeo y con el empate admitido. Se descarta si es inestable.
- Se adopta si en `test` (56 casos) cumple **todo**: Recall@5 ≥ 0,900, Abstention F1 de capa 1 ≥ 0,740, Citation Recall ≥ 0,800, Citation Precision ≥ 0,800, Abstention F1 extremo a extremo ≥ 0,835, Faithfulness ≥ 0,860 y las 16 abstenciones esperadas.
- Con 15 de 16, si el único fallo es adversarial y lo demás se cumple, decide el usuario. Cualquier fallo fuera de corpus implica rechazo.
- Si no se adopta, la demo mantiene bge y el resultado negativo se publica.

### D6 · Mejoras independientes del reranker
- Precarga de modelos en el arranque (`PRELOAD_MODELS`).
- `OMP_NUM_THREADS`, `ONNX_THREADS` y `TORCH_THREADS` a 2 en la imagen, modificables por entorno.
- El lock protege solo la inferencia local. Las latencias por etapa pasan a incluir la espera por CPU.

### D7 · SLO de la demo
Con reranker remoto: **p50 ≤ 5 s y p95 ≤ 10 s**, medido en el propio Space. Con bge local se mantiene el de ADR-004 (p50 ≤ 25 s, p95 ≤ 35 s).

## Revisión 2026-12-21 · Resultado de D5
- **Modelo:** `cohere/rerank-5-fast`, con τ = 0,1534 congelado en `eval/config/tau.json` antes de ejecutar `test` (`calibration_f1` 1,0).
- **`test` (56 casos), frente a bge INT8:** Recall@5 0,938 (0,925), Abstention F1 de capa 1 0,857 (0,769), Citation Recall 0,838 (0,825), Citation Precision 0,849 (0,847), Abstention F1 extremo a extremo 0,914 (0,865), Faithfulness 0,912 (0,907) y 16 de 16 abstenciones esperadas. Son las filas A7 y B6 de `eval/reports/ABLATION.md`.
- **Alcance de la mejora:** con 56 casos, las diferencias no demuestran que sea mejor que bge; sí que cumple los umbrales fijados de antemano.
- **Estabilidad:** dos pasadas dan el mismo top-5 y la misma decisión del gate en todos los casos. Las puntuaciones remotas no son idénticas bit a bit (diferencia máxima de 1,3e-7).

## Revisión 2026-12-22 · Latencia en el Space
| 56 casos de `test` en el Space | bge, 7 dic | bge + Paso 0, 21 dic | `rerank-5-fast`, 22 dic |
|---|---|---|---|
| Total p50 / p95 | 21,9 s / 24,9 s | 10,0 s / 12,1 s | **2,3 s / 3,6 s** |
| Capa 1 p50 / p95 | 20,8 s / 23,8 s | 8,9 s / 10,4 s | 1,1 s / 1,4 s |
| LLM p50 / p95 | 1,2 s / 2,8 s | 1,0 s / 2,4 s | 1,4 s / 2,6 s |
| `provider_error` | 1 | 12 | 0 |

- **SLO de D7 cumplido.** Informes: `eval/reports/latency_space_bge-int8_paso0_20261221.json` y `latency_space_rerank-5-fast_20261222.json`.
- **D6 por sí solo** baja el p50 a menos de la mitad. Sin los 12 `provider_error`, que no suman tiempo de LLM, el p50 de esa medición es de 10,4 s.
- **LLM de respaldo:** los 12 errores fueron 429 de Groq seguidos de un 404 del respaldo antiguo. Con `openai/gpt-oss-20b` vía OpenRouter, el respaldo atendió 18 de 44 llamadas y no hubo errores.
- **Riesgo residual:** OOC-007 (MREL, fuera de corpus) recibió una respuesta con citas reales que no contestaba a la pregunta. En la evaluación, el LLM la rechazó con los dos rerankers; ambos la dejan pasar el gate. Es variabilidad del generador, y el verificador no comprueba la pertinencia. No se ajusta τ, porque sería calibrar con `test`.

## Alternativas descartadas
- **Mantener bge en CPU:** cumple el SLO actual, pero unos 22 s es una espera excesiva para una demo interactiva. Sigue como opción local y de rollback.
- **MiniLM local:** −16 pp de Citation Recall y −10 pp de Abstention F1 (ADR-004).
- **VPS propio:** pospuesto. Añade administración y sigue limitado por CPU.
- **GPU dedicada:** resuelve la latencia sin terceros, pero su coste no encaja en el tope de la demo. Es la referencia para producción.
- **`cohere/rerank-v3.5`:** 0,001–0,002 $ por petición, entre 5 y 11 veces más que `rerank-5-pro` con nuestro tamaño de consulta, y de una generación anterior. Tiene endpoint ZDR en `eu-central-1`, por lo que es la primera opción si se exige un proveedor alojado en la UE.
- **`mongodb/rerank-3`:** sin endpoint en la lista ZDR.
- **`amazon/rerank-v1`:** contexto de 512 tokens, insuficiente para los pares más largos.
- **Modelos `:free`:** sin garantías de cuota ni de retención para una demo pública.
- **ZDR only en toda la cuenta de OpenRouter:** ataría otros proyectos a la lista ZDR sin necesidad. El *guardrail* por clave da la misma garantía a la demo.
- **Fallback automático a bge:** mezcla escalas de puntuación y τ, y exige mantener ambos modelos en memoria.

## Consecuencias
- La demo gana una dependencia externa y deja de ser reproducible bit a bit: el proveedor puede cambiar el modelo. Se vigila repitiendo el nivel A antes de cada redespliegue.
- La configuración local y la de la demo difieren. `ABLATION.md`, el README y la UI deben indicar qué fila sirve cada una.
- Coste máximo de 2 $/mes. Uso al límite de la demo (4.500 consultas típicas): unos 0,83 $ con `rerank-5-pro`.
- τ se calibra con 21 casos, menos de los 30–50 que recomienda el proveedor para fijar un umbral.
- El contrato público de la API no cambia.

### RGPD y uso B2B
- **Esta configuración no es apta para datos de clientes.** En un despliegue B2B, la consulta puede contener datos personales o información confidencial, y el corpus puede ser privado.
- **Sustitución sin cambiar código:** `RERANKER_BACKEND=onnx-int8` (o `transformers` sobre GPU) mantiene consulta y documentos en la infraestructura del cliente. Un reranker privado servido por HTTP requeriría otra implementación de `Reranker(Protocol)`.
- Cualquier cambio de reranker obliga a recalibrar τ y repetir `test`.
- Si un cliente aceptara un proveedor externo, harían falta contrato de encargado del tratamiento, análisis de transferencias internacionales, región garantizada y evaluación de riesgos del proveedor TIC. En una entidad financiera aplica además DORA.
- El LLM externo plantea la misma cuestión y debe resolverse a la vez.

## Plan de verificación
1. **Tests sin red ni coste:** contrato HTTP, errores y reintentos, orden, validación, no filtración, concurrencia y valores por defecto.
2. **Sonda real:** proveedor servido, coste, latencia y rechazo de un modelo no permitido por el *guardrail*.
3. **Evaluación:** calibración congelada, dos pasadas de nivel A y una de nivel B con los umbrales de D5.
4. **Space:** 56 consultas en serie, primero con las mejoras de D6 y después con el reranker remoto.
5. **Smoke:** cita de DORA, abstención fuera de corpus, consultas simultáneas y logs sin contenido del usuario.

## Rollback
1. **Inmediato, sin reconstruir la imagen:** eliminar `RERANKER_BACKEND` y `RERANKER_MODEL` del Space y reiniciarlo (en el despliegue se comprueba que el cambio de variables no obliga a reconstruir). Vuelve bge, cuyos pesos siguen en la imagen, con τ = 0,1212.
2. **Completo:** devolver la nota `Configuración servida` a A4 y B8 (bge con el prompt v2, vigente desde la Fase 8), actualizar README y SLO, y redesplegar. Hasta entonces la UI mostraría métricas de una configuración no servida.
3. **Clave y *guardrail*:** pueden quedarse. Al afectar solo a FinRAG, revertirlos no exige coordinación con otros proyectos.
4. **Si D6 causa problemas:** `PRELOAD_MODELS=0` y otros valores de hilos por entorno. El lock se revierte con `git revert`.
5. **Disparadores:** SLO incumplido según la regla del plan, 503 repetidos, pérdida del endpoint ZDR, cambio de precio o un nivel A por debajo de los umbrales.
