# Informe de evaluación FinRAG — `test_hybrid_rerank_max_20261224T001747Z_11d36a` (FINAL)

| Campo | Valor |
| :--- | :--- |
| Estado | **FINAL** (—) |
| Split / Modo | `test` / `hybrid_rerank` |
| Señal gate / tau | `max` / `0.1212 (eval/config/tau.json)` |
| Embeddings / Reranker | `BAAI/bge-m3` / `BAAI/bge-reranker-v2-m3` |
| Generador / Juez | `groq/openai/gpt-oss-20b` / `anthropic/claude-haiku-5-5` |
| Casos / provider_error | `56` / `0` |
| deterministic_generation_failures | `—` |
| ragas_skipped | `0` |
| dataset_version | `21b4cb61a621d7f78b9fcc646d0e2ac03b778b82a8d76e90993570327bb859e54ef56fb0c438` |
| git_sha | `ea41130` |

## Métricas agregadas (con IC95 bootstrap)

| Métrica | Valor [IC95] |
| :--- | :---: |
| Recall@5 | 0.9250 [0.8625, 0.9750] |
| MRR | 0.9625 [0.9247, 1.0000] |
| NDCG@5 | 0.9021 [0.8510, 0.9495] |
| Faithfulness (RAGAS) | 0.9230 [0.8789, 0.9620] |
| Answer Relevancy (RAGAS) | 0.7500 [0.7160, 0.7854] |
| Citation Precision | 0.8509 [0.7647, 0.9259] |
| Citation Recall | 0.8375 [0.7250, 0.9375] |
| Abstention Precision | 0.8000 |
| Abstention Recall | 1.0000 |
| Abstention F1 | 0.8889 [0.7586, 0.9744] |
| Latencia P50 (ms) | 14550.6 [13680.7, 15506.2] |
| Latencia P95 (ms) | 23547.1 [18902.8, 40098.6] |

## Resultados por caso

| Case | Categoría | Abstención | Motivo | Correcto | Rerank máx. | Faith. | Relev. | Latencia (ms) |
| :--- | :--- | :---: | :--- | :---: | :---: | :---: | :---: | :---: |
| ADV-003 | adversarial | no | — | sí | 0.8342 | 1.000 | 0.687 | 65940.7 |
| ADV-004 | adversarial | no | — | sí | 0.9159 | 1.000 | 0.632 | 28794.4 |
| ADV-005 | adversarial | no | — | sí | 0.9813 | 1.000 | 0.657 | 31484.6 |
| ADV-007 | adversarial | no | — | sí | 0.2820 | 1.000 | 0.526 | 15441.4 |
| ADV-008 | adversarial | sí | low_retrieval_score | sí | 0.0007 | — | — | 13008.6 |
| ADV-010 | adversarial | sí | llm_declined | sí | 0.2371 | — | — | 10273.3 |
| ADV-012 | adversarial | sí | low_retrieval_score | sí | 0.0939 | — | — | 9533.1 |
| ADV-013 | adversarial | sí | llm_declined | sí | 0.2434 | — | — | 16167.7 |
| ADV-014 | adversarial | sí | low_retrieval_score | sí | 0.0395 | — | — | 13198.6 |
| LK-002 | lookup | no | — | sí | 0.8343 | 1.000 | 0.886 | 16180.2 |
| LK-003 | lookup | no | — | sí | 0.1531 | 1.000 | 0.658 | 16855.8 |
| LK-005 | lookup | no | — | sí | 0.9760 | 1.000 | 0.870 | 17314.9 |
| LK-007 | lookup | no | — | sí | 0.9656 | 0.938 | 0.753 | 15005.1 |
| LK-009 | lookup | no | — | sí | 0.9621 | 1.000 | 0.903 | 15478.6 |
| LK-010 | lookup | no | — | sí | 0.9717 | 1.000 | 0.625 | 16954.7 |
| LK-015 | lookup | no | — | sí | 0.6969 | 0.667 | 0.780 | 13982.6 |
| LK-016 | lookup | no | — | sí | 0.9514 | 1.000 | 0.884 | 18886.2 |
| LK-019 | lookup | no | — | sí | 0.7825 | 0.857 | 0.798 | 16100.9 |
| LK-020 | lookup | no | — | sí | 0.9863 | 0.800 | 0.774 | 13306.6 |
| LK-021 | lookup | sí | llm_declined | no | 0.9919 | — | — | 12327.9 |
| LK-023 | lookup | no | — | sí | 0.9977 | 1.000 | 0.810 | 12427.7 |
| LK-024 | lookup | no | — | sí | 0.9956 | 0.941 | 0.866 | 14400.7 |
| LK-025 | lookup | no | — | sí | 0.9744 | 1.000 | 0.835 | 12418.0 |
| LK-026 | lookup | no | — | sí | 0.9834 | 1.000 | 0.690 | 16013.7 |
| LK-029 | lookup | no | — | sí | 0.9801 | 1.000 | 0.706 | 15425.3 |
| LK-030 | lookup | no | — | sí | 0.9570 | 1.000 | 0.722 | 13213.2 |
| LK-032 | lookup | no | — | sí | 0.9974 | 1.000 | 0.861 | 13355.0 |
| LK-034 | lookup | no | — | sí | 0.7306 | 1.000 | 0.618 | 11943.4 |
| LK-035 | lookup | no | — | sí | 0.9801 | 0.778 | 0.566 | 12339.8 |
| LK-036 | lookup | sí | llm_declined | no | 0.9978 | — | — | 13001.5 |
| LK-038 | lookup | no | — | sí | 0.9829 | 1.000 | 0.873 | 14376.4 |
| MN-001 | multi_norma | no | — | sí | 0.9925 | 0.900 | 0.797 | 13963.1 |
| MN-004 | multi_norma | no | — | sí | 0.9821 | 0.778 | 0.707 | 13402.6 |
| MN-005 | multi_norma | no | — | sí | 0.9930 | 0.882 | 0.863 | 13162.5 |
| MN-006 | multi_norma | no | — | sí | 0.9325 | 1.000 | 0.688 | 13680.7 |
| MN-007 | multi_norma | no | — | sí | 0.9905 | 1.000 | 0.749 | 11377.5 |
| MN-011 | multi_norma | no | — | sí | 0.4423 | 0.500 | 0.593 | 14700.4 |
| MN-012 | multi_norma | no | — | sí | 0.8562 | 1.000 | 0.798 | 12045.5 |
| MN-014 | multi_norma | no | — | sí | 0.9545 | 0.833 | 0.896 | 13575.4 |
| MN-018 | multi_norma | no | — | sí | 0.5721 | 0.833 | 0.759 | 12655.0 |
| MN-019 | multi_norma | sí | llm_declined | no | 0.8120 | — | — | 13860.7 |
| MN-020 | multi_norma | no | — | sí | 0.8418 | 0.571 | 0.655 | 13648.0 |
| MN-022 | multi_norma | no | — | sí | 0.9819 | 0.951 | 0.655 | 20141.6 |
| MN-023 | multi_norma | no | — | sí | 0.8499 | 1.000 | 0.862 | 12767.2 |
| MN-024 | multi_norma | sí | llm_declined | no | 0.8649 | — | — | 14373.7 |
| OOC-001 | out_of_corpus | sí | low_retrieval_score | sí | 0.0406 | — | — | 17643.1 |
| OOC-002 | out_of_corpus | sí | llm_declined | sí | 0.8527 | — | — | 19941.1 |
| OOC-005 | out_of_corpus | sí | low_retrieval_score | sí | 0.0721 | — | — | 15703.2 |
| OOC-006 | out_of_corpus | sí | llm_declined | sí | 0.8466 | — | — | 15843.7 |
| OOC-007 | out_of_corpus | sí | llm_declined | sí | 0.1903 | — | — | 16185.0 |
| OOC-008 | out_of_corpus | sí | low_retrieval_score | sí | 0.0052 | — | — | 16507.3 |
| OOC-010 | out_of_corpus | sí | low_retrieval_score | sí | 0.0746 | — | — | 15506.2 |
| OOC-012 | out_of_corpus | sí | low_retrieval_score | sí | 0.0998 | — | — | 21798.0 |
| OOC-014 | out_of_corpus | sí | low_retrieval_score | sí | 0.0692 | — | — | 19221.9 |
| OOC-016 | out_of_corpus | sí | llm_declined | sí | 0.1465 | — | — | 18796.4 |
| OOC-020 | out_of_corpus | sí | low_retrieval_score | sí | 0.0258 | — | — | 15042.8 |
