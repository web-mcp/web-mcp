const PROXY_INIT = "web-mcp:proxy:init"
const PROXY_READY = "web-mcp:proxy:ready"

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

export {}

window.addEventListener("message", (event) => {
  if (event.data?.type !== PROXY_INIT || !isAllowedOrigin(event.origin)) {
    return
  }

  const port = event.ports[0]
  if (!port) {
    return
  }

  port.onmessage = (portEvent: MessageEvent<ProxyMessage>) => {
    void handlePortMessage(port, portEvent.data)
  }
  port.postMessage({ type: PROXY_READY })
})

function isAllowedOrigin(origin: string) {
  const url = new URL(origin)
  return (
    url.hostname === "localhost" ||
    (url.protocol === "https:" && url.hostname === "mcp.ziziyi.com")
  )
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

async function handlePortMessage(port: MessagePort, message: ProxyMessage) {
  switch (message.type) {
    case "fetch-stream":
      await runFetch(port, message.id, message.request, message.body, {
        transferResponseStream:
          message.transferResponseStream && transferableStreamSupported,
      })
      break
    case "fetch-chunks": {
      const body = message.hasBody ? createRequestBody(message.id) : null
      await runFetch(port, message.id, message.request, body, {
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
  id: string,
  request: ProxyRequest,
  body: ReadableStream<Uint8Array> | null,
  options: { transferResponseStream: boolean },
) {
  const abortController = new AbortController()
  pendingRequests.set(id, { abortController })

  try {
    const response = await fetch(request.url, {
      method: request.method,
      headers: request.headers,
      body,
      cache: request.cache,
      credentials: request.credentials,
      integrity: request.integrity,
      keepalive: request.keepalive,
      mode: request.mode,
      redirect: request.redirect,
      referrer: request.referrer,
      referrerPolicy: request.referrerPolicy,
      signal: abortController.signal,
      ...(body ? { duplex: "half" } : {}),
    } as RequestInit & { duplex?: "half" })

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
