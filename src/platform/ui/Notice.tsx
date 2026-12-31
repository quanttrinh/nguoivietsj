// @boundary client
import type { ComponentChildren, JSX } from "preact";
import { useEffect, useRef } from "preact/hooks";

import { notice } from "./recipes";

export type NoticeTone = "info" | "success" | "warning" | "error";

export interface Message {
  message: string;
  tone: NoticeTone;
}

/** Message that screen readers announce. It takes focus each time `focusOn` changes. */
export function Notice({
  tone = "info",
  focusOn,
  children,
}: {
  tone?: NoticeTone;
  focusOn?: object;
  children: ComponentChildren;
}): JSX.Element {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (focusOn !== undefined) {
      ref.current?.focus();
    }
  }, [focusOn]);

  return (
    <div
      ref={ref}
      class={notice({ tone })}
      role={tone === "error" ? "alert" : "status"}
      tabIndex={-1}
    >
      {children}
    </div>
  );
}
