import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react"

import { getEvalSummary } from "@/api/client"
import type { QueryRequest } from "@/api/types"
import { ChatPanel } from "@/components/ChatPanel"
import { EvidenceInspector } from "@/components/EvidenceInspector"
import { MetricsView } from "@/components/MetricsView"
import { useFinRAGQuery } from "@/hooks/useFinRAGQuery"
import { ABSTENTION_LABELS } from "@/lib/queryState"
import type { components } from "@/api/schema"
import { formatRatio } from "@/lib/format"
import { selectHeadlineMetrics } from "@/lib/headline"
import type { HeadlineMetrics } from "@/lib/headline"
import { NORMA_OPTIONS } from "@/lib/normas"
import { getRecordedResponse, RECORDED_AT } from "@/lib/recordings"
import type { ExamplePrompt } from "@/lib/examples"

type Norma = components["schemas"]["Norma"]

type AppProps = {
  fetchImpl?: typeof fetch
}

type TabId = "consulta" | "metricas"

const TABS: { id: TabId; label: string }[] = [
  { id: "consulta", label: "Consulta" },
  { id: "metricas", label: "Métricas" },
]

export default function App({ fetchImpl }: AppProps) {
  const { state, submit, showRecorded, preload, retryAt } = useFinRAGQuery({ fetchImpl })
  const [query, setQuery] = useState("")
  const [normas, setNormas] = useState<Norma[]>([])
  const [mode, setMode] = useState<QueryRequest["mode"]>("hybrid_rerank")
  const [selectedCitationId, setSelectedCitationId] = useState<string | null>(null)
  const [tab, setTab] = useState<TabId>("consulta")
  // La vista de métricas se monta la primera vez que se muestra y luego solo se oculta.
  const [metricsVisited, setMetricsVisited] = useState(false)
  const tabRefs = useRef<Record<TabId, HTMLButtonElement | null>>({ consulta: null, metricas: null })
  const resultRegionRef = useRef<HTMLDivElement | null>(null)
  const [announcement, setAnnouncement] = useState("")
  const pendingAction = useRef(false)
  const pendingLoadingScroll = useRef(false)
  // Control que tenía el foco al enviar; se olvida si el usuario va después a otro sitio.
  const sendOrigin = useRef<Element | null>(null)
  const lastRequest = useRef<QueryRequest | null>(null)
  const headlineTimer = useRef<number | null>(null)
  // Cada acción del usuario (consulta o ejemplo) incrementa la secuencia; una
  // grabación que llega tarde solo se aplica si sigue siendo la última acción.
  const actionSeq = useRef(0)
  const mountedRef = useRef(true)
  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])
  const [headlineMetrics, setHeadlineMetrics] = useState<HeadlineMetrics>({
    recallAt5: null,
    abstentionF1: null,
  })

  useEffect(() => {
    const forgetOrigin = (event: Event) => {
      if (!sendOrigin.current?.contains(event.target as Node)) sendOrigin.current = null
    }
    document.addEventListener("focusin", forgetOrigin)
    document.addEventListener("pointerdown", forgetOrigin)
    return () => {
      document.removeEventListener("focusin", forgetOrigin)
      document.removeEventListener("pointerdown", forgetOrigin)
    }
  }, [])

  useEffect(() => {
    let mounted = true
    void getRecordedResponse("dora-tlpt").then((recordedResponse) => {
      if (!mounted || !recordedResponse || actionSeq.current !== 0) return
      setSelectedCitationId(null)
      preload(recordedResponse, RECORDED_AT)
    })
    return () => {
      mounted = false
    }
  }, [preload])

  useEffect(() => {
    let mounted = true
    headlineTimer.current = window.setTimeout(() => {
      headlineTimer.current = null
      void getEvalSummary({ fetchImpl }).then((result) => {
        if (!mounted || !result.ok || !Array.isArray(result.data)) return
        setHeadlineMetrics(selectHeadlineMetrics(result.data))
      })
    }, 0)
    return () => {
      mounted = false
      if (headlineTimer.current !== null) window.clearTimeout(headlineTimer.current)
      headlineTimer.current = null
    }
  }, [fetchImpl])

  const cancelPendingHeadlineLoad = () => {
    if (headlineTimer.current === null) return
    window.clearTimeout(headlineTimer.current)
    headlineTimer.current = null
  }

  const selectTab = (id: TabId) => {
    if (id === "metricas") cancelPendingHeadlineLoad()
    setTab(id)
    if (id === "metricas") setMetricsVisited(true)
  }

  const onTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>, current: TabId) => {
    const index = TABS.findIndex((item) => item.id === current)
    let next: TabId | null = null
    if (event.key === "ArrowRight") next = TABS[(index + 1) % TABS.length]!.id
    if (event.key === "ArrowLeft") next = TABS[(index - 1 + TABS.length) % TABS.length]!.id
    if (event.key === "Home") next = TABS[0]!.id
    if (event.key === "End") next = TABS[TABS.length - 1]!.id
    if (!next) return
    event.preventDefault()
    selectTab(next)
    tabRefs.current[next]?.focus()
  }

  useLayoutEffect(() => {
    if (!pendingAction.current) return
    if (state.kind === "idle") return
    if (state.kind === "loading") {
      // Solo la primera vez: los TICK de la carga no vuelven a desplazar.
      if (!pendingLoadingScroll.current) return
      pendingLoadingScroll.current = false
      scrollResultIntoView(resultRegionRef.current)
      return
    }
    pendingAction.current = false
    pendingLoadingScroll.current = false
    if (state.kind === "error" && state.error.kind === "rate_limited") {
      keepFocusAfterRateLimit(sendOrigin.current, resultRegionRef.current)
    }
    scrollResultIntoView(resultRegionRef.current)
    if (state.kind === "answered") {
      const count = state.response.citations?.length ?? 0
      setAnnouncement(`Respuesta lista con ${count} ${count === 1 ? "cita" : "citas"}`)
    } else if (state.kind === "abstained") {
      setAnnouncement(`Sin respuesta: ${ABSTENTION_LABELS[state.reason]}`)
    }
  }, [state])

  const sendQuery = (text: string) => {
    actionSeq.current += 1
    pendingAction.current = true
    pendingLoadingScroll.current = true
    sendOrigin.current = document.activeElement
    setAnnouncement("")
    cancelPendingHeadlineLoad()
    const request: QueryRequest = { query: text, filters: { normas }, mode }
    lastRequest.current = request
    setSelectedCitationId(null)
    submit(request.query, request.filters, request.mode)
  }

  const retry = () => {
    if ((state.kind === "answered" || state.kind === "abstained") && state.recorded) {
      sendQuery(state.response.query)
      return
    }
    const request = lastRequest.current
    if (request) {
      actionSeq.current += 1
      pendingAction.current = true
      pendingLoadingScroll.current = true
      setAnnouncement("")
      submit(request.query, request.filters, request.mode)
    }
  }

  const onExample = (example: ExamplePrompt) => {
    actionSeq.current += 1
    const seq = actionSeq.current
    setAnnouncement("")
    void getRecordedResponse(example.id).then((recordedResponse) => {
      if (!mountedRef.current || seq !== actionSeq.current) return
      if (recordedResponse) {
        pendingAction.current = true
        setSelectedCitationId(null)
        showRecorded(recordedResponse, RECORDED_AT)
      } else {
        sendQuery(example.query)
      }
    })
  }

  const response =
    state.kind === "answered" || state.kind === "abstained" ? state.response : null
  const citations = response?.citations ?? []
  const selectedCitation =
    citations.find((citation) => citation.citation_id === selectedCitationId) ?? citations[0] ?? null

  // Solo la pulsación del usuario anuncia la cita; la selección automática no.
  const selectCitation = (id: string) => {
    setSelectedCitationId(id)
    const citation = citations.find((item) => item.citation_id === id)
    if (citation) setAnnouncement(`Cita seleccionada: ${citation.label}`)
  }

  return (
    <div className="min-h-screen bg-[#f3f6f4] text-[#183238]">
      <a className="skip-link" href="#contenido-principal">
        Saltar al contenido
      </a>
      <header className="border-b border-[#d5dfdc] bg-white" role="banner">
        <div className="mx-auto flex max-w-[90rem] items-center justify-between gap-5 px-5 py-4 sm:px-8">
          <div className="flex items-center gap-3">
            <img
              alt=""
              className="brand-mark"
              height={40}
              src="/finrag-icon.svg"
              width={40}
            />
            <div>
              <h1 className="text-lg font-semibold tracking-[-0.035em]">FinRAG</h1>
              <p className="text-sm text-[#526561]">Asistente de cumplimiento normativo</p>
            </div>
          </div>
          <span className="hidden items-center gap-2 text-sm text-[#526561] sm:flex">
            <span aria-hidden="true" className="size-2 rounded-full bg-[#287267]" />
            Evidencia verificable
          </span>
        </div>
      </header>

      <section
        aria-label="Cifras clave"
        className="border-b border-[#d5dfdc] bg-[#edf3f0]"
      >
        <div className="mx-auto flex max-w-[90rem] flex-col items-start justify-between gap-3 px-5 py-3 sm:flex-row sm:items-center sm:px-8">
          <p className="text-sm leading-6 text-[#294441]">
            {[
              `${NORMA_OPTIONS.length} normas oficiales`,
              headlineMetrics.recallAt5 === null
                ? null
                : `Recall@5 ${formatRatio(headlineMetrics.recallAt5)} (artículos encontrados)`,
              headlineMetrics.abstentionF1 === null
                ? null
                : `Abstention F1 ${formatRatio(headlineMetrics.abstentionF1)} (acierto al abstenerse)`,
              "cada cita procede de un artículo recuperado",
            ]
              .filter((item): item is string => item !== null)
              .join(" · ")}
          </p>
          <button
            className="min-h-10 shrink-0 rounded-md border border-[#91aaa2] bg-white px-3 py-2 text-sm font-semibold text-[#205d58] hover:bg-[#f7faf8]"
            onClick={() => selectTab("metricas")}
            type="button"
          >
            Ver métricas
          </button>
        </div>
      </section>

      <div className="border-b border-[#d5dfdc] bg-white">
        <div
          aria-label="Vistas de FinRAG"
          className="mx-auto flex max-w-[90rem] gap-1 px-4 sm:px-8"
          role="tablist"
        >
          {TABS.map((item) => {
            const selected = tab === item.id
            return (
              <button
                aria-controls={`panel-${item.id}`}
                aria-selected={selected}
                className={`-mb-px border-b-2 px-3 py-3 text-sm font-medium transition-colors ${
                  selected
                    ? "border-[#287267] text-[#183238]"
                    : "border-transparent text-[#526561] hover:text-[#183238]"
                }`}
                id={`tab-${item.id}`}
                key={item.id}
                onClick={() => selectTab(item.id)}
                onKeyDown={(event) => onTabKeyDown(event, item.id)}
                ref={(element) => {
                  tabRefs.current[item.id] = element
                }}
                role="tab"
                tabIndex={selected ? 0 : -1}
                type="button"
              >
                {item.label}
              </button>
            )
          })}
        </div>
      </div>

      <main id="contenido-principal">
      <div
        aria-labelledby="tab-consulta"
        hidden={tab !== "consulta"}
        id="panel-consulta"
        role="tabpanel"
      >
      <div className="mx-auto grid max-w-[90rem] grid-cols-1 items-start gap-5 px-4 py-5 sm:px-8 sm:py-8 lg:grid-cols-[minmax(0,1.08fr)_minmax(24rem,0.92fr)]">
        <section aria-labelledby="titulo-chat" className="panel min-w-0">
          <div className="panel-heading">
            <div>
              <p className="section-kicker">Consulta jurídica</p>
              <h2 className="panel-title" id="titulo-chat">
                Chat normativo
              </h2>
            </div>
            <span className="panel-index">01</span>
          </div>
          <ChatPanel
            announcement={announcement}
            mode={mode}
            normas={normas}
            onModeChange={setMode}
            onNormasChange={setNormas}
            onQueryChange={setQuery}
            onExample={onExample}
            onRetry={retry}
            onSend={sendQuery}
            query={query}
            resultRef={resultRegionRef}
            state={state}
            selectedCitationId={selectedCitation?.citation_id ?? null}
            onCitationSelect={selectCitation}
            retryAt={retryAt}
          />
        </section>

        <section aria-labelledby="titulo-inspector" className="panel min-w-0">
          <div className="panel-heading">
            <div>
              <p className="section-kicker">Fuente y recuperación</p>
              <h2 className="panel-title" id="titulo-inspector">
                Inspector de Evidencia
                {selectedCitation && (
                  <span className="sr-only">. Cita seleccionada: {selectedCitation.label}</span>
                )}
              </h2>
            </div>
            <span className="panel-index">02</span>
          </div>
          <EvidenceInspector
            citation={selectedCitation}
            hideLatency={
              (state.kind === "answered" || state.kind === "abstained") && Boolean(state.recorded)
            }
            response={response}
            selectedChunkId={selectedCitation?.chunk_id ?? null}
          />
        </section>
      </div>
      </div>

      <div
        aria-labelledby="tab-metricas"
        hidden={tab !== "metricas"}
        id="panel-metricas"
        role="tabpanel"
      >
        <div className="mx-auto max-w-[90rem] px-4 py-5 sm:px-8 sm:py-8">
          <section aria-labelledby="titulo-metricas" className="panel min-w-0">
            <div className="panel-heading">
              <div>
                <p className="section-kicker">Evaluación reproducible</p>
                <h2 className="panel-title" id="titulo-metricas">
                  Métricas y comparativa
                </h2>
              </div>
              <span className="panel-index">03</span>
            </div>
            {metricsVisited && <MetricsView fetchImpl={fetchImpl} />}
          </section>
        </div>
      </div>
      </main>

      <footer className="mx-auto max-w-[90rem] px-5 pb-6 text-xs text-[#526561] sm:px-8">
        {`Las respuestas se generan a partir de las ${NORMA_OPTIONS.length} normas incluidas. No es asesoramiento jurídico.`}
      </footer>
    </div>
  )
}

// Un botón que pasa a disabled puede conservar el foco o soltarlo en body según el navegador.
function keepFocusAfterRateLimit(origin: Element | null, region: HTMLElement | null): void {
  const active = document.activeElement
  const stayed = active?.matches(":disabled")
  const dropped = active === document.body && origin?.matches(":disabled")
  if (stayed || dropped) region?.focus({ preventScroll: true })
}

function scrollResultIntoView(element: HTMLElement | null): void {
  if (!element || typeof element.scrollIntoView !== "function") return
  const prefersReducedMotion =
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  element.scrollIntoView({
    block: "nearest",
    behavior: prefersReducedMotion ? "auto" : "smooth",
  })
}
