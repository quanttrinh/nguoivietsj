// @boundary client
import type { JSX } from "preact";
import { useState } from "preact/hooks";

import { useT } from "~/platform/i18n/preact";

import { Dialog } from "./Dialog";
import { layout, text } from "./recipes";

interface Question {
  title: string;
  message: string;
}

type Pending = Question & { answer: (confirmed: boolean) => void };

/** Ask before doing something that is hard to undo. Render the returned dialog once. */
export function useConfirm(): [JSX.Element, (question: Question) => Promise<boolean>] {
  const t = useT();
  const [pending, setPending] = useState<Pending | null>(null);

  async function confirm(question: Question): Promise<boolean> {
    const { promise, resolve } = Promise.withResolvers<boolean>();

    setPending({ ...question, answer: resolve });

    return promise;
  }

  function answer(confirmed: boolean) {
    pending?.answer(confirmed);
    setPending(null);
  }

  const dialog = (
    <Dialog
      open={pending !== null}
      title={pending?.title ?? ""}
      onClose={() => {
        answer(false);
      }}
    >
      <div class={layout.stack}>
        <p class={text.body}>{pending?.message}</p>
        <div class={layout.row}>
          <qui-button
            type="button"
            variant="filled"
            onClick={() => {
              answer(true);
            }}
          >
            {pending?.title}
          </qui-button>
          <qui-button
            type="button"
            variant="text"
            onClick={() => {
              answer(false);
            }}
          >
            {t("shared.cancel")}
          </qui-button>
        </div>
      </div>
    </Dialog>
  );

  return [dialog, confirm];
}
