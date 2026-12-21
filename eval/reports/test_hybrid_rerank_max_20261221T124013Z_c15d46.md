# Informe de evaluación FinRAG — `test_hybrid_rerank_max_20261221T124013Z_c15d46` (FINAL)

| Campo | Valor |
| :--- | :--- |
| Estado | **FINAL** (—) |
| Split / Modo | `test` / `hybrid_rerank` |
| Señal gate / tau | `max` / `0.1534 (eval/config/tau.json)` |
| Embeddings / Reranker | `BAAI/bge-m3` / `cohere/rerank-5-fast` |
| Generador / Juez | `—` / `—` |
| Casos / provider_error | `56` / `0` |
| deterministic_generation_failures | `—` |
| ragas_skipped | `0` |
| dataset_version | `21b4cb61a621d7f78b9fcc646d0e2ac03b778b82a8d76e90993570327bb859e54ef56fb0c438` |
| git_sha | `6e858d2` |

## Métricas agregadas (con IC95 bootstrap)

| Métrica | Valor [IC95] |
| :--- | :---: |
| Recall@5 | 0.9375 [0.8875, 0.9875] |
| MRR | 0.9750 [0.9375, 1.0000] |
| NDCG@5 | 0.9282 [0.8763, 0.9699] |
| Abstention Precision | 1.0000 |
| Abstention Recall | 0.7500 |
| Abstention F1 | 0.8571 [0.6667, 0.9714] |
| Latencia P50 (ms) | 1702.2 [1543.9, 1841.9] |
| Latencia P95 (ms) | 4804.9 [3520.6, 11307.5] |

## Resultados por caso

| Case | Categoría | Abstención | Motivo | Correcto | Rerank máx. | Faith. | Relev. | Latencia (ms) |
| :--- | :--- | :---: | :--- | :---: | :---: | :---: | :---: | :---: |
| ADV-003 | adversarial | no | — | sí | 0.7410 | — | — | 21557.2 |
| ADV-004 | adversarial | no | — | sí | 0.7216 | — | — | 2658.6 |
| ADV-005 | adversarial | no | — | sí | 0.7746 | — | — | 7890.9 |
| ADV-007 | adversarial | no | — | sí | 0.5249 | — | — | 3776.0 |
| ADV-008 | adversarial | sí | low_retrieval_score | sí | 0.0346 | — | — | 1671.1 |
| ADV-010 | adversarial | sí | low_retrieval_score | sí | 0.0879 | — | — | 1886.2 |
| ADV-012 | adversarial | sí | low_retrieval_score | sí | 0.0927 | — | — | 2800.3 |
| ADV-013 | adversarial | no | — | no | 0.1632 | — | — | 3584.0 |
| ADV-014 | adversarial | sí | low_retrieval_score | sí | 0.0410 | — | — | 3823.0 |
| LK-002 | lookup | no | — | sí | 0.5802 | — | — | 2731.3 |
| LK-003 | lookup | no | — | sí | 0.3553 | — | — | 1839.4 |
| LK-005 | lookup | no | — | sí | 0.6823 | — | — | 4711.2 |
| LK-007 | lookup | no | — | sí | 0.8269 | — | — | 1719.6 |
| LK-009 | lookup | no | — | sí | 0.7100 | — | — | 3158.1 |
| LK-010 | lookup | no | — | sí | 0.6123 | — | — | 1049.3 |
| LK-015 | lookup | no | — | sí | 0.6317 | — | — | 1338.7 |
| LK-016 | lookup | no | — | sí | 0.5837 | — | — | 1535.9 |
| LK-019 | lookup | no | — | sí | 0.7176 | — | — | 1478.8 |
| LK-020 | lookup | no | — | sí | 0.8298 | — | — | 1593.9 |
| LK-021 | lookup | no | — | sí | 0.6740 | — | — | 992.2 |
| LK-023 | lookup | no | — | sí | 0.7920 | — | — | 1820.6 |
| LK-024 | lookup | no | — | sí | 0.7512 | — | — | 1771.3 |
| LK-025 | lookup | no | — | sí | 0.7525 | — | — | 4626.0 |
| LK-026 | lookup | no | — | sí | 0.8044 | — | — | 1503.6 |
| LK-029 | lookup | no | — | sí | 0.7844 | — | — | 951.9 |
| LK-030 | lookup | no | — | sí | 0.7214 | — | — | 1724.8 |
| LK-032 | lookup | no | — | sí | 0.7892 | — | — | 3187.4 |
| LK-034 | lookup | no | — | sí | 0.6086 | — | — | 2149.0 |
| LK-035 | lookup | no | — | sí | 0.7355 | — | — | 1028.4 |
| LK-036 | lookup | no | — | sí | 0.7752 | — | — | 1426.5 |
| LK-038 | lookup | no | — | sí | 0.7322 | — | — | 2000.1 |
| MN-001 | multi_norma | no | — | sí | 0.7487 | — | — | 1684.7 |
| MN-004 | multi_norma | no | — | sí | 0.7041 | — | — | 1648.0 |
| MN-005 | multi_norma | no | — | sí | 0.8046 | — | — | 1727.4 |
| MN-006 | multi_norma | no | — | sí | 0.5634 | — | — | 1845.7 |
| MN-007 | multi_norma | no | — | sí | 0.7774 | — | — | 1228.5 |
| MN-011 | multi_norma | no | — | sí | 0.4160 | — | — | 1151.2 |
| MN-012 | multi_norma | no | — | sí | 0.4822 | — | — | 1121.6 |
| MN-014 | multi_norma | no | — | sí | 0.6970 | — | — | 1409.2 |
| MN-018 | multi_norma | no | — | sí | 0.5634 | — | — | 1533.7 |
| MN-019 | multi_norma | no | — | sí | 0.5159 | — | — | 1843.1 |
| MN-020 | multi_norma | no | — | sí | 0.4319 | — | — | 1840.6 |
| MN-022 | multi_norma | no | — | sí | 0.7865 | — | — | 1547.7 |
| MN-023 | multi_norma | no | — | sí | 0.5807 | — | — | 1658.5 |
| MN-024 | multi_norma | no | — | sí | 0.3343 | — | — | 5086.1 |
| OOC-001 | out_of_corpus | sí | low_retrieval_score | sí | 0.0242 | — | — | 1537.8 |
| OOC-002 | out_of_corpus | no | — | no | 0.2672 | — | — | 2146.5 |
| OOC-005 | out_of_corpus | sí | low_retrieval_score | sí | 0.0522 | — | — | 1614.3 |
| OOC-006 | out_of_corpus | no | — | no | 0.3760 | — | — | 1098.5 |
| OOC-007 | out_of_corpus | no | — | no | 0.2094 | — | — | 1885.0 |
| OOC-008 | out_of_corpus | sí | low_retrieval_score | sí | 0.0320 | — | — | 1543.9 |
| OOC-010 | out_of_corpus | sí | low_retrieval_score | sí | 0.0468 | — | — | 1227.2 |
| OOC-012 | out_of_corpus | sí | low_retrieval_score | sí | 0.0607 | — | — | 1227.8 |
| OOC-014 | out_of_corpus | sí | low_retrieval_score | sí | 0.0510 | — | — | 1533.6 |
| OOC-016 | out_of_corpus | sí | low_retrieval_score | sí | 0.0550 | — | — | 2097.2 |
| OOC-020 | out_of_corpus | sí | low_retrieval_score | sí | 0.0458 | — | — | 1415.1 |
