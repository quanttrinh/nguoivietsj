import { TURNSTILE_SCRIPT_URL, TURNSTILE_SITE_KEY } from "astro:env/client";
import type { RefObject } from "preact";
import { useCallback, useEffect, useRef } from "preact/hooks";

import { clientLogger } from "~/platform/client/logger";

interface TurnstileApi {
  render: (container: HTMLElement, options: Record<string, unknown>) => string;
  reset: (widgetId: string) => void;
  remove: (widgetId: string) => void;
}

declare global {
  var turnstile: TurnstileApi | undefined;
}

let loader: Promise<Event> | null = null;

async function loadTurnstile(): Promise<TurnstileApi> {
  const { promise, reject, resolve } = Promise.withResolvers<Event>();

  if (loader === null) {
    loader = promise;
    const script = document.createElement("script");
    script.src = TURNSTILE_SCRIPT_URL;
    script.addEventListener("load", resolve);
    script.addEventListener("error", () => {
      loader = null;
      reject(new Error("Failed to load Turnstile."));
    });
    document.head.insertAdjacentElement("beforeend", script);
  }

  await loader;

  if (globalThis.turnstile === undefined) {
    throw new Error("Turnstile loaded without its API.");
  }

  return globalThis.turnstile;
}

/** Show the Turnstile check in a container, if there is one. Returns a way to ask for a new token. */
export function useTurnstile(
  containerRef: RefObject<HTMLElement | null>,
  action: string,
): () => void {
  const widgetRef = useRef<{ api: TurnstileApi; id: string } | null>(null);

  useEffect(() => {
    const closing = new AbortController();

    async function show(element: HTMLElement): Promise<void> {
      try {
        const api = await loadTurnstile();

        if (!closing.signal.aborted) {
          const id = api.render(element, {
            sitekey: TURNSTILE_SITE_KEY,
            action,
            theme: "light",
            size: "flexible",
            "response-field-name": "turnstileToken",
          });
          widgetRef.current = { api, id };
        }
      } catch (error) {
        clientLogger.error(error);
      }
    }

    if (containerRef.current !== null) {
      void show(containerRef.current);
    }

    return () => {
      closing.abort();
      widgetRef.current?.api.remove(widgetRef.current.id);
      widgetRef.current = null;
    };
  }, [action, containerRef]);

  return useCallback(() => {
    widgetRef.current?.api.reset(widgetRef.current.id);
  }, []);
}
