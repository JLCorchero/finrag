import { describe, expect, it } from "vitest"

import { formatRatio, formatSeconds } from "@/lib/format"

describe("formato numérico es-ES (T8.3 CA5)", () => {
  it.each([
    [null, "—"],
    [undefined, "—"],
    [0, "0,000"],
    [1, "1,000"],
    [0.9995, "1,000"],
    [0.12345, "0,123"],
  ] as const)("formatRatio(%s) devuelve %s", (input, expected) => {
    expect(formatRatio(input)).toBe(expected)
  })

  it.each([
    [null, "—"],
    [undefined, "—"],
    [0, "0,0 s"],
    [999, "1,0 s"],
    [2349, "2,3 s"],
    [2350, "2,4 s"],
  ] as const)("formatSeconds(%s) devuelve %s", (input, expected) => {
    expect(formatSeconds(input)).toBe(expected)
  })
})
