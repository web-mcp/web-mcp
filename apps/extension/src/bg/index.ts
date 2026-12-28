import { Connection, ContextMenuId, InvokerFunc } from "@/types"
import { session } from "./session"
import { msgInvoker } from "@/utils/invoker"
import { contentMainScript, contentScript } from "@/manifest"
import { EMPTY, finalize, interval, switchMap, tap } from "rxjs"
import { formatDuration } from "@/utils/util"
import { relayOAuthCallback } from "@/lib/oauthRelay"
import { PROXY_REQUESTER_MATCHES } from "@/lib/proxyGrants"
import { PROXY_PROMPT_SHOW } from "@/lib/proxyPrompt"

const __DEV__ = process.env.NODE_ENV == "development"

chrome.scripting.registerContentScripts([contentScript, contentMainScript])
chrome.runtime.onMessage.addListener(handleMessage)
chrome.runtime.onInstalled.addListener(handleInstalled)
chrome.contextMenus.onClicked.addListener(handleContextMenusClicked)
chrome.action.onClicked.addListener(handleActionClicked)
chrome.action.setBadgeText({ text: "" })
addEventListener("fetch", handleFetch)

msgInvoker
  .add(InvokerFunc.Connect, session.connect)
  .add(InvokerFunc.Disconnect, session.disconnect)
  .add(InvokerFunc.GetConnectionState, () => {
    msgInvoker.invoke({
      tabId: msgInvoker.currentSender?.tab?.id,
      func: InvokerFunc.ConnectionState,
      args: [session.getState()],
    })
  })

session.connection$
  .pipe(
    tap(() => {
      msgInvoker.invoke({
        func: InvokerFunc.ConnectionState,
        args: [session.getState()],
      })
    }),
    switchMap((connection) => {
      if (connection == Connection.Connected) {
        return interval(1000).pipe(
          tap(() => {
            const duration = Date.now() - session.connectedAt
            chrome.action.setBadgeText({
              text: formatDuration(duration),
            })
          }),
          finalize(() => {
            chrome.action.setBadgeText({
              text: "",
            })
          }),
        )
      } else {
        return EMPTY
      }
    }),
  )
  .subscribe()

function handleMessage(
  message: any,
  sender: chrome.runtime.MessageSender,
  sendResponse: (response?: any) => void,
) {
  if (relayOAuthCallback(message, sender, sendResponse)) return
  if (message?.type === PROXY_PROMPT_SHOW) {
    return relayProxyPrompt(message.promptId, sender, sendResponse)
  }
  console.log("[bg]: ", message.type, message)
  switch (message.type) {
    case msgInvoker.invokeMsgType:
      msgInvoker.handleReqMsg(message, sender)
      break
    case msgInvoker.resMsgType:
      msgInvoker.handleResMsg(message)
      break
  }
}

/**
 * Ask the content script of the tab proxy.html runs in to show a proxy
 * prompt in the page (src/content/proxyPrompt.ts). Answers `{ shown }`, and
 * proxy.html opens a window instead when it is false.
 */
function relayProxyPrompt(
  promptId: unknown,
  sender: chrome.runtime.MessageSender,
  sendResponse: (response: { shown: boolean }) => void,
) {
  const tabId = sender.tab?.id
  if (typeof promptId !== "string" || tabId === undefined) {
    sendResponse({ shown: false })
    return
  }
  chrome.tabs
    .sendMessage(tabId, { type: PROXY_PROMPT_SHOW, promptId }, { frameId: 0 })
    .then((response) => sendResponse({ shown: response?.shown === true }))
    .catch(() => sendResponse({ shown: false }))
  return true
}

function handleInstalled({ reason }: chrome.runtime.InstalledDetails) {
  chrome.contextMenus.create({
    contexts: ["action"],
    id: "",
    title: "",
  })

  chrome.contextMenus.create({
    contexts: ["action"],
    id: ContextMenuId.Inspector,
    title: "MCP Inspector",
  })

  if (__DEV__) {
    chrome.contextMenus.create({
      contexts: ["action"],
      id: ContextMenuId.Dev,
      title: "DEV",
    })
  }

  // Content scripts registered above only reach pages loaded from now on. The
  // Inspector pages already open (typically the one whose CORS notice sent
  // the user to the store) get them right away, so the extension's proxy is
  // there when the user connects again, without a reload. Only those pages
  // need it, so only those are queried: a handful of tabs, not every tab.
  chrome.tabs
    .query({ url: PROXY_REQUESTER_MATCHES })
    .then((tabs) => {
      for (const tab of tabs) {
        if (tab.id !== undefined && !tab.discarded) ensureContentScripts(tab.id)
      }
    })
    .catch(() => {})

  chrome.tabs.onActivated.addListener((info) => {
    ensureContentScripts(info.tabId)
  })
}

/** Inject the content scripts into a tab that does not answer a ping yet. */
function ensureContentScripts(tabId: number) {
  msgInvoker
    .invoke({
      tabId,
      func: InvokerFunc.PingContent,
      timeout: 300,
    })
    .catch(() => {
      chrome.scripting
        .executeScript({
          files: contentScript.js,
          target: { tabId },
        })
        .catch(() => {})
      chrome.scripting
        .executeScript({
          files: contentMainScript.js,
          target: { tabId },
          world: "MAIN",
        })
        .catch(() => {})
    })
}

function handleContextMenusClicked(
  info: chrome.contextMenus.OnClickData,
  tab?: chrome.tabs.Tab,
) {
  switch (info.menuItemId) {
    case ContextMenuId.Inspector:
      chrome.tabs.create({ url: "/inspector" })
      break
    case ContextMenuId.Dev:
      chrome.tabs.create({ url: "/dev.html" })
      break
  }
}

function handleActionClicked(tab: chrome.tabs.Tab) {
  //
}

function handleFetch(event: Event) {
  const fetchEvent = event as FetchEvent
  const url = new URL(fetchEvent.request.url)
  if (
    fetchEvent.request.mode === "navigate" &&
    (url.pathname === "/inspector" || url.pathname.startsWith("/inspector/"))
  ) {
    fetchEvent.respondWith(fetch(chrome.runtime.getURL("/inspector.html")))
  }
}
