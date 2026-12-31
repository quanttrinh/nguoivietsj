// @boundary client
import type { JSX } from "preact";

import { useT } from "~/platform/i18n/preact";

import { layout, text } from "./recipes";

/** Previous and next buttons. Shows nothing when there is only one page. */
export function Pager({
  page,
  totalPages,
  disabled,
  onChange,
}: {
  page: number;
  totalPages: number;
  disabled: boolean;
  onChange: (page: number) => void;
}): JSX.Element | null {
  const t = useT();
  const [before = "", between = "", after = ""] = t.list("shared.pageOfParts");

  if (totalPages <= 1) {
    return null;
  }

  return (
    <div class={layout.between}>
      <div class={layout.row}>
        <qui-button
          type="button"
          variant="outlined"
          size="sm"
          disabled={disabled || page <= 1}
          onClick={() => {
            onChange(page - 1);
          }}
        >
          {t("shared.previousPage")}
        </qui-button>
        <qui-button
          type="button"
          variant="outlined"
          size="sm"
          disabled={disabled || page >= totalPages}
          onClick={() => {
            onChange(page + 1);
          }}
        >
          {t("shared.nextPage")}
        </qui-button>
      </div>
      <span class={text.caption}>
        {before}
        {page}
        {between}
        {totalPages}
        {after}
      </span>
    </div>
  );
}
