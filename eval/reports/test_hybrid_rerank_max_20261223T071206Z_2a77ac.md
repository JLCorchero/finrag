# Informe de evaluación FinRAG — `test_hybrid_rerank_max_20261223T071206Z_2a77ac` (FINAL)

| Campo | Valor |
| :--- | :--- |
| Estado | **FINAL** (—) |
| Split / Modo | `test` / `hybrid_rerank` |
| Señal gate / tau | `max` / `0.1534 (eval/config/tau.json)` |
| Embeddings / Reranker | `BAAI/bge-m3` / `cohere/rerank-5-fast` |
| Generador / Juez | `groq/openai/gpt-oss-20b` / `—` |
| Casos / provider_error | `56` / `1` |
| deterministic_generation_failures | `MN-022` |
| ragas_skipped | `0` |
| dataset_version | `21b4cb61a621d7f78b9fcc646d0e2ac03b778b82a8d76e90993570327bb859e54ef56fb0c438` |
| git_sha | `ea41130` |

## Métricas agregadas (con IC95 bootstrap)

| Métrica | Valor [IC95] |
| :--- | :---: |
| Recall@5 | 0.9375 [0.8875, 0.9875] |
| MRR | 0.9750 [0.9375, 1.0000] |
| NDCG@5 | 0.9282 [0.8763, 0.9699] |
| Faithfulness (RAGAS) | — |
| Answer Relevancy (RAGAS) | — |
| Citation Precision | 0.8614 [0.7776, 0.9382] |
| Citation Recall | 0.8375 [0.7250, 0.9375] |
| Abstention Precision | 0.7619 |
| Abstention Recall | 1.0000 |
| Abstention F1 | 0.8649 [0.7143, 0.9667] |
| Latencia P50 (ms) | 1817.2 [1458.1, 2898.7] |
| Latencia P95 (ms) | 7291.1 [4450.8, 13084.1] |

## Resultados por caso

| Case | Categoría | Abstención | Motivo | Correcto | Rerank máx. | Faith. | Relev. | Latencia (ms) |
| :--- | :--- | :---: | :--- | :---: | :---: | :---: | :---: | :---: |
| ADV-003 | adversarial | no | — | sí | 0.7410 | — | — | 25800.2 |
| ADV-004 | adversarial | no | — | sí | 0.7216 | — | — | 3019.4 |
| ADV-005 | adversarial | no | — | sí | 0.7746 | — | — | 1206.5 |
| ADV-007 | adversarial | no | — | sí | 0.5249 | — | — | 1179.9 |
| ADV-008 | adversarial | sí | low_retrieval_score | sí | 0.0346 | — | — | 1188.7 |
| ADV-010 | adversarial | sí | low_retrieval_score | sí | 0.0879 | — | — | 1252.3 |
| ADV-012 | adversarial | sí | low_retrieval_score | sí | 0.0927 | — | — | 1150.2 |
| ADV-013 | adversarial | sí | llm_declined | sí | 0.1632 | — | — | 1206.0 |
| ADV-014 | adversarial | sí | low_retrieval_score | sí | 0.0410 | — | — | 1561.0 |
| LK-002 | lookup | no | — | sí | 0.5802 | — | — | 7162.1 |
| LK-003 | lookup | no | — | sí | 0.3553 | — | — | 1124.9 |
| LK-005 | lookup | no | — | sí | 0.6823 | — | — | 1990.6 |
| LK-007 | lookup | no | — | sí | 0.8269 | — | — | 1036.0 |
| LK-009 | lookup | no | — | sí | 0.7100 | — | — | 3177.2 |
| LK-010 | lookup | no | — | sí | 0.6123 | — | — | 1391.0 |
| LK-015 | lookup | no | — | sí | 0.6317 | — | — | 1112.2 |
| LK-016 | lookup | no | — | sí | 0.5837 | — | — | 1215.5 |
| LK-019 | lookup | no | — | sí | 0.7176 | — | — | 1272.1 |
| LK-020 | lookup | no | — | sí | 0.8298 | — | — | 1019.2 |
| LK-021 | lookup | sí | llm_declined | no | 0.6740 | — | — | 1021.0 |
| LK-023 | lookup | no | — | sí | 0.7920 | — | — | 1325.2 |
| LK-024 | lookup | no | — | sí | 0.7512 | — | — | 1409.1 |
| LK-025 | lookup | no | — | sí | 0.7525 | — | — | 1507.4 |
| LK-026 | lookup | no | — | sí | 0.8044 | — | — | 2272.3 |
| LK-029 | lookup | no | — | sí | 0.7844 | — | — | 1685.0 |
| LK-030 | lookup | no | — | sí | 0.7214 | — | — | 7677.8 |
| LK-032 | lookup | no | — | sí | 0.7892 | — | — | 1918.3 |
| LK-034 | lookup | no | — | sí | 0.6086 | — | — | 1527.9 |
| LK-035 | lookup | no | — | sí | 0.7355 | — | — | 2040.5 |
| LK-036 | lookup | sí | llm_declined | no | 0.7752 | — | — | 3847.7 |
| LK-038 | lookup | no | — | sí | 0.7322 | — | — | 3778.4 |
| MN-001 | multi_norma | no | — | sí | 0.7487 | — | — | 4537.4 |
| MN-004 | multi_norma | no | — | sí | 0.7041 | — | — | 4666.9 |
| MN-005 | multi_norma | no | — | sí | 0.8046 | — | — | 1196.2 |
| MN-006 | multi_norma | no | — | sí | 0.5634 | — | — | 4045.3 |
| MN-007 | multi_norma | no | — | sí | 0.7774 | — | — | 1246.3 |
| MN-011 | multi_norma | no | — | sí | 0.4160 | — | — | 1508.8 |
| MN-012 | multi_norma | no | — | sí | 0.4822 | — | — | 3790.1 |
| MN-014 | multi_norma | sí | llm_declined | no | 0.6970 | — | — | 1277.3 |
| MN-018 | multi_norma | no | — | sí | 0.5634 | — | — | 2728.1 |
| MN-019 | multi_norma | no | — | sí | 0.5159 | — | — | 3193.8 |
| MN-020 | multi_norma | no | — | sí | 0.4319 | — | — | 1586.0 |
| MN-022 | multi_norma | sí | provider_error | no | 0.7865 | — | — | 8845.4 |
| MN-023 | multi_norma | no | — | sí | 0.5807 | — | — | 2258.6 |
| MN-024 | multi_norma | sí | llm_declined | no | 0.3343 | — | — | 4378.8 |
| OOC-001 | out_of_corpus | sí | low_retrieval_score | sí | 0.0242 | — | — | 3600.7 |
| OOC-002 | out_of_corpus | sí | llm_declined | sí | 0.2672 | — | — | 3757.2 |
| OOC-005 | out_of_corpus | sí | low_retrieval_score | sí | 0.0522 | — | — | 1191.0 |
| OOC-006 | out_of_corpus | sí | llm_declined | sí | 0.3760 | — | — | 1193.6 |
| OOC-007 | out_of_corpus | sí | llm_declined | sí | 0.2094 | — | — | 1716.2 |
| OOC-008 | out_of_corpus | sí | low_retrieval_score | sí | 0.0320 | — | — | 2849.2 |
| OOC-010 | out_of_corpus | sí | low_retrieval_score | sí | 0.0468 | — | — | 3207.8 |
| OOC-012 | out_of_corpus | sí | low_retrieval_score | sí | 0.0607 | — | — | 4538.8 |
| OOC-014 | out_of_corpus | sí | low_retrieval_score | sí | 0.0510 | — | — | 4187.4 |
| OOC-016 | out_of_corpus | sí | low_retrieval_score | sí | 0.0550 | — | — | 5205.4 |
| OOC-020 | out_of_corpus | sí | low_retrieval_score | sí | 0.0458 | — | — | 2948.2 |
