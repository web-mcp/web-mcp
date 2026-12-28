/**
 * Confirmation for the cross-origin fetch proxy. Shown in the page as an
 * iframe the content script places (src/content/proxyPrompt.ts), or opened by
 * proxy.html as a popup window. It takes only a prompt id and reads the
 * request from extension storage, so a page that frames it cannot pre-fill it.
 */

import { createRoot } from "react-dom/client"
import App from "@/components/App"
import ProxyConfirm from "./ProxyConfirm"

const root = createRoot(document.querySelector("#app")!)
root.render(
  <App>
    <ProxyConfirm />
  </App>,
)
