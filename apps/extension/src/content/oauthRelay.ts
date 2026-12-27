/**
 * Runs only on the website's OAuth relay page (see src/lib/oauthRelay.ts),
 * at document_start, before any page script. Hands the authorization
 * response to the background script, which sends this tab on to the
 * Inspector, and removes it from the address bar first so the page (and its
 * analytics) never sees the code. Marks the document so the page can say it
 * is returning to the extension rather than asking for it to be installed.
 */

import {
  OAUTH_RELAY_MESSAGE,
  pickResponseParams,
  type RelayResponse,
} from "@/lib/oauthRelay"

const params = pickResponseParams(location.search)
if (params.has("code") || params.has("error")) {
  history.replaceState(null, "", location.pathname)
  document.documentElement.dataset.webMcpOauth = "relayed"
  const fail = () => {
    document.documentElement.dataset.webMcpOauth = "failed"
  }
  chrome.runtime
    .sendMessage({ type: OAUTH_RELAY_MESSAGE, search: params.toString() })
    .then((response?: RelayResponse) => {
      if (!response?.ok) fail()
    })
    .catch(fail)
}
