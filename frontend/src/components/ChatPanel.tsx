import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent, type RefObject } from "react"

import type { FinRAGResponse, QueryRequest } from "@/api/types"
import { Button } from "@/components/ui/button"
import { ABSTENTION_LABELS, SLOW_AFTER_MS } from "@/lib/queryState"
import type { QueryState } from "@/lib/queryState"
import { formatRatio, formatSeconds } from "@/lib/format"
import { buildAnswerView } from "@/lib/citations"
import { EXAMPLE_PROMPTS } from "@/lib/examples"
import type { ExamplePrompt } from "@/lib/examples"
import { NORMA_OPTIONS, normaLabel } from "@/lib/normas"
import type { components } from "@/api/schema"

type Norma = components["schemas"]["Norma"]

const MODE_LABELS: Record<QueryRequest["mode"], string> = {
  hybrid_rerank: "Completa, con reordenación (reranker)",
  hybrid: "Híbrida: significado y palabras",
  dense: "Solo por significado (dense)",
}

// Anillo de foco: 3 px de grosor y 3 px de separación.
const FOCUS_RING_PX = 6

// Chrome no desplaza la fila si el ejemplo enfocado ya asoma: se ajusta solo su scrollLeft.
// Sin foco visible (ratón o dedo) no se mueve, para no perder la pulsación.
function revealInStrip(button: HTMLElement): void {
  const strip = button.parentElement
  if (!strip || !button.matches(":focus-visible")) return
  const start = strip.getBoundingClientRect().left + strip.clientLeft
  const end = start + strip.clientWidth
  const box = button.getBoundingClientRect()
  let delta = Math.max(0, box.right + FOCUS_RING_PX - end)
  // El borde izquierdo manda: un ejemplo más ancho que la fila queda alineado a la izquierda.
  delta = Math.min(delta, box.left - FOCUS_RING_PX - start)
  // Se redondea alejándose de cero para no recortar el anillo por una fracción de píxel.
  if (delta !== 0) strip.scrollLeft += delta > 0 ? Math.ceil(delta) : Math.floor(delta)
}

function optionsSummary(normas: Norma[], mode: QueryRequest["mode"]): string {
  const parts = ["Opciones"]
  for (const norma of NORMA_OPTIONS) {
    if (normas.includes(norma)) parts.push(normaLabel(norma))
  }
  if (mode !== "hybrid_rerank") parts.push(MODE_LABELS[mode])
  return parts.join(" · ")
}

type ChatPanelProps = {
  state: QueryState
  query: string
  normas: Norma[]
  mode: QueryRequest["mode"]
  selectedCitationId: string | null
  onQueryChange: (value: string) => void
  onNormasChange: (value: Norma[]) => void
  onModeChange: (value: QueryRequest["mode"]) => void
  onCitationSelect: (id: string) => void
  onSend: (query: string) => void
  onRetry: () => void
  onExample?: (example: ExamplePrompt) => void
  retryAt?: number | null
  resultRef?: RefObject<HTMLDivElement | null>
  announcement?: string
}

export function ChatPanel({
  state,
  query,
  normas,
  mode,
  selectedCitationId,
  onQueryChange,
  onNormasChange,
  onModeChange,
  onCitationSelect,
  onSend,
  onRetry,
  onExample,
  retryAt: retryAtOverride,
  resultRef,
  announcement = "",
}: ChatPanelProps) {
  const [now, setNow] = useState(Date.now)
  const internalResultRef = useRef<HTMLDivElement | null>(null)
  const activeResultRef = resultRef ?? internalResultRef
  const retryAt = retryAtOverride !== undefined
    ? retryAtOverride
    : state.kind === "error" && state.error.kind === "rate_limited"
      ? state.retryAt ?? null
      : null

  useEffect(() => {
    if (retryAt === null) return
    setNow(Date.now())
    const intervalId = window.setInterval(() => setNow(Date.now()), 250)
    return () => window.clearInterval(intervalId)
  }, [retryAt])

  const rateLimitSeconds =
    retryAt === null ? 0 : Math.max(0, Math.ceil((retryAt - now) / 1000))
  const canSubmit = Boolean(query.trim()) && rateLimitSeconds === 0

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (canSubmit) onSend(query)
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if ((event.metaKey || event.ctrlKey) && event.key === "Enter" && canSubmit) {
      event.preventDefault()
      onSend(query)
    }
  }

  const useExample = (example: ExamplePrompt) => {
    if (onExample) {
      onQueryChange(example.query)
      onExample(example)
      return
    }
    if (rateLimitSeconds > 0) return
    onQueryChange(example.query)
    onSend(example.query)
  }

  const focusResultAndRetry = () => {
    // Se enfoca antes de que "Repetir en vivo" o "Reintentar" se desmonten.
    activeResultRef.current?.focus({ preventScroll: true })
    onRetry()
  }

  const recorded =
    (state.kind === "answered" || state.kind === "abstained") && state.recorded
      ? state.recorded
      : null

  return (
    <div className="space-y-5 p-4 sm:p-6">
      <form className="space-y-4" onSubmit={handleSubmit}>
        <div>
          <label className="field-label" htmlFor="consulta">
            ¿Qué necesitas comprobar?
          </label>
          <textarea
            aria-describedby="consulta-proveedores"
            className="query-input mt-2"
            id="consulta"
            maxLength={2000}
            onChange={(event) => onQueryChange(event.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Formula una pregunta sobre las normas del corpus…"
            rows={2}
            value={query}
          />
          <div className="mt-2 flex items-center justify-between gap-3 text-xs text-[#526561]">
            <span>Ctrl/Cmd + Enter para consultar</span>
            <span aria-live="polite">{query.length}/2000</span>
          </div>
          <p className="mt-2 text-xs text-[#526561]" id="consulta-proveedores">
            Tu consulta se procesa en proveedores externos. No incluyas datos personales.
          </p>
        </div>

        <div className="options-row">
          <details className="options-disclosure">
            <summary className="options-summary">{optionsSummary(normas, mode)}</summary>
            <div className="space-y-4 pt-3">
              <fieldset>
                <legend className="field-label">Filtrar por normativa</legend>
                <div className="mt-2 flex flex-wrap gap-2">
                  {NORMA_OPTIONS.map((norma) => {
                    const active = normas.includes(norma)
                    return (
                      <button
                        aria-pressed={active}
                        className={`filter-chip ${active ? "filter-chip-active" : ""}`}
                        key={norma}
                        onClick={() =>
                          onNormasChange(
                            active ? normas.filter((item) => item !== norma) : [...normas, norma],
                          )
                        }
                        type="button"
                      >
                        {normaLabel(norma)}
                      </button>
                    )
                  })}
                </div>
                <p className="mt-2 text-xs leading-5 text-[#526561]">
                  RTS: normas técnicas de regulación. CBE: Circular del Banco de España.
                </p>
              </fieldset>

              <div className="min-w-0">
                <label className="field-label" htmlFor="modo-recuperacion">
                  Modo de búsqueda
                </label>
                <select
                  className="mode-select mt-2"
                  id="modo-recuperacion"
                  onChange={(event) => onModeChange(event.target.value as QueryRequest["mode"])}
                  value={mode}
                >
                  <option value="hybrid_rerank">{MODE_LABELS.hybrid_rerank}</option>
                  <option value="hybrid">{MODE_LABELS.hybrid}</option>
                  <option value="dense">{MODE_LABELS.dense}</option>
                </select>
                <p className="mt-2 max-w-md text-xs leading-5 text-[#526561]">
                  Solo la búsqueda completa exige una relevancia mínima (τ) antes de responder.
                </p>
              </div>
            </div>
          </details>
          <Button className="ml-auto min-h-11 shrink-0 px-5" disabled={!canSubmit} type="submit">
            Consultar
            <svg aria-hidden="true" className="ml-1 size-4" fill="none" viewBox="0 0 20 20">
              <path d="M4 10h12m-5-5 5 5-5 5" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.7" />
            </svg>
          </Button>
        </div>
      </form>

      <div className="border-t border-[#e1e8e5] pt-4">
        <h3 className="field-label">Preguntas de ejemplo</h3>
        <div className="example-strip mt-2">
          {EXAMPLE_PROMPTS.map((example) => (
            <button
              className="example-prompt shrink-0"
              key={example.label}
              onClick={() => useExample(example)}
              onFocus={(event) => revealInStrip(event.currentTarget)}
              type="button"
            >
              <span>{example.label}</span>
              {example.marker && <span className="example-marker">{example.marker}</span>}
            </button>
          ))}
        </div>
      </div>

      <div
        aria-label="Resultado de la consulta"
        className="result-region space-y-3"
        ref={activeResultRef}
        role="region"
        tabIndex={-1}
      >
        <p aria-atomic="true" aria-live="polite" className="sr-only">
          {announcement}
        </p>

        {recorded && (
          <div className="flex flex-col gap-3 rounded-md border border-[#c7d7d0] bg-[#f3f8f5] px-3 py-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm font-medium leading-5 text-[#294441]">
              Respuesta grabada del sistema real · {formatRecordedDate(recorded.recordedAt)}
            </p>
            <Button
              className="min-h-10 shrink-0 px-3"
              disabled={rateLimitSeconds > 0}
              onClick={focusResultAndRetry}
              type="button"
              variant="outline"
            >
              Repetir en vivo
            </Button>
          </div>
        )}

        <QueryResult
          onCitationSelect={onCitationSelect}
          onRetry={focusResultAndRetry}
          rateLimitSeconds={rateLimitSeconds}
          selectedCitationId={selectedCitationId}
          state={state}
        />
      </div>
    </div>
  )
}

function QueryResult({
  state,
  selectedCitationId,
  onCitationSelect,
  onRetry,
  rateLimitSeconds,
}: Pick<ChatPanelProps, "state" | "selectedCitationId" | "onCitationSelect" | "onRetry"> & {
  rateLimitSeconds: number
}) {
  if (state.kind === "idle") return null

  if (state.kind === "loading") {
    const elapsedSeconds = Math.floor(Math.max(0, state.elapsedMs) / 1000)
    const isSlow = state.elapsedMs >= SLOW_AFTER_MS
    return (
      <div aria-atomic="false" aria-live="polite" className="loading-card" role="status">
        <div className="flex items-center gap-3">
          <span aria-hidden="true" className="loading-mark" />
          <div>
            <p className="font-semibold">Buscando artículos y comprobando las citas…</p>
            {isSlow && (
              <p className="mt-1 text-xs text-[#526561]">Está tardando más de lo habitual</p>
            )}
            <p aria-hidden="true" className="mt-1 text-xs tabular-nums text-[#526561]">
              {elapsedSeconds} s
            </p>
          </div>
        </div>
        <div aria-hidden="true" className="answer-skeleton">
          <span className="skeleton-line w-[96%]" />
          <span className="skeleton-line w-[58%]" />
          <span className="skeleton-chip" />
          <span className="skeleton-line w-[90%]" />
          <span className="skeleton-chip" />
        </div>
      </div>
    )
  }

  if (state.kind === "answered") {
    return (
      <AnsweredResult
        isRecorded={Boolean(state.recorded)}
        onCitationSelect={onCitationSelect}
        selectedCitationId={selectedCitationId}
        response={state.response}
      />
    )
  }

  if (state.kind === "abstained") {
    const trace = state.response.retrieval_trace
    return (
      <div className="abstention-card">
        <div className="flex items-start gap-3">
          <svg aria-hidden="true" className="mt-0.5 size-6 shrink-0" fill="none" viewBox="0 0 24 24">
            <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.7" />
            <path d="M12 7.5v5m0 3.5h.01" stroke="currentColor" strokeLinecap="round" strokeWidth="2" />
          </svg>
          <div>
            <h3 className="text-lg font-semibold">No lo sé</h3>
            <p className="mt-1 text-sm leading-6">{ABSTENTION_LABELS[state.reason]}</p>
            {state.reason === "low_retrieval_score" && (
              <p className="mt-3 rounded-md bg-white/70 px-3 py-2 text-sm font-medium">
                Relevancia máxima: {formatRatio(trace.max_rerank_score)} · Mínimo exigido (τ):{" "}
                {formatRatio(trace.tau)}
              </p>
            )}
            {!state.recorded && (
              <p className="mt-3 text-xs text-[#526561]">
                Respondido en {formatSeconds(state.response.latency_ms)}
              </p>
            )}
          </div>
        </div>
      </div>
    )
  }

  if (state.error.kind === "rate_limited") {
    return (
      <div className="error-card" role="status">
        <p className="font-semibold">
          {rateLimitSeconds > 0
            ? `Has alcanzado el límite de consultas. Inténtalo de nuevo en ${rateLimitSeconds} ${rateLimitSeconds === 1 ? "segundo" : "segundos"}.`
            : "Ya puedes enviar otra consulta."}
        </p>
      </div>
    )
  }

  const errorMessage =
    state.error.kind === "unavailable"
      ? state.error.message
      : state.error.kind === "validation"
        ? "La consulta no es válida"
        : state.error.kind === "network" ||
            (state.error.kind === "unexpected" && state.error.status >= 500)
          ? "No se ha podido obtener respuesta del servidor. Inténtalo de nuevo."
          : "No se pudo completar la consulta"

  return (
    <div className="error-card" role="alert">
      <p className="font-semibold">{errorMessage}</p>
      <Button className="mt-3 min-h-10" onClick={onRetry} type="button" variant="outline">
        Reintentar
      </Button>
    </div>
  )
}

function AnsweredResult({
  response,
  selectedCitationId,
  onCitationSelect,
  isRecorded,
}: {
  response: FinRAGResponse
  selectedCitationId: string | null
  onCitationSelect: (id: string) => void
  isRecorded: boolean
}) {
  const answer = buildAnswerView(response)
  return (
    <article aria-label="Respuesta con citas comprobadas" className="answer-card">
      <div className="answer-heading">
        <span aria-hidden="true" className="answer-check">
          ✓
        </span>
        <h3 className="font-semibold">Respuesta con citas comprobadas</h3>
      </div>
      <div className="mt-4 space-y-4">
        {answer.segments.map((segment, index) => (
          <div key={`${segment.text}-${index}`}>
            <p className="text-[0.95rem] leading-7 text-[#203c3d]">{segment.text}</p>
            {segment.chips.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-2">
                {segment.chips.map((chip) => (
                  <button
                    aria-pressed={selectedCitationId === chip.citationId}
                    className="citation-chip"
                    key={chip.citationId}
                    onClick={() => onCitationSelect(chip.citationId)}
                    type="button"
                  >
                    {chip.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
      {answer.unresolvedIds.length > 0 && (
        <p className="mt-4 text-xs text-[#526561]">
          Citas omitidas por no encontrarse su artículo: {answer.unresolvedIds.length}
        </p>
      )}
      <div className="mt-5 space-y-1 border-t border-[#e1e8e5] pt-3 text-xs text-[#526561]">
        <p>
          Resumen generado: puede contener errores u omitir condiciones. Consulta el artículo citado.
        </p>
        <p>
          Proveedor: {response.llm_provider ?? "—"} · Modelo: {response.llm_model ?? "—"}
        </p>
        {!isRecorded && <p>Respondido en {formatSeconds(response.latency_ms)}</p>}
      </div>
    </article>
  )
}

function formatRecordedDate(value: string): string {
  return new Intl.DateTimeFormat("es-ES", {
    day: "numeric",
    month: "short",
    year: "numeric",
  })
    .format(new Date(value))
    .replace(/\./g, "")
}
