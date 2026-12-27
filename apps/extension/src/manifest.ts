import { version } from "../package.json"
import { OAUTH_RELAY_MATCH } from "./lib/oauthRelay"
export { version } from "../package.json"

const __DEV__ = process.env.NODE_ENV == "development"
const __FIREFOX__ = process.env.BROWSER == "firefox"
const __OPERA__ = process.env.BROWSER == "opera"

export const browser = process.env.BROWSER || "chrome"
export const port = 5172

/** Manually register in the service worker */
export const contentScript = {
  id: "content",
  matches: ["<all_urls>"],
  js: ["js/content.js"],
  runAt: "document_start",
} satisfies chrome.scripting.RegisteredContentScript

export const contentMainScript = {
  id: "main",
  js: ["js/content-main.js"],
  runAt: "document_start",
  ...(__FIREFOX__ ? {} : { world: "MAIN" }),
  matches: ["<all_urls>"],
} satisfies chrome.scripting.RegisteredContentScript

// export const allFrameScript = {
//   id: ContentScriptId.frame,
//   js: ["js/content-frame.js"],
//   allFrames: true,
//   runAt: "document_start",
//   matches: ["<all_urls>"],
// } satisfies chrome.scripting.RegisteredContentScript

export const defaultSidebarPath = "sidebar.html"
export const defaultPopupPath = "popup.html"

export default /* @__PURE__ */ (() => ({
  // maximum of 45 characters // 75
  name: "__MSG_name__",
  version: version,
  // edge 12 characters
  // short_name: "__MSG_short_name__",
  // no more than 132 characters
  description: "__MSG_description__",
  manifest_version: 3,
  default_locale: "en",
  action: {
    default_icon: {
      16: "img/logo.png",
      24: "img/logo.png",
      32: "img/logo.png",
    },
    default_title: "__MSG_short_name__",
    default_popup: defaultPopupPath,
  },
  icons: {
    16: "img/logo.png",
    32: "img/logo.png",
    48: __DEV__ ? "/img/logo.png" : "img/logo.png",
    128: __DEV__ ? "/img/logo.png" : "img/logo.png",
  },
  background: __FIREFOX__
    ? {
        scripts: ["js/bg.js"],
      }
    : {
        service_worker: "js/bg.js",
        type: "module" as const,
      },
  content_scripts: [
    {
      // The built-in Inspector's OAuth relay page (src/lib/oauthRelay.ts).
      matches: [OAUTH_RELAY_MATCH],
      js: ["js/oauth-relay.js"],
      run_at: "document_start" as const,
    },
    // {
    //   matches: ["<all_urls>"],
    //   js: ["src/content/main.ts"],
    //   run_at: "document_start",
    //   world: "MAIN",
    // },
    // {
    //   matches: ["<all_urls>"],
    //   js: ["js/content.js"],
    //   run_at: "document_start",
    // },
  ],
  // options_page: "options.html",
  // side_panel: {
  //   default_path: defaultSidebarPath,
  // },
  permissions: [
    "tabs",
    "scripting",
    "activeTab",
    "storage",
    // "offscreen",
    // "sidePanel",
    "contextMenus",
    "search",
    "notifications",
    "downloads",
    // "debugger",
    ...(__DEV__ ? ([] as const) : []),
  ],
  optional_permissions: [],
  host_permissions: ["<all_urls>"],
  // minimum_chrome_version: "111",
  web_accessible_resources: [
    {
      resources: ["proxy.html"],
      // Keep in sync with isProxyRequesterOrigin (src/lib/proxyGrants.ts).
      // Only proxy.html is reachable from pages; proxy-confirm.html is not,
      // so no page can open or pre-fill the confirmation window.
      matches: [
        "http://localhost/*",
        "http://localhost:*/*",
        "http://127.0.0.1/*",
        "http://127.0.0.1:*/*",
        "https://mcp.ziziyi.com/*",
      ],
      use_dynamic_url: false,
      // use_dynamic_url: true,
    },
    // oauth-callback.html is not web-accessible: authorization servers
    // redirect to the website's relay page, and the background script opens
    // the callback page itself (src/lib/oauthRelay.ts).
  ],
  content_security_policy: {
    extension_pages: __DEV__
      ? `script-src 'self' http://localhost:5172;`
      : `script-src 'self' 'wasm-unsafe-eval'`,
  },
}))()
