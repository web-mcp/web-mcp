// Public surface of the v1 library build (client/src/lib.ts in the fork).
// Hand-written: the two exports are stable and this keeps the host's
// typecheck independent of the fork's own declaration emit.
import type { ComponentType, ReactNode } from "react";

export declare const App: ComponentType;
export declare const TooltipProvider: ComponentType<{
  children?: ReactNode;
  delayDuration?: number;
}>;
