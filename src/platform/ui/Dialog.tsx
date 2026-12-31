// @boundary client
import type { ComponentChildren, JSX } from "preact";

import { useT } from "~/platform/i18n/preact";

import { CloseIcon } from "./CloseIcon";
import { layout } from "./recipes";

/** Dialog with a title and close button. Escape and the button both call `onClose`. */
export function Dialog({
  open,
  title,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ComponentChildren;
}): JSX.Element {
  const t = useT();

  return (
    <qui-dialog
      open={open}
      closedby="closerequest"
      onopenchange={(event) => {
        if (!event.detail.open) {
          onClose();
        }
      }}
    >
      <div class={layout.between}>
        <qui-dialog-title>{title}</qui-dialog-title>
        <qui-dialog-close>
          <CloseIcon label={t("shared.close")} />
        </qui-dialog-close>
      </div>
      {open ? children : null}
    </qui-dialog>
  );
}
