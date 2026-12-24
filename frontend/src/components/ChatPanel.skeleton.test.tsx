import { render, screen, within } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"

import type { FinRAGResponse } from "@/api/types"
import { ChatPanel } from "@/components/ChatPanel"
import type { QueryState } from "@/lib/queryState"
import { readFixture } from "@/test/readFixture"

const answered = readFixture<FinRAGResponse>("answered.json")
const abstained = readFixture<FinRAGResponse>("abstained_low_retrieval_score.json")

const loading: QueryState = {
  kind: "loading",
  requestSeq: 1,
  query: "¿Qué exige DORA?",
  startedAt: 0,
  elapsedMs: 2000,
}

function panel(state: QueryState) {
  return (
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
    />
  )
}

const skeleton = () => document.querySelector(".answer-skeleton")

describe("esqueleto de la respuesta (T8.6b)", () => {
  it("CA1: durante la carga muestra líneas y citas dentro de la tarjeta", () => {
    render(panel(loading))

    const shape = skeleton()
    expect(shape).not.toBeNull()
    expect(screen.getByRole("status").contains(shape)).toBe(true)
    expect(shape!.querySelectorAll(".skeleton-line").length).toBeGreaterThan(0)
    expect(shape!.querySelectorAll(".skeleton-chip").length).toBeGreaterThan(0)
  })

  it("CA2: es decorativo y conserva el mensaje y los segundos", () => {
    render(panel(loading))

    const shape = skeleton()
    expect(shape?.getAttribute("aria-hidden")).toBe("true")
    expect(shape?.textContent).toBe("")
    expect(shape?.querySelector("a, button, input, select, textarea, [tabindex]")).toBeNull()

    const status = within(screen.getByRole("status"))
    expect(status.getByText("Buscando artículos y comprobando las citas…")).toBeTruthy()
    expect(status.getByText("2 s")).toBeTruthy()
  })

  it.each<[string, QueryState]>([
    ["reposo", { kind: "idle" }],
    ["respuesta", { kind: "answered", response: answered }],
    ["abstención", { kind: "abstained", reason: "low_retrieval_score", response: abstained }],
    ["error", { kind: "error", query: "¿Qué exige DORA?", error: { kind: "network" } }],
  ])("CA3: desaparece al pasar de la carga a %s", (_name, next) => {
    const { rerender } = render(panel(loading))
    expect(skeleton()).not.toBeNull()

    rerender(panel(next))
    expect(skeleton()).toBeNull()
  })
})
