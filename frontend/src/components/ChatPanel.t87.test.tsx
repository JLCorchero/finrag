import { fireEvent, render, screen } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"

import type { FinRAGResponse } from "@/api/types"
import { ChatPanel } from "@/components/ChatPanel"
import type { QueryState } from "@/lib/queryState"
import { readFixture } from "@/test/readFixture"

const answered = readFixture<FinRAGResponse>("answered.json")
const abstained = readFixture<FinRAGResponse>("abstained_low_retrieval_score.json")

const SUMMARY_NOTICE =
  "Resumen generado: puede contener errores u omitir condiciones. Consulta el artículo citado."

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
      const card = screen.getByRole("article", { name: "Respuesta con citas comprobadas" })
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

describe("T8.7 · C10: ejemplo con foco visible entero en la fila", () => {
  // jsdom no calcula cajas: la fila ocupa de x=10 a x=310 y cada caso coloca el botón.
  const box = (left: number, right: number) => ({ left, right }) as DOMRect

  it("desplaza solo la fila, lo justo, y solo con foco visible", () => {
    renderChat({ kind: "idle" })
    const button = screen.getByRole("button", { name: "DORA · Pruebas de penetración" })
    const strip = button.parentElement!
    Object.defineProperty(strip, "clientWidth", { configurable: true, value: 300 })
    Object.defineProperty(strip, "scrollLeft", { configurable: true, writable: true, value: 0 })
    strip.getBoundingClientRect = () => box(10, 310)
    const scrollIntoView = vi.fn()
    button.scrollIntoView = scrollIntoView

    let focusVisible = true
    const matches = button.matches.bind(button)
    button.matches = ((selector: string) =>
      selector === ":focus-visible" ? focusVisible : matches(selector)) as typeof button.matches

    const scrollAfterFocus = (from: number, left: number, right: number) => {
      strip.scrollLeft = from
      button.getBoundingClientRect = () => box(left, right)
      fireEvent.focusIn(button)
      return strip.scrollLeft
    }

    // Asoma por la derecha: entra entero con los 6 px del anillo.
    expect(scrollAfterFocus(0, 250, 450)).toBe(146)
    // Asoma por la izquierda.
    expect(scrollAfterFocus(200, -40, 100)).toBe(144)
    // Ya se ve entero: no se mueve.
    expect(scrollAfterFocus(50, 40, 200)).toBe(50)
    // Más ancho que la fila: queda alineado a la izquierda.
    expect(scrollAfterFocus(0, 100, 500)).toBe(84)
    // Ratón o dedo (sin foco visible): la fila no se mueve bajo la pulsación.
    focusVisible = false
    expect(scrollAfterFocus(0, 250, 450)).toBe(0)
    expect(scrollIntoView).not.toHaveBeenCalled()
  })
})
