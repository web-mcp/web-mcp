import { TextResult } from "@/utils/tools"
import {
  page_snapshot,
  click,
  dblclick,
  type,
  press_key,
  operate,
} from "./operate"
import type { OperationBackend, BasicOperation } from "@/types/operations"

export const tools = {
  page_snapshot,
  click,
  dblclick,
  type,
  press_key,
  operate,
}

export async function handleToolCall(
  name: string,
  params: Record<string, unknown>,
) {
  try {
    switch (name) {
      case "page_snapshot":
        return await tools.page_snapshot(params.ref as string | undefined)
      case "click":
        return await tools.click(params.ref as string)
      case "dbclick":
        return await tools.dblclick(params.ref as string)
      case "type":
        return await tools.type(params.ref as string, params.text as string)
      case "press_key":
        return await tools.press_key(params.ref as string, params.key as string)
      case "operate":
        return await tools.operate(
          params.backend as OperationBackend,
          params.operation as BasicOperation,
        )
    }
  } catch (err) {
    return TextResult(`Error: ${err?.message || err}`)
  }
}
