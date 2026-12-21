# Propuesta de calibración de τ — `cohere/rerank-5-pro` (`openrouter`)

| Métrica | Valor |
| :--- | :--- |
| Reranker | `cohere/rerank-5-pro` (openrouter) |
| Señal elegida | `max` |
| `top_k` candidatos | `10` |
| Recall@5 medio por `top_k` | `k=10`: 0.9062 |
| `tau_logit` (mediana CV-5) | `-1.858052` |
| `tau` (`sigmoid(tau_logit)`) | `0.134930` |
| `tau_logit` global (cordura) | `-1.858052` (F1 = 1.0000) |
| `calibration_f1` (F1 con la mediana CV-5) | `1.0` |
| Varianza / Rango τ (folds) | `0.0304` / `0.4581` |
| `unstable` (> 2.0) | no |
| F1 por fold | 1.0000, 1.0000, 0.6667, 1.0000, 1.0000 |
| τ por fold (logits) | -1.8890, -1.8581, -1.4308, -1.8581, -1.8581 |
| Tasa de saturación (> 0.999) | `0.0%` (answer: 0.0%, abstain: 0.0%) |
| Casos (`in_tau_calibration`) | `21` |
| `dataset_version` | `21b4cb61a621d7f7…` |
| `git_sha` | `unknown` |

## Histograma de logits por clase

| Rango de logit | Contestables (`answer`) | Fuera de corpus (`abstain`) |
| :--- | :---: | :---: |
| [-12.0, -8.0) | 0 | 0 |
| [-8.0, -4.0) | 0 | 1 |
| [-4.0, -2.0) | 0 | 2 |
| [-2.0, 0.0) | 4 | 2 |
| [0.0, 2.0) | 12 | 0 |
| [2.0, 4.0) | 0 | 0 |
| [4.0, 8.0) | 0 | 0 |
| [8.0, 12.0) | 0 | 0 |
