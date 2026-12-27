/**
 * Confirmation window for the cross-origin fetch proxy. Opened by proxy.html
 * as an extension popup window; deliberately not web-accessible, so no page
 * can open it, frame it or pre-fill its parameters.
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
