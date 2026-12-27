import { queryRef, snapshot } from "./snapshot"
import { TextResult } from "@/utils/tools"
import { runOperation } from "./operations"
import type { OperationBackend } from "@/types/operations"

export async function page_snapshot(ref?: string) {
  const el = queryRef(ref) || document.body
  const html = await snapshot(el)
  return TextResult(html)
}

export async function click(ref: string) {
  await runOperation({
    backend: "syn",
    operation: { kind: "pointer", action: "click", target: { ref } },
  })
  return TextResult("done")
}

export async function dblclick(ref: string) {
  await runOperation({
    backend: "syn",
    operation: { kind: "pointer", action: "dblclick", target: { ref } },
  })
  return TextResult("done")
}

export async function type(ref: string, text: string) {
  await runOperation({
    backend: "syn",
    operation: { kind: "text", text, target: { ref } },
  })
  return TextResult("done")
}

export async function press_key(ref: string, key: string) {
  await runOperation({
    backend: "syn",
    operation: { kind: "key", key, target: { ref } },
  })
  return TextResult("done")
}

export async function operate(
  backend: OperationBackend,
  operation: Parameters<typeof runOperation>[0]["operation"],
) {
  const result = await runOperation({ backend, operation })
  return TextResult(JSON.stringify(result))
}
