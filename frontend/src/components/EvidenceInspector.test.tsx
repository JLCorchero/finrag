import { fireEvent, render, screen, within } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import type { FinRAGResponse } from "@/api/types"
import { EvidenceInspector } from "@/components/EvidenceInspector"
import { readFixture } from "@/test/readFixture"

const answered = readFixture<FinRAGResponse>("answered.json")

describe("formato numérico y traza plegada en EvidenceInspector (T8.3 CA5 / T8.4 CA7)", () => {
  it("muestra línea resumen, gráfico visible y tabla/latencias dentro del desplegable cerrado", () => {
    const response = structuredClone(answered)
    response.latency_ms = 2349
    response.retrieval_trace.latencies.embed_ms = 12.5
    response.retrieval_trace.latencies.search_ms = 8.3
    response.retrieval_trace.latencies.rerank_ms = 999

    render(
      <EvidenceInspector
        citation={response.citations![0] ?? null}
        response={response}
        selectedChunkId={response.citations![0]?.chunk_id ?? null}
      />,
    )

    expect(screen.getByText("1 fragmento · relevancia máxima 0,910 · mínimo exigido (τ) 0,500 · 2,3 s")).toBeTruthy()
    expect(
      screen.getByLabelText("Relevancia de cada fragmento, mínimo exigido 0,500"),
    ).toBeTruthy()

    const summary = screen.getByText("Ver detalle por fragmento")
    const details = summary.closest("details") as HTMLDetailsElement
    expect(details).not.toBeNull()
    expect(details.open).toBe(false)

    fireEvent.click(summary)
    expect(details.open).toBe(true)

    const table = screen.getByRole("table", {
      name: "Puntuaciones de los fragmentos finales recuperados",
    })
    expect(within(table).getByText("1 · 0,850")).toBeTruthy()
    expect(within(table).getByText("1 · 0,720")).toBeTruthy()
    expect(within(table).getByText("1 · 0,032")).toBeTruthy()
    expect(within(table).getByText("0,910")).toBeTruthy()

    const latencies = screen.getByLabelText("Latencia de recuperación")
    expect(within(latencies).getByText("1,0 s")).toBeTruthy()
    expect(within(latencies).getByText("2,3 s")).toBeTruthy()
  })

  it("CA7: plural, 0 fragmentos, sin gate y grabación sin tiempo en la línea resumen", () => {
    const zero = structuredClone(answered)
    zero.latency_ms = 2500
    zero.retrieval_trace.final = []
    zero.retrieval_trace.max_rerank_score = null

    const { rerender } = render(
      <EvidenceInspector citation={null} response={zero} selectedChunkId={null} />,
    )
    expect(screen.getByText("0 fragmentos · relevancia máxima — · mínimo exigido (τ) 0,500 · 2,5 s")).toBeTruthy()

    const two = structuredClone(answered)
    two.latency_ms = 2500
    two.retrieval_trace.final.push({
      ...two.retrieval_trace.final[0]!,
      final_rank: 2,
      chunk: { ...two.retrieval_trace.final[0]!.chunk, chunk_id: "32022R2554:art-20:0" },
    })
    rerender(
      <EvidenceInspector citation={null} hideLatency response={two} selectedChunkId={null} />,
    )
    expect(screen.getByText("2 fragmentos · relevancia máxima 0,910 · mínimo exigido (τ) 0,500")).toBeTruthy()

    const noGate = structuredClone(answered)
    noGate.latency_ms = 2500
    noGate.retrieval_trace.tau = null
    noGate.retrieval_trace.max_rerank_score = null
    rerender(<EvidenceInspector citation={null} response={noGate} selectedChunkId={null} />)
    expect(screen.getByText("1 fragmento · sin umbral mínimo (τ) · 2,5 s")).toBeTruthy()

    rerender(
      <EvidenceInspector citation={null} hideLatency response={noGate} selectedChunkId={null} />,
    )
    expect(screen.getByText("1 fragmento · sin umbral mínimo (τ)")).toBeTruthy()
  })
})
