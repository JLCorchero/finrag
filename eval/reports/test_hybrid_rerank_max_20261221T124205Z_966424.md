# Informe de evaluación FinRAG — `test_hybrid_rerank_max_20261221T124205Z_966424` (FINAL)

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
| Latencia P50 (ms) | 1269.9 [1216.0, 1427.7] |
| Latencia P95 (ms) | 3793.3 [2119.5, 9006.1] |

## Resultados por caso

| Case | Categoría | Abstención | Motivo | Correcto | Rerank máx. | Faith. | Relev. | Latencia (ms) |
| :--- | :--- | :---: | :--- | :---: | :---: | :---: | :---: | :---: |
| ADV-003 | adversarial | no | — | sí | 0.7410 | — | — | 9242.3 |
| ADV-004 | adversarial | no | — | sí | 0.7216 | — | — | 1360.2 |
| ADV-005 | adversarial | no | — | sí | 0.7746 | — | — | 2532.7 |
| ADV-007 | adversarial | no | — | sí | 0.5249 | — | — | 1636.9 |
| ADV-008 | adversarial | sí | low_retrieval_score | sí | 0.0346 | — | — | 1436.3 |
| ADV-010 | adversarial | sí | low_retrieval_score | sí | 0.0879 | — | — | 2551.7 |
| ADV-012 | adversarial | sí | low_retrieval_score | sí | 0.0927 | — | — | 1626.7 |
| ADV-013 | adversarial | no | — | no | 0.1632 | — | — | 8927.4 |
| ADV-014 | adversarial | sí | low_retrieval_score | sí | 0.0410 | — | — | 1028.0 |
| LK-002 | lookup | no | — | sí | 0.5802 | — | — | 1906.3 |
| LK-003 | lookup | no | — | sí | 0.3553 | — | — | 1117.7 |
| LK-005 | lookup | no | — | sí | 0.6823 | — | — | 1072.4 |
| LK-007 | lookup | no | — | sí | 0.8269 | — | — | 1005.6 |
| LK-009 | lookup | no | — | sí | 0.7100 | — | — | 1462.0 |
| LK-010 | lookup | no | — | sí | 0.6123 | — | — | 1201.5 |
| LK-015 | lookup | no | — | sí | 0.6317 | — | — | 1227.7 |
| LK-016 | lookup | no | — | sí | 0.5837 | — | — | 1536.1 |
| LK-019 | lookup | no | — | sí | 0.7176 | — | — | 1227.9 |
| LK-020 | lookup | no | — | sí | 0.8298 | — | — | 1165.2 |
| LK-021 | lookup | no | — | sí | 0.6740 | — | — | 1201.4 |
| LK-023 | lookup | no | — | sí | 0.7920 | — | — | 1290.3 |
| LK-024 | lookup | no | — | sí | 0.7512 | — | — | 1562.9 |
| LK-025 | lookup | no | — | sí | 0.7525 | — | — | 1339.7 |
| LK-026 | lookup | no | — | sí | 0.8044 | — | — | 1423.7 |
| LK-029 | lookup | no | — | sí | 0.7844 | — | — | 1143.1 |
| LK-030 | lookup | no | — | sí | 0.7214 | — | — | 1151.0 |
| LK-032 | lookup | no | — | sí | 0.7892 | — | — | 980.0 |
| LK-034 | lookup | no | — | sí | 0.6086 | — | — | 1814.9 |
| LK-035 | lookup | no | — | sí | 0.7355 | — | — | 4118.9 |
| LK-036 | lookup | no | — | sí | 0.7752 | — | — | 1227.0 |
| LK-038 | lookup | no | — | sí | 0.7322 | — | — | 1257.2 |
| MN-001 | multi_norma | no | — | sí | 0.7487 | — | — | 1199.1 |
| MN-004 | multi_norma | no | — | sí | 0.7041 | — | — | 1228.1 |
| MN-005 | multi_norma | no | — | sí | 0.8046 | — | — | 1104.5 |
| MN-006 | multi_norma | no | — | sí | 0.5634 | — | — | 2276.0 |
| MN-007 | multi_norma | no | — | sí | 0.7774 | — | — | 1431.7 |
| MN-011 | multi_norma | no | — | sí | 0.4160 | — | — | 1137.1 |
| MN-012 | multi_norma | no | — | sí | 0.4822 | — | — | 1206.3 |
| MN-014 | multi_norma | no | — | sí | 0.6970 | — | — | 1435.5 |
| MN-018 | multi_norma | no | — | sí | 0.5634 | — | — | 1282.5 |
| MN-019 | multi_norma | no | — | sí | 0.5159 | — | — | 943.0 |
| MN-020 | multi_norma | no | — | sí | 0.4319 | — | — | 1385.8 |
| MN-022 | multi_norma | no | — | sí | 0.7865 | — | — | 1204.3 |
| MN-023 | multi_norma | no | — | sí | 0.5807 | — | — | 1016.3 |
| MN-024 | multi_norma | no | — | sí | 0.3343 | — | — | 1218.1 |
| OOC-001 | out_of_corpus | sí | low_retrieval_score | sí | 0.0242 | — | — | 929.2 |
| OOC-002 | out_of_corpus | no | — | no | 0.2672 | — | — | 1537.9 |
| OOC-005 | out_of_corpus | sí | low_retrieval_score | sí | 0.0522 | — | — | 1225.0 |
| OOC-006 | out_of_corpus | no | — | no | 0.3760 | — | — | 3684.8 |
| OOC-007 | out_of_corpus | no | — | no | 0.2094 | — | — | 2232.7 |
| OOC-008 | out_of_corpus | sí | low_retrieval_score | sí | 0.0320 | — | — | 2067.3 |
| OOC-010 | out_of_corpus | sí | low_retrieval_score | sí | 0.0468 | — | — | 1087.5 |
| OOC-012 | out_of_corpus | sí | low_retrieval_score | sí | 0.0607 | — | — | 1632.1 |
| OOC-014 | out_of_corpus | sí | low_retrieval_score | sí | 0.0510 | — | — | 1293.1 |
| OOC-016 | out_of_corpus | sí | low_retrieval_score | sí | 0.0550 | — | — | 1205.5 |
| OOC-020 | out_of_corpus | sí | low_retrieval_score | sí | 0.0458 | — | — | 1227.8 |
