<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./apps/extension/public/img/inspector-icon-dark.svg">
    <img src="./apps/extension/public/img/inspector-icon.svg" alt="" width="80">
  </picture>
  <h1>Web MCP</h1>
  <p>Test and debug remote MCP servers in your browser.</p>
  <p>
    <strong><a href="https://mcp.ziziyi.com/inspector">Open Inspector</a></strong> ·
    <a href="https://mcp.ziziyi.com/remote-mcp-servers">Browse servers</a> ·
    <a href="https://mcp.ziziyi.com/docs">Documentation</a> ·
    <a href="./README_zh.md">简体中文</a>
  </p>
</div>

Web MCP brings [MCP Inspector](https://github.com/modelcontextprotocol/inspector) to the web and the browser toolbar. Connect to a Model Context Protocol (MCP) server, run its tools, and inspect the messages exchanged with it. You can get started without installing a local server or an extension.

## Make your first tool call

1. [Open DeepWiki in Inspector](https://mcp.ziziyi.com/inspector?serverUrl=https://mcp.deepwiki.com/mcp&transport=streamable-http). The link connects you to the public server.
2. Open **Tools**, select `read_wiki_structure`, and enter `facebook/react` for `repoName`.
3. Run the tool to see an outline of the React repository wiki. Open **Protocol** to compare the JSON-RPC request and response.

Try another server below. These examples work without an account, API key, or extension.

| Open in Inspector | Tool | Inputs | Result |
| --- | --- | --- | --- |
| [Svelte](https://mcp.ziziyi.com/inspector?serverUrl=https://mcp.svelte.dev/mcp&transport=streamable-http) | `list-sections` | None | Svelte documentation sections |
| [DiceBear](https://mcp.ziziyi.com/inspector?serverUrl=https://api.dicebear.com/mcp&transport=streamable-http) | `render_avatar` | `style` = `bottts`, `seed` = `web-mcp` | A robot avatar in SVG format |
| [Swiss public transport](https://mcp.ziziyi.com/inspector?serverUrl=https://transport.opendata.ch/mcp&transport=streamable-http) | `find_stations` | `query` = `Bern` | Stations and stops matching Bern |
| [Sunrise & Sunset](https://mcp.ziziyi.com/inspector?serverUrl=https://api.sunrise-sunset.org/mcp&transport=streamable-http) | `get_sun_times` | `lat` = `48.8566`, `lng` = `2.3522` | Today’s sunrise and sunset in Paris |

Explore the [remote MCP server directory](https://mcp.ziziyi.com/remote-mcp-servers) by category or server name. Select **No extension needed** and look for the **No auth** badge to find more examples like these.

## Debug your own server

In [Inspector](https://mcp.ziziyi.com/inspector), choose **Add Servers**, paste the endpoint URL, select **Streamable HTTP** or **SSE**, and turn the server on.

- **Check authentication.** Follow the OAuth flow or add an API key in the server’s request headers.
- **Explore capabilities.** Inspect tool inputs, read resources, try prompts, and preview interactive MCP Apps.
- **Trace a failed call.** Compare the messages in **Protocol** with the HTTP status and headers in **Network**.

## Browser extension

[Install for Chrome](https://chromewebstore.google.com/detail/web-mcp/acdlpjcmkabbmhpibedepbfdankiagoc) · [Install for Edge](https://microsoftedge.microsoft.com/addons/detail/web-mcp/cbinlhgpgklfdmnocjjfmaehlgnffeil)

Open **Web MCP** from the toolbar and paste a Streamable HTTP URL, or choose **Open Inspector** to launch the built-in client. It connects directly to servers and keeps its settings separate from the web app.

If a server’s CORS policy blocks the online Inspector, you can approve the extension’s prompt to relay requests to that server. The relay omits browser cookies. Approvals expire when the browser session ends, and you can revoke them earlier from the extension popup.

<details>
<summary>Browser as MCP server (legacy)</summary>

This experimental feature lets an SSE client read and interact with open tabs through a relay, including pages where you are signed in. Use it only with clients and relays you trust. It is no longer actively maintained.

</details>

## Build the extension

Use Node.js 24, pnpm 10.29.3, and Bun. The extension needs only the embedded Inspector submodule.

```sh
git clone https://github.com/web-mcp/web-mcp.git
cd web-mcp
git submodule update --init packages/mcp-inspector-online
pnpm install --frozen-lockfile
pnpm build:extension
```

Open `chrome://extensions`, enable **Developer mode**, choose **Load unpacked**, and select `apps/extension/dist/chrome`.

The [extension](./apps/extension) and [online Inspector](https://mcp.ziziyi.com/inspector) share the [embedded Inspector client](https://github.com/web-mcp/mcp-inspector-online/tree/online-v2/clients/embed). The legacy [relay server](./server/express) is separate from the Inspector.

## License

[MIT](./LICENSE)
