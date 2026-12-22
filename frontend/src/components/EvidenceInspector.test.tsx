import { render, screen, within } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import type { FinRAGResponse } from "@/api/types"
import { EvidenceInspector } from "@/components/EvidenceInspector"
import { readFixture } from "@/test/readFixture"

const answered = readFixture<FinRAGResponse>("answered.json")

describe("formato numérico en EvidenceInspector (T8.3 CA5)", () => {
  it("muestra τ, puntuaciones de la tabla y latencias con coma decimal", () => {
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

    expect(screen.getByText("τ = 0,500 · máximo 0,910")).toBeTruthy()
    expect(
      screen.getByLabelText("Puntuaciones del reranker por fragmento, umbral tau 0,500"),
    ).toBeTruthy()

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
})
