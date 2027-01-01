import type { JSX } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";

import { useT } from "~/platform/i18n/preact";

const COPIED_MS = 2000;

/** Compact button that copies a value to the clipboard with inline feedback. */
export function CopyButton({ value, label }: { value: string; label?: string }): JSX.Element {
  const t = useT();
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(
    () => () => {
      clearTimeout(timerRef.current);
    },
    [],
  );

  async function copy(): Promise<void> {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => {
        setCopied(false);
      }, COPIED_MS);
    } catch (error) {
      console.error(error);
    }
  }

  return (
    <qui-button type="button" variant="outlined" size="sm" onClick={() => void copy()}>
      {copied ? t("shared.copied") : (label ?? t("shared.copy"))}
    </qui-button>
  );
}
