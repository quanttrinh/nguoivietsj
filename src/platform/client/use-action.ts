import { useState } from "preact/hooks";

import type { Message } from "~/platform/ui/Notice";

import { apiErrorMessage } from "./api/client";

interface Outcome {
  /** Shown when it works. Leave it out when the page itself shows the change. */
  done?: string;
  /** Shown when it fails and the server didn't say why. */
  failed: string;
  describe?: (error: unknown, fallback: string) => string;
}

/** A change someone asks for: whether it is being sent, and what to tell them about it. */
export function useAction(): {
  pending: boolean;
  notice: Message | null;
  setNotice: (notice: Message | null) => void;
  run: (send: () => Promise<unknown>, outcome: Outcome) => Promise<void>;
} {
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState<Message | null>(null);

  async function run(
    send: () => Promise<unknown>,
    { describe = apiErrorMessage, done, failed }: Outcome,
  ): Promise<void> {
    setPending(true);
    setNotice(null);

    try {
      await send();
      setNotice(done === undefined ? null : { message: done, tone: "success" });
    } catch (error) {
      console.error(error);
      setNotice({ message: describe(error, failed), tone: "error" });
    } finally {
      setPending(false);
    }
  }

  return { pending, notice, setNotice, run };
}
