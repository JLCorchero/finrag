import { fireEvent, render, screen, within } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"

import type { FinRAGResponse, QueryRequest } from "@/api/types"
import type { components } from "@/api/schema"
import { ChatPanel } from "@/components/ChatPanel"
import type { QueryState } from "@/lib/queryState"
import { readFixture } from "@/test/readFixture"

type Norma = components["schemas"]["Norma"]

const answered = readFixture<FinRAGResponse>("answered.json")
const abstainedLowScore = readFixture<FinRAGResponse>("abstained_low_retrieval_score.json")

function renderChat(
  state: QueryState,
  overrides: {
    normas?: Norma[]
    mode?: QueryRequest["mode"]
  } = {},
) {
  return render(
    <ChatPanel
      mode={overrides.mode ?? "hybrid_rerank"}
      normas={overrides.normas ?? []}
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

function isBefore(a: Node, b: Node): boolean {
  return Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING)
}

describe("disposición y accesibilidad del panel de chat (T8.4)", () => {
  it("CA1: sigue el orden del DOM fijado y mantiene la región de resultado siempre montada", () => {
    renderChat({ kind: "idle" })

    const textarea = screen.getByRole("textbox", { name: "¿Qué necesitas comprobar?" })
    const aviso = screen.getByText(
      "Tu consulta se procesa en proveedores externos. No incluyas datos personales.",
    )
    const optionsSummary = screen.getByText("Opciones")
    const optionsDetails = optionsSummary.closest("details")
    const submit = screen.getByRole("button", { name: "Consultar" })
    const examplesHeading = screen.getByRole("heading", { name: "Preguntas de ejemplo" })
    const resultRegion = screen.getByRole("region", { name: "Resultado de la consulta" })

    expect(optionsDetails).not.toBeNull()
    expect(optionsDetails?.contains(submit)).toBe(false)
    expect(resultRegion.getAttribute("tabindex")).toBe("-1")

    expect(isBefore(textarea, aviso)).toBe(true)
    expect(isBefore(aviso, optionsSummary)).toBe(true)
    expect(isBefore(optionsSummary, submit)).toBe(true)
    expect(isBefore(submit, examplesHeading)).toBe(true)
    expect(isBefore(examplesHeading, resultRegion)).toBe(true)
  })

  it("CA1: coloca la insignia de grabación y Repetir en vivo dentro de la región de resultado", () => {
    renderChat({
      kind: "answered",
      response: answered,
      recorded: { recordedAt: "2026-12-07T11:39:14.305567Z" },
    })

    const resultRegion = screen.getByRole("region", { name: "Resultado de la consulta" })
    expect(within(resultRegion).getByText(/Respuesta grabada del sistema real/)).toBeTruthy()
    expect(within(resultRegion).getByRole("button", { name: "Repetir en vivo" })).toBeTruthy()
  })

  it("CA2: Opciones empieza cerrado y resume normas en orden oficial y modo no por defecto", () => {
    const { rerender } = renderChat({ kind: "idle" })

    const summary = screen.getByText("Opciones")
    const details = summary.closest("details") as HTMLDetailsElement
    expect(details.open).toBe(false)

    // El filtro activo se ve en el resumen aunque <details> siga cerrado.
    rerender(
      <ChatPanel
        mode="dense"
        normas={["MICA", "DORA"]}
        onCitationSelect={vi.fn()}
        onModeChange={vi.fn()}
        onNormasChange={vi.fn()}
        onQueryChange={vi.fn()}
        onRetry={vi.fn()}
        onSend={vi.fn()}
        query="¿Qué exige DORA?"
        selectedCitationId={null}
        state={{ kind: "idle" }}
      />,
    )
    expect(details.open).toBe(false)
    expect(details.querySelector("summary")?.textContent?.trim()).toBe(
      "Opciones · DORA · MiCA · Solo por significado (dense)",
    )

    rerender(
      <ChatPanel
        mode="hybrid"
        normas={[]}
        onCitationSelect={vi.fn()}
        onModeChange={vi.fn()}
        onNormasChange={vi.fn()}
        onQueryChange={vi.fn()}
        onRetry={vi.fn()}
        onSend={vi.fn()}
        query="¿Qué exige DORA?"
        selectedCitationId={null}
        state={{ kind: "idle" }}
      />,
    )
    expect(details.querySelector("summary")?.textContent?.trim()).toBe("Opciones · Híbrida: significado y palabras")
  })

  it("CA3: el aviso de proveedores sigue visible fuera de Opciones y enlazado al textarea", () => {
    renderChat({ kind: "idle" })

    const textarea = screen.getByRole("textbox", { name: "¿Qué necesitas comprobar?" })
    const aviso = screen.getByText(
      "Tu consulta se procesa en proveedores externos. No incluyas datos personales.",
    )
    const optionsDetails = screen.getByText("Opciones").closest("details") as HTMLDetailsElement

    expect(optionsDetails.open).toBe(false)
    expect(optionsDetails.contains(aviso)).toBe(false)
    expect(textarea.getAttribute("aria-describedby")?.split(/\s+/) ?? []).toContain(aviso.id)
  })

  it("CA6: expone una región viva sr-only sin role=status y la abstención pierde role=status", () => {
    renderChat({
      kind: "abstained",
      reason: "low_retrieval_score",
      response: abstainedLowScore,
    })

    const liveRegions = Array.from(document.querySelectorAll('[aria-live="polite"][aria-atomic="true"]'))
    expect(liveRegions.length).toBe(1)
    const live = liveRegions[0]!
    expect(live.classList.contains("sr-only")).toBe(true)
    expect(live.getAttribute("role")).toBeNull()

    const resultRegion = screen.getByRole("region", { name: "Resultado de la consulta" })
    expect(within(resultRegion).queryByRole("status")).toBeNull()
    expect(within(resultRegion).getByRole("heading", { name: "No lo sé" })).toBeTruthy()
  })

  it("CA2: abrir Opciones permite pulsar un filtro y cambiar el modo", () => {
    renderChat({ kind: "idle" })

    const summary = screen.getByText("Opciones")
    fireEvent.click(summary)
    expect(screen.getByRole("button", { name: "DORA" })).toBeTruthy()
    expect(screen.getByRole("combobox", { name: "Modo de búsqueda" })).toBeTruthy()
  })
})
