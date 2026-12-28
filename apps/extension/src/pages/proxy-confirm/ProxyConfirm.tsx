import { useEffect, useState } from "react"
import { useTranslation } from "react-i18next"
import { ShieldCheck, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  grantKey,
  isProxyRequesterOrigin,
  onGrantsChanged,
  proxyTargetOrigin,
  setGrant,
} from "@/lib/proxyGrants"
import {
  PROXY_PROMPT_CLOSE,
  PROXY_PROMPT_DISMISSED,
  ProxyPrompt,
  readPrompt,
} from "@/lib/proxyPrompt"

type Prompt = ProxyPrompt & { valid: boolean }

const params = new URLSearchParams(location.search)
const promptId = params.get("prompt") ?? ""
/** Shown in the page by the content script, not in a popup window. */
const embedded = params.get("embedded") === "1"

/**
 * In the page, the frame must sit directly in the requesting page's top
 * frame: one ancestor, and it is the requester. A page that frames this
 * inside another frame, or a different page, fails here. Firefox has no
 * `ancestorOrigins`; there the random prompt id is the only check.
 */
function isFramedBy(requester: string) {
  const ancestors = location.ancestorOrigins
  if (!ancestors) return true
  return ancestors.length === 1 && ancestors[0] === requester
}

async function loadPrompt(): Promise<Prompt | null> {
  const prompt = promptId ? await readPrompt(promptId) : undefined
  if (!prompt) return null
  // Re-validate: the prompt only records what proxy.html would accept.
  const valid =
    isProxyRequesterOrigin(prompt.requester) &&
    proxyTargetOrigin(prompt.target) === prompt.target &&
    (!embedded || isFramedBy(prompt.requester))
  return { ...prompt, valid }
}

const promptLoad = loadPrompt()

/** Remove the in-page dialog, or close the window. */
function closePrompt() {
  if (embedded) {
    window.parent.postMessage({ type: PROXY_PROMPT_CLOSE, promptId }, "*")
  } else {
    window.close()
  }
}

/** Close without deciding: proxy.html declines this one request. */
function dismiss() {
  void chrome.runtime
    .sendMessage({ type: PROXY_PROMPT_DISMISSED, promptId })
    .catch(() => {})
  closePrompt()
}

export default function ProxyConfirm() {
  const { t } = useTranslation()
  const [prompt, setPrompt] = useState<Prompt | null | undefined>()
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    void promptLoad.then(setPrompt)
  }, [])

  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") dismiss()
    }
    window.addEventListener("keydown", handleKey)
    return () => window.removeEventListener("keydown", handleKey)
  }, [])

  // Decided elsewhere (another tab's prompt for the same pair, or the popup):
  // nothing left to ask.
  useEffect(() => {
    if (!prompt) return
    const key = grantKey(prompt.requester, prompt.target)
    return onGrantsChanged((grants) => {
      if (grants[key]) closePrompt()
    })
  }, [prompt])

  const decide = async (state: "allowed" | "denied") => {
    if (!prompt) return
    setBusy(true)
    await setGrant(prompt.requester, prompt.target, state)
    closePrompt()
  }

  if (prompt === undefined) return null

  if (!prompt?.valid) {
    return (
      <div className="flex flex-col gap-4 bg-background p-6 text-sm">
        {t("proxyConfirm.invalid", {
          defaultValue: "This request is not valid.",
        })}
        {embedded && (
          <Button variant="outline" className="self-end" onClick={dismiss}>
            {t("proxyConfirm.close", { defaultValue: "Not now" })}
          </Button>
        )}
      </div>
    )
  }

  const { requester, target, method, url } = prompt

  return (
    <div className="flex h-screen flex-col gap-4 overflow-auto bg-background p-6 text-sm">
      <div className="flex items-center gap-2 text-base font-semibold">
        <ShieldCheck className="size-5 text-orange-500" />
        {t("proxyConfirm.title", {
          defaultValue: "Allow cross-origin requests?",
        })}
        {embedded && (
          <button
            type="button"
            onClick={dismiss}
            aria-label={t("proxyConfirm.close", { defaultValue: "Not now" })}
            title={t("proxyConfirm.close", { defaultValue: "Not now" })}
            className="ml-auto rounded p-1 text-muted-foreground hover:bg-muted"
          >
            <X className="size-4" />
          </button>
        )}
      </div>

      <p className="leading-relaxed">
        <span className="font-medium break-all">{requester}</span>{" "}
        {t("proxyConfirm.wants", {
          defaultValue:
            "wants Web MCP to send requests to this server, which the browser would otherwise block (CORS):",
        })}
      </p>

      <div className="rounded-md border bg-muted/40 p-3">
        <div className="font-mono text-sm font-semibold break-all">
          {target}
        </div>
        <div className="mt-1 font-mono text-xs text-muted-foreground break-all">
          {method} {url}
        </div>
      </div>

      <ul className="list-disc space-y-1 pl-5 text-xs text-muted-foreground">
        <li>
          {t("proxyConfirm.noCookies", {
            defaultValue:
              "Requests are sent without your cookies or saved logins for that site.",
          })}
        </li>
        <li>
          {t("proxyConfirm.session", {
            defaultValue:
              "Applies to this server only, until the browser closes. You can revoke it in the Web MCP popup.",
          })}
        </li>
      </ul>

      <div className="mt-auto flex justify-end gap-2">
        <Button
          variant="outline"
          disabled={busy}
          onClick={() => void decide("denied")}
        >
          {t("proxyConfirm.deny", { defaultValue: "Deny" })}
        </Button>
        <Button
          disabled={busy}
          onClick={() => void decide("allowed")}
        >
          {t("proxyConfirm.allow", { defaultValue: "Allow" })}
        </Button>
      </div>
    </div>
  )
}
