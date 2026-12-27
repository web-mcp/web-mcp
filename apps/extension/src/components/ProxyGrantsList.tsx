import { useEffect, useState } from "react"
import { useTranslation } from "react-i18next"
import { X } from "lucide-react"
import {
  onGrantsChanged,
  readGrants,
  revokeGrant,
  type ProxyGrants,
} from "@/lib/proxyGrants"

/** Cross-origin proxy decisions for this session, each revocable. */
export default function ProxyGrantsList() {
  const { t } = useTranslation()
  const [grants, setGrants] = useState<ProxyGrants>({})

  useEffect(() => {
    void readGrants().then(setGrants)
    return onGrantsChanged(setGrants)
  }, [])

  const entries = Object.entries(grants)
  if (entries.length === 0) return null

  return (
    <div className="text-xs">
      <div className="mb-1.5 font-medium">
        {t("proxyGrants.title", { defaultValue: "Cross-origin proxy access" })}
      </div>
      <ul className="space-y-1">
        {entries.map(([key, grant]) => (
          <li
            key={key}
            className="flex items-center gap-2 rounded-lg border px-2.5 py-1.5"
          >
            <span
              className={
                grant.state === "allowed" ? "text-green-600" : "text-red-600"
              }
            >
              {grant.state === "allowed"
                ? t("proxyGrants.allowed", { defaultValue: "Allowed" })
                : t("proxyGrants.denied", { defaultValue: "Denied" })}
            </span>
            <span className="min-w-0 flex-1 truncate" title={key}>
              {new URL(grant.requester).host} → {new URL(grant.target).host}
            </span>
            <button
              type="button"
              className="shrink-0 rounded p-0.5 text-muted-foreground hover:bg-accent hover:text-foreground"
              title={t("proxyGrants.revoke", { defaultValue: "Revoke" })}
              onClick={() => void revokeGrant(key)}
            >
              <X className="size-3" />
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}
