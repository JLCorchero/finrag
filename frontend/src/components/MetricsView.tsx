import { useEffect, useRef, useState } from "react"

import { getEvalSummary } from "@/api/client"
import type { AblationRow } from "@/api/types"
import { formatRatio, formatSecondsValue } from "@/lib/format"
import { findServedRow } from "@/lib/headline"

type MetricsViewProps = {
  fetchImpl?: typeof fetch
}

type LoadState =
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | { kind: "ready"; rows: AblationRow[] }

type Report = NonNullable<AblationRow["report"]>

type MetricColumn = {
  header: string
  value: (report: Report) => number | null | undefined
  format: (value: number | null | undefined) => string
}

function ratioColumn(header: string, value: MetricColumn["value"]): MetricColumn {
  return { header, value, format: (ratio) => formatRatio(ratio) }
}

function latencyColumn(header: string, value: MetricColumn["value"]): MetricColumn {
  return { header, value, format: (ms) => formatSecondsValue(ms) }
}

const LATENCY_COLUMNS = [
  latencyColumn("Latencia p50 (s)", (report) => report.latency?.p50_ms),
  latencyColumn("Latencia p95 (s)", (report) => report.latency?.p95_ms),
]

const METRIC_COLUMNS: MetricColumn[] = [
  ratioColumn("Recall@5", (report) => report.retrieval.recall_at_5),
  ratioColumn("MRR", (report) => report.retrieval.mrr),
  ratioColumn("NDCG@5", (report) => report.retrieval.ndcg_at_5),
  ratioColumn("Faithfulness", (report) => report.generation?.faithfulness),
  ratioColumn("Answer Relevancy", (report) => report.generation?.answer_relevancy),
  ratioColumn("Citation P", (report) => report.generation?.citation_precision),
  ratioColumn("Citation R", (report) => report.generation?.citation_recall),
  ratioColumn("Abstention F1", (report) => report.abstention?.f1),
  ...LATENCY_COLUMNS,
]

const LEVEL_TITLES = {
  A: "Nivel A: búsqueda de artículos y umbral de abstención",
  B: "Nivel B: respuesta completa",
} as const

// Mismos nombres que las cabeceras de las tablas.
const GLOSSARY: { term: string; definition: string }[] = [
  {
    term: "Recall@5",
    definition: "proporción de los artículos esperados que aparecen entre los 5 primeros.",
  },
  {
    term: "MRR",
    definition:
      "según la posición del primer artículo correcto: 1 si sale el primero, 0,5 si sale el segundo; se hace la media.",
  },
  {
    term: "NDCG@5",
    definition:
      "calidad del orden de los 5 primeros: sube cuanto más arriba salen los artículos esperados.",
  },
  {
    term: "Faithfulness",
    definition:
      "proporción de la respuesta que se apoya en el texto recuperado, según un modelo juez.",
  },
  {
    term: "Answer Relevancy",
    definition: "cuánto se ajusta la respuesta a la pregunta, según un modelo juez.",
  },
  {
    term: "Citation P",
    definition: "precisión: proporción de los artículos citados que son los esperados.",
  },
  {
    term: "Citation R",
    definition: "exhaustividad: proporción de los artículos esperados que se citan.",
  },
  {
    term: "Abstention F1",
    definition:
      "acierto al decidir cuándo no responder: baja si se abstiene de más o si responde cuando no debe.",
  },
  {
    term: "Latencia p50 (s)",
    definition: "la mitad de las consultas tarda como mucho estos segundos.",
  },
  {
    term: "Latencia p95 (s)",
    definition: "el 95 % de las consultas tarda como mucho estos segundos.",
  },
  { term: "Gate τ", definition: "relevancia mínima exigida para responder." },
]

function hasValue(column: MetricColumn, reports: Report[]): boolean {
  return reports.some((report) => column.value(report) != null)
}

function reportsOf(rows: AblationRow[]): Report[] {
  return rows.flatMap((row) => (row.report ? [row.report] : []))
}

const SUPERSCRIPT = ["⁰", "¹", "²", "³", "⁴", "⁵", "⁶", "⁷", "⁸", "⁹"]

// Las notas se numeran con superíndices Unicode: así la fila incompleta no muestra dígitos.
function superscript(n: number): string {
  return String(n)
    .split("")
    .map((digit) => SUPERSCRIPT[Number(digit)])
    .join("")
}

function errorMessage(error: { kind: string; message?: string }): string {
  return error.kind === "unavailable" && error.message
    ? error.message
    : "No se pudieron cargar las métricas."
}

function MetricsTable({ nivel, rows }: { nivel: "A" | "B"; rows: AblationRow[] }) {
  const notes = rows.filter((row) => row.nota)
  const noteNumber = (row: AblationRow) => notes.indexOf(row) + 1
  const served = findServedRow(rows, nivel)
  const reports = reportsOf(rows)
  // Sin ningún informe en el nivel se muestran todas: la celda «pendiente» necesita columnas.
  const columns =
    reports.length > 0
      ? METRIC_COLUMNS.filter((column) => hasValue(column, reports))
      : METRIC_COLUMNS

  return (
    <div
      aria-label={`Tabla del nivel ${nivel}, desplazable horizontalmente`}
      className="overflow-x-auto rounded-md border border-[#d5dfdc]"
      role="region"
      tabIndex={0}
    >
      <table className="min-w-full border-collapse text-left text-sm tabular-nums">
        <caption className="px-3 py-2 text-left text-sm font-semibold text-[#183238]">
          {LEVEL_TITLES[nivel]}
        </caption>
        <thead className="bg-[#f3f6f4] text-xs text-[#526561]">
          <tr>
            <th className="px-3 py-2 font-semibold" scope="col">
              Fila
            </th>
            <th className="px-3 py-2 font-semibold" scope="col">
              Configuración
            </th>
            {columns.map((column) => (
              <th className="px-3 py-2 text-right font-semibold" key={column.header} scope="col">
                {column.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const report = row.report
            const marker = row.nota ? (
              <a
                aria-label={`Nota ${noteNumber(row)} del nivel ${nivel}`}
                className="text-[#287267] underline-offset-2 hover:underline"
                href={`#nota-${nivel}-${noteNumber(row)}`}
              >
                {superscript(noteNumber(row))}
              </a>
            ) : null

            return (
              <tr
                className={`border-t border-[#e4ebe8] align-top${row === served ? " bg-[#eef5f3]" : ""}`}
                key={`${row.nivel}-${row.fila}`}
              >
                <th className="px-3 py-2 font-mono text-xs font-semibold" scope="row">
                  {row.fila}
                  {marker && <span className="ml-0.5 text-sm">{marker}</span>}
                </th>
                <td className="px-3 py-2">
                  <span className="mr-2 font-medium text-[#183238]">{row.etiqueta}</span>
                  {row === served && (
                    <span className="inline-block whitespace-nowrap rounded border border-[#287267] bg-white px-1.5 text-xs font-semibold text-[#287267]">
                      Servida en la demo
                    </span>
                  )}
                  {report && (
                    <span className="mt-0.5 block text-xs text-[#526561]">
                      {[
                        report.mode,
                        report.reranker_model,
                        report.reranker_backend,
                        report.llm_model,
                      ]
                        .filter((value): value is string => Boolean(value))
                        .join(" · ")}
                    </span>
                  )}
                </td>
                {report ? (
                  columns.map((column) => (
                    <td className="px-3 py-2 text-right" key={column.header}>
                      {column.format(column.value(report))}
                    </td>
                  ))
                ) : (
                  <td className="px-3 py-2 text-center italic text-[#526561]" colSpan={columns.length}>
                    pendiente
                  </td>
                )}
              </tr>
            )
          })}
        </tbody>
      </table>
      {notes.length > 0 && (
        <ol className="list-none space-y-1 [overflow-wrap:anywhere] border-t border-[#e4ebe8] px-3 py-2 text-xs text-[#526561]">
          {notes.map((row) => (
            <li id={`nota-${nivel}-${noteNumber(row)}`} key={`${row.nivel}-${row.fila}`}>
              <span>{noteNumber(row)}.</span> {row.nota}
            </li>
          ))}
        </ol>
      )}
    </div>
  )
}

export function MetricsView({ fetchImpl }: MetricsViewProps) {
  const [state, setState] = useState<LoadState>({ kind: "loading" })
  const started = useRef(false)

  const load = async () => {
    setState({ kind: "loading" })
    const result = await getEvalSummary({ fetchImpl })
    if (result.ok) {
      setState({ kind: "ready", rows: result.data })
    } else {
      setState({ kind: "error", message: errorMessage(result.error) })
    }
  }

  // Primera carga al montar: el ref evita que StrictMode duplique la petición.
  useEffect(() => {
    if (started.current) return
    started.current = true
    void load()
  }, [])

  if (state.kind === "loading") {
    return (
      <p role="status" className="px-5 py-6 text-sm text-[#526561]">
        Cargando métricas…
      </p>
    )
  }

  if (state.kind === "error") {
    return (
      <div role="alert" className="flex flex-wrap items-center gap-3 px-5 py-6 text-sm text-[#8a2f2f]">
        <span>{state.message}</span>
        <button
          className="rounded-md border border-[#287267] px-3 py-1.5 font-medium text-[#287267] hover:bg-[#eef5f3]"
          onClick={() => void load()}
          type="button"
        >
          Reintentar
        </button>
      </div>
    )
  }

  const rowsA = state.rows.filter((row) => row.nivel === "A")
  const rowsB = state.rows.filter((row) => row.nivel === "B")
  const firstFinal = state.rows.find((row) => row.status === "final" && row.report)?.report
  const reports = reportsOf(state.rows)
  const showsLatency = LATENCY_COLUMNS.some((column) => hasValue(column, reports))
  const showsRemoteNote =
    showsLatency && reports.some((report) => report.reranker_backend === "openrouter")

  return (
    <div className="space-y-6 px-5 py-5">
      {firstFinal && (
        <p className="max-w-4xl text-sm leading-6 text-[#294441]">
          Comparamos varias configuraciones con las mismas {firstFinal.n_cases} preguntas de prueba
          (ablation study). Salvo la latencia, los valores van de 0 a 1 y más alto es mejor.
        </p>
      )}
      {rowsA.length > 0 && <MetricsTable nivel="A" rows={rowsA} />}
      {rowsB.length > 0 && <MetricsTable nivel="B" rows={rowsB} />}
      {state.rows.length === 0 && (
        <p className="text-sm text-[#526561]">No hay filas en el resumen de evaluación.</p>
      )}
      {state.rows.length > 0 && (
        <section aria-labelledby="titulo-glosario">
          <h3 className="text-sm font-semibold text-[#183238]" id="titulo-glosario">
            Qué significa cada métrica
          </h3>
          <dl className="mt-2 grid gap-x-8 gap-y-2 text-xs leading-5 text-[#526561] md:grid-cols-2">
            {GLOSSARY.map(({ term, definition }) => (
              <div key={term}>
                <dt className="inline font-semibold text-[#294441]">{term}</dt>:{" "}
                <dd className="inline">{definition}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}
      <footer className="space-y-1 border-t border-[#e4ebe8] pt-3 text-xs text-[#526561]">
        {firstFinal && (
          <p>
            Conjunto de prueba ({firstFinal.split}): {firstFinal.n_cases} casos · versión{" "}
            <span title={firstFinal.dataset_version}>{firstFinal.dataset_version.slice(0, 12)}</span>
          </p>
        )}
        {showsLatency && (
          <p>
            Latencias medidas en una CPU local durante la evaluación; en el nivel B incluyen aciertos
            de caché del LLM. No son las de la demo en vivo.
          </p>
        )}
        {showsRemoteNote && (
          <p>Las filas con reranker remoto incluyen la llamada de red al proveedor.</p>
        )}
        <p>Fuente: informes finales de eval/reports</p>
      </footer>
    </div>
  )
}
