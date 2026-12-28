/**
 * Per-session grants for the cross-origin fetch proxy (proxy.html).
 *
 * A grant is keyed by the pair (requesting page origin → target origin): the
 * user approves "mcp.ziziyi.com may reach https://api.example.com", not the
 * page in general. Grants live in `chrome.storage.session`, so they end with
 * the browser session, and only extension contexts can read or write them —
 * web pages never see this storage.
 */

export const PROXY_GRANTS_KEY = "proxyGrants"

export type ProxyGrantState = "allowed" | "denied"

export type ProxyGrant = {
  requester: string
  target: string
  state: ProxyGrantState
  decidedAt: number
}

export type ProxyGrants = Record<string, ProxyGrant>

/**
 * Match patterns for the pages {@link isProxyRequesterOrigin} accepts. Used by
 * the manifest's web-accessible resources and by the install-time injection
 * into tabs that were already open (src/bg/index.ts); keep the two in sync.
 */
export const PROXY_REQUESTER_MATCHES = [
  "http://localhost/*",
  "http://localhost:*/*",
  "http://127.0.0.1/*",
  "http://127.0.0.1:*/*",
  "https://mcp.ziziyi.com/*",
]

/** The Inspector site, the one production page the proxy is for. */
export const PROXY_SITE_ORIGIN = "https://mcp.ziziyi.com"

/** Pages allowed to use the proxy at all (each pair still needs a grant). */
export function isProxyRequesterOrigin(origin: string) {
  let url: URL
  try {
    url = new URL(origin)
  } catch {
    return false
  }
  if (url.origin !== origin) return false
  return (
    (url.protocol === "http:" &&
      (url.hostname === "localhost" || url.hostname === "127.0.0.1")) ||
    (url.protocol === "https:" && url.hostname === "mcp.ziziyi.com")
  )
}

/** Only plain web requests can be proxied. */
export function proxyTargetOrigin(rawUrl: string): string | null {
  try {
    const url = new URL(rawUrl)
    if (url.protocol !== "http:" && url.protocol !== "https:") return null
    return url.origin
  } catch {
    return null
  }
}

export function grantKey(requester: string, target: string) {
  return `${requester} -> ${target}`
}

export async function readGrants(): Promise<ProxyGrants> {
  const stored = await chrome.storage.session.get(PROXY_GRANTS_KEY)
  return (stored[PROXY_GRANTS_KEY] as ProxyGrants | undefined) ?? {}
}

export async function setGrant(
  requester: string,
  target: string,
  state: ProxyGrantState,
) {
  const grants = await readGrants()
  grants[grantKey(requester, target)] = {
    requester,
    target,
    state,
    decidedAt: Date.now(),
  }
  await chrome.storage.session.set({ [PROXY_GRANTS_KEY]: grants })
}

export async function revokeGrant(key: string) {
  const grants = await readGrants()
  delete grants[key]
  await chrome.storage.session.set({ [PROXY_GRANTS_KEY]: grants })
}

export function onGrantsChanged(listener: (grants: ProxyGrants) => void) {
  const handle = (
    changes: Record<string, chrome.storage.StorageChange>,
    area: string,
  ) => {
    if (area !== "session" || !(PROXY_GRANTS_KEY in changes)) return
    listener((changes[PROXY_GRANTS_KEY].newValue as ProxyGrants) ?? {})
  }
  chrome.storage.onChanged.addListener(handle)
  return () => chrome.storage.onChanged.removeListener(handle)
}

function isLocalOrigin(origin: string) {
  const { protocol, hostname } = new URL(origin)
  return (
    protocol === "http:" &&
    (hostname === "localhost" || hostname === "127.0.0.1")
  )
}

/**
 * Whether the content scripts should expose the proxy on this page. The site
 * itself always gets it. A localhost page gets it only when it declares the
 * site as its canonical URL, i.e. it is a development build of the Inspector,
 * so unrelated local pages are left alone. This scopes the injection; it is
 * not a security boundary (a page writes its own canonical link), and the
 * proxy keeps checking the requester origin and asking per target.
 */
export function isProxyPage(doc: Document = document) {
  const origin = doc.location?.origin ?? ""
  if (!isProxyRequesterOrigin(origin)) return false
  if (!isLocalOrigin(origin)) return true
  const href = doc.querySelector<HTMLLinkElement>('link[rel="canonical"]')?.href
  try {
    return !!href && new URL(href).origin === PROXY_SITE_ORIGIN
  } catch {
    return false
  }
}

/**
 * Run `callback` if this is a proxy page. Content scripts start before the
 * head is parsed, so a localhost page is checked once the DOM is ready; the
 * site itself is known from its origin alone and runs at once.
 */
export function onProxyPage(callback: () => void) {
  if (!isProxyRequesterOrigin(location.origin)) return
  if (!isLocalOrigin(location.origin) || document.readyState !== "loading") {
    if (isProxyPage()) callback()
    return
  }
  document.addEventListener(
    "DOMContentLoaded",
    () => {
      if (isProxyPage()) callback()
    },
    { once: true },
  )
}
