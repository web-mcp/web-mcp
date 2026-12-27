import { useEffect, useState, type FormEvent } from "react"
import { useTranslation } from "react-i18next"
import {
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  ChevronRight,
  Globe,
  LayoutGrid,
  Server,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { msgInvoker } from "@/utils/invoker"
import { Connection, InvokerFunc, type SessionState } from "@/types"
import { sessionSubject } from "@/utils/subjects"
import { IconAnythingCopilot, IconGithub } from "@/components/svg"
import ProxyGrantsList from "@/components/ProxyGrantsList"
import { cn } from "@/lib/utils"
import LegacyServer from "./LegacyServer"

const SITE = "https://mcp.ziziyi.com"

/** The built-in Inspector, optionally opened on a server (see the embed's server links). */
function inspectorUrl(serverUrl?: string) {
  const page = chrome.runtime.getURL("inspector.html")
  if (!serverUrl) return page
  const params = new URLSearchParams({ serverUrl, transport: "streamable-http" })
  return `${page}?${params}`
}

function openTab(url: string) {
  void chrome.tabs.create({ url })
  window.close()
}

function parseServerUrl(value: string) {
  try {
    const url = new URL(value.trim())
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : undefined
  } catch {
    return undefined
  }
}

function useSessionState() {
  const [state, setState] = useState(sessionSubject.value)

  useEffect(() => {
    msgInvoker.add(InvokerFunc.ConnectionState, (value: SessionState) => {
      sessionSubject.next(value)
    })
    msgInvoker.invoke({ func: InvokerFunc.GetConnectionState, reply: false })
    const subscription = sessionSubject.subscribe(setState)
    return () => {
      msgInvoker.remove(InvokerFunc.ConnectionState)
      subscription.unsubscribe()
    }
  }, [])

  return state
}

function LinkRow({
  href,
  icon,
  children,
}: {
  href: string
  icon: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm transition-colors hover:bg-accent"
    >
      <span className="text-muted-foreground">{icon}</span>
      <span className="flex-1">{children}</span>
      <ArrowUpRight className="size-3.5 text-muted-foreground" />
    </a>
  )
}

export default function Popup() {
  const { t } = useTranslation()
  const state = useSessionState()
  const [view, setView] = useState<"home" | "server">("home")
  const [serverUrl, setServerUrl] = useState("")
  const [invalid, setInvalid] = useState(false)
  const version = chrome.runtime.getManifest().version

  const connect = (e: FormEvent) => {
    e.preventDefault()
    const url = parseServerUrl(serverUrl)
    if (!url) {
      setInvalid(true)
      return
    }
    openTab(inspectorUrl(url))
  }

  if (view === "server") {
    return (
      <div className="w-[340px]">
        <LegacyServer state={state} onBack={() => setView("home")} />
      </div>
    )
  }

  const running = state.connection === Connection.Connected
  const connecting = state.connection === Connection.Connecting

  return (
    <div className="flex w-[340px] flex-col gap-4 p-4">
      <header className="flex items-center gap-2">
        <img src="/img/logo.png" alt="" className="size-6" />
        <span className="font-semibold">Web MCP</span>
        <span className="text-xs text-muted-foreground">v{version}</span>
        <a
          href="https://github.com/web-mcp/web-mcp"
          target="_blank"
          rel="noopener noreferrer"
          className="ms-auto rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          title="GitHub"
        >
          <IconGithub className="size-4" />
        </a>
      </header>

      <section className="rounded-xl border bg-card p-4">
        <h1 className="text-base font-semibold">MCP Inspector</h1>
        <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
          {t("popup.inspectorDesc", {
            defaultValue:
              "Test and debug MCP servers in a full tab. Requests go straight from the extension, so CORS never gets in the way.",
          })}
        </p>
        <Button className="mt-3 w-full cursor-pointer" onClick={() => openTab(inspectorUrl())}>
          {t("popup.openInspector", { defaultValue: "Open Inspector" })}
          <ArrowRight />
        </Button>

        <form onSubmit={connect} className="mt-3">
          <label className="text-xs font-medium" htmlFor="server-url">
            {t("popup.quickConnect", { defaultValue: "Connect to a server" })}
          </label>
          <div
            className={cn(
              "mt-1.5 flex items-center rounded-lg border bg-background ps-2.5 transition-colors focus-within:border-ring focus-within:ring-2 focus-within:ring-ring/20",
              invalid && "border-destructive focus-within:border-destructive",
            )}
          >
            <input
              id="server-url"
              type="url"
              inputMode="url"
              autoComplete="url"
              spellCheck={false}
              value={serverUrl}
              onChange={(e) => {
                setServerUrl(e.target.value)
                setInvalid(false)
              }}
              placeholder="https://example.com/mcp"
              className="h-8 min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground/70"
            />
            <button
              type="submit"
              disabled={!serverUrl.trim()}
              className="m-0.5 inline-flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:opacity-40"
              title={t("popup.connect", { defaultValue: "Connect" })}
            >
              <ArrowRight className="size-4" />
            </button>
          </div>
          {invalid && (
            <p className="mt-1 text-xs text-destructive">
              {t("popup.invalidUrl", { defaultValue: "Enter an http:// or https:// URL." })}
            </p>
          )}
        </form>
      </section>

      <nav className="-my-1 flex flex-col">
        <LinkRow href={`${SITE}/remote-mcp-servers`} icon={<LayoutGrid className="size-4" />}>
          {t("popup.browseServers", { defaultValue: "Browse public MCP servers" })}
        </LinkRow>
        <LinkRow href={`${SITE}/inspector`} icon={<Globe className="size-4" />}>
          {t("onlineInspector")}
        </LinkRow>
        <LinkRow href={`${SITE}/docs`} icon={<BookOpen className="size-4" />}>
          {t("viewDocs")}
        </LinkRow>
      </nav>

      <ProxyGrantsList />

      <button
        type="button"
        onClick={() => setView("server")}
        className="flex items-center gap-2.5 border-t pt-3 text-start text-xs text-muted-foreground transition-colors hover:text-foreground"
      >
        <Server className="size-4 shrink-0" />
        <span className="flex-1">
          {t("popup.legacyEntry", { defaultValue: "Browser as MCP server" })}
          <span className="ms-1.5 rounded bg-muted px-1 py-px text-[10px]">
            {t("popup.legacy", { defaultValue: "Legacy" })}
          </span>
        </span>
        {(running || connecting) && (
          <span
            className={cn(
              "inline-flex items-center gap-1 text-[11px]",
              running ? "text-green-600" : "text-amber-600",
            )}
          >
            <span
              className={cn(
                "size-1.5 rounded-full bg-green-500",
                connecting && "animate-pulse bg-amber-500",
              )}
            />
            {running
              ? t("popup.running", { defaultValue: "Running" })
              : t("popup.connecting", { defaultValue: "Connecting" })}
          </span>
        )}
        <ChevronRight className="size-3.5 shrink-0" />
      </button>

      <a
        href="https://ziziyi.com/anything-copilot"
        target="_blank"
        rel="noopener noreferrer"
        className="-mt-1 inline-flex items-center justify-center gap-1 text-[11px] text-muted-foreground transition-colors hover:text-foreground"
      >
        <IconAnythingCopilot className="size-3" />
        Anything Copilot
      </a>
    </div>
  )
}
