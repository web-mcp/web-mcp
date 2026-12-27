import userEvent from "@testing-library/user-event"
import type {
  BasicOperation,
  OperationRequest,
  OperationResponse,
  OperationTarget,
  TextInputEventDiagnostic,
  TextInputState,
} from "@/types/operations"

const requestEvent = "web-mcp:operation:request"
const responseEvent = "web-mcp:operation:response"

const users = new WeakMap<Document, ReturnType<typeof userEvent.setup>>()

window.addEventListener(requestEvent, (event) => {
  const detail = (event as CustomEvent<string>).detail
  if (typeof detail !== "string") return

  let message: { id: string; request: OperationRequest }
  try {
    message = JSON.parse(detail)
  } catch {
    return
  }

  void runMainWorldOperation(message.request)
    .then((result) => respond(message.id, { result }))
    .catch((error) => respond(message.id, {
      error: error instanceof Error ? error.message : String(error),
    }))
})

async function runMainWorldOperation(
  request: OperationRequest,
): Promise<OperationResponse> {
  const { operation } = request
  const resolved = resolveTarget("target" in operation
    ? operation.target
    : undefined)

  let diagnostics: OperationResponse["diagnostics"]

  switch (operation.kind) {
    case "pointer":
      await runPointer(
        getUser(document),
        operation.action,
        requireTarget(resolved.element),
        resolved.coords,
      )
      break
    case "text": {
      const requestedTarget = requireTarget(resolved.element)
      const activeTarget = getDeepActiveElement(document)
      const target = activeTarget && isTextEntryTarget(activeTarget)
        ? activeTarget
        : requestedTarget
      if (getDeepActiveElement(target.ownerDocument) !== target) {
        asHTMLElement(target).focus()
      }
      const before = describeTextInputState(target)
      const trace = traceTextInputEvents(target)
      try {
        await getUser(target.ownerDocument)
          .setup({ skipClick: true })
          .type(target, operation.text)
      } finally {
        trace.stop()
      }
      diagnostics = {
        valueSetter: "element",
        before,
        after: describeTextInputState(target),
        events: trace.events,
      }
      break
    }
    case "clear":
      await getUser(document).clear(requireTarget(resolved.element))
      break
    case "key": {
      const activeDocument = getDeepActiveDocument(document)
      await getUser(activeDocument).keyboard(
        toUserEventKey(operation.key, operation.modifiers),
      )
      break
    }
    case "focus":
      asHTMLElement(requireTarget(resolved.element)).focus()
      break
    case "blur":
      asHTMLElement(requireTarget(resolved.element)).blur()
      break
    case "scroll":
      scrollTarget(resolved.element, operation.deltaX, operation.deltaY)
      break
    case "wheel":
      dispatchWheel(
        requireTarget(resolved.element),
        operation.deltaX,
        operation.deltaY,
        resolved.coords,
      )
  }

  return {
    backend: "user-event",
    operation: operation.kind,
    target: resolved.element
      ? describeTarget(resolved.element, operation)
      : undefined,
    diagnostics,
  }
}

async function runPointer(
  api: ReturnType<typeof userEvent.setup>,
  action: Extract<BasicOperation, { kind: "pointer" }>["action"],
  target: Element,
  coords?: PointerCoords,
) {
  if (!coords) {
    if (action === "click") await api.click(target)
    else if (action === "dblclick") await api.dblClick(target)
    else await api.hover(target)
    return
  }

  const position = { target, coords }
  if (action === "hover") {
    await api.pointer(position)
  } else {
    await api.pointer([
      position,
      action === "dblclick"
        ? "[MouseLeft][MouseLeft]"
        : "[MouseLeft]",
    ])
  }
}

function getUser(doc: Document) {
  let user = users.get(doc)
  if (!user) {
    user = userEvent.setup({
      browserCompatibility: {
        caretPositionFromPoint: true,
        legacyKeyboardProperties: true,
        valueSetter: "element",
      },
      document: doc,
      // Keep user-event's task boundary between subsequent inputs. Real-page
      // frameworks may commit controlled state asynchronously between keys.
      delay: 0,
      pointerEventsCheck: 0,
    })
    users.set(doc, user)
  }
  return user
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
  const doc = target.ownerDocument
  const listener = (event: Event) => {
    if (
      events.length >= 50 ||
      !event.composedPath().includes(target)
    ) {
      return
    }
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
    doc.addEventListener(type, listener)
  }

  return {
    events,
    stop() {
      for (const type of textInputEventTypes) {
        doc.removeEventListener(type, listener)
      }
    },
  }
}

function describeTextInputState(target: Element): TextInputState {
  const selectionTarget = target as HTMLInputElement | HTMLTextAreaElement
  return {
    active: getDeepActiveElement(target.ownerDocument) === target,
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

function getDeepActiveDocument(root: Document): Document {
  let current = root
  const visited = new Set<Document>()
  while (!visited.has(current)) {
    visited.add(current)
    const active = current.activeElement
    if (active?.tagName !== "IFRAME") break
    try {
      const childDocument = (active as HTMLIFrameElement).contentDocument
      if (!childDocument) break
      current = childDocument
    } catch {
      break
    }
  }
  return current
}

function getDeepActiveElement(root: Document): Element | null {
  let active: Element | null = root.activeElement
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
        // Cross-origin frames expose only the iframe element.
      }
    }
    break
  }
  return active
}

function isTextEntryTarget(target: Element) {
  if ((target as HTMLElement).isContentEditable) return true
  if (target.tagName === "TEXTAREA") {
    const textarea = target as HTMLTextAreaElement
    return !textarea.disabled && !textarea.readOnly
  }
  if (target.tagName !== "INPUT") return false

  const input = target as HTMLInputElement
  return (
    !input.disabled &&
    !input.readOnly &&
    ![
      "button",
      "checkbox",
      "color",
      "file",
      "hidden",
      "image",
      "radio",
      "range",
      "reset",
      "submit",
    ].includes(input.type)
  )
}

type PointerCoords = {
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

function resolveTarget(target?: OperationTarget) {
  if (!target) return { element: null, coords: undefined }
  if ("ref" in target) {
    return { element: document.querySelector(target.ref), coords: undefined }
  }

  const viewport = {
    width:
      window.visualViewport?.width ||
      document.documentElement.clientWidth ||
      window.innerWidth,
    height:
      window.visualViewport?.height ||
      document.documentElement.clientHeight ||
      window.innerHeight,
  }
  const x = target.point.normalized
    ? target.point.x * viewport.width
    : target.point.x
  const y = target.point.normalized
    ? target.point.y * viewport.height
    : target.point.y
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

function dispatchWheel(
  target: Element,
  deltaX: number,
  deltaY: number,
  coords?: PointerCoords,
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

function scrollTarget(target: Element | null, deltaX: number, deltaY: number) {
  let element = target as HTMLElement | null
  while (element && element !== document.body) {
    const style = getComputedStyle(element)
    const scrollY =
      deltaY !== 0 &&
      /(auto|scroll)/.test(style.overflowY) &&
      element.scrollHeight > element.clientHeight
    const scrollX =
      deltaX !== 0 &&
      /(auto|scroll)/.test(style.overflowX) &&
      element.scrollWidth > element.clientWidth
    if (scrollX || scrollY) {
      element.scrollBy({ left: deltaX, top: deltaY, behavior: "instant" })
      return
    }
    element = element.parentElement
  }
  window.scrollBy({ left: deltaX, top: deltaY, behavior: "instant" })
}

function toUserEventKey(
  key: string,
  modifiers?: Extract<BasicOperation, { kind: "key" }>["modifiers"],
) {
  const normalized =
    key.length === 1 || key.startsWith("{") || key.startsWith("[")
      ? key
      : `{${key}}`
  const pressed = [
    modifiers?.ctrl && "Control",
    modifiers?.shift && "Shift",
    modifiers?.alt && "Alt",
    modifiers?.meta && "Meta",
  ].filter(Boolean) as string[]
  return pressed.length
    ? [
        ...pressed.map((modifier) => `{${modifier}>}`),
        normalized,
        ...pressed.reverse().map((modifier) => `{/${modifier}}`),
      ].join("")
    : normalized
}

function requireTarget(target: Element | null): Element {
  if (!target) throw new Error("This operation requires a target")
  return target
}

function asHTMLElement(target: Element) {
  if (!("focus" in target)) throw new Error("Target is not focusable")
  return target as HTMLElement
}

function describeTarget(
  target: Element,
  operation: BasicOperation,
): OperationResponse["target"] {
  const result: NonNullable<OperationResponse["target"]> = {
    tag: target.tagName.toLowerCase(),
    role: target.getAttribute("role"),
    label:
      target.getAttribute("aria-label") ||
      target.getAttribute("title") ||
      target.textContent?.trim().replace(/\s+/g, " ").slice(0, 80) ||
      "",
  }
  if ("target" in operation && operation.target && "point" in operation.target) {
    const point = operation.target.point
    result.point = {
      x: Math.round(point.normalized ? point.x * innerWidth : point.x),
      y: Math.round(point.normalized ? point.y * innerHeight : point.y),
    }
  }
  return result
}

function respond(id: string, payload: Record<string, unknown>) {
  window.dispatchEvent(new CustomEvent(responseEvent, {
    detail: JSON.stringify({ id, ...payload }),
  }))
}
