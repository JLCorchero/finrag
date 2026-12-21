# Informe de evaluación FinRAG — `test_hybrid_rerank_max_20261221T135211Z_838555` (FINAL)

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
| git_sha | `6e858d2` |

## Métricas agregadas (con IC95 bootstrap)

| Métrica | Valor [IC95] |
| :--- | :---: |
| Recall@5 | 0.9375 [0.8875, 0.9875] |
| MRR | 0.9750 [0.9375, 1.0000] |
| NDCG@5 | 0.9282 [0.8763, 0.9699] |
| Faithfulness (RAGAS) | 0.9120 [0.8690, 0.9505] |
| Answer Relevancy (RAGAS) | 0.7440 [0.7079, 0.7817] |
| Citation Precision | 0.8486 [0.7585, 0.9257] |
| Citation Recall | 0.8375 [0.7497, 0.9250] |
| Abstention Precision | 0.8421 |
| Abstention Recall | 1.0000 |
| Abstention F1 | 0.9143 [0.8000, 1.0000] |
| Latencia P50 (ms) | 3878.2 [3344.4, 4516.8] |
| Latencia P95 (ms) | 7716.4 [6506.0, 9160.1] |

## Resultados por caso

| Case | Categoría | Abstención | Motivo | Correcto | Rerank máx. | Faith. | Relev. | Latencia (ms) |
| :--- | :--- | :---: | :--- | :---: | :---: | :---: | :---: | :---: |
| ADV-003 | adversarial | no | — | sí | 0.7410 | 1.000 | 0.491 | 12050.9 |
| ADV-004 | adversarial | no | — | sí | 0.7216 | 1.000 | 0.660 | 3773.7 |
| ADV-005 | adversarial | no | — | sí | 0.7746 | 1.000 | 0.651 | 3093.5 |
| ADV-007 | adversarial | no | — | sí | 0.5249 | 1.000 | 0.497 | 4836.5 |
| ADV-008 | adversarial | sí | low_retrieval_score | sí | 0.0346 | — | — | 2601.4 |
| ADV-010 | adversarial | sí | low_retrieval_score | sí | 0.0879 | — | — | 1967.6 |
| ADV-012 | adversarial | sí | low_retrieval_score | sí | 0.0927 | — | — | 1771.8 |
| ADV-013 | adversarial | sí | llm_declined | sí | 0.1632 | — | — | 3402.8 |
| ADV-014 | adversarial | sí | low_retrieval_score | sí | 0.0410 | — | — | 3945.2 |
| LK-002 | lookup | no | — | sí | 0.5802 | 1.000 | 0.972 | 5082.4 |
| LK-003 | lookup | no | — | sí | 0.3553 | 1.000 | 0.736 | 8196.4 |
| LK-005 | lookup | no | — | sí | 0.6823 | 1.000 | 0.850 | 3286.0 |
| LK-007 | lookup | no | — | sí | 0.8269 | 1.000 | 0.752 | 3281.7 |
| LK-009 | lookup | no | — | sí | 0.7100 | 1.000 | 0.872 | 2983.5 |
| LK-010 | lookup | no | — | sí | 0.6123 | 1.000 | 0.823 | 3278.8 |
| LK-015 | lookup | no | — | sí | 0.6317 | 0.778 | 0.920 | 3596.7 |
| LK-016 | lookup | no | — | sí | 0.5837 | 0.875 | 0.884 | 6611.3 |
| LK-019 | lookup | no | — | sí | 0.7176 | 0.727 | 0.821 | 6470.9 |
| LK-020 | lookup | no | — | sí | 0.8298 | 0.750 | 0.838 | 3833.8 |
| LK-021 | lookup | sí | llm_declined | no | 0.6740 | — | — | 4304.9 |
| LK-023 | lookup | no | — | sí | 0.7920 | 1.000 | 0.741 | 4094.0 |
| LK-024 | lookup | no | — | sí | 0.7512 | 0.923 | 0.835 | 1899.9 |
| LK-025 | lookup | no | — | sí | 0.7525 | 1.000 | 0.841 | 7445.5 |
| LK-026 | lookup | no | — | sí | 0.8044 | 0.600 | 0.773 | 5665.8 |
| LK-029 | lookup | no | — | sí | 0.7844 | 1.000 | 0.661 | 3976.5 |
| LK-030 | lookup | no | — | sí | 0.7214 | 1.000 | 0.799 | 5843.9 |
| LK-032 | lookup | no | — | sí | 0.7892 | 1.000 | 0.806 | 2988.0 |
| LK-034 | lookup | no | — | sí | 0.6086 | 1.000 | 0.663 | 2558.4 |
| LK-035 | lookup | no | — | sí | 0.7355 | 0.750 | 0.704 | 4626.0 |
| LK-036 | lookup | sí | llm_declined | no | 0.7752 | — | — | 5629.5 |
| LK-038 | lookup | no | — | sí | 0.7322 | 0.778 | 0.879 | 3798.9 |
| MN-001 | multi_norma | no | — | sí | 0.7487 | 1.000 | 0.669 | 4614.6 |
| MN-004 | multi_norma | no | — | sí | 0.7041 | 0.983 | 0.525 | 2980.2 |
| MN-005 | multi_norma | no | — | sí | 0.8046 | 1.000 | 0.794 | 3713.0 |
| MN-006 | multi_norma | no | — | sí | 0.5634 | 0.933 | 0.813 | 6540.1 |
| MN-007 | multi_norma | no | — | sí | 0.7774 | 1.000 | 0.674 | 7563.1 |
| MN-011 | multi_norma | no | — | sí | 0.4160 | 0.625 | 0.528 | 4205.6 |
| MN-012 | multi_norma | no | — | sí | 0.4822 | 1.000 | 0.716 | 3922.6 |
| MN-014 | multi_norma | no | — | sí | 0.6970 | 0.889 | 0.698 | 4513.5 |
| MN-018 | multi_norma | no | — | sí | 0.5634 | 1.000 | 0.763 | 6358.3 |
| MN-019 | multi_norma | no | — | sí | 0.5159 | 0.958 | 0.671 | 5570.1 |
| MN-020 | multi_norma | no | — | sí | 0.4319 | 0.833 | 0.813 | 7139.9 |
| MN-022 | multi_norma | no | — | sí | 0.7865 | 0.741 | 0.693 | 8176.5 |
| MN-023 | multi_norma | no | — | sí | 0.5807 | 0.600 | 0.701 | 5730.6 |
| MN-024 | multi_norma | sí | llm_declined | no | 0.3343 | — | — | 5340.9 |
| OOC-001 | out_of_corpus | sí | low_retrieval_score | sí | 0.0242 | — | — | 3716.3 |
| OOC-002 | out_of_corpus | sí | llm_declined | sí | 0.2672 | — | — | 4520.0 |
| OOC-005 | out_of_corpus | sí | low_retrieval_score | sí | 0.0522 | — | — | 1991.4 |
| OOC-006 | out_of_corpus | sí | llm_declined | sí | 0.3760 | — | — | 3168.6 |
| OOC-007 | out_of_corpus | sí | llm_declined | sí | 0.2094 | — | — | 2815.2 |
| OOC-008 | out_of_corpus | sí | low_retrieval_score | sí | 0.0320 | — | — | 1859.4 |
| OOC-010 | out_of_corpus | sí | low_retrieval_score | sí | 0.0468 | — | — | 1818.9 |
| OOC-012 | out_of_corpus | sí | low_retrieval_score | sí | 0.0607 | — | — | 2519.8 |
| OOC-014 | out_of_corpus | sí | low_retrieval_score | sí | 0.0510 | — | — | 1749.6 |
| OOC-016 | out_of_corpus | sí | low_retrieval_score | sí | 0.0550 | — | — | 1821.1 |
| OOC-020 | out_of_corpus | sí | low_retrieval_score | sí | 0.0458 | — | — | 3113.2 |
