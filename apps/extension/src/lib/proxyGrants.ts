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
