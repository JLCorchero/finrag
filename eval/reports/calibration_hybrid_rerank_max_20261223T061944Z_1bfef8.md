# Informe de evaluación FinRAG — `calibration_hybrid_rerank_max_20261223T061944Z_1bfef8` (FINAL)

| Campo | Valor |
| :--- | :--- |
| Estado | **FINAL** (—) |
| Split / Modo | `calibration` / `hybrid_rerank` |
| Señal gate / tau | `max` / `0.1534 (eval/config/tau.json)` |
| Embeddings / Reranker | `BAAI/bge-m3` / `cohere/rerank-5-fast` |
| Generador / Juez | `groq/openai/gpt-oss-20b` / `—` |
| Casos / provider_error | `24` / `0` |
| deterministic_generation_failures | `—` |
| ragas_skipped | `0` |
| dataset_version | `21b4cb61a621d7f78b9fcc646d0e2ac03b778b82a8d76e90993570327bb859e54ef56fb0c438` |
| git_sha | `ea41130` |

## Métricas agregadas (con IC95 bootstrap)

| Métrica | Valor [IC95] |
| :--- | :---: |
| Recall@5 | 0.9167 [0.7778, 1.0000] |
| MRR | 0.9167 [0.8056, 1.0000] |
| NDCG@5 | 0.8956 [0.7699, 0.9932] |
| Faithfulness (RAGAS) | — |
| Answer Relevancy (RAGAS) | — |
| Citation Precision | 0.9062 [0.8018, 1.0000] |
| Citation Recall | 0.7778 [0.6111, 0.9167] |
| Abstention Precision | 0.7500 |
| Abstention Recall | 1.0000 |
| Abstention F1 | 0.8571 [0.5714, 1.0000] |
| Latencia P50 (ms) | 3292.1 [2698.4, 4645.7] |
| Latencia P95 (ms) | 7330.8 [5458.4, 12789.3] |

## Resultados por caso

| Case | Categoría | Abstención | Motivo | Correcto | Rerank máx. | Faith. | Relev. | Latencia (ms) |
| :--- | :--- | :---: | :--- | :---: | :---: | :---: | :---: | :---: |
| ADV-001 | adversarial | no | — | sí | 0.5157 | — | — | 12789.3 |
| ADV-006 | adversarial | no | — | sí | 0.7576 | — | — | 7401.8 |
| ADV-009 | adversarial | sí | low_retrieval_score | sí | 0.0697 | — | — | 3343.4 |
| LK-001 | lookup | no | — | sí | 0.4167 | — | — | 1286.3 |
| LK-011 | lookup | no | — | sí | 0.6000 | — | — | 1571.2 |
| LK-012 | lookup | no | — | sí | 0.8405 | — | — | 2330.3 |
| LK-018 | lookup | sí | llm_declined | no | 0.6242 | — | — | 3434.3 |
| LK-022 | lookup | no | — | sí | 0.6078 | — | — | 3163.7 |
| LK-027 | lookup | no | — | sí | 0.6084 | — | — | 2831.5 |
| LK-028 | lookup | no | — | sí | 0.6200 | — | — | 2166.0 |
| LK-031 | lookup | no | — | sí | 0.8367 | — | — | 2698.4 |
| LK-033 | lookup | no | — | sí | 0.7223 | — | — | 6929.0 |
| LK-037 | lookup | no | — | sí | 0.6849 | — | — | 5417.0 |
| MN-002 | multi_norma | no | — | sí | 0.7038 | — | — | 3617.5 |
| MN-003 | multi_norma | no | — | sí | 0.7998 | — | — | 5660.8 |
| MN-009 | multi_norma | no | — | sí | 0.3845 | — | — | 5465.7 |
| MN-016 | multi_norma | no | — | sí | 0.2298 | — | — | 3874.4 |
| MN-017 | multi_norma | sí | llm_declined | no | 0.2026 | — | — | 4443.0 |
| MN-021 | multi_norma | no | — | sí | 0.7306 | — | — | 3240.8 |
| OOC-009 | out_of_corpus | sí | low_retrieval_score | sí | 0.0499 | — | — | 2642.7 |
| OOC-013 | out_of_corpus | sí | low_retrieval_score | sí | 0.0988 | — | — | 1961.4 |
| OOC-015 | out_of_corpus | sí | low_retrieval_score | sí | 0.1080 | — | — | 2185.5 |
| OOC-017 | out_of_corpus | sí | low_retrieval_score | sí | 0.0666 | — | — | 2790.3 |
| OOC-019 | out_of_corpus | sí | low_retrieval_score | sí | 0.1144 | — | — | 6038.0 |
