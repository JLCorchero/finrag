import { render, screen, within } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"

import type { FinRAGResponse } from "@/api/types"
import { ChatPanel } from "@/components/ChatPanel"
import type { QueryState } from "@/lib/queryState"
import { readFixture } from "@/test/readFixture"

const answered = readFixture<FinRAGResponse>("answered.json")
const abstainedLowScore = readFixture<FinRAGResponse>("abstained_low_retrieval_score.json")

function loadingState(elapsedMs: number): QueryState {
  // Sin `stage` para coincidir con el contrato final de T8.3.
  return {
    kind: "loading",
    requestSeq: 1,
    query: "¿Qué exige DORA?",
    startedAt: 0,
    elapsedMs,
  } as QueryState
}

function renderChat(state: QueryState) {
  return render(
    <ChatPanel
      mode="hybrid_rerank"
      normas={[]}
      onCitationSelect={vi.fn()}
      onModeChange={vi.fn()}
      onNormasChange={vi.fn()}
      onQueryChange={vi.fn()}
      onRetry={vi.fn()}
      onSend={vi.fn()}
      query="¿Qué exige DORA?"
      selectedCitationId={null}
      state={state}
    />,
  )
}

describe("indicador de carga y formato en ChatPanel (T8.3)", () => {
  it("CA1: muestra el mensaje único y segundos enteros redondeados hacia abajo sin etapas", () => {
    renderChat(loadingState(2999))

    const status = screen.getByRole("status")
    expect(within(status).getByText("Buscando artículos y comprobando las citas…")).toBeTruthy()
    expect(within(status).getByText("2 s")).toBeTruthy()
    expect(screen.queryByRole("list", { name: "Etapas de la consulta" })).toBeNull()
    expect(screen.queryByText("El progreso por etapas es estimado.")).toBeNull()
    expect(screen.queryByText("Buscando en el corpus…")).toBeNull()
    expect(screen.queryByText("Reordenando candidatos…")).toBeNull()
    expect(screen.queryByText("Generando respuesta…")).toBeNull()
    expect(screen.queryByText("Verificando citas…")).toBeNull()
  })

  it("CA1: con 3000 ms exactos muestra 3 s", () => {
    renderChat(loadingState(3000))

    expect(screen.getByText("3 s")).toBeTruthy()
  })

  it("CA2: no muestra el aviso de tardanza en 9999 ms y sí en 10000 ms", () => {
    const { rerender } = renderChat(loadingState(9999))
    expect(screen.queryByText("Está tardando más de lo habitual")).toBeNull()

    rerender(
      <ChatPanel
        mode="hybrid_rerank"
        normas={[]}
        onCitationSelect={vi.fn()}
        onModeChange={vi.fn()}
        onNormasChange={vi.fn()}
        onQueryChange={vi.fn()}
        onRetry={vi.fn()}
        onSend={vi.fn()}
        query="¿Qué exige DORA?"
        selectedCitationId={null}
        state={loadingState(10_000)}
      />,
    )
    const status = screen.getByRole("status")
    expect(within(status).getByText("Está tardando más de lo habitual")).toBeTruthy()
  })

  it("CA3: el mensaje vive en role=status y los segundos llevan aria-hidden=true", () => {
    renderChat(loadingState(3400))

    const status = screen.getByRole("status")
    expect(within(status).getByText("Buscando artículos y comprobando las citas…")).toBeTruthy()
    const seconds = screen.getByText("3 s")
    expect(seconds.getAttribute("aria-hidden")).toBe("true")
  })

  it("CA4: respuesta contestada en vivo muestra el tiempo del servidor con coma decimal", () => {
    const liveResponse = { ...answered, latency_ms: 2349 }
    renderChat({ kind: "answered", response: liveResponse })

    expect(screen.getByText("Respondido en 2,3 s")).toBeTruthy()
  })

  it("CA4: respuesta contestada grabada no muestra el tiempo del servidor", () => {
    const recordedResponse = { ...answered, latency_ms: 2349 }
    renderChat({
      kind: "answered",
      response: recordedResponse,
      recorded: { recordedAt: "2026-12-07T11:39:14.305567Z" },
    })

    expect(screen.queryByText(/Respondido en/)).toBeNull()
  })

  it("CA4: abstención en vivo muestra el tiempo del servidor y grabada no lo muestra", () => {
    const liveAbstention = { ...abstainedLowScore, latency_ms: 2350 }
    const { rerender } = renderChat({
      kind: "abstained",
      reason: "low_retrieval_score",
      response: liveAbstention,
    })

    expect(screen.getByText("Respondido en 2,4 s")).toBeTruthy()

    rerender(
      <ChatPanel
        mode="hybrid_rerank"
        normas={[]}
        onCitationSelect={vi.fn()}
        onModeChange={vi.fn()}
        onNormasChange={vi.fn()}
        onQueryChange={vi.fn()}
        onRetry={vi.fn()}
        onSend={vi.fn()}
        query="¿Qué exige DORA?"
        selectedCitationId={null}
        state={{
          kind: "abstained",
          reason: "low_retrieval_score",
          response: liveAbstention,
          recorded: { recordedAt: "2026-12-07T11:39:14.305567Z" },
        }}
      />,
    )
    expect(screen.queryByText(/Respondido en/)).toBeNull()
  })

  it("CA5: la abstención por puntuación baja usa coma decimal", () => {
    renderChat({
      kind: "abstained",
      reason: "low_retrieval_score",
      response: abstainedLowScore,
    })

    expect(screen.getByText("Relevancia máxima: 0,200 · Mínimo exigido (τ): 0,500")).toBeTruthy()
  })
})
