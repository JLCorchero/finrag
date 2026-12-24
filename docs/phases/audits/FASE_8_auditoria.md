# Fase 8 — Auditorías

Todas en sesión limpia y solo lectura, por un modelo distinto del autor de cada ticket. Sin hallazgos P0.

| Alcance | Veredicto | Hallazgos | Resolución |
|---|---|---|---|
| T8.2 | Aprobado con observaciones | 1 P1: el registro decía dos pasadas de MN-022 y fueron tres; varios P2 de documentación | Corregido en `b4cb412` y `16e4080`; reverificado |
| T8.1 y T8.6 | Aprobados con observaciones | 6 P2 | 3 corregidos en T8.7; 3 documentados como limitaciones |
| T8.3, T8.4, T8.5 y T8.6b | Aprobados (T8.3, T8.4 y T8.5, con observaciones) | 1 P1: omisiones en el ejemplo de prácticas prohibidas; 8 P2 y contraste de las barras | P1: aviso en la interfaz por decisión del usuario. MiCA: misma decisión. Resto corregido en T8.7, salvo el test de fuga del prompt, que solo busca fragmentos literales |
| T8.7 | Aprobado con observaciones | 4 P2: dos huecos en los tests (desplazamiento repetido y foco caído en `body`), un caso marginal de la interfaz y estilos sin test | Documentados en el entregable. El foco tras un 429, la fila móvil y los contrastes se comprobaron en Chrome |

**Incidencia:** la auditoría de T8.7 escribió por error en la caché de Vitest (ignorada por Git) y la limpió. Después se
repitieron los tests de frontend sin caché.
