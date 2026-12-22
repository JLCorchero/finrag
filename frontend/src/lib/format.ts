const ratioFormatter = new Intl.NumberFormat("es-ES", {
  minimumFractionDigits: 3,
  maximumFractionDigits: 3,
})

const secondsFormatter = new Intl.NumberFormat("es-ES", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
})

export function formatRatio(value: number | null | undefined): string {
  return value == null ? "—" : ratioFormatter.format(value)
}

export function formatSeconds(ms: number | null | undefined): string {
  return ms == null ? "—" : `${secondsFormatter.format(ms / 1000)} s`
}

// Stub de T8.6: el formato de segundos sin unidad está pendiente de implementar.
export function formatSecondsValue(_ms: number | null | undefined): string {
  return ""
}
