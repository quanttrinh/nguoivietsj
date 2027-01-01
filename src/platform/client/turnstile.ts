import { TURNSTILE_SCRIPT_URL, TURNSTILE_SITE_KEY } from "astro:env/client";
import type { RefObject } from "preact";
import { useCallback, useEffect, useRef } from "preact/hooks";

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
  if (loader === null) {
    const { promise, reject, resolve } = Promise.withResolvers<Event>();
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

/** Show the Turnstile check in an element. Returns ways to reset or remove it. */
export function mountTurnstile(
  element: HTMLElement,
  action: string,
): { reset: () => void; remove: () => void } {
  const closing = new AbortController();
  let widget: { api: TurnstileApi; id: string } | null = null;

  async function show(): Promise<void> {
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
        widget = { api, id };
      }
    } catch (error) {
      console.error(error);
    }
  }

  void show();

  return {
    reset: () => {
      widget?.api.reset(widget.id);
    },
    remove: () => {
      closing.abort();
      widget?.api.remove(widget.id);
      widget = null;
    },
  };
}

/** Show the Turnstile check in a container, if there is one. Returns a way to ask for a new token. */
export function useTurnstile(
  containerRef: RefObject<HTMLElement | null>,
  action: string,
): () => void {
  const widgetRef = useRef<{ reset: () => void; remove: () => void } | null>(null);

  useEffect(() => {
    if (containerRef.current !== null) {
      widgetRef.current = mountTurnstile(containerRef.current, action);
    }

    return () => {
      widgetRef.current?.remove();
      widgetRef.current = null;
    };
  }, [action, containerRef]);

  return useCallback(() => {
    widgetRef.current?.reset();
  }, []);
}
