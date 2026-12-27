import { createSyn } from "@web-mcp/syn"
import type {
  BasicOperation,
  OperationRequest,
  OperationResponse,
  OperationTarget,
  TextInputEventDiagnostic,
  TextInputState,
} from "@/types/operations"
import { queryRef } from "./snapshot"

const mainWorldRequestEvent = "web-mcp:operation:request"
const mainWorldResponseEvent = "web-mcp:operation:response"
const mainWorldTimeout = 5_000

type Adapter = {
  run(
    operation: BasicOperation,
    target: Element | null,
    coords?: Point,
  ): Promise<void>
}

type Point = {
  x: number
  y: number
  clientX: number
  clientY: number
  pageX: number
  pageY: number
  screenX: number
  screenY: number
  offsetX: number
  offsetY: number
}

let syn: ReturnType<typeof createSyn> | undefined
let mainWorldRequestSequence = 0

function getSyn() {
  return (syn ||= createSyn())
}

const synAdapter: Adapter = {
  async run(operation, target, coords) {
    const api = getSyn()
    switch (operation.kind) {
      case "pointer":
        if (operation.action === "click")
          runSynPointer(api, "click", requireTarget(target), coords)
        else if (operation.action === "dblclick")
          runSynPointer(api, "dblclick", requireTarget(target), coords)
        else dispatchHover(requireTarget(target), coords)
        return
      case "text":
        await runSynType(api, requireTarget(target), operation.text)
        return
      case "clear":
        clearEditable(requireTarget(target))
        return
      case "key":
        runSynKey(api, keyboardTarget(target), operation)
        return
      case "focus":
        asHTMLElement(requireTarget(target)).focus()
        return
      case "blur":
        asHTMLElement(requireTarget(target)).blur()
        return
      case "scroll":
        scrollTarget(target, operation.deltaX, operation.deltaY)
        return
      case "wheel":
        dispatchWheel(
          requireTarget(target),
          operation.deltaX,
          operation.deltaY,
          coords,
        )
    }
  },
}

function runSynType(
  api: ReturnType<typeof createSyn>,
  target: Element,
  text: string,
) {
  return new Promise<void>((resolve) => {
    api.type(target, text, resolve)
  })
}

export async function runOperation(
  request: OperationRequest,
): Promise<OperationResponse> {
  if (request.backend === "user-event") {
    return runInMainWorld(toMainWorldRequest(request))
  }
  if (request.backend !== "syn") {
    throw new Error(
      `The "${request.backend}" operation backend is not available yet`,
    )
  }

  const resolved = resolveTarget("target" in request.operation
    ? request.operation.target
    : undefined)
  let diagnostics: OperationResponse["diagnostics"]
  if (request.operation.kind === "text" && resolved.element) {
    const before = describeTextInputState(resolved.element)
    const trace = traceTextInputEvents(resolved.element)
    try {
      await synAdapter.run(request.operation, resolved.element, resolved.coords)
    } finally {
      trace.stop()
    }
    diagnostics = {
      valueSetter: "element",
      before,
      after: describeTextInputState(resolved.element),
      events: trace.events,
    }
  } else {
    await synAdapter.run(request.operation, resolved.element, resolved.coords)
  }

  return {
    backend: request.backend,
    operation: request.operation.kind,
    target: resolved.element
      ? describeTarget(resolved.element, request.operation)
      : undefined,
    diagnostics,
  }
}

const textInputEventTypes = [
  "keydown",
  "keypress",
  "beforeinput",
  "input",
  "keyup",
] as const

function traceTextInputEvents(target: Element) {
  const events: TextInputEventDiagnostic[] = []
  const listener = (event: Event) => {
    if (events.length >= 50 || !event.composedPath().includes(target)) return
    const inputEvent = event as InputEvent
    events.push({
      type: event.type,
      constructor: event.constructor.name,
      bubbles: event.bubbles,
      cancelable: event.cancelable,
      composed: event.composed,
      defaultPrevented: event.defaultPrevented,
      isTrusted: event.isTrusted,
      inputType: typeof inputEvent.inputType === "string"
        ? inputEvent.inputType
        : undefined,
      valueLength: getValueLength(target),
    })
  }

  for (const type of textInputEventTypes) {
    target.ownerDocument.addEventListener(type, listener)
  }

  return {
    events,
    stop() {
      for (const type of textInputEventTypes) {
        target.ownerDocument.removeEventListener(type, listener)
      }
    },
  }
}

function describeTextInputState(target: Element): TextInputState {
  const selectionTarget = target as HTMLInputElement | HTMLTextAreaElement
  return {
    active: target.ownerDocument.activeElement === target,
    valueLength: getValueLength(target),
    selectionStart: "selectionStart" in selectionTarget
      ? selectionTarget.selectionStart
      : undefined,
    selectionEnd: "selectionEnd" in selectionTarget
      ? selectionTarget.selectionEnd
      : undefined,
  }
}

function getValueLength(target: Element) {
  if (target.tagName === "INPUT" || target.tagName === "TEXTAREA") {
    return (target as HTMLInputElement | HTMLTextAreaElement).value.length
  }
  if ((target as HTMLElement).isContentEditable) {
    return target.textContent?.length ?? 0
  }
  return undefined
}

function toMainWorldRequest(request: OperationRequest): OperationRequest {
  const operation = request.operation
  if (!("target" in operation) || !operation.target || !("ref" in operation.target)) {
    return request
  }

  const element = queryRef(operation.target.ref)
  const rect = element.getBoundingClientRect()
  return {
    ...request,
    operation: {
      ...operation,
      target: {
        point: {
          x: rect.left + rect.width / 2,
          y: rect.top + rect.height / 2,
        },
      },
    },
  }
}

function runInMainWorld(
  request: OperationRequest,
): Promise<OperationResponse> {
  const id = `${Date.now().toString(36)}-${++mainWorldRequestSequence}`

  return new Promise((resolve, reject) => {
    const timeout = window.setTimeout(() => {
      cleanup()
      reject(new Error(
        "The MAIN-world user-event bridge did not respond. Reload the target tab so the updated content script can be injected.",
      ))
    }, mainWorldTimeout)

    const onResponse = (event: Event) => {
      const detail = (event as CustomEvent<string>).detail
      if (typeof detail !== "string") return

      let message: {
        id?: string
        result?: OperationResponse
        error?: string
      }
      try {
        message = JSON.parse(detail)
      } catch {
        return
      }
      if (message.id !== id) return

      cleanup()
      if (message.error) reject(new Error(message.error))
      else if (message.result) resolve(message.result)
      else reject(new Error("The MAIN-world bridge returned an empty response"))
    }

    const cleanup = () => {
      window.clearTimeout(timeout)
      window.removeEventListener(mainWorldResponseEvent, onResponse)
    }

    window.addEventListener(mainWorldResponseEvent, onResponse)
    window.dispatchEvent(new CustomEvent(mainWorldRequestEvent, {
      detail: JSON.stringify({ id, request }),
    }))
  })
}

function resolveTarget(target?: OperationTarget) {
  if (!target) return { element: null, coords: undefined }
  if ("ref" in target) {
    return { element: queryRef(target.ref), coords: undefined }
  }

  const viewport = getViewportSize()
  const x = target.point.normalized ? target.point.x * viewport.width : target.point.x
  const y = target.point.normalized ? target.point.y * viewport.height : target.point.y
  const element = document.elementFromPoint(x, y)
  if (!element) {
    throw new Error(`No element found at (${Math.round(x)}, ${Math.round(y)})`)
  }
  const rect = element.getBoundingClientRect()
  return {
    element,
    coords: {
      x,
      y,
      clientX: x,
      clientY: y,
      pageX: x + window.scrollX,
      pageY: y + window.scrollY,
      screenX: window.screenX + x,
      screenY: window.screenY + (window.outerHeight - window.innerHeight) + y,
      offsetX: x - rect.left,
      offsetY: y - rect.top,
    },
  }
}

function requireTarget(target: Element | null): Element {
  if (!target) throw new Error("This operation requires a target")
  return target
}

function getViewportSize() {
  return {
    width:
      window.visualViewport?.width ||
      document.documentElement.clientWidth ||
      window.innerWidth,
    height:
      window.visualViewport?.height ||
      document.documentElement.clientHeight ||
      window.innerHeight,
  }
}

function asHTMLElement(target: Element): HTMLElement {
  if (!(target instanceof HTMLElement)) {
    throw new Error(`Element <${target.tagName.toLowerCase()}> is not focusable`)
  }
  return target
}

function keyboardTarget(preferred: Element | null) {
  if (preferred) {
    asHTMLElement(preferred).focus()
    return preferred
  }
  const element = deepActiveElement(document)
  if (!element) throw new Error("There is no active keyboard target")
  return element
}

function deepActiveElement(doc: Document): Element | null {
  let active: Element | null = doc.activeElement
  const visited = new Set<Element>()
  while (active && !visited.has(active)) {
    visited.add(active)
    if (active.shadowRoot?.activeElement) {
      active = active.shadowRoot.activeElement
      continue
    }
    if (active.tagName === "IFRAME") {
      try {
        const childActive = (active as HTMLIFrameElement).contentDocument
          ?.activeElement
        if (childActive) {
          active = childActive
          continue
        }
      } catch {
        // Cross-origin frames can only receive focus on the iframe element.
      }
    }
    break
  }
  return active
}

function runSynPointer(
  api: ReturnType<typeof createSyn>,
  action: "click" | "dblclick",
  target: Element,
  coords?: Point,
) {
  const invoke = api[action] as unknown as (
    element: Element,
    options?: Point,
  ) => void
  invoke(target, coords)
}

function dispatchHover(target: Element, coords?: Point) {
  const options = {
    bubbles: true,
    cancelable: true,
    composed: true,
    view: window,
    ...coords,
  }
  target.dispatchEvent(new PointerEvent("pointerover", options))
  target.dispatchEvent(new PointerEvent("pointerenter", {
    ...options,
    bubbles: false,
  }))
  target.dispatchEvent(new PointerEvent("pointermove", options))
  target.dispatchEvent(new MouseEvent("mouseover", options))
  target.dispatchEvent(new MouseEvent("mouseenter", {
    ...options,
    bubbles: false,
  }))
  target.dispatchEvent(new MouseEvent("mousemove", options))
}

function dispatchWheel(
  target: Element,
  deltaX: number,
  deltaY: number,
  coords?: Point,
) {
  const shouldRunDefault = target.dispatchEvent(new WheelEvent("wheel", {
    bubbles: true,
    cancelable: true,
    composed: true,
    view: window,
    deltaMode: WheelEvent.DOM_DELTA_PIXEL,
    deltaX,
    deltaY,
    ...coords,
  }))
  if (shouldRunDefault) scrollTarget(target, deltaX, deltaY)
}

function clearEditable(target: Element) {
  const element = asHTMLElement(target)
  element.focus()
  if (
    element instanceof HTMLInputElement ||
    element instanceof HTMLTextAreaElement
  ) {
    const setter = Object.getOwnPropertyDescriptor(
      Object.getPrototypeOf(element),
      "value",
    )?.set
    setter?.call(element, "")
  } else if (element.isContentEditable) {
    element.textContent = ""
  } else {
    throw new Error("Target is not editable")
  }
  element.dispatchEvent(new InputEvent("input", {
    bubbles: true,
    inputType: "deleteContentBackward",
  }))
  element.dispatchEvent(new Event("change", { bubbles: true }))
}

function scrollTarget(target: Element | null, deltaX: number, deltaY: number) {
  const scrollable = findScrollableAncestor(target, deltaX, deltaY)
  if (scrollable) {
    scrollable.scrollBy({ left: deltaX, top: deltaY, behavior: "instant" })
  } else {
    window.scrollBy({ left: deltaX, top: deltaY, behavior: "instant" })
  }
}

function findScrollableAncestor(
  target: Element | null,
  deltaX: number,
  deltaY: number,
) {
  let element = target instanceof HTMLElement ? target : null
  while (element && element !== document.body) {
    const style = getComputedStyle(element)
    const canScrollY =
      deltaY !== 0 &&
      /(auto|scroll)/.test(style.overflowY) &&
      element.scrollHeight > element.clientHeight
    const canScrollX =
      deltaX !== 0 &&
      /(auto|scroll)/.test(style.overflowX) &&
      element.scrollWidth > element.clientWidth
    if (canScrollY || canScrollX) return element
    element = element.parentElement
  }
  return null
}

function runSynKey(
  api: ReturnType<typeof createSyn>,
  target: Element,
  operation: Extract<BasicOperation, { kind: "key" }>,
) {
  const keyApi = api.key as typeof api.key & Record<string, boolean>
  const modifiers = operation.modifiers
  keyApi.altKey = !!modifiers?.alt
  keyApi.ctrlKey = !!modifiers?.ctrl
  keyApi.metaKey = !!modifiers?.meta
  keyApi.shiftKey = !!modifiers?.shift
  try {
    api.key(target, toSynKey(operation.key))
  } finally {
    keyApi.altKey = false
    keyApi.ctrlKey = false
    keyApi.metaKey = false
    keyApi.shiftKey = false
  }
}

function toSynKey(key: string) {
  const aliases: Record<string, string> = {
    ArrowDown: "down",
    ArrowLeft: "left",
    ArrowRight: "right",
    ArrowUp: "up",
    Backspace: "backspace",
    Enter: "enter",
    Escape: "escape",
    " ": "space",
  }
  return aliases[key] || key.toLowerCase()
}

function describeTarget(
  target: Element,
  operation: BasicOperation,
): OperationResponse["target"] {
  const label =
    target.getAttribute("aria-label") ||
    target.getAttribute("title") ||
    target.textContent?.trim().replace(/\s+/g, " ").slice(0, 80) ||
    ""
  const result: NonNullable<OperationResponse["target"]> = {
    tag: target.tagName.toLowerCase(),
    role: target.getAttribute("role"),
    label,
  }
  if ("target" in operation && operation.target && "point" in operation.target) {
    const point = operation.target.point
    const viewport = getViewportSize()
    result.point = {
      x: Math.round(point.normalized ? point.x * viewport.width : point.x),
      y: Math.round(point.normalized ? point.y * viewport.height : point.y),
    }
  }
  return result
}
