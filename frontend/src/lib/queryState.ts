import type { ApiError } from "@/api/client"
import type { AbstentionReason, FinRAGResponse } from "@/api/types"

export const SLOW_AFTER_MS = 10_000

export const ABSTENTION_LABELS: Record<AbstentionReason, string> = {
  low_retrieval_score: "No he encontrado artículos lo bastante relacionados con tu pregunta en las normas incluidas",
  citation_verification_failed: "He descartado la respuesta porque alguna afirmación no tenía una cita válida",
  llm_declined: "El modelo no pudo responder con la evidencia disponible",
  provider_error: "No fue posible consultar los proveedores de generación",
}

export type QueryState =
  | { kind: "idle" }
  | { kind: "loading"; requestSeq: number; query: string; startedAt: number; elapsedMs: number }
  | { kind: "answered"; response: FinRAGResponse; recorded?: { recordedAt: string } }
  | {
      kind: "abstained"
      response: FinRAGResponse
      reason: AbstentionReason
      recorded?: { recordedAt: string }
    }
  | {
      kind: "error"
      error: ApiError
      query: string
      retryAfterS?: number
      retryAt?: number
    }

export type QueryEvent =
  | { type: "SUBMIT"; query: string; now: number }
  | { type: "TICK"; now: number }
  | { type: "SUCCESS"; requestSeq: number; response: FinRAGResponse }
  | { type: "FAILURE"; requestSeq: number; error: ApiError; now?: number }
  | { type: "SHOW_RECORDED"; response: FinRAGResponse; recordedAt: string }
  | { type: "PRELOAD"; response: FinRAGResponse; recordedAt: string }
  | { type: "RESET" }

export const initialQueryState: QueryState = { kind: "idle" }

export function queryStateReducer(state: QueryState, event: QueryEvent): QueryState {
  switch (event.type) {
    case "SUBMIT": {
      if (!event.query.trim()) return state
      const requestSeq = state.kind === "loading" ? state.requestSeq + 1 : 1
      return {
        kind: "loading",
        requestSeq,
        query: event.query,
        startedAt: event.now,
        elapsedMs: 0,
      }
    }
    case "TICK": {
      if (state.kind !== "loading") return state
      const elapsedMs = Math.max(state.elapsedMs, event.now - state.startedAt)
      return elapsedMs === state.elapsedMs ? state : { ...state, elapsedMs }
    }
    case "SUCCESS": {
      if (state.kind !== "loading" || event.requestSeq !== state.requestSeq) return state
      if (event.response.status === "answered") {
        return { kind: "answered", response: event.response }
      }
      const reason = event.response.abstention_reason
      if (reason === undefined || reason === null) {
        return {
          kind: "error",
          query: state.query,
          error: { kind: "unexpected", status: 200 },
        }
      }
      return { kind: "abstained", response: event.response, reason }
    }
    case "FAILURE": {
      if (state.kind !== "loading" || event.requestSeq !== state.requestSeq) return state
      if (event.error.kind === "rate_limited") {
        const retryAfterS = event.error.retryAfterS
        return {
          kind: "error",
          error: event.error,
          query: state.query,
          retryAfterS,
          retryAt: (event.now ?? Date.now()) + retryAfterS * 1000,
        }
      }
      return { kind: "error", error: event.error, query: state.query }
    }
    case "SHOW_RECORDED":
      return recordedState(event.response, event.recordedAt)
    case "PRELOAD":
      if (state.kind !== "idle") return state
      return recordedState(event.response, event.recordedAt)
    case "RESET":
      return initialQueryState
  }
}

function recordedState(response: FinRAGResponse, recordedAt: string): QueryState {
  if (response.status === "answered") {
    return { kind: "answered", response, recorded: { recordedAt } }
  }
  const reason = response.abstention_reason
  if (reason === undefined || reason === null) {
    return { kind: "error", query: response.query, error: { kind: "unexpected", status: 200 } }
  }
  return { kind: "abstained", response, reason, recorded: { recordedAt } }
}
