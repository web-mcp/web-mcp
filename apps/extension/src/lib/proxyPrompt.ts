/**
 * Pending confirmations for the cross-origin fetch proxy.
 *
 * proxy.html records what it wants to ask under a random id in
 * `chrome.storage.session` (extension contexts only), then asks for the
 * prompt to be shown: inside the page, as an extension iframe the content
 * script places in a modal dialog, or, when no content script answers, in an
 * extension popup window. Either way the confirm page receives only the id
 * and reads the request from storage, so a page cannot make it show anything
 * proxy.html did not ask.
 */

export const PROXY_PROMPTS_KEY = "proxyPrompts"

/** proxy.html → background → content script: show prompt `promptId` in the page. */
export const PROXY_PROMPT_SHOW = "web-mcp:proxy-prompt:show"
/** Confirm page → proxy.html: closed without a decision (declines this request only). */
export const PROXY_PROMPT_DISMISSED = "web-mcp:proxy-prompt:dismissed"
/** Embedded confirm page → content script: remove the dialog. */
export const PROXY_PROMPT_CLOSE = "web-mcp:proxy-prompt:close"

export type ProxyPrompt = {
  requester: string
  target: string
  method: string
  url: string
}

type ProxyPrompts = Record<string, ProxyPrompt>

async function readPrompts(): Promise<ProxyPrompts> {
  const stored = await chrome.storage.session.get(PROXY_PROMPTS_KEY)
  return (stored[PROXY_PROMPTS_KEY] as ProxyPrompts | undefined) ?? {}
}

export async function savePrompt(prompt: ProxyPrompt) {
  const id = crypto.randomUUID()
  const prompts = await readPrompts()
  prompts[id] = prompt
  await chrome.storage.session.set({ [PROXY_PROMPTS_KEY]: prompts })
  return id
}

export async function readPrompt(id: string) {
  return (await readPrompts())[id]
}

export async function deletePrompt(id: string) {
  const prompts = await readPrompts()
  delete prompts[id]
  await chrome.storage.session.set({ [PROXY_PROMPTS_KEY]: prompts })
}
