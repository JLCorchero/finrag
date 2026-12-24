<p align="center"><img src="docs/assets/finrag-lockup.svg" alt="FinRAG" width="300"></p>

# FinRAG: asistente de cumplimiento normativo con citas verificables

[![Check](https://github.com/JLCorchero/finrag/actions/workflows/check.yml/badge.svg)](https://github.com/JLCorchero/finrag/actions/workflows/check.yml)

FinRAG responde preguntas sobre normativa bancaria europea y española. Primero busca los artículos relacionados y después redacta la respuesta con un modelo de lenguaje (LLM), una técnica conocida como RAG. **Cada afirmación lleva su cita** (`[DORA · Art. 19.4]`), un verificador determinista comprueba que esa cita existe entre los artículos recuperados y la interfaz muestra el texto literal junto con los pasos de la búsqueda. Si no encuentra base suficiente, **está diseñado para decir "No lo sé"**.

- **Demo:** <https://huggingface.co/spaces/JLCorchero/finrag> (ejemplos grabados del sistema real y consultas libres en vivo, ~2 s de mediana)
- **Ejecución local:** completa a 0 € con `docker compose` ([más abajo](#ejecución-local))

![FinRAG: Chat normativo e Inspector de Evidencia](docs/assets/finrag-demo.png)

## El problema

En banca regulada, una respuesta sin fuente o inventada es peor que ninguna. Un LLM genérico mezcla normas, cita artículos que no existen y contesta con seguridad a preguntas fuera de su alcance. FinRAG aborda estos tres fallos con recuperación por artículo, comprobación mecánica de citas y abstención en dos capas.

**Corpus (10 documentos oficiales, HTML/XML de EUR-Lex y BOE):** Reglamento de IA (UE) 2024/1689, DORA (UE) 2022/2554, MiCA (UE) 2023/1114, las normas técnicas de regulación (RTS) de DORA sobre riesgo de las tecnologías de la información y la comunicación (TIC), incidentes y contratos TIC, la RTS de MiCA sobre autorización de proveedores de servicios de criptoactivos (CASP) y las Circulares 2/2016, 5/2012 y 1/2026 del Banco de España. Catálogo en [`docs/corpus/catalog.yaml`](docs/corpus/catalog.yaml).

## Arquitectura

```mermaid
flowchart LR
    Q[Pregunta] --> E[bge-m3<br/>dense + sparse]
    E --> S[Qdrant<br/>búsqueda híbrida RRF<br/>top-10]
    S --> R[Reranker<br/>local: bge-reranker-v2-m3 INT8<br/>demo: Cohere rerank-5-fast]
    R --> G1{¿relevancia máxima ≥ τ?}
    G1 -- no --> A1[No lo sé<br/>sin llamar al LLM]
    G1 -- sí --> L[LLM temperature 0<br/>JSON estricto: claims + citation_ids]
    L --> V{Verificador<br/>determinista}
    V -- cita inexistente<br/>o afirmación sin cita --> A2[No lo sé]
    V -- ok --> OK[Respuesta construida<br/>desde las afirmaciones verificadas]
```

- **Ingesta y división en fragmentos por artículo:** parser estructural del HTML/XML oficial que conserva la jerarquía (`norma`, título, capítulo, sección, artículo, apartado, URL oficial). 1.688 fragmentos (*chunks*); se indexan 1.523 (los 165 considerandos no vinculantes quedan fuera).
- **Recuperación:** `BAAI/bge-m3` (dense + sparse) en Qdrant con fusión RRF nativa y filtros por norma; reranker cross-encoder local `BAAI/bge-reranker-v2-m3` exportado a ONNX INT8 ([ADR-004](docs/adr/ADR-004-reranker-backend-y-latencia.md)). La demo pública usa en su lugar `cohere/rerank-5-fast` vía OpenRouter, con τ propio y retención cero ([ADR-007](docs/adr/ADR-007-reranker-remoto-demo.md)).
- **Abstención en dos capas ([ADR-003](docs/adr/ADR-003-citas-abstencion-y-evaluacion.md)):**
  - Capa 1, antes del LLM: si la mejor puntuación del reranker es inferior a τ (relevancia mínima exigida, calibrada con validación cruzada solo en el conjunto de calibración), responde "No lo sé" sin gastar una llamada.
  - Capa 2, después: el LLM devuelve solo `claims[{text, citation_ids}]`, sin texto libre. Si alguna cita no está en lo recuperado o alguna afirmación (*claim*) queda sin cita, la respuesta se sustituye por una abstención. El campo `answer` se construye de forma determinista a partir de las afirmaciones verificadas.
- **Generación:** cadena de proveedores intercambiable (Groq `openai/gpt-oss-20b` en la demo, con el mismo modelo vía OpenRouter como respaldo; Gemini es otra alternativa), `temperature=0` y salidas estructuradas.
- **API y UI:** FastAPI + Pydantic v2 con contrato OpenAPI congelado y tipos del frontend generados a partir de él. React + Vite + TypeScript + Tailwind + shadcn/ui en pantalla dividida: chat con citas clicables a la izquierda e **Inspector de Evidencia** a la derecha (texto literal, enlace a EUR-Lex/BOE y puntuaciones dense/sparse/RRF/reranker frente a τ), más una pestaña con el ablation study servida por el backend.
- **Observabilidad:** spans de OpenTelemetry por etapa (`stage.retrieval`, `stage.rerank`, `stage.gate`, `stage.llm`, `stage.verifier`) visibles en Arize Phoenix local.

## Resultados

Conjunto de prueba (`test`): 56 de los 80 casos revisados a mano. Incluye preguntas directas, preguntas que cruzan varias normas, preguntas fuera del corpus e intentos de manipulación (*prompt injection*). Ningún hiperparámetro se eligió mirando `test`. Tabla completa, intervalos de confianza y notas en [`eval/reports/ABLATION.md`](eval/reports/ABLATION.md).

Salvo la latencia, los valores van de 0 a 1 y más alto es mejor:

- **Recall@5:** proporción de los artículos esperados que aparecen entre los 5 primeros.
- **MRR:** según la posición del primer artículo correcto: 1 si sale el primero, 0,5 si sale el segundo; se hace la media.
- **NDCG@5:** calidad del orden de los 5 primeros: sube cuanto más arriba salen los artículos esperados.
- **Citation Precision:** proporción de los artículos citados que son los esperados.
- **Citation Recall:** proporción de los artículos esperados que se citan.
- **Faithfulness:** proporción de la respuesta que se apoya en el texto recuperado, según un modelo juez.
- **Abstention F1:** acierto al decidir cuándo no responder: baja si se abstiene de más o si responde cuando no debe.
- **p50:** la mitad de las consultas tarda como mucho ese tiempo.
- **p95:** el 95 % de las consultas tarda como mucho ese tiempo.

**Recuperación y abstención de capa 1 (nivel A):**

| Configuración | Recall@5 | MRR | NDCG@5 | Abstention F1 |
|---|:---:|:---:|:---:|:---:|
| Dense solo | 0,838 | 0,818 | 0,792 | N/A (no se abstiene) |
| Híbrido dense + sparse RRF | 0,875 | 0,825 | 0,798 | N/A (no se abstiene) |
| Híbrido + MiniLM (perfil rápido) | 0,875 | 0,817 | 0,796 | 0,757 |
| Híbrido + bge-reranker ONNX INT8 (local, 0 €) | 0,925 | 0,963 | 0,902 | 0,769 |
| **Híbrido + Cohere rerank-5-fast (demo)** | **0,938** | **0,975** | **0,928** | **0,857** |

**Extremo a extremo (nivel B, juez RAGAS Claude Haiku 5.5):**

| Configuración | Citation Precision | Citation Recall | Faithfulness | Abstention F1 |
|---|:---:|:---:|:---:|:---:|
| Dense solo | 0,872 | 0,775 | 0,945 | 0,821 |
| Híbrido RRF | 0,887 | 0,800 | 0,921 | 0,889 |
| Híbrido + MiniLM | 0,827 | 0,663 | 0,955 | 0,762 |
| Híbrido + bge ONNX INT8 (local, 0 €) | 0,851 | 0,838 | 0,923 | 0,889 |
| **Híbrido + Cohere rerank-5-fast (demo)** | **0,851** | **0,850** | **0,926** | **0,889** |

Las dos últimas filas usan el prompt vigente (v2, que obliga a responder en español); las tres primeras, el anterior (v1).

- **Impacto del reranker:** `bge-reranker` mejora mucho la recuperación (+5 pp de Recall@5 y +14 pp de MRR sobre el híbrido) sin perder Citation Recall, al contrario que MiniLM. El reranker remoto de la demo cumple los umbrales fijados antes de ver `test`; su ventaja sobre bge no es concluyente. Con 16 casos en los que debe abstenerse, 1 caso mueve ~3 pp de Abstention F1, así que las diferencias pequeñas entre filas no son significativas.
- **Latencia de la demo:** p50 2,3 s y p95 3,6 s en un HF Space `cpu-basic` (2 vCPU, 56 consultas de `test` en serie, medidas el 22 de diciembre de 2026 con el prompt anterior, v1; [informe](eval/reports/latency_space_rerank-5-fast_20261222.json)), dentro del objetivo de nivel de servicio o SLO (p50 ≤ 5 s, p95 ≤ 10 s). Con bge en CPU, la precarga de modelos y el ajuste de hilos ya la habían bajado de [21,9 s](eval/reports/latency_space_bge-int8_k10_20261207.json) a [10,0 s](eval/reports/latency_space_bge-int8_paso0_20261221.json) de p50.

## Decisiones clave

| Referencia | Decisión |
|---|---|
| [ADR-001](docs/adr/ADR-001-stack-rag-coste-cero.md) | Stack a coste 0 €: modelos locales, Qdrant, proveedores LLM gratuitos |
| [ADR-002](docs/adr/ADR-002-ui-split-screen-y-api.md) | UI en pantalla dividida con Inspector de Evidencia (sin Streamlit) |
| [ADR-003](docs/adr/ADR-003-citas-abstencion-y-evaluacion.md) | Afirmaciones con citas en JSON estricto, verificador determinista, calibración de τ y protocolo de evaluación |
| [ADR-004](docs/adr/ADR-004-reranker-backend-y-latencia.md) | bge-reranker en ONNX INT8: misma calidad que fp32 con menos latencia; regla de latencia prerregistrada |
| [ADR-005](docs/adr/ADR-005-api-observabilidad-y-frontend-fase-5.md) | API FastAPI, contrato OpenAPI congelado, OpenTelemetry y frontend React |
| [ADR-006](docs/adr/ADR-006-despliegue-demo-y-ci.md) | Demo en HF Spaces con tope de gasto, límite por IP, CI y ejecución local a 0 € |
| [ADR-007](docs/adr/ADR-007-reranker-remoto-demo.md) | Reranker remoto solo para la demo, con retención cero, tope de gasto y reglas de adopción prerregistradas |

## Coste y despliegue

| Concepto | Coste |
|---|---|
| Ejecución local completa | 0 € |
| Demo: Space Docker (`cpu-basic`) | Hugging Face PRO, 9 $/mes, compartido con otros dos proyectos |
| Qdrant Cloud Free (1 GB) | 0 €/mes |
| LLM de la demo: Groq (capa gratuita) | 0 €/mes |
| Reranker y LLM de respaldo de la demo (OpenRouter) | ≤ 2 $/mes (tope) |
| Evaluación: juez RAGAS Claude Haiku 5.5 (gasto puntual) | < 1 $ |

La demo corre en un Space Docker de Hugging Face con límites de 4 consultas/min por IP y 150/día en total (429 con `Retry-After`), sin IPs ni consultas en los logs, sin `dangerouslySetInnerHTML`, enlaces externos restringidos a `http(s)` y escaneo de secretos con `gitleaks` sobre todo el historial. Guía completa en [`docs/DESPLIEGUE.md`](docs/DESPLIEGUE.md).

## Ejecución local

Requisitos: Docker, [`uv`](https://docs.astral.sh/uv/), Node 26 y una clave gratuita de Groq (ejecución local completa a 0 €).

```bash
cp .env.example .env            # añade GROQ_API_KEY; deja QDRANT_URL comentada para usar el Qdrant local
make install                    # dependencias de Python y del frontend
make qdrant-up ml-build         # Qdrant local y contenedor con los modelos
make ingest                     # descarga el corpus oficial y lo trocea por artículo
# Reranker ONNX INT8 calibrado (si falta, se exporta al arrancar, pero necesita bastante RAM):
uv run hf download JLCorchero/bge-reranker-v2-m3-onnx-int8 --revision c92dcdeab75fffba9bbdb773ef3c30e658bd7e68 \
    --local-dir data/models/onnx/bge-reranker-v2-m3-int8
make index                      # embeddings + indexación híbrida en Qdrant
make app-build app-up           # API + UI en http://localhost:8000
```

Verificación y evaluación:

```bash
make check                                                                          # ruff, pytest (> 900 tests), deriva OpenAPI, tsc, Vitest (> 160 tests) y build
make eval ARGS="--split test --mode hybrid_rerank --tau-file eval/config/tau.json"  # evaluación en el conjunto de prueba
make ablation                                                                       # informe de ablation
```

La CI de GitHub Actions ejecuta `make check` y el build de la imagen en cada push y PR. Cada ticket sigue un desarrollo guiado por especificaciones (SDD) y por tests (TDD), con los tests en rojo antes de la implementación, verificables en `git log`. La recuperación es determinista, τ está congelado en [`eval/config/tau.json`](eval/config/tau.json) y los informes incluyen `git_sha` y `dataset_version`.

## Limitaciones

- **La demo depende de terceros:** envía la consulta y los fragmentos a proveedores externos (Cohere vía OpenRouter, y Groq), por lo que no es apta para datos de clientes ni reproducible bit a bit. En local, el reranker es bge en CPU: unos 10 s de p50 en 2 vCPU, a cambio de no enviar datos a un reranker externo.
- **La abstención no es infalible:** en la medición del Space (22 de diciembre de 2026, con el prompt anterior, v1), 1 de las 11 preguntas fuera de corpus (sobre el MREL) recibió una respuesta con citas reales que no contestaban a lo preguntado.
- **Una cita real no garantiza una respuesta correcta:** el verificador comprueba que la cita existe, no que el resumen sea correcto o completo. Ejemplo del 24 de diciembre de 2026 en la demo: a «¿En qué plazo debe notificarse un incidente grave relacionado con las TIC según DORA?» respondió «Las entidades financieras deben notificar un incidente grave relacionado con las TIC sin demora indebida, tan pronto como tengan conocimiento del mismo», con cita al art. 19.2-3. Esa es la regla para informar a los clientes (art. 19.3); para la autoridad competente, el art. 19.4 remite a los plazos que se fijen conforme al art. 20.
- **Corpus cerrado de 10 documentos:** fuera de él, el sistema se abstiene por diseño. Las versiones consolidadas y los cambios normativos posteriores no se actualizan solos.
- **Conjunto de evaluación (*golden dataset*) pequeño:** 80 casos (56 en `test`), redactados con ayuda de LLM y revisados a mano; los intervalos de confianza son anchos, sobre todo en abstención.
- **Juez RAGAS LLM:** Faithfulness y Answer Relevancy dependen del juez; por eso las métricas de citas y abstención, que son deterministas, pesan más en las decisiones.
- **Generador conservador:** `openai/gpt-oss-20b` rechaza algunas preguntas contestables (`llm_declined`), lo que penaliza la Abstention F1. No se pudo comparar con Gemini: su capa gratuita devolvió 429 en toda la evaluación.
- **Servicios gratuitos con caducidad:** Qdrant Cloud Free suspende el clúster tras una semana sin uso (lo evita un ping semanal en GitHub Actions) y GitHub desactiva los workflows programados tras 60 días sin actividad en el repo.
- **No es asesoramiento jurídico:** es una herramienta de consulta con trazabilidad, no un sustituto de la revisión profesional.
- **Demo con límites:** consultas limitadas por IP y por día, y el Space se duerme tras 48 h sin uso (el primer arranque tarda unos minutos).

## Estructura

```text
backend/src/finrag/   ingest · retrieval · generation · api · contracts · demo
frontend/             React + Vite + TypeScript + Tailwind + shadcn/ui
eval/                 conjunto de evaluación, calibración de τ, runner, ablation e informes
docs/                 ADRs, corpus, contrato OpenAPI y entregables por fase
docker/  scripts/     imagen única de despliegue y script del Space
```

## Licencia

Código bajo licencia [MIT](LICENSE). Los textos normativos del corpus son documentos oficiales de EUR-Lex y del BOE, sujetos a sus propias condiciones de reutilización; el ONNX del reranker hereda la licencia Apache-2.0 de `BAAI/bge-reranker-v2-m3`.
