/**
 * The OAuth relay for the built-in Inspector.
 *
 * Some authorization servers refuse a `chrome-extension://` redirect URI, so
 * the Inspector registers an https one on the website instead. The
 * authorization server sends the tab there; the relay content script
 * (`src/content/oauthRelay.ts`) reads the result and the background script
 * (`relayOAuthCallback`) sends the same tab on to `oauth-callback.html`, which
 * mounts the Inspector and finishes the flow. Same tab matters: the PKCE
 * verifier is in that tab's session storage for the extension's origin.
 *
 * A forged relay achieves nothing: the content script runs only on this one
 * URL, and a code can only be exchanged with the PKCE verifier that the tab
 * which started the flow holds (the Inspector checks only the shape of
 * `state`; PKCE is the real protection).
 */

export const OAUTH_RELAY_URL = "https://mcp.ziziyi.com/oauth/extension-callback"

/** Match pattern for the relay page, with or without a trailing slash. */
export const OAUTH_RELAY_MATCH = `${OAUTH_RELAY_URL}*`

export const OAUTH_RELAY_MESSAGE = "web-mcp:oauth-relay"

/** The authorization response parameters (RFC 6749 §4.1.2, RFC 9207 `iss`). */
const RESPONSE_PARAMS = [
  "code",
  "state",
  "iss",
  "error",
  "error_description",
  "error_uri",
] as const

/** Only the authorization response, so nothing else rides along. */
export function pickResponseParams(search: string): URLSearchParams {
  const from = new URLSearchParams(search)
  const picked = new URLSearchParams()
  for (const name of RESPONSE_PARAMS) {
    const value = from.get(name)
    if (value !== null) picked.set(name, value)
  }
  return picked
}

export function isRelayPage(url: string | undefined): boolean {
  if (!url) return false
  try {
    const { origin, pathname } = new URL(url)
    const relay = new URL(OAUTH_RELAY_URL)
    return (
      origin === relay.origin &&
      pathname.replace(/\/$/, "") === relay.pathname
    )
  } catch {
    return false
  }
}

export type RelayResponse = { ok: boolean }

/**
 * Background handler: send the relay page's tab on to the Inspector's
 * callback page. Returns true when the message was a relay message, and then
 * always answers it, so the content script's promise settles the same way in
 * every browser instead of depending on how each treats an unanswered message.
 */
export function relayOAuthCallback(
  message: unknown,
  sender: chrome.runtime.MessageSender,
  sendResponse: (response: RelayResponse) => void,
): boolean {
  if (
    typeof message !== "object" ||
    message === null ||
    (message as { type?: unknown }).type !== OAUTH_RELAY_MESSAGE
  ) {
    return false
  }
  const tabId = sender.tab?.id
  const search = (message as { search?: unknown }).search
  const params = pickResponseParams(typeof search === "string" ? search : "")
  const valid =
    sender.id === chrome.runtime.id &&
    tabId !== undefined &&
    isRelayPage(sender.url ?? sender.tab?.url) &&
    (params.has("code") || params.has("error"))
  if (valid) {
    const callback = `${chrome.runtime.getURL("oauth-callback.html")}?${params}`
    void chrome.tabs.update(tabId, { url: callback }) // void: navigation result is not needed; a closed tab just ends the flow
  }
  sendResponse({ ok: valid })
  return true
}
