import { render, screen } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"

import type { FinRAGResponse } from "@/api/types"
import { ChatPanel } from "@/components/ChatPanel"
import type { QueryState } from "@/lib/queryState"
import { readFixture } from "@/test/readFixture"

const answered = readFixture<FinRAGResponse>("answered.json")
const abstained = readFixture<FinRAGResponse>("abstained_low_retrieval_score.json")

const SUMMARY_NOTICE =
  "Resumen generado: puede omitir condiciones. Consulta el artículo citado."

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

describe("T8.7 · C5: tarjeta de carga", () => {
  it("la región de estado solo anuncia lo añadido (aria-atomic=false)", () => {
    const state = {
      kind: "loading",
      requestSeq: 1,
      query: "¿Qué exige DORA?",
      startedAt: 0,
      elapsedMs: 10_000,
    } as QueryState
    render(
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

    const status = screen.getByRole("status")
    expect(status.textContent).toContain("Está tardando más de lo habitual")
    expect(status.getAttribute("aria-atomic")).toBe("false")
  })
})

describe("T8.7 · C9: aviso de resumen generado", () => {
  it("aparece una vez en cada respuesta contestada, sin región viva, y en ningún otro estado", () => {
    const without: QueryState[] = [
      { kind: "idle" },
      { kind: "loading", requestSeq: 1, query: "consulta", startedAt: 0, elapsedMs: 0 },
      { kind: "abstained", response: abstained, reason: "low_retrieval_score" },
      { kind: "error", query: "consulta", error: { kind: "network" } as never },
    ]
    for (const state of without) {
      const view = renderChat(state)
      expect(screen.queryByText(SUMMARY_NOTICE), state.kind).toBeNull()
      view.unmount()
    }

    const withNotice: QueryState[] = [
      { kind: "answered", response: answered },
      {
        kind: "answered",
        response: answered,
        recorded: { recordedAt: "2026-12-07T11:39:14.305567Z" },
      },
    ]
    for (const state of withNotice) {
      const view = renderChat(state)
      const notices = screen.queryAllByText(SUMMARY_NOTICE)
      expect(notices, "falta el aviso de resumen generado").toHaveLength(1)
      const notice = notices[0]!
      const card = screen.getByRole("article", { name: "Respuesta verificada" })
      expect(card.contains(notice)).toBe(true)
      expect(notice.closest('.sr-only, [hidden], [aria-hidden="true"]')).toBeNull()
      expect(notice.closest('[aria-live], [role="alert"], [role="status"]')).toBeNull()

      const lastClaim = screen.getByText(answered.claims!.at(-1)!.text)
      const provider = screen.getByText(/^Proveedor:/)
      expect(lastClaim.compareDocumentPosition(notice) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
      expect(notice.compareDocumentPosition(provider) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
      view.unmount()
    }
  })
})
