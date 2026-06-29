import { createRoot } from "react-dom/client"
import Inspector from "./Inspector"

import "@/assets/inspector.css"
import "@mcp/inspector/dist/index.css"

const div = document.querySelector("#app")
const root = createRoot(div)
root.render(<Inspector />)
