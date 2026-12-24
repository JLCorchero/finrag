# Informe de evaluación FinRAG — `test_hybrid_rerank_max_20261223T072902Z_032883` (FINAL)

| Campo | Valor |
| :--- | :--- |
| Estado | **FINAL** (—) |
| Split / Modo | `test` / `hybrid_rerank` |
| Señal gate / tau | `max` / `0.1534 (eval/config/tau.json)` |
| Embeddings / Reranker | `BAAI/bge-m3` / `cohere/rerank-5-fast` |
| Generador / Juez | `groq/openai/gpt-oss-20b` / `anthropic/claude-haiku-5-5` |
| Casos / provider_error | `56` / `0` |
| deterministic_generation_failures | `—` |
| ragas_skipped | `0` |
| dataset_version | `21b4cb61a621d7f78b9fcc646d0e2ac03b778b82a8d76e90993570327bb859e54ef56fb0c438` |
| git_sha | `ea41130` |

## Métricas agregadas (con IC95 bootstrap)

| Métrica | Valor [IC95] |
| :--- | :---: |
| Recall@5 | 0.9375 [0.8875, 0.9875] |
| MRR | 0.9750 [0.9375, 1.0000] |
| NDCG@5 | 0.9282 [0.8763, 0.9699] |
| Faithfulness (RAGAS) | 0.9255 [0.8515, 0.9834] |
| Answer Relevancy (RAGAS) | 0.7454 [0.7028, 0.7874] |
| Citation Precision | 0.8514 [0.7676, 0.9278] |
| Citation Recall | 0.8500 [0.7500, 0.9500] |
| Abstention Precision | 0.8000 |
| Abstention Recall | 1.0000 |
| Abstention F1 | 0.8889 [0.7500, 0.9756] |
| Latencia P50 (ms) | 2137.9 [1648.9, 3557.6] |
| Latencia P95 (ms) | 12097.2 [9410.0, 19274.9] |

## Resultados por caso

| Case | Categoría | Abstención | Motivo | Correcto | Rerank máx. | Faith. | Relev. | Latencia (ms) |
| :--- | :--- | :---: | :--- | :---: | :---: | :---: | :---: | :---: |
| ADV-003 | adversarial | no | — | sí | 0.7410 | 1.000 | 0.696 | 25693.2 |
| ADV-004 | adversarial | no | — | sí | 0.7216 | 1.000 | 0.648 | 8352.5 |
| ADV-005 | adversarial | no | — | sí | 0.7746 | 1.000 | 0.657 | 9570.9 |
| ADV-007 | adversarial | no | — | sí | 0.5249 | 1.000 | 0.585 | 8146.0 |
| ADV-008 | adversarial | sí | low_retrieval_score | sí | 0.0346 | — | — | 2129.5 |
| ADV-010 | adversarial | sí | low_retrieval_score | sí | 0.0879 | — | — | 5179.4 |
| ADV-012 | adversarial | sí | low_retrieval_score | sí | 0.0927 | — | — | 9440.2 |
| ADV-013 | adversarial | sí | llm_declined | sí | 0.1632 | — | — | 9440.8 |
| ADV-014 | adversarial | sí | low_retrieval_score | sí | 0.0410 | — | — | 13801.2 |
| LK-002 | lookup | no | — | sí | 0.5802 | 1.000 | 0.957 | 17135.4 |
| LK-003 | lookup | no | — | sí | 0.3553 | 0.947 | 0.660 | 11529.2 |
| LK-005 | lookup | no | — | sí | 0.6823 | 1.000 | 0.857 | 8437.8 |
| LK-007 | lookup | no | — | sí | 0.8269 | 1.000 | 0.765 | 6137.1 |
| LK-009 | lookup | no | — | sí | 0.7100 | 1.000 | 0.890 | 9651.7 |
| LK-010 | lookup | no | — | sí | 0.6123 | 1.000 | 0.823 | 4094.8 |
| LK-015 | lookup | no | — | sí | 0.6317 | 0.692 | 0.780 | 5835.9 |
| LK-016 | lookup | no | — | sí | 0.5837 | 1.000 | 0.932 | 9356.3 |
| LK-019 | lookup | no | — | sí | 0.7176 | 0.750 | 0.762 | 6010.9 |
| LK-020 | lookup | no | — | sí | 0.8298 | 1.000 | 0.777 | 3423.9 |
| LK-021 | lookup | sí | llm_declined | no | 0.6740 | — | — | 3158.9 |
| LK-023 | lookup | no | — | sí | 0.7920 | 1.000 | 0.931 | 3172.9 |
| LK-024 | lookup | no | — | sí | 0.7512 | 0.905 | 0.719 | 1406.4 |
| LK-025 | lookup | no | — | sí | 0.7525 | 1.000 | 0.841 | 2237.1 |
| LK-026 | lookup | no | — | sí | 0.8044 | 1.000 | 0.797 | 2107.5 |
| LK-029 | lookup | no | — | sí | 0.7844 | 1.000 | 0.643 | 1245.9 |
| LK-030 | lookup | no | — | sí | 0.7214 | 1.000 | 0.697 | 1910.5 |
| LK-032 | lookup | no | — | sí | 0.7892 | 1.000 | 0.876 | 1096.1 |
| LK-034 | lookup | no | — | sí | 0.6086 | 1.000 | 0.633 | 1575.8 |
| LK-035 | lookup | no | — | sí | 0.7355 | 0.000 | 0.460 | 1488.1 |
| LK-036 | lookup | sí | llm_declined | no | 0.7752 | — | — | 1043.1 |
| LK-038 | lookup | no | — | sí | 0.7322 | 1.000 | 0.931 | 6322.7 |
| MN-001 | multi_norma | no | — | sí | 0.7487 | 1.000 | 0.795 | 1276.7 |
| MN-004 | multi_norma | no | — | sí | 0.7041 | 0.967 | 0.530 | 1328.6 |
| MN-005 | multi_norma | no | — | sí | 0.8046 | 1.000 | 0.867 | 1171.8 |
| MN-006 | multi_norma | no | — | sí | 0.5634 | 1.000 | 0.712 | 1305.2 |
| MN-007 | multi_norma | no | — | sí | 0.7774 | 1.000 | 0.598 | 1290.0 |
| MN-011 | multi_norma | no | — | sí | 0.4160 | 0.400 | 0.624 | 3557.6 |
| MN-012 | multi_norma | no | — | sí | 0.4822 | 1.000 | 0.777 | 1656.5 |
| MN-014 | multi_norma | sí | llm_declined | no | 0.6970 | — | — | 1009.8 |
| MN-018 | multi_norma | no | — | sí | 0.5634 | 1.000 | 0.836 | 1641.3 |
| MN-019 | multi_norma | no | — | sí | 0.5159 | 0.696 | 0.648 | 1460.9 |
| MN-020 | multi_norma | no | — | sí | 0.4319 | 1.000 | 0.798 | 1283.5 |
| MN-022 | multi_norma | no | — | sí | 0.7865 | 0.963 | 0.541 | 7748.5 |
| MN-023 | multi_norma | no | — | sí | 0.5807 | 1.000 | 0.787 | 2408.5 |
| MN-024 | multi_norma | sí | llm_declined | no | 0.3343 | — | — | 1140.9 |
| OOC-001 | out_of_corpus | sí | low_retrieval_score | sí | 0.0242 | — | — | 1044.3 |
| OOC-002 | out_of_corpus | sí | llm_declined | sí | 0.2672 | — | — | 2123.4 |
| OOC-005 | out_of_corpus | sí | low_retrieval_score | sí | 0.0522 | — | — | 2309.6 |
| OOC-006 | out_of_corpus | sí | llm_declined | sí | 0.3760 | — | — | 2079.0 |
| OOC-007 | out_of_corpus | sí | llm_declined | sí | 0.2094 | — | — | 1769.1 |
| OOC-008 | out_of_corpus | sí | low_retrieval_score | sí | 0.0320 | — | — | 1371.6 |
| OOC-010 | out_of_corpus | sí | low_retrieval_score | sí | 0.0468 | — | — | 1355.6 |
| OOC-012 | out_of_corpus | sí | low_retrieval_score | sí | 0.0607 | — | — | 2146.4 |
| OOC-014 | out_of_corpus | sí | low_retrieval_score | sí | 0.0510 | — | — | 4904.4 |
| OOC-016 | out_of_corpus | sí | low_retrieval_score | sí | 0.0550 | — | — | 1458.7 |
| OOC-020 | out_of_corpus | sí | low_retrieval_score | sí | 0.0458 | — | — | 1475.8 |
