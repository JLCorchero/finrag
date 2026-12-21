# Propuesta de calibración de τ — `cohere/rerank-5-fast` (`openrouter`)

| Métrica | Valor |
| :--- | :--- |
| Reranker | `cohere/rerank-5-fast` (openrouter) |
| Señal elegida | `max` |
| `top_k` candidatos | `10` |
| Recall@5 medio por `top_k` | `k=10`: 0.9062 |
| `tau_logit` (mediana CV-5) | `-1.707970` |
| `tau` (`sigmoid(tau_logit)`) | `0.153427` |
| `tau_logit` global (cordura) | `-1.707970` (F1 = 1.0000) |
| `calibration_f1` (F1 con la mediana CV-5) | `1.0` |
| Varianza / Rango τ (folds) | `0.0014` / `0.1125` |
| `unstable` (> 2.0) | no |
| F1 por fold | 1.0000, 1.0000, 1.0000, 1.0000, 1.0000 |
| τ por fold (logits) | -1.7404, -1.7080, -1.6279, -1.7080, -1.7080 |
| Tasa de saturación (> 0.999) | `0.0%` (answer: 0.0%, abstain: 0.0%) |
| Casos (`in_tau_calibration`) | `21` |
| `dataset_version` | `21b4cb61a621d7f7…` |
| `git_sha` | `unknown` |

## Histograma de logits por clase

| Rango de logit | Contestables (`answer`) | Fuera de corpus (`abstain`) |
| :--- | :---: | :---: |
| [-12.0, -8.0) | 0 | 0 |
| [-8.0, -4.0) | 0 | 0 |
| [-4.0, -2.0) | 0 | 5 |
| [-2.0, 0.0) | 4 | 0 |
| [0.0, 2.0) | 12 | 0 |
| [2.0, 4.0) | 0 | 0 |
| [4.0, 8.0) | 0 | 0 |
| [8.0, 12.0) | 0 | 0 |
