import { useTranslation } from "react-i18next"
import { ArrowLeft } from "lucide-react"
import type { SessionState } from "@/types"
import Panel from "@/components/connection/Panel"
import Indicator from "@/components/connection/Indicator"

/**
 * The extension's original feature: expose this browser as an MCP server
 * through a relay (proxy) server. Kept, but behind a secondary entry in the
 * popup; the Inspector comes first.
 */
export default function LegacyServer({
  state,
  onBack,
}: {
  state: SessionState
  onBack: () => void
}) {
  const { t } = useTranslation()
  return (
    <div className="flex flex-col p-4">
      <button
        type="button"
        onClick={onBack}
        className="-ms-1 inline-flex w-fit items-center gap-1 rounded-md px-1 py-0.5 text-xs text-muted-foreground transition-colors hover:text-foreground"
      >
        <ArrowLeft className="size-3.5" />
        {t("popup.back", { defaultValue: "Back" })}
      </button>
      <Indicator state={state} />
      <p className="-mt-2 text-center text-xs text-muted-foreground">
        {t("popup.legacyNote", {
          defaultValue:
            "Lets an SSE-capable agent use this browser's tabs through a relay server. Experimental and no longer actively maintained.",
        })}
      </p>
      <Panel state={state} />
      <ol className="ms-4 list-decimal space-y-1.5 text-xs text-muted-foreground">
        <li>{t("tips.step1")}</li>
        <li>{t("tips.step2")}</li>
        <li>{t("tips.step3")}</li>
      </ol>
      <p className="mt-2 text-xs text-muted-foreground">{t("tips.proposal")}</p>
    </div>
  )
}
