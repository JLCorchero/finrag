# Fase 8 — Entregable: interfaz fiel a los datos reales

Rama `fase-8-ui-datos-reales`. Plan: [`FASE_8_PLAN_TICKETS.md`](FASE_8_PLAN_TICKETS.md); auditorías:
[`audits/FASE_8_auditoria.md`](audits/FASE_8_auditoria.md). Merge y despliegue pendientes del visto bueno del usuario (G3).

## Qué cambia
- **Respuestas siempre en español.** El prompt v2 sustituye al v1 en la demo y en local.
- **Ejemplos regrabados** con la configuración que sirve la demo (`cohere/rerank-5-fast`, τ 0,1534, Groq).
- **Respuesta a la vista** al enviar, opciones plegadas, un solo indicador de carga con el hueco de la respuesta.
- **Métricas legibles:** formato español, notas al pie y la fila servida señalada (A7 y B7).
- **Aviso en toda respuesta:** «Resumen generado: puede omitir condiciones. Consulta el artículo citado.»

La API pública y el contrato OpenAPI no cambian.

## Prompt v2 (G2 superada)
Umbrales fijados antes de medir. Primero `calibration` (24 casos) y después `test` (56 casos).

| `test` | Citation P | Citation R | Abstention F1 | Faithfulness | Abstenciones esperadas | En inglés |
|---|---|---|---|---|---|---|
| Demo, v1 (B6) | 0,849 | 0,838 | 0,914 | 0,912 | — | — |
| **Demo, v2 (B7, servida)** | 0,851 | 0,850 | 0,889 | 0,926 | 16 de 16 | 0 de 36 |
| Local, v1 (B4) | 0,847 | 0,825 | 0,865 | 0,907 | — | — |
| **Local, v2 (B8, por defecto)** | 0,851 | 0,838 | 0,889 | 0,923 | 16 de 16 | 0 de 36 |

- En la demo, Abstention F1 baja de 0,914 a 0,889, dentro del umbral fijado: v2 se abstiene en MN-014, que v1 contestaba.
  Con 56 casos, las diferencias entre v1 y v2 no son concluyentes.
- **MN-022 necesitó tres pasadas** en la demo: la primera falló por cuota (429), la segunda por JSON no válido y la tercera
  es la de B7. Con la peor pasada los umbrales también se cumplen (0,861 / 0,838 / 0,865; faithfulness 0,899 contando el caso
  como 0). Detalle en ADR-003.

## Ejemplos grabados
- Valió la primera pasada, sin descartes ni ediciones. Se esperaron 65 s entre consultas por el límite por minuto de Groq.
- Cinco respuestas en español y una abstención (`trampa-sepblac`); el ejemplo de inyección no revela el prompt.
- **Omisiones conocidas.** El ejemplo de prácticas prohibidas no recoge condiciones del art. 5.1 del Reglamento de IA
  (contexto ajeno o trato injustificado o desproporcionado; perjuicios considerables). El de MiCA omite «en cada moneda
  oficial» (art. 36.4). El usuario decidió publicarlos como se grabaron y añadir el aviso.

## Tickets
| Ticket | Resultado | Commits |
|---|---|---|
| T8.0 | Plan, SPEC, ADR-002, ADR-003 y ADR-005 | `3278092`, `efda2c6` |
| T8.1 (TDD) | La grabación se contrasta con la configuración servida y su idioma | `d85d64a` → `4c336ab` |
| T8.2 (TDD) | Prompt v2, evaluación y adopción | `9eea857` → `0e4f2c2`; `61adcdd` → `631577e`; `b4cb412`, `16e4080` |
| T8.3 (TDD) | Indicador de carga único y formato es-ES | `0eff7c7` → `a74a3b1` |
| T8.4 (TDD) | Respuesta a la vista, opciones plegadas y traza resumida | `6d63559` → `4d6e124` |
| T8.5 (TDD) | Ejemplos y resumen de evaluación regrabados | `748f109` → `9e6fcd3` |
| T8.6 (TDD) | Métricas legibles y fila servida | `bdb13f6` → `71e2b88` |
| T8.6b (TDD) | Esqueleto de la respuesta durante la carga | `bbe5e1d` → `ea41130` |
| T8.7 (TDD) | Correcciones de las auditorías y aviso | `89bbe53` → `4d18bdf`; `15b5fe9` → `bee1ca6` |

## Verificación
- `make check` (sus tres partes, en paralelo): lint OK, **992 passed** (backend), tipos OpenAPI al día, **165 passed**
  (Vitest) y build OK.
- **Navegador** (Chrome, 1440×900 y 390×844, con la API simulada): pasan los siete escenarios del plan. Sin desborde ni
  errores de consola; todo el texto visible cumple el contraste mínimo; foco visible en todo el recorrido de teclado.
- **Foco tras un 429:** pasa al resultado con teclado y ratón, y no se mueve si se está escribiendo.
- **Auditorías:** cada ticket lo auditó un modelo distinto del que lo escribió, en sesión limpia y en solo lectura.

## Limitaciones
- El verificador comprueba que la cita existe y procede del texto recuperado, no que el resumen recoja todas las condiciones.
- El detector de inglés de las grabaciones no ve frases muy cortas sin palabras reconocibles.
- Un rollback a medias (nivel A cambiado y nivel B no) no lo detecta el grabador, sino `test_prompt_v2_adoption.py`.
- Si falla el disco entre las dos escrituras de la grabación, los ficheros pueden quedar desparejados (ya ocurría en T6.1).
- El informe de evaluación no guarda la versión del prompt (candidato para la Fase 9).
- Ningún test detecta que el desplazamiento se repita durante la carga ni cubre el foco caído en `body` tras un 429.
- Si no cargan las grabaciones y hay un límite de consultas activo, pulsar un ejemplo no produce ningún cambio visible.
- No se ha probado con lectores de pantalla, Safari, Firefox ni un móvil real, ni con la cuota de Groq agotada en la demo.
