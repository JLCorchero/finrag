import { render, screen, within } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"

import type { AblationRow } from "@/api/types"
import { MetricsView } from "@/components/MetricsView"
import { formatRatio, formatSecondsValue } from "@/lib/format"
import { findServedRow } from "@/lib/headline"
import { readDemo } from "@/test/readDemo"

// Envoltorios que delegan en la implementación real y permiten observar quién la usa.
vi.mock("@/lib/format", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/format")>()
  return {
    ...actual,
    formatRatio: vi.fn(actual.formatRatio),
    formatSecondsValue: vi.fn(actual.formatSecondsValue),
  }
})
vi.mock("@/lib/headline", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/headline")>()
  return { ...actual, findServedRow: vi.fn(actual.findServedRow) }
})

const demoRows = readDemo<AblationRow[]>("eval_summary.json")

const SERVED_MARK = "Servida en la demo"
const LATENCY_NOTE =
  "Latencias medidas en una CPU local durante la evaluación; en el nivel B incluyen aciertos de caché del LLM. No son las de la demo en vivo."
const RETRIEVAL = ["Recall@5", "MRR", "NDCG@5"]
const GENERATION = ["Faithfulness", "Answer Relevancy", "Citation P", "Citation R"]
const LATENCY = ["Latencia p50 (s)", "Latencia p95 (s)"]
const ALL_METRICS = [...RETRIEVAL, ...GENERATION, "Abstention F1", ...LATENCY]

type Report = NonNullable<AblationRow["report"]>

// Fila sintética sin generación ni abstención; cada test añade lo que necesita.
function makeRow(
  nivel: "A" | "B",
  fila: string,
  report: Partial<Report> = {},
  nota: string | null = null,
): AblationRow {
  const base = structuredClone(demoRows[0]!.report!)
  return {
    nivel,
    fila,
    etiqueta: `Fila ${fila}`,
    nota,
    status: "final",
    report: { ...base, generation: null, abstention: null, ...report },
  }
}

function pendingRow(nivel: "A" | "B", fila: string, nota: string | null = null): AblationRow {
  return { nivel, fila, etiqueta: `Fila ${fila}`, nota, status: "incompleta", report: null }
}

async function renderView(rows: AblationRow[] = demoRows) {
  const fetchImpl = vi.fn<typeof fetch>(
    async () => ({ ok: true, status: 200, json: async () => rows }) as Response,
  )
  const view = render(<MetricsView fetchImpl={fetchImpl} />)
  await screen.findByRole("table", { name: new RegExp(`^Nivel ${rows[0]!.nivel}:`) })
  return view
}

function table(nivel: "A" | "B") {
  return screen.getByRole("table", { name: new RegExp(`^Nivel ${nivel}:`) })
}

function metricHeaders(nivel: "A" | "B"): string[] {
  return within(table(nivel))
    .getAllByRole("columnheader")
    .slice(2)
    .map((header) => header.textContent ?? "")
}

function rowOf(fila: string): HTMLTableRowElement {
  const header = screen
    .getAllByRole("rowheader")
    .find((cell) => cell.textContent?.startsWith(fila))!
  return header.closest("tr")!
}

// Valores de una fila indexados por la cabecera bajo la que quedan.
function valuesOf(nivel: "A" | "B", fila: string): Record<string, string> {
  const cells = Array.from(rowOf(fila).querySelectorAll("td")).slice(1)
  const headers = metricHeaders(nivel)
  expect(cells).toHaveLength(headers.length)
  return Object.fromEntries(headers.map((header, i) => [header, cells[i]!.textContent ?? ""]))
}

function markedRows(): string[] {
  return screen
    .queryAllByText(SERVED_MARK)
    .map((mark) => mark.closest("tr")!.querySelector("th")!.textContent!.slice(0, 2))
}

beforeEach(() => {
  vi.mocked(findServedRow).mockClear()
  vi.mocked(formatRatio).mockClear()
  vi.mocked(formatSecondsValue).mockClear()
})

describe("CA1: fila servida", () => {
  it("con los datos publicados marca con texto visible solo A7 y B7", async () => {
    await renderView()
    expect(markedRows()).toEqual(["A7", "B7"])
    for (const mark of screen.getAllByText(SERVED_MARK)) {
      expect(mark.closest(".sr-only, [hidden], [aria-hidden='true']")).toBeNull()
    }
  })

  it("no marca ninguna fila en un nivel sin fila servida final", async () => {
    await renderView([
      pendingRow("A", "A1", "Configuración servida"),
      makeRow("A", "A2", {}, "Otra nota"),
      makeRow("B", "B1", {}, "Configuración servida"),
    ])
    expect(markedRows()).toEqual(["B1"])
  })

  it("marca la fila que decide findServedRow, sin criterio propio", async () => {
    const original = vi.mocked(findServedRow).getMockImplementation()!
    vi.mocked(findServedRow).mockImplementation((rows, nivel) =>
      rows.find((row) => row.fila === `${nivel}2`),
    )
    try {
      await renderView()
      expect(markedRows()).toEqual(["A2", "B2"])
    } finally {
      vi.mocked(findServedRow).mockImplementation(original)
    }
  })
})

describe("CA2: notas numeradas", () => {
  function expectNoteFor(nivel: "A" | "B", row: AblationRow, number: number, mark: string) {
    const link = within(rowOf(row.fila)).getByRole("link")
    expect(link.textContent).toBe(mark)
    expect(link.getAttribute("href")).toBe(`#nota-${nivel}-${number}`)
    const note = document.getElementById(`nota-${nivel}-${number}`)!
    expect(note.textContent).toContain(row.nota)
    expect(within(note).getByText(`${number}.`)).toBeTruthy()
  }

  it("cada nota publicada muestra el número del superíndice de su fila", async () => {
    await renderView()
    const marks = ["¹", "²", "³", "⁴", "⁵", "⁶", "⁷", "⁸"]
    for (const nivel of ["A", "B"] as const) {
      demoRows
        .filter((row) => row.nivel === nivel)
        .forEach((row, i) => expectNoteFor(nivel, row, i + 1, marks[i]!))
    }
  })

  it("una fila sin nota no tiene enlace ni consume número", async () => {
    const rows = [
      makeRow("A", "A1", {}, "Primera nota"),
      makeRow("A", "A2"),
      pendingRow("A", "A3", "Segunda nota"),
    ]
    await renderView(rows)
    expect(within(rowOf("A2")).queryByRole("link")).toBeNull()
    expect(within(table("A").parentElement!).getAllByRole("listitem")).toHaveLength(2)
    expectNoteFor("A", rows[0]!, 1, "¹")
    expectNoteFor("A", rows[2]!, 2, "²")
  })
})

describe("CA3: columnas visibles", () => {
  it("con los datos publicados oculta en el nivel A las cuatro columnas de generación", async () => {
    await renderView()
    expect(metricHeaders("A")).toEqual([...RETRIEVAL, "Abstention F1", ...LATENCY])
    expect(metricHeaders("B")).toEqual(ALL_METRICS)
    expect(valuesOf("A", "A7")).toEqual({
      "Recall@5": "0,938",
      MRR: "0,975",
      "NDCG@5": "0,928",
      "Abstention F1": "0,857",
      "Latencia p50 (s)": "1,7",
      "Latencia p95 (s)": "4,8",
    })
  })

  it("decide por los datos y no por el nivel: 0 cuenta como valor y basta una fila", async () => {
    await renderView([
      makeRow("A", "A1", {
        generation: {
          faithfulness: 0,
          answer_relevancy: null,
          citation_precision: 0,
          citation_recall: 0,
        },
      }),
      makeRow("A", "A2"),
      makeRow("B", "B1"),
    ])
    expect(metricHeaders("A")).toEqual([
      ...RETRIEVAL,
      "Faithfulness",
      "Citation P",
      "Citation R",
      ...LATENCY,
    ])
    expect(valuesOf("A", "A1").Faithfulness).toBe("0,000")
    expect(valuesOf("A", "A2").Faithfulness).toBe("—")
    expect(metricHeaders("B")).toEqual([...RETRIEVAL, ...LATENCY])
  })

  it("la fila pendiente ocupa exactamente las columnas de métrica visibles", async () => {
    await renderView([makeRow("A", "A1"), pendingRow("A", "A2")])
    expect(metricHeaders("A")).toEqual([...RETRIEVAL, ...LATENCY])
    expect(within(rowOf("A2")).getByText("pendiente").getAttribute("colspan")).toBe("5")
  })

  it("un nivel sin ningún informe muestra todas las columnas y colSpan no es 0", async () => {
    await renderView([pendingRow("A", "A1"), pendingRow("A", "A2")])
    expect(metricHeaders("A")).toEqual(ALL_METRICS)
    for (const pending of screen.getAllByText("pendiente")) {
      expect(pending.getAttribute("colspan")).toBe("10")
    }
  })
})

describe("CA4: latencias", () => {
  it("muestra una sola vez la nota de origen aunque haya latencias en los dos niveles", async () => {
    await renderView()
    expect(screen.getAllByText(LATENCY_NOTE)).toHaveLength(1)
  })

  it("una latencia 0 es un valor: se muestra sin unidad y con la nota", async () => {
    await renderView([makeRow("A", "A1", { latency: { p50_ms: 0, p95_ms: 2350 } })])
    expect(valuesOf("A", "A1")["Latencia p50 (s)"]).toBe("0,0")
    expect(valuesOf("A", "A1")["Latencia p95 (s)"]).toBe("2,4")
    expect(screen.getAllByText(LATENCY_NOTE)).toHaveLength(1)
  })

  it("sin ningún informe no muestra la nota aunque las columnas estén visibles", async () => {
    await renderView([pendingRow("A", "A1"), pendingRow("B", "B1")])
    expect(metricHeaders("A")).toEqual(ALL_METRICS)
    expect(screen.queryByText(LATENCY_NOTE)).toBeNull()
  })

  it("sin valores de latencia oculta las columnas y la nota", async () => {
    const latency = { p50_ms: null, p95_ms: null } as unknown as Report["latency"]
    await renderView([makeRow("A", "A1", { latency })])
    expect(metricHeaders("A")).toEqual(RETRIEVAL)
    expect(screen.queryByText(LATENCY_NOTE)).toBeNull()
  })
})

describe("CA5: identificador del dataset", () => {
  it.each([
    ["el publicado", demoRows[0]!.report!.dataset_version, "21b4cb61a621"],
    ["uno de 13 caracteres", "abcdefghijklm", "abcdefghijkl"],
    ["uno más corto que 12", "v1.0", "v1.0"],
  ])("recorta %s y conserva el valor completo en title", async (_, full, shown) => {
    const { container } = await renderView([makeRow("A", "A1", { dataset_version: full })])
    expect(screen.queryByTitle(full)?.textContent).toBe(shown)
    if (full !== shown) expect(container.textContent).not.toContain(full)
  })
})

describe("CA6: formato desde lib/format", () => {
  it("formatea ratios y segundos con el módulo común", async () => {
    await renderView()
    expect(formatRatio).toHaveBeenCalledWith(0.925)
    expect(formatSecondsValue).toHaveBeenCalledWith(demoRows[0]!.report!.latency.p50_ms)
  })
})
