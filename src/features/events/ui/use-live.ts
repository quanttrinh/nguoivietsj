import { useEffect } from "preact/hooks";

const MAX_WAIT_MS = 60_000;
/** Group changes that arrive together, such as a busy check-in line. */
const SETTLE_MS = 500;

/**
 * Call `onChange` when the server says something changed. Connects only while the page is visible.
 *
 * Pass a stable `onChange`, or null as the path to stay offline.
 */
export function useLive(path: string | null, onChange: () => void): void {
  useEffect(() => {
    if (path === null) {
      return undefined;
    }

    const url = path;
    let socket: WebSocket | undefined;
    let failures = 0;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let settle: ReturnType<typeof setTimeout> | undefined;

    function report() {
      clearTimeout(settle);
      settle = setTimeout(onChange, SETTLE_MS);
    }

    function disconnect() {
      clearTimeout(retry);
      const old = socket;
      socket = undefined;
      old?.close();
    }

    function connect() {
      const opened = new WebSocket(url);
      socket = opened;
      opened.addEventListener("message", report);
      opened.addEventListener("open", () => {
        // Something may have changed while disconnected.
        if (failures > 0) {
          report();
        }

        failures = 0;
      });
      opened.addEventListener("close", () => {
        if (socket === opened) {
          failures += 1;
          retry = setTimeout(connect, Math.random() * Math.min(MAX_WAIT_MS, 2 ** failures * 1000));
        }
      });
    }

    function followVisibility() {
      if (document.visibilityState === "hidden") {
        disconnect();
        failures = 1;
      } else if (socket === undefined) {
        connect();
      }
    }

    failures = 0;
    followVisibility();
    document.addEventListener("visibilitychange", followVisibility);

    return () => {
      document.removeEventListener("visibilitychange", followVisibility);
      clearTimeout(settle);
      disconnect();
    };
  }, [onChange, path]);
}
