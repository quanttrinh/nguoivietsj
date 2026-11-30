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
  const localHosts = ["localhost", "127.0.0.1", "[::1]"];
  const isLocal = localHosts.includes(url.hostname);

  if (!isLocal) {
    return origin;
  }

  return {
    allowedHosts: localHosts.map((host) => `${host}:${port}`),
    protocol: "auto",
    fallback: origin,
  };
}
