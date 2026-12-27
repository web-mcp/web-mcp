export const operationBackends = ["syn", "user-event", "debugger"] as const

export type OperationBackend = (typeof operationBackends)[number]

export type OperationTarget =
  | { ref: string }
  | { point: { x: number; y: number; normalized?: boolean } }

type TargetedOperation = {
  target: OperationTarget
}

export type BasicOperation =
  | (TargetedOperation & {
      kind: "pointer"
      action: "click" | "dblclick" | "hover"
    })
  | (TargetedOperation & {
      kind: "text"
      text: string
    })
  | (TargetedOperation & {
      kind: "clear"
    })
  | (Partial<TargetedOperation> & {
      kind: "key"
      key: string
      modifiers?: {
        alt?: boolean
        ctrl?: boolean
        meta?: boolean
        shift?: boolean
      }
    })
  | (TargetedOperation & {
      kind: "focus" | "blur"
    })
  | (Partial<TargetedOperation> & {
      kind: "scroll"
      deltaX: number
      deltaY: number
    })
  | (TargetedOperation & {
      kind: "wheel"
      deltaX: number
      deltaY: number
    })

export type OperationRequest = {
  backend: OperationBackend
  operation: BasicOperation
}

export type OperationResponse = {
  backend: OperationBackend
  operation: BasicOperation["kind"]
  target?: {
    tag: string
    role: string | null
    label: string
    point?: { x: number; y: number }
  }
  diagnostics?: {
    valueSetter?: "native" | "element"
    before?: TextInputState
    after?: TextInputState
    events?: TextInputEventDiagnostic[]
  }
}

export type TextInputState = {
  active: boolean
  valueLength?: number
  selectionStart?: number | null
  selectionEnd?: number | null
}

export type TextInputEventDiagnostic = {
  type: string
  constructor: string
  bubbles: boolean
  cancelable: boolean
  composed: boolean
  defaultPrevented: boolean
  isTrusted: boolean
  inputType?: string
  valueLength?: number
}
