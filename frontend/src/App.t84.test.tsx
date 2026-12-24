import { act, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import type { AblationRow, FinRAGResponse } from "@/api/types"
import App from "@/App"
import { ABSTENTION_LABELS } from "@/lib/queryState"
import { readDemo } from "@/test/readDemo"
import { readFixture } from "@/test/readFixture"

type DemoRecordingFixture = {
  generated_at: string
  responses: Record<string, FinRAGResponse>
}

const recording = readDemo<DemoRecordingFixture>("responses.json")
const evalRows = readDemo<AblationRow[]>("eval_summary.json")
const doraRecording = recording.responses["dora-tlpt"]!
const answered = readFixture<FinRAGResponse>("answered.json")
const abstained = readFixture<FinRAGResponse>("abstained_low_retrieval_score.json")

const { getRecordedResponseMock } = vi.hoisted(() => ({
  getRecordedResponseMock: vi.fn(),
}))

vi.mock("@/lib/recordings", () => ({
  RECORDED_AT: "2026-12-07T11:39:14.305567Z",
  getRecordedResponse: getRecordedResponseMock,
}))

let scrollIntoViewMock: ReturnType<typeof vi.fn>
let originalScrollIntoView: PropertyDescriptor | undefined
let originalMatchMedia: PropertyDescriptor | undefined
let reducedMotion = false

function apiResponse(payload: unknown, status = 200): Response {
  return {
    ok: status === 200,
    status,
    json: async () => payload,
  } as Response
}

function getAnnouncementRegion(): Element | null {
  return document.querySelector('[aria-live="polite"][aria-atomic="true"].sr-only')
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

beforeEach(() => {
  reducedMotion = false
  getRecordedResponseMock.mockReset()
  scrollIntoViewMock = vi.fn()
  originalScrollIntoView = Object.getOwnPropertyDescriptor(Element.prototype, "scrollIntoView")
  Object.defineProperty(Element.prototype, "scrollIntoView", {
    configurable: true,
    writable: true,
    value: scrollIntoViewMock,
  })
  originalMatchMedia = Object.getOwnPropertyDescriptor(window, "matchMedia")
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    writable: true,
    value: vi.fn((query: string) => ({
      matches: query === "(prefers-reduced-motion: reduce)" ? reducedMotion : false,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
      onchange: null,
    })),
  })
})

afterEach(() => {
  if (originalScrollIntoView) {
    Object.defineProperty(Element.prototype, "scrollIntoView", originalScrollIntoView)
  } else {
    delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView
  }
  if (originalMatchMedia) {
    Object.defineProperty(window, "matchMedia", originalMatchMedia)
  } else {
    delete (window as { matchMedia?: unknown }).matchMedia
  }
})

describe("desplazamiento, foco y anuncios en App (T8.4)", () => {
  it("CA4/CA5/CA6: la precarga inicial no desplaza, no anuncia ni mueve el foco", async () => {
    getRecordedResponseMock.mockResolvedValue(doraRecording)
    const fetchImpl = vi.fn<typeof fetch>(async () => apiResponse(evalRows))
    render(<App fetchImpl={fetchImpl} />)

    await waitFor(() => expect(getRecordedResponseMock).toHaveBeenCalledWith("dora-tlpt"))
    expect(await screen.findByText(/Respuesta grabada del sistema real/)).toBeTruthy()
    expect(scrollIntoViewMock).not.toHaveBeenCalled()
    expect(getAnnouncementRegion()?.textContent ?? "").toBe("")
    const resultRegion = screen.getByRole("region", { name: "Resultado de la consulta" })
    expect(document.activeElement).not.toBe(resultRegion)
  })

  it("CA4/CA5: enviar con el botón desplaza al cargar y al responder sin robar el foco", async () => {
    getRecordedResponseMock.mockResolvedValue(null)
    let resolveQuery!: (response: Response) => void
    const fetchImpl = vi.fn<typeof fetch>((input) =>
      String(input) === "/api/query"
        ? new Promise<Response>((resolve) => {
            resolveQuery = resolve
          })
        : Promise.resolve(apiResponse(evalRows)),
    )
    render(<App fetchImpl={fetchImpl} />)
    await waitFor(() => expect(getRecordedResponseMock).toHaveBeenCalled())

    const textarea = screen.getByRole("textbox", { name: "¿Qué necesitas comprobar?" })
    fireEvent.change(textarea, { target: { value: "¿Qué exige DORA?" } })
    const submit = screen.getByRole("button", { name: "Consultar" })
    submit.focus()
    fireEvent.click(submit)

    expect(scrollIntoViewMock).toHaveBeenCalledTimes(1)
    expect(scrollIntoViewMock).toHaveBeenLastCalledWith({ block: "nearest", behavior: "smooth" })
    const resultRegion = screen.getByRole("region", { name: "Resultado de la consulta" })
    expect(document.activeElement).not.toBe(resultRegion)

    await act(async () => {
      resolveQuery(apiResponse(answered))
    })
    expect(await screen.findByRole("heading", { name: "Respuesta con citas comprobadas" })).toBeTruthy()
    expect(scrollIntoViewMock).toHaveBeenCalledTimes(2)
    expect(scrollIntoViewMock).toHaveBeenLastCalledWith({ block: "nearest", behavior: "smooth" })
    expect(getAnnouncementRegion()?.textContent).toBe("Respuesta lista con 1 cita")
  })

  it("CA4: Ctrl+Enter y prefers-reduced-motion usan behavior auto", async () => {
    reducedMotion = true
    getRecordedResponseMock.mockResolvedValue(null)
    const fetchImpl = vi.fn<typeof fetch>(async (input) =>
      String(input) === "/api/query" ? apiResponse(responseWithTwoCitations()) : apiResponse(evalRows),
    )
    render(<App fetchImpl={fetchImpl} />)
    await waitFor(() => expect(getRecordedResponseMock).toHaveBeenCalled())

    const textarea = screen.getByRole("textbox", { name: "¿Qué necesitas comprobar?" })
    fireEvent.change(textarea, { target: { value: "consulta con reduced motion" } })
    fireEvent.keyDown(textarea, { key: "Enter", ctrlKey: true })

    expect(await screen.findByRole("heading", { name: "Respuesta con citas comprobadas" })).toBeTruthy()
    expect(scrollIntoViewMock).toHaveBeenCalledWith({ block: "nearest", behavior: "auto" })
    expect(getAnnouncementRegion()?.textContent).toBe("Respuesta lista con 2 citas")
  })

  it("CA4/CA5: Repetir en vivo y Reintentar mueven el foco a la región de resultado con preventScroll", async () => {
    getRecordedResponseMock.mockResolvedValue(doraRecording)
    let calls = 0
    const fetchImpl = vi.fn<typeof fetch>(async (input) => {
      if (String(input) !== "/api/query") return apiResponse(evalRows)
      calls += 1
      return calls === 1
        ? apiResponse({ detail: "Caída temporal" }, 503)
        : apiResponse(answered)
    })
    render(<App fetchImpl={fetchImpl} />)

    const repeatButton = await screen.findByRole("button", { name: "Repetir en vivo" })
    const resultRegion = screen.getByRole("region", { name: "Resultado de la consulta" })
    const focusSpy = vi.spyOn(resultRegion, "focus")
    fireEvent.click(repeatButton)

    expect(focusSpy).toHaveBeenCalledWith({ preventScroll: true })
    expect(document.activeElement).toBe(resultRegion)
    // Error: solo role="alert", no se duplica en el anuncio.
    expect((await screen.findByRole("alert")).textContent).toContain("Caída temporal")
    expect(getAnnouncementRegion()?.textContent ?? "").toBe("")

    focusSpy.mockClear()
    const retryButton = screen.getByRole("button", { name: "Reintentar" })
    retryButton.focus()
    fireEvent.click(retryButton)

    expect(focusSpy).toHaveBeenCalledWith({ preventScroll: true })
    expect(document.activeElement).toBe(resultRegion)
    expect(await screen.findByRole("heading", { name: "Respuesta con citas comprobadas" })).toBeTruthy()
  })

  it("CA6: anuncia abstención con su motivo y vacía el anuncio al iniciar otra acción", async () => {
    getRecordedResponseMock.mockResolvedValue(null)
    let resolveSecond!: (response: Response) => void
    let calls = 0
    const fetchImpl = vi.fn<typeof fetch>((input) => {
      if (String(input) !== "/api/query") return Promise.resolve(apiResponse(evalRows))
      calls += 1
      return calls === 1
        ? Promise.resolve(apiResponse(abstained))
        : new Promise<Response>((resolve) => {
            resolveSecond = resolve
          })
    })
    render(<App fetchImpl={fetchImpl} />)
    await waitFor(() => expect(getRecordedResponseMock).toHaveBeenCalled())

    const textarea = screen.getByRole("textbox", { name: "¿Qué necesitas comprobar?" })
    fireEvent.change(textarea, { target: { value: "primera consulta" } })
    fireEvent.click(screen.getByRole("button", { name: "Consultar" }))

    expect(await screen.findByRole("heading", { name: "No lo sé" })).toBeTruthy()
    expect(getAnnouncementRegion()?.textContent).toBe(
      `Sin respuesta: ${ABSTENTION_LABELS.low_retrieval_score}`,
    )

    fireEvent.change(textarea, { target: { value: "segunda consulta" } })
    fireEvent.click(screen.getByRole("button", { name: "Consultar" }))
    expect(getAnnouncementRegion()?.textContent ?? "").toBe("")

    await act(async () => {
      resolveSecond(apiResponse(abstained))
    })
    expect(getAnnouncementRegion()?.textContent).toBe(
      `Sin respuesta: ${ABSTENTION_LABELS.low_retrieval_score}`,
    )
  })

  it("CA4/CA6: pulsar un ejemplo grabado desplaza al mostrarse y una grabación tardía no desplaza ni anuncia", async () => {
    let resolveLate!: (value: FinRAGResponse | null) => void
    getRecordedResponseMock.mockImplementation((id: string) => {
      if (id === "dora-tlpt" && getRecordedResponseMock.mock.calls.length === 1) {
        return Promise.resolve(null)
      }
      if (id === "mica-reserva") {
        return new Promise<FinRAGResponse | null>((resolve) => {
          resolveLate = resolve
        })
      }
      return Promise.resolve(doraRecording)
    })
    const fetchImpl = vi.fn<typeof fetch>((input) =>
      String(input) === "/api/query"
        ? new Promise<Response>(() => {})
        : Promise.resolve(apiResponse(evalRows)),
    )
    render(<App fetchImpl={fetchImpl} />)
    await waitFor(() => expect(getRecordedResponseMock).toHaveBeenCalledTimes(1))

    // Ejemplo grabado normal: desplaza al mostrarse.
    fireEvent.click(screen.getByRole("button", { name: "DORA · Pruebas de penetración" }))
    expect(await screen.findByText(/Respuesta grabada del sistema real/)).toBeTruthy()
    expect(scrollIntoViewMock).toHaveBeenCalledTimes(1)

    // Grabación tardía tras consulta en vivo: no desplaza ni anuncia.
    scrollIntoViewMock.mockClear()
    fireEvent.click(screen.getByRole("button", { name: "MiCA · Reserva de activos" }))
    fireEvent.change(screen.getByRole("textbox", { name: "¿Qué necesitas comprobar?" }), {
      target: { value: "consulta en vivo posterior" },
    })
    fireEvent.click(screen.getByRole("button", { name: "Consultar" }))
    await waitFor(() => expect(scrollIntoViewMock).toHaveBeenCalledTimes(1))

    await act(async () => {
      resolveLate(doraRecording)
      await Promise.resolve()
    })
    expect(scrollIntoViewMock).toHaveBeenCalledTimes(1)
    expect(getAnnouncementRegion()?.textContent ?? "").toBe("")
  })
})
