// @boundary server
export type AuthBaseUrl =
  | string
  | {
      allowedHosts: string[];
      protocol: "auto" | "http" | "https";
      fallback?: string;
    };

/** Derive the Better Auth base URL from the injected Worker origin. */
export function resolveAuthBaseUrl(origin: string): AuthBaseUrl {
  let url: URL;

  try {
    url = new URL(origin);
  } catch {
    // Tests and environments without the build-time global still need a valid URL.
    return "http://localhost:4321";
  }

  const port = url.port || (url.protocol === "https:" ? "443" : "80");
  const isLocal = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);

  if (!isLocal) {
    return origin;
  }

  return {
    allowedHosts: [`localhost:${port}`, `127.0.0.1:${port}`, `[::1]:${port}`],
    protocol: "auto",
    fallback: origin,
  };
}
