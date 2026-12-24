import type { AblationRow } from "@/api/types"

export type HeadlineMetrics = {
  recallAt5: number | null
  abstentionF1: number | null
}

// Criterio único de fila servida: lo usan las cifras clave y la tabla de métricas.
export function findServedRow(rows: AblationRow[], nivel: "A" | "B"): AblationRow | undefined {
  return rows.find(
    (row) => row.nivel === nivel && row.status === "final" && row.nota === "Configuración servida",
  )
}

export function selectHeadlineMetrics(rows: AblationRow[]): HeadlineMetrics {
  const servedA = findServedRow(rows, "A")
  const servedB = findServedRow(rows, "B")

  return {
    recallAt5: servedA?.report?.retrieval.recall_at_5 ?? null,
    abstentionF1: servedB?.report?.abstention?.f1 ?? null,
  }
}
