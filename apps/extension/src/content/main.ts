import "./mainOperations"
import { isProxyRequesterOrigin } from "@/lib/proxyGrants"

const PROXY_INIT = "web-mcp:proxy:init"
const PROXY_READY = "web-mcp:proxy:ready"
const PROXY_URL_READY = "web-mcp:proxy-url-ready"
const PROXY_URL_ATTR = "data-web-mcp-proxy-url"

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

type ProxyResponseHead = {
  type: "response-head"
  id: string
  status: number
  statusText: string
  headers: HeaderEntries
  redirected: boolean
  url: string
}

type ProxyResponseStream = {
  type: "response-stream"
  id: string
  status: number
  statusText: string
  headers: HeaderEntries
  redirected: boolean
  url: string
  body: ReadableStream<Uint8Array> | null
}

type ProxyMessage =
  | { type: typeof PROXY_READY }
  | ProxyResponseStream
  | ProxyResponseHead
  | { type: "response-chunk"; id: string; chunk: ArrayBuffer }
  | { type: "response-end"; id: string }
  | { type: "error"; id: string; name?: string; message: string }

type PendingFetch = {
  resolve: (response: Response) => void
  reject: (error: unknown) => void
  controller?: ReadableStreamDefaultController<Uint8Array>
}

let proxyPortPromise: Promise<MessagePort> | undefined
let requestSeq = 0
const pendingFetches = new Map<string, PendingFetch>()
const transferableStreamSupported = supportsTransferableStream()

export {}

function isProxyEnabledPage() {
  return isProxyRequesterOrigin(location.origin)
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

function getProxyUrl() {
  return document.documentElement.getAttribute(PROXY_URL_ATTR)
}

function waitProxyUrl() {
  const proxyUrl = getProxyUrl()
  if (proxyUrl) {
    return Promise.resolve(proxyUrl)
  }

  return new Promise<string>((resolve, reject) => {
    const timeout = window.setTimeout(() => {
      window.removeEventListener(PROXY_URL_READY, handleReady)
      document.documentElement.removeEventListener(PROXY_URL_READY, handleReady)
      reject(new Error("Timed out waiting for Web MCP proxy URL"))
    }, 5000)

    const handleReady = () => {
      const nextProxyUrl = getProxyUrl()
      if (!nextProxyUrl) {
        return
      }
      window.clearTimeout(timeout)
      window.removeEventListener(PROXY_URL_READY, handleReady)
      document.documentElement.removeEventListener(PROXY_URL_READY, handleReady)
      resolve(nextProxyUrl)
    }

    window.addEventListener(PROXY_URL_READY, handleReady)
    document.documentElement.addEventListener(PROXY_URL_READY, handleReady)
  })
}

function getProxyPort() {
  if (!proxyPortPromise) {
    proxyPortPromise = waitProxyUrl().then(
      (proxyUrl) =>
        new Promise((resolve, reject) => {
          const iframe = document.createElement("iframe")
          iframe.src = proxyUrl
          iframe.hidden = true
          iframe.style.display = "none"
          iframe.setAttribute("aria-hidden", "true")

          const { port1, port2 } = new MessageChannel()
          const timeout = window.setTimeout(() => {
            reject(new Error("Timed out waiting for Web MCP proxy"))
          }, 5000)

          port1.onmessage = (event: MessageEvent<ProxyMessage>) => {
            const message = event.data
            if (message?.type === PROXY_READY) {
              window.clearTimeout(timeout)
              port1.onmessage = handleProxyMessage
              resolve(port1)
              return
            }
            handleProxyMessage(event)
          }

          iframe.addEventListener(
            "load",
            () => {
              iframe.contentWindow?.postMessage(
                { type: PROXY_INIT },
                new URL(iframe.src).origin,
                [port2],
              )
            },
            { once: true },
          )

          ;(document.documentElement || document.body).append(iframe)
        }),
    )
  }
  return proxyPortPromise
}

function handleProxyMessage(event: MessageEvent<ProxyMessage>) {
  const message = event.data
  if (!message || !("id" in message)) {
    return
  }

  const pending = pendingFetches.get(message.id)
  if (!pending) {
    return
  }

  switch (message.type) {
    case "response-stream":
      pendingFetches.delete(message.id)
      pending.resolve(createResponse(message, message.body))
      break
    case "response-head": {
      const body = new ReadableStream<Uint8Array>({
        start(controller) {
          pending.controller = controller
        },
        cancel() {
          getProxyPort()
            .then((port) => port.postMessage({ type: "abort", id: message.id }))
            .catch(() => {})
        },
      })
      pending.resolve(createResponse(message, body))
      break
    }
    case "response-chunk":
      pending.controller?.enqueue(new Uint8Array(message.chunk))
      break
    case "response-end":
      pendingFetches.delete(message.id)
      pending.controller?.close()
      break
    case "error":
      pendingFetches.delete(message.id)
      pending.controller?.error(createProxyError(message.name, message.message))
      pending.reject(createProxyError(message.name, message.message))
      break
  }
}

function createProxyError(name = "Error", message: string) {
  if (name === "AbortError") {
    return new DOMException(message, "AbortError")
  }
  const error = new Error(message)
  error.name = name
  return error
}

function createResponse(
  head: Omit<ProxyResponseHead | ProxyResponseStream, "type" | "body">,
  body: BodyInit | null,
) {
  const response = new Response(body, {
    status: head.status,
    statusText: head.statusText,
    headers: head.headers,
  })

  try {
    Object.defineProperty(response, "url", { value: head.url })
    Object.defineProperty(response, "redirected", { value: head.redirected })
  } catch {
    //
  }

  return response
}

function serializeRequest(request: Request): ProxyRequest {
  return {
    url: request.url,
    method: request.method,
    headers: headersToEntries(request.headers),
    cache: request.cache,
    credentials: request.credentials,
    integrity: request.integrity,
    keepalive: request.keepalive,
    mode: request.mode,
    redirect: request.redirect,
    referrer: request.referrer,
    referrerPolicy: request.referrerPolicy,
  }
}

function headersToEntries(headers: Headers) {
  const entries: HeaderEntries = []
  headers.forEach((value, key) => {
    entries.push([key, value])
  })
  return entries
}

/**
 * The proxied request itself runs in the hidden proxy.html frame, so it shows
 * in the page's own DevTools Network panel (under that frame), not as a
 * request from the page.
 */
async function webMcpFetch(input: RequestInfo | URL, init?: RequestInit) {
  const request = new Request(input, init)
  return proxiedFetch(request, init)
}

async function proxiedFetch(request: Request, init?: RequestInit) {
  const id = `fetch-${Date.now()}-${++requestSeq}`
  const port = await getProxyPort()
  const body = request.body
  const abort = () => port.postMessage({ type: "abort", id })

  if (init?.signal?.aborted) {
    throw new DOMException("The operation was aborted.", "AbortError")
  }

  init?.signal?.addEventListener("abort", abort, { once: true })

  return new Promise<Response>((resolve, reject) => {
    pendingFetches.set(id, {
      resolve: (response) => {
        init?.signal?.removeEventListener("abort", abort)
        resolve(response)
      },
      reject: (error) => {
        init?.signal?.removeEventListener("abort", abort)
        reject(error)
      },
    })

    if (transferableStreamSupported) {
      try {
        port.postMessage(
          {
            type: "fetch-stream",
            id,
            request: serializeRequest(request),
            body,
            transferResponseStream: true,
          },
          body ? [body] : [],
        )
        return
      } catch {
        //
      }
    }

    port.postMessage({
      type: "fetch-chunks",
      id,
      request: serializeRequest(request),
      hasBody: Boolean(body),
    })

    if (body) {
      void sendBodyChunks(port, id, body)
    }
  })
}

async function sendBodyChunks(
  port: MessagePort,
  id: string,
  body: ReadableStream<Uint8Array>,
) {
  try {
    const reader = body.getReader()
    while (true) {
      const { done, value } = await reader.read()
      if (done) {
        port.postMessage({ type: "request-body-end", id })
        return
      }
      const chunk = value.buffer.slice(
        value.byteOffset,
        value.byteOffset + value.byteLength,
      )
      port.postMessage({ type: "request-body-chunk", id, chunk }, [chunk])
    }
  } catch (error) {
    port.postMessage({
      type: "request-body-error",
      id,
      message: error instanceof Error ? error.message : String(error),
    })
  }
}

function installWebMcpFetch() {
  if (!isProxyEnabledPage()) {
    return
  }

  const webMcp = (window.webMcp ||= {})
  webMcp.fetch ||= webMcpFetch
}

installWebMcpFetch()
