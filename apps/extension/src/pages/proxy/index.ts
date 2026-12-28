/**
 * Cross-origin fetch proxy, loaded by allowed pages (see
 * `isProxyRequesterOrigin`) as a hidden iframe. The page sends requests over a
 * MessageChannel; this extension page performs them with the extension's host
 * permissions, so servers that send no CORS headers can still be reached.
 *
 * Safeguards:
 * - The requesting origin comes from the `postMessage` event, which the page
 *   cannot forge, and must be an allowed requester.
 * - Each (requester → target origin) pair needs the user's approval, given on
 *   proxy-confirm.html, which the page cannot script. It is shown in the page
 *   as an extension iframe in a modal dialog (src/content/proxyPrompt.ts), or
 *   in an extension popup window where that is unavailable. Approvals last for the browser session and can be revoked from
 *   the extension popup.
 * - Requests never carry the user's cookies or HTTP auth (`credentials:
 *   "omit"`), and only http(s) targets are allowed.
 * - Requests are made from this frame, so they appear in the page's DevTools
 *   Network panel (frame: proxy.html).
 */

import {
  grantKey,
  isProxyRequesterOrigin,
  onGrantsChanged,
  proxyTargetOrigin,
  readGrants,
} from "@/lib/proxyGrants"
import {
  deletePrompt,
  PROXY_PROMPT_DISMISSED,
  PROXY_PROMPT_SHOW,
  savePrompt,
} from "@/lib/proxyPrompt"

const PROXY_INIT = "web-mcp:proxy:init"
const PROXY_READY = "web-mcp:proxy:ready"
const CONFIRM_WINDOW = { width: 460, height: 440 }

type HeaderEntries = [string, string][]

type ProxyRequest = {
  url: string
  method: string
  headers: HeaderEntries
  cache: RequestCache
  credentials: RequestCredentials
  integrity: string
  keepalive: boolean
  mode: RequestMode
  redirect: RequestRedirect
  referrer: string
  referrerPolicy: ReferrerPolicy
}

type ProxyMessage =
  | {
      type: "fetch-stream"
      id: string
      request: ProxyRequest
      body: ReadableStream<Uint8Array> | null
      transferResponseStream: boolean
    }
  | {
      type: "fetch-chunks"
      id: string
      request: ProxyRequest
      hasBody: boolean
    }
  | { type: "request-body-chunk"; id: string; chunk: ArrayBuffer }
  | { type: "request-body-end"; id: string }
  | { type: "request-body-error"; id: string; message: string }
  | { type: "abort"; id: string }

type PendingBody = {
  controller: ReadableStreamDefaultController<Uint8Array>
}

type PendingRequest = {
  abortController: AbortController
}

const pendingBodies = new Map<string, PendingBody>()
const pendingRequests = new Map<string, PendingRequest>()
const transferableStreamSupported = supportsTransferableStream()

/** Prompts already open in this frame, so concurrent requests share one. */
const pendingPrompts = new Map<string, Promise<boolean>>()

window.addEventListener("message", (event) => {
  if (
    event.data?.type !== PROXY_INIT ||
    !isProxyRequesterOrigin(event.origin)
  ) {
    return
  }

  const port = event.ports[0]
  if (!port) {
    return
  }

  const requester = event.origin
  port.onmessage = (portEvent: MessageEvent<ProxyMessage>) => {
    void handlePortMessage(port, requester, portEvent.data)
  }
  port.postMessage({ type: PROXY_READY })
})

class ProxyDeniedError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "ProxyDeniedError"
  }
}

/**
 * Resolve once the pair is allowed; reject if it is (or gets) denied. An
 * undecided pair opens the confirmation window and waits for the user.
 */
async function ensureGrant(
  requester: string,
  target: string,
  request: ProxyRequest,
) {
  const key = grantKey(requester, target)
  const existing = (await readGrants())[key]
  if (existing?.state === "allowed") return
  if (existing?.state === "denied") {
    throw new ProxyDeniedError(
      `Web MCP: proxy access from ${requester} to ${target} was declined. Revoke the decision in the extension popup to be asked again.`,
    )
  }

  let prompt = pendingPrompts.get(key)
  if (!prompt) {
    prompt = askUser(requester, target, request).finally(() =>
      pendingPrompts.delete(key),
    )
    pendingPrompts.set(key, prompt)
  }
  if (!(await prompt)) {
    throw new ProxyDeniedError(
      `Web MCP: proxy access from ${requester} to ${target} was not approved.`,
    )
  }
}

async function askUser(
  requester: string,
  target: string,
  request: ProxyRequest,
): Promise<boolean> {
  const key = grantKey(requester, target)
  const promptId = await savePrompt({
    requester,
    target,
    method: request.method,
    url: request.url,
  })

  let stopWindow: (() => void) | undefined
  let done = false
  const decision = new Promise<boolean>((resolve) => {
    const finish = (allowed: boolean) => {
      if (done) return
      done = true
      stopGrants()
      chrome.runtime.onMessage.removeListener(handleDismissed)
      stopWindow?.()
      resolve(allowed)
    }
    const stopGrants = onGrantsChanged((grants) => {
      const grant = grants[key]
      if (grant) finish(grant.state === "allowed")
    })
    // Closing the prompt without choosing declines this request only.
    const handleDismissed = (message: unknown) => {
      const data = message as { type?: string; promptId?: string } | null
      if (data?.type === PROXY_PROMPT_DISMISSED && data.promptId === promptId) {
        finish(false)
      }
    }
    chrome.runtime.onMessage.addListener(handleDismissed)
    void showPrompt(promptId, () => finish(false)).then((stop) => {
      // Decided before the window opened: drop its listener right away.
      if (done) stop()
      else stopWindow = stop
    })
  })
  return decision.finally(() => void deletePrompt(promptId))
}

/**
 * Show the prompt in the page when the content script can (see
 * src/content/proxyPrompt.ts), otherwise in an extension popup window.
 * Resolves to a cleanup for the window's close listener.
 */
async function showPrompt(
  promptId: string,
  onWindowClosed: () => void,
): Promise<() => void> {
  const shown = await chrome.runtime
    .sendMessage({ type: PROXY_PROMPT_SHOW, promptId })
    .then((response) => response?.shown === true)
    .catch(() => false)
  if (shown) return () => {}

  const params = new URLSearchParams({ prompt: promptId })
  const win = await chrome.windows.create({
    url: chrome.runtime.getURL(`proxy-confirm.html?${params}`),
    type: "popup",
    focused: true,
    ...CONFIRM_WINDOW,
  })
  const handleRemoved = (windowId: number) => {
    if (windowId === win?.id) onWindowClosed()
  }
  chrome.windows.onRemoved.addListener(handleRemoved)
  return () => chrome.windows.onRemoved.removeListener(handleRemoved)
}

function supportsTransferableStream() {
  try {
    const { port1, port2 } = new MessageChannel()
    const stream = new ReadableStream()
    port1.postMessage(stream, [stream])
    port1.close()
    port2.close()
    return true
  } catch {
    return false
  }
}

async function handlePortMessage(
  port: MessagePort,
  requester: string,
  message: ProxyMessage,
) {
  switch (message.type) {
    case "fetch-stream":
      await runFetch(port, requester, message.id, message.request, message.body, {
        transferResponseStream:
          message.transferResponseStream && transferableStreamSupported,
      })
      break
    case "fetch-chunks": {
      const body = message.hasBody ? createRequestBody(message.id) : null
      await runFetch(port, requester, message.id, message.request, body, {
        transferResponseStream: false,
      })
      break
    }
    case "request-body-chunk":
      pendingBodies
        .get(message.id)
        ?.controller.enqueue(new Uint8Array(message.chunk))
      break
    case "request-body-end":
      pendingBodies.get(message.id)?.controller.close()
      pendingBodies.delete(message.id)
      break
    case "request-body-error":
      pendingBodies
        .get(message.id)
        ?.controller.error(new Error(message.message))
      pendingBodies.delete(message.id)
      break
    case "abort":
      pendingRequests.get(message.id)?.abortController.abort()
      pendingBodies
        .get(message.id)
        ?.controller.error(
          new DOMException("The operation was aborted.", "AbortError"),
        )
      pendingBodies.delete(message.id)
      break
  }
}

function createRequestBody(id: string) {
  return new ReadableStream<Uint8Array>({
    start(controller) {
      pendingBodies.set(id, { controller })
    },
    cancel() {
      pendingBodies.delete(id)
    },
  })
}

async function runFetch(
  port: MessagePort,
  requester: string,
  id: string,
  request: ProxyRequest,
  body: ReadableStream<Uint8Array> | null,
  options: { transferResponseStream: boolean },
) {
  const abortController = new AbortController()
  pendingRequests.set(id, { abortController })

  try {
    const target = proxyTargetOrigin(request.url)
    if (!target) {
      throw new ProxyDeniedError(
        `Web MCP: only http(s) URLs can be proxied (${request.url}).`,
      )
    }
    await ensureGrant(requester, target, request)

    const response = await fetch(request.url, {
      method: request.method,
      headers: request.headers,
      body,
      cache: request.cache,
      // Never attach the user's cookies or HTTP auth for the target site:
      // the page asked for a cross-origin request, not for the user's session.
      credentials: "omit",
      integrity: request.integrity,
      keepalive: request.keepalive,
      mode: "cors",
      redirect: request.redirect,
      referrerPolicy: "no-referrer",
      signal: abortController.signal,
      ...(body ? { duplex: "half" } : {}),
    } as RequestInit & { duplex?: "half" })

    // A redirect can land on an origin the user never approved. The page is
    // only ever allowed to read responses from approved origins, so such a
    // response is dropped unless that pair has its own grant.
    const finalTarget = response.url ? proxyTargetOrigin(response.url) : target
    if (finalTarget && finalTarget !== target) {
      const grant = (await readGrants())[grantKey(requester, finalTarget)]
      if (grant?.state !== "allowed") {
        await response.body?.cancel()
        throw new ProxyDeniedError(
          `Web MCP: ${target} redirected to ${finalTarget}, which has not been approved for ${requester}.`,
        )
      }
    }

    if (options.transferResponseStream) {
      try {
        port.postMessage(
          {
            type: "response-stream",
            id,
            status: response.status,
            statusText: response.statusText,
            headers: headersToEntries(response.headers),
            redirected: response.redirected,
            url: response.url,
            body: response.body,
          },
          response.body ? [response.body] : [],
        )
        return
      } catch {
        //
      }
    }

    await sendResponseChunks(port, id, response)
  } catch (error) {
    pendingBodies
      .get(id)
      ?.controller.error(error instanceof Error ? error : new Error(String(error)))
    pendingBodies.delete(id)
    port.postMessage({
      type: "error",
      id,
      name: error instanceof Error ? error.name : "Error",
      message: error instanceof Error ? error.message : String(error),
    })
  } finally {
    pendingRequests.delete(id)
  }
}

async function sendResponseChunks(
  port: MessagePort,
  id: string,
  response: Response,
) {
  port.postMessage({
    type: "response-head",
    id,
    status: response.status,
    statusText: response.statusText,
    headers: headersToEntries(response.headers),
    redirected: response.redirected,
    url: response.url,
  })

  if (!response.body) {
    port.postMessage({ type: "response-end", id })
    return
  }

  const reader = response.body.getReader()
  while (true) {
    const { done, value } = await reader.read()
    if (done) {
      port.postMessage({ type: "response-end", id })
      return
    }
    const chunk = value.buffer.slice(
      value.byteOffset,
      value.byteOffset + value.byteLength,
    )
    port.postMessage({ type: "response-chunk", id, chunk }, [chunk])
  }
}

function headersToEntries(headers: Headers) {
  const entries: HeaderEntries = []
  headers.forEach((value, key) => {
    entries.push([key, value])
  })
  return entries
}
