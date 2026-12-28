import { InspectorApp } from "@mcp/inspector"
import { version } from "@mcp/inspector/package.json"
import { OAUTH_RELAY_URL } from "@/lib/oauthRelay"

/**
 * The extension's built-in MCP Inspector. Extension pages are not subject to
 * CORS for hosts the extension has permission for, so requests go out
 * directly — no proxy and no confirmation, unlike the online Inspector.
 *
 * OAuth: authorization servers redirect to an https relay page on the
 * website (some refuse a chrome-extension:// redirect URI), and the extension
 * sends the tab on to oauth-callback.html, which mounts this same app and
 * finishes the flow. See src/lib/oauthRelay.ts.
 *
 * MCP Apps need the upstream sandbox proxy on another origin: MCP_SANDBOX_URL,
 * defaulted in vite.config.ts (its embedder list admits every extension).
 */
const sandboxUrl = process.env.MCP_SANDBOX_URL || undefined

export default function Inspector() {
  return (
    <InspectorApp
      appPath="/inspector.html"
      oauthCallbackPath="/oauth-callback.html"
      oauthRedirectUrl={OAUTH_RELAY_URL}
      storagePrefix="web-mcp-inspector"
      version={version}
      sandboxUrl={sandboxUrl}
      serversLink="https://mcp.ziziyi.com/remote-mcp-servers"
      // An extension page's URL opens nowhere else: links go to the website.
      shareLink="https://mcp.ziziyi.com/inspector"
      brandLogo="/img/inspector-icon.svg"
      brandLogoDark="/img/inspector-icon-dark.svg"
      brandLink="https://mcp.ziziyi.com"
      brandName="Web MCP"
    />
  )
}
