<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./apps/extension/public/img/inspector-icon-dark.svg">
    <img src="./apps/extension/public/img/inspector-icon.svg" alt="" width="80">
  </picture>
  <h1>Web MCP</h1>
  <p>在浏览器里测试和调试远程 MCP 服务器。</p>
  <p>
    <strong><a href="https://mcp.ziziyi.com/inspector">打开 Inspector</a></strong> ·
    <a href="https://mcp.ziziyi.com/remote-mcp-servers">浏览服务器</a> ·
    <a href="https://mcp.ziziyi.com/docs">使用文档</a> ·
    <a href="./README.md">English</a>
  </p>
</div>

Web MCP 提供网页版和浏览器扩展版的 [MCP Inspector](https://github.com/modelcontextprotocol/inspector)。你可以连接远程 MCP（Model Context Protocol）服务器，调用工具并查看双方交换的消息。下面的示例直接在网页里就能运行，无需在本地启动服务或安装扩展。

## 第一次调用工具

1. [在 Inspector 中打开 DeepWiki](https://mcp.ziziyi.com/inspector?serverUrl=https://mcp.deepwiki.com/mcp&transport=streamable-http)，页面会自动连接到这台公开服务器。
2. 打开 **Tools**，选择 `read_wiki_structure`，在 `repoName` 中填入 `facebook/react`。
3. 运行工具，查看 React 仓库的 Wiki 目录。打开 **Protocol**，对照查看这次调用的 JSON-RPC 请求和响应。

也可以试试下面的服务器。这些示例均无需登录、API 密钥或浏览器扩展。

| 在 Inspector 中打开 | 工具 | 参数 | 返回结果 |
| --- | --- | --- | --- |
| [Svelte](https://mcp.ziziyi.com/inspector?serverUrl=https://mcp.svelte.dev/mcp&transport=streamable-http) | `list-sections` | 无 | Svelte 文档目录 |
| [DiceBear](https://mcp.ziziyi.com/inspector?serverUrl=https://api.dicebear.com/mcp&transport=streamable-http) | `render_avatar` | `style` = `bottts`, `seed` = `web-mcp` | SVG 格式的机器人头像 |
| [瑞士公共交通](https://mcp.ziziyi.com/inspector?serverUrl=https://transport.opendata.ch/mcp&transport=streamable-http) | `find_stations` | `query` = `Bern` | 与 Bern 匹配的车站及站点 |
| [Sunrise & Sunset](https://mcp.ziziyi.com/inspector?serverUrl=https://api.sunrise-sunset.org/mcp&transport=streamable-http) | `get_sun_times` | `lat` = `48.8566`, `lng` = `2.3522` | 巴黎今天的日出和日落时间 |

在[远程 MCP 服务器目录](https://mcp.ziziyi.com/remote-mcp-servers)中，你可以按类别浏览或按名称搜索。选择 **No extension needed**，再找带有 **No auth** 标记的服务器，就能找到更多可以直接上手的示例。

## 调试自己的服务器

在 [Inspector](https://mcp.ziziyi.com/inspector) 中选择 **Add Servers**，粘贴服务器地址，选择 **Streamable HTTP** 或 **SSE**，然后打开服务器开关。

- **检查身份验证**。按提示完成 OAuth 授权，或在服务器的请求头中添加 API 密钥。
- **查看服务器能力**。检查工具参数，读取资源，试用提示词，预览交互式 MCP Apps。
- **排查调用失败的原因**。将 **Protocol** 中的协议消息与 **Network** 中的 HTTP 状态码和请求头、响应头对照查看。

## 浏览器扩展

[安装 Chrome 版](https://chromewebstore.google.com/detail/web-mcp/acdlpjcmkabbmhpibedepbfdankiagoc) · [安装 Edge 版](https://microsoftedge.microsoft.com/addons/detail/web-mcp/cbinlhgpgklfdmnocjjfmaehlgnffeil)

从浏览器工具栏打开 **Web MCP**，粘贴 Streamable HTTP 地址，或选择 **Open Inspector** 启动内置客户端。扩展版可以直接连接服务器，设置与网页版分开保存。

如果服务器的跨域策略（CORS）阻止网页版 Inspector 发起请求，你可以按提示授权扩展为该服务器转发请求。转发时不会携带浏览器 Cookie。授权会在浏览器会话结束时失效，你也可以随时在扩展弹窗中撤销授权。

<details>
<summary>将浏览器用作 MCP 服务器（旧版功能）</summary>

该实验性功能允许支持 SSE 的客户端通过中继服务器读取和操作已打开的标签页，包括你已登录的网页。请仅使用你信任的客户端和中继服务器。此功能已停止主动维护。

</details>

## 构建扩展

需要 Node.js 24、pnpm 10.29.3 和 Bun。构建扩展只需初始化内嵌 Inspector 所在的子模块。

```sh
git clone https://github.com/web-mcp/web-mcp.git
cd web-mcp
git submodule update --init packages/mcp-inspector-online
pnpm install --frozen-lockfile
pnpm build:extension
```

打开 `chrome://extensions`，启用**开发者模式**，点击**加载已解压的扩展程序**，选择 `apps/extension/dist/chrome` 目录。

[浏览器扩展](./apps/extension)和[网页版 Inspector](https://mcp.ziziyi.com/inspector) 共用同一个[内嵌 Inspector 客户端](https://github.com/web-mcp/mcp-inspector-online/tree/online-v2/clients/embed)。旧版[中继服务器](./server/express)独立于 Inspector 运行。

## 许可证

[MIT](./LICENSE)
