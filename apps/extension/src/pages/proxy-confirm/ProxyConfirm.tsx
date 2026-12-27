import { useState } from "react"
import { useTranslation } from "react-i18next"
import { ShieldCheck } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  isProxyRequesterOrigin,
  proxyTargetOrigin,
  setGrant,
} from "@/lib/proxyGrants"

function readParams() {
  const params = new URLSearchParams(location.search)
  const requester = params.get("requester") ?? ""
  const target = params.get("target") ?? ""
  const url = params.get("url") ?? ""
  const method = params.get("method") ?? "GET"
  // Re-validate: the window only records what proxy.html would accept.
  const valid =
    isProxyRequesterOrigin(requester) && proxyTargetOrigin(target) === target
  return { requester, target, url, method, valid }
}

export default function ProxyConfirm() {
  const { t } = useTranslation()
  const [{ requester, target, url, method, valid }] = useState(readParams)
  const [busy, setBusy] = useState(false)

  const decide = async (state: "allowed" | "denied") => {
    setBusy(true)
    await setGrant(requester, target, state)
    window.close()
  }

  if (!valid) {
    return (
      <div className="p-6 text-sm">
        {t("proxyConfirm.invalid", {
          defaultValue: "This request is not valid.",
        })}
      </div>
    )
  }

  return (
    <div className="flex min-h-screen flex-col gap-4 p-6 text-sm">
      <div className="flex items-center gap-2 text-base font-semibold">
        <ShieldCheck className="size-5 text-orange-500" />
        {t("proxyConfirm.title", {
          defaultValue: "Allow cross-origin requests?",
        })}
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
        <Button disabled={busy} onClick={() => void decide("allowed")}>
          {t("proxyConfirm.allow", { defaultValue: "Allow" })}
        </Button>
      </div>
    </div>
  )
}
