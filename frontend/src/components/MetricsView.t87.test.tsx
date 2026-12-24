import { render, screen, within } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"

import type { AblationRow } from "@/api/types"
import { MetricsView } from "@/components/MetricsView"
import { readDemo } from "@/test/readDemo"

const demoRows = readDemo<AblationRow[]>("eval_summary.json")

const LATENCY_NOTE =
  "Latencias medidas en una CPU local durante la evaluación; en el nivel B incluyen aciertos de caché del LLM. No son las de la demo en vivo."
const REMOTE_NOTE = "Las filas con reranker remoto incluyen la llamada de red al proveedor."

type Report = NonNullable<AblationRow["report"]>

function makeRow(fila: string, report: Partial<Report>): AblationRow {
  const base = structuredClone(demoRows[0]!.report!)
  return {
    nivel: "A",
    fila,
    etiqueta: `Fila ${fila}`,
    nota: null,
    status: "final",
    report: { ...base, ...report },
  }
}

async function renderView(rows: AblationRow[]) {
  const fetchImpl = vi.fn<typeof fetch>(
    async () => ({ ok: true, status: 200, json: async () => rows }) as Response,
  )
  const view = render(<MetricsView fetchImpl={fetchImpl} />)
  await screen.findByRole("table", { name: new RegExp(`^Nivel ${rows[0]!.nivel}:`) })
  return view
}

describe("T8.7 · C1: nombre accesible de los enlaces de nota", () => {
  it("nombra cada enlace con su número y nivel sin cambiar el superíndice visible", async () => {
    await renderView(demoRows)

    for (const nivel of ["A", "B"] as const) {
      const table = screen.getByRole("table", { name: new RegExp(`^Nivel ${nivel}:`) })
      const link = within(table).queryByRole("link", { name: `Nota 7 del nivel ${nivel}` })
      expect(link, `falta «Nota 7 del nivel ${nivel}»`).not.toBeNull()
      expect(link!.textContent).toBe("⁷")
      expect(link!.getAttribute("href")).toBe(`#nota-${nivel}-7`)
    }
  })
})

describe("T8.7 · C2: aviso de red para el reranker remoto", () => {
  it("añade un párrafo aparte solo si hay latencias y alguna fila usa openrouter", async () => {
    const local = makeRow("A1", { reranker_backend: "onnx-int8" })
    const remote = makeRow("A2", { reranker_backend: "openrouter" })
    const noLatency = { p50_ms: null, p95_ms: null } as unknown as Report["latency"]

    const onlyLocal = await renderView([local])
    expect(screen.queryByText(REMOTE_NOTE)).toBeNull()
    onlyLocal.unmount()

    const withoutLatency = await renderView([
      makeRow("A2", { reranker_backend: "openrouter", latency: noLatency }),
    ])
    expect(screen.queryByText(REMOTE_NOTE)).toBeNull()
    withoutLatency.unmount()

    await renderView([local, remote])
    const note = screen.queryByText(REMOTE_NOTE)
    expect(note, "falta el aviso del reranker remoto").not.toBeNull()
    expect(note!.tagName).toBe("P")
    expect(note!.textContent).toBe(REMOTE_NOTE)
    expect(screen.getByText(LATENCY_NOTE).textContent).toBe(LATENCY_NOTE)
  })
})

describe("Glosario de Métricas", () => {
  it("define por separado cada columna de las tablas, con su mismo nombre, y el gate τ", async () => {
    await renderView(demoRows)

    const headers = screen
      .getAllByRole("columnheader")
      .map((header) => header.textContent ?? "")
      .filter((header) => header !== "Fila" && header !== "Configuración")
    const terms = screen.queryAllByRole("term").map((term) => term.textContent ?? "")

    expect([...terms].sort()).toEqual([...new Set([...headers, "Gate τ"])].sort())
    expect(screen.queryAllByRole("definition")).toHaveLength(terms.length)
  })
})
