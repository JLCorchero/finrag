import { act, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import type { AblationRow, FinRAGResponse } from "@/api/types"
import App from "@/App"
import { readDemo } from "@/test/readDemo"
import { readFixture } from "@/test/readFixture"

const evalRows = readDemo<AblationRow[]>("eval_summary.json")
const answered = readFixture<FinRAGResponse>("answered.json")

const LOADING_TEXT = "Buscando artículos y comprobando las citas…"

const { getRecordedResponseMock } = vi.hoisted(() => ({
  getRecordedResponseMock: vi.fn(),
}))

vi.mock("@/lib/recordings", () => ({
  RECORDED_AT: "2026-12-07T11:39:14.305567Z",
  getRecordedResponse: getRecordedResponseMock,
}))

let scrollIntoViewMock: ReturnType<typeof vi.fn>
let originalScrollIntoView: PropertyDescriptor | undefined

beforeEach(() => {
  getRecordedResponseMock.mockReset()
  scrollIntoViewMock = vi.fn()
  originalScrollIntoView = Object.getOwnPropertyDescriptor(Element.prototype, "scrollIntoView")
  Object.defineProperty(Element.prototype, "scrollIntoView", {
    configurable: true,
    writable: true,
    value: scrollIntoViewMock,
  })
})

afterEach(() => {
  if (originalScrollIntoView) {
    Object.defineProperty(Element.prototype, "scrollIntoView", originalScrollIntoView)
  } else {
    delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView
  }
})

function apiResponse(payload: unknown, status = 200): Response {
  return {
    ok: status === 200,
    status,
    headers: new Headers(status === 429 ? { "Retry-After": "60" } : undefined),
    json: async () => payload,
  } as Response
}

function fetchWith(query: () => Promise<Response>) {
  return vi.fn<typeof fetch>((input) =>
    String(input) === "/api/query" ? query() : Promise.resolve(apiResponse(evalRows)),
  )
}

function deferred() {
  let resolve!: (response: Response) => void
  const promise = new Promise<Response>((done) => {
    resolve = done
  })
  return { promise, resolve }
}

function responseWithTwoCitations(): FinRAGResponse {
  const result = structuredClone(answered)
  const source = result.retrieval_trace.final[0]!
  const second = {
    ...source,
    citation_id: "C2",
    final_rank: 2,
    rerank_score: 0.74,
    chunk: {
      ...source.chunk,
      chunk_id: "32022R2554:art-20:0",
      articulo: "20",
      citation_label: "DORA · Art. 20",
      text: "Las entidades deberán mantener una gestión adecuada de incidentes.",
    },
  }
  result.retrieval_trace.candidates.push(second)
  result.retrieval_trace.final.push(second)
  result.claims![0]!.citation_ids.push("C2")
  result.citations!.push({
    ...result.citations![0]!,
    citation_id: "C2",
    chunk_id: second.chunk.chunk_id,
    label: second.chunk.citation_label,
    text: second.chunk.text,
  })
  return result
}

function textarea(): HTMLElement {
  return screen.getByRole("textbox", { name: "¿Qué necesitas comprobar?" })
}

function submitButton(): HTMLButtonElement {
  return screen.getByRole("button", { name: "Consultar" }) as HTMLButtonElement
}

function resultRegion(): HTMLElement {
  return screen.getByRole("region", { name: "Resultado de la consulta" })
}

function announcementRegion(): Element {
  return document.querySelector('[aria-live="polite"][aria-atomic="true"].sr-only')!
}

function liveTexts(): string {
  return Array.from(document.querySelectorAll('[aria-live], [role="status"], [role="alert"]'))
    .map((element) => element.textContent ?? "")
    .join(" | ")
}

// Anota, en el momento de cada desplazamiento, si la tarjeta de carga ya está en el DOM.
function recordLoadingCardOnScroll(): boolean[] {
  const seen: boolean[] = []
  scrollIntoViewMock.mockImplementation(() => {
    seen.push(screen.queryByText(LOADING_TEXT) !== null)
  })
  return seen
}

describe("T8.7 · C4: desplazamiento con la tarjeta de carga presente", () => {
  it("al enviar, desplaza cuando la tarjeta de carga ya está en el DOM", async () => {
    getRecordedResponseMock.mockResolvedValue(null)
    const fetchImpl = fetchWith(() => new Promise<Response>(() => {}))
    render(<App fetchImpl={fetchImpl} />)
    await waitFor(() => expect(getRecordedResponseMock).toHaveBeenCalled())
    const seen = recordLoadingCardOnScroll()

    fireEvent.change(textarea(), { target: { value: "¿Qué exige DORA?" } })
    fireEvent.click(submitButton())

    expect(screen.getByText(LOADING_TEXT)).toBeTruthy()
    expect(seen).toEqual([true])
  })

  it("al reintentar, desplaza cuando la tarjeta de carga ya está en el DOM", async () => {
    getRecordedResponseMock.mockResolvedValue(null)
    let calls = 0
    const fetchImpl = fetchWith(() => {
      calls += 1
      return calls === 1
        ? Promise.resolve(apiResponse({ detail: "Caída temporal" }, 503))
        : new Promise<Response>(() => {})
    })
    render(<App fetchImpl={fetchImpl} />)
    await waitFor(() => expect(getRecordedResponseMock).toHaveBeenCalled())
    fireEvent.change(textarea(), { target: { value: "¿Qué exige DORA?" } })
    fireEvent.click(submitButton())
    const retryButton = await screen.findByRole("button", { name: "Reintentar" })
    const seen = recordLoadingCardOnScroll()

    fireEvent.click(retryButton)

    expect(screen.getByText(LOADING_TEXT)).toBeTruthy()
    expect(seen).toEqual([true])
  })
})

describe("T8.7 · C6: un solo anuncio por resultado", () => {
  it("la cita seleccionada sola al llegar la respuesta no se anuncia", async () => {
    getRecordedResponseMock.mockResolvedValue(null)
    const fetchImpl = fetchWith(async () => apiResponse(responseWithTwoCitations()))
    render(<App fetchImpl={fetchImpl} />)
    await waitFor(() => expect(getRecordedResponseMock).toHaveBeenCalled())

    fireEvent.change(textarea(), { target: { value: "¿Qué exige DORA?" } })
    fireEvent.click(submitButton())
    expect(await screen.findByRole("heading", { name: "Respuesta con citas comprobadas" })).toBeTruthy()

    expect(announcementRegion().textContent).toBe("Respuesta lista con 2 citas")
    const inspectorTitle = document.getElementById("titulo-inspector")!
    expect(inspectorTitle.hasAttribute("aria-live")).toBe(false)
    expect(liveTexts()).not.toContain("Cita seleccionada")
  })

  it("al pulsar una cita la anuncia por la región persistente", async () => {
    getRecordedResponseMock.mockResolvedValue(null)
    const response = responseWithTwoCitations()
    const [first, second] = response.citations!
    const fetchImpl = fetchWith(async () => apiResponse(response))
    render(<App fetchImpl={fetchImpl} />)
    await waitFor(() => expect(getRecordedResponseMock).toHaveBeenCalled())
    const region = announcementRegion()

    fireEvent.change(textarea(), { target: { value: "¿Qué exige DORA?" } })
    fireEvent.click(submitButton())
    expect(await screen.findByRole("heading", { name: "Respuesta con citas comprobadas" })).toBeTruthy()

    fireEvent.click(screen.getByRole("button", { name: `[${second!.label}]` }))
    expect(announcementRegion()).toBe(region)
    expect(region.textContent).toBe(`Cita seleccionada: ${second!.label}`)

    fireEvent.click(screen.getByRole("button", { name: `[${first!.label}]` }))
    expect(region.textContent).toBe(`Cita seleccionada: ${first!.label}`)
  })
})

describe("T8.7 · C7: foco tras un 429", () => {
  const tooMany = () => apiResponse({ detail: "Límite alcanzado", retry_after_s: 60 }, 429)

  async function sendWithFocusOnSubmit() {
    getRecordedResponseMock.mockResolvedValue(null)
    const pending = deferred()
    const view = render(<App fetchImpl={fetchWith(() => pending.promise)} />)
    await waitFor(() => expect(getRecordedResponseMock).toHaveBeenCalled())
    fireEvent.change(textarea(), { target: { value: "¿Qué exige DORA?" } })
    submitButton().focus()
    fireEvent.click(submitButton())
    const rateLimit = async () => {
      await act(async () => {
        pending.resolve(tooMany())
      })
      expect(await screen.findByText(/Has alcanzado el límite/)).toBeTruthy()
      expect(submitButton().disabled).toBe(true)
    }
    return { view, rateLimit }
  }

  it("lleva el foco al resultado solo si estaba en un control que queda deshabilitado", async () => {
    // El foco pasó al textarea durante la carga: no se mueve.
    const inTextarea = await sendWithFocusOnSubmit()
    textarea().focus()
    await inTextarea.rateLimit()
    expect(document.activeElement).toBe(textarea())
    inTextarea.view.unmount()

    // El foco está en otro control que sigue habilitado: tampoco se mueve.
    const inExample = await sendWithFocusOnSubmit()
    const example = screen.getByRole("button", { name: "DORA · Pruebas de penetración" })
    example.focus()
    await inExample.rateLimit()
    expect(document.activeElement).toBe(example)
    inExample.view.unmount()

    // El foco sigue en «Consultar», que queda deshabilitado.
    const inSubmit = await sendWithFocusOnSubmit()
    const focusSpy = vi.spyOn(resultRegion(), "focus")
    await inSubmit.rateLimit()
    expect(document.activeElement).toBe(resultRegion())
    expect(focusSpy).toHaveBeenCalledWith({ preventScroll: true })
  })

})
