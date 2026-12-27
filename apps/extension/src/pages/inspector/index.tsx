import { createRoot } from "react-dom/client"
import Inspector from "./Inspector"

import "@mcp/inspector/style.css"

// The page holds the user's MCP servers and OAuth tokens; never render it
// inside another page's frame.
if (window.top === window.self) {
  createRoot(document.querySelector("#app")!).render(<Inspector />)
}
