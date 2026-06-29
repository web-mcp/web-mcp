import { Suspense, useEffect } from "react"
import { App, TooltipProvider } from "@mcp/inspector"

export default function Page() {
  useEffect(() => {
    document.body.classList.toggle("inspector", true)
  }, [])

  return (
    <div className="w-screen">
      <Suspense>
        <TooltipProvider>
          <App />
        </TooltipProvider>
      </Suspense>
    </div>
  )
}
