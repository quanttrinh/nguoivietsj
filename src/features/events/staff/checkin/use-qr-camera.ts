import type { RefObject } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";

import { clientLogger } from "~/platform/client/logger";

/** A code must be out of view this long before it counts again. */
const SAME_CODE_MS = 3000;

interface QrCamera {
  videoRef: RefObject<HTMLVideoElement | null>;
  failed: boolean;
  retry: () => void;
}

/** Reads QR codes from the rear camera for as long as the page is open. */
export function useQrCamera(onCode: (code: string) => void): QrCamera {
  const videoRef = useRef<HTMLVideoElement>(null);
  const reportRef = useRef(onCode);
  const [attempt, setAttempt] = useState(0);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    reportRef.current = onCode;
  });

  useEffect(() => {
    const closing = new AbortController();
    const { signal } = closing;

    async function open(player: HTMLVideoElement): Promise<void> {
      const { QRCanvas, frameLoop, rearCamera } = await import("qr/dom.js");
      const camera = await rearCamera(player);

      if (signal.aborted) {
        camera.stop();
        return;
      }

      const canvas = new QRCanvas();
      let reading = false;
      let logged = false;
      let last = { code: "", seenAt: 0 };

      const read = async (): Promise<void> => {
        if (reading) {
          return;
        }

        reading = true;
        try {
          const found = await camera.readFrame(canvas);
          const codes = Array.isArray(found) ? found : [found];
          const code = codes.find((value) => typeof value === "string");

          if (code !== undefined && !signal.aborted) {
            const isNew = code !== last.code || Date.now() - last.seenAt > SAME_CODE_MS;
            last = { code, seenAt: Date.now() };

            if (isNew) {
              reportRef.current(code);
            }
          }
        } catch (error) {
          if (!logged) {
            logged = true;
            clientLogger.error(error);
          }
        } finally {
          reading = false;
        }
      };

      const cancel = frameLoop(() => void read(), player);
      signal.addEventListener("abort", () => {
        cancel();
        camera.stop();
      });
    }

    async function start(): Promise<void> {
      if (videoRef.current === null) {
        return;
      }

      try {
        setFailed(false);
        await open(videoRef.current);
      } catch (error) {
        clientLogger.error(error);
        setFailed(true);
      }
    }

    void start();

    return () => {
      closing.abort();
    };
  }, [attempt]);

  return {
    videoRef,
    failed,
    retry: () => {
      setAttempt((count) => count + 1);
    },
  };
}
