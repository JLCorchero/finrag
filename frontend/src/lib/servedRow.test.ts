import { describe, expect, it } from "vitest"

import type { AblationRow } from "@/api/types"
import { formatSecondsValue } from "@/lib/format"
import { findServedRow, selectHeadlineMetrics } from "@/lib/headline"
import { readDemo } from "@/test/readDemo"

const demoRows = readDemo<AblationRow[]>("eval_summary.json")

function rowById(rows: AblationRow[], fila: string): AblationRow {
  return rows.find((row) => row.fila === fila)!
}

describe("findServedRow (T8.6 CA1)", () => {
  it("con los datos publicados devuelve A7 en el nivel A y B7 en el nivel B", () => {
    expect(findServedRow(demoRows, "A")?.fila).toBe("A7")
    expect(findServedRow(demoRows, "B")?.fila).toBe("B7")
  })

  it("descarta una fila servida incompleta y notas que no son exactamente la servida", () => {
    const rows = structuredClone(demoRows)
    rowById(rows, "A7").status = "incompleta"
    rowById(rows, "A7").report = null
    rowById(rows, "A5").nota = "Configuración servida hasta la Fase 6"
    rowById(rows, "B7").nota = "configuración servida"

    // Control positivo: sin él, devolver siempre undefined bastaría.
    expect(findServedRow(demoRows, "A")?.fila).toBe("A7")
    expect(findServedRow(rows, "A")).toBeUndefined()
    expect(findServedRow(rows, "B")).toBeUndefined()
  })

  it("con dos filas servidas en un nivel elige la primera, la misma que las cifras clave", () => {
    const rows = structuredClone(demoRows)
    rowById(rows, "A5").nota = "Configuración servida"

    expect(findServedRow(rows, "A")?.fila).toBe("A5")
    expect(selectHeadlineMetrics(rows).recallAt5).toBe(0.9125)
  })

  it("las cifras clave con los datos publicados son las de A7 y B7", () => {
    expect(selectHeadlineMetrics(demoRows)).toEqual({
      recallAt5: 0.9375,
      abstentionF1: 0.888888888888889,
    })
  })
})

describe("formatSecondsValue (T8.6 CA6)", () => {
  it.each([
    [null, "—"],
    [undefined, "—"],
    [0, "0,0"],
    [999, "1,0"],
    [2300, "2,3"],
    [2349, "2,3"],
    [2350, "2,4"],
  ] as const)("formatSecondsValue(%s) devuelve %s", (input, expected) => {
    expect(formatSecondsValue(input)).toBe(expected)
  })
})
