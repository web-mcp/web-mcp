/**
 * In-page host for the proxy confirmation (proxy-confirm.html).
 *
 * The background script forwards proxy.html's request to show prompt
 * `promptId`; this places the extension page in an iframe inside a modal
 * `<dialog>` (top layer, in a closed shadow root) and removes it when the
 * page inside asks to close. The id is the token that ties the frame to this
 * script: it is random, travels only between extension contexts and this
 * isolated world, and the page cannot read it (a closed root created here is
 * out of the page's reach, and so is a cross-origin frame's URL). The confirm
 * page also requires being framed directly by the requester (where the
 * browser reports it; Firefox does not). The page can
 * still cover or restyle the dialog (clickjacking); that is accepted, since
 * only the site and its development builds get the proxy. On a page that is
 * not a proxy page the answer is `shown: false`, and proxy.html opens a
 * window instead.
 */

import { isProxyPage } from "@/lib/proxyGrants"
import {
  PROXY_PROMPT_CLOSE,
  PROXY_PROMPT_SHOW,
} from "@/lib/proxyPrompt"

// From the string, not `new URL(...).origin`: `moz-extension:` is not a
// special scheme, so the URL parser may report its origin as "null".
const EXTENSION_ORIGIN = chrome.runtime.getURL("").replace(/\/$/, "")

const STYLE = `
dialog {
  width: min(460px, calc(100vw - 32px));
  height: min(440px, calc(100vh - 32px));
  padding: 0;
  border: 0;
  border-radius: 12px;
  overflow: hidden;
  background: transparent;
  box-shadow: 0 20px 60px rgb(0 0 0 / 0.35);
}
dialog::backdrop { background: rgb(0 0 0 / 0.4); }
iframe { display: block; width: 100%; height: 100%; border: 0; }
`

function showPrompt(promptId: string) {
  const host = document.createElement("web-mcp-proxy-prompt")
  const root = host.attachShadow({ mode: "closed" })
  const style = document.createElement("style")
  style.textContent = STYLE
  const dialog = document.createElement("dialog")
  const iframe = document.createElement("iframe")
  const params = new URLSearchParams({ prompt: promptId, embedded: "1" })
  iframe.src = chrome.runtime.getURL(`proxy-confirm.html?${params}`)
  iframe.title = "Web MCP"
  dialog.append(iframe)
  root.append(style, dialog)

  const close = () => {
    window.removeEventListener("message", handleMessage)
    host.remove()
  }
  const handleMessage = (event: MessageEvent) => {
    // Matched by origin rather than `event.source`: Firefox hands a content
    // script wrapped windows that need not compare equal. No page can post
    // from the extension's origin.
    if (
      event.origin === EXTENSION_ORIGIN &&
      event.data?.type === PROXY_PROMPT_CLOSE &&
      event.data.promptId === promptId
    ) {
      close()
    }
  }
  window.addEventListener("message", handleMessage)
  // Esc belongs to the confirm page (it dismisses there); the outer dialog
  // must not close on its own and leave proxy.html waiting.
  dialog.addEventListener("cancel", (event) => event.preventDefault())

  document.documentElement.append(host)
  dialog.showModal()
  iframe.focus()
}

export function listenProxyPrompts() {
  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message?.type !== PROXY_PROMPT_SHOW) return
    const shown = typeof message.promptId === "string" && isProxyPage()
    if (shown) showPrompt(message.promptId)
    sendResponse({ shown })
  })
}
