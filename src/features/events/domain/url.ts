const SAFE_PROTOCOLS = new Set(["http:", "https:", "mailto:"]);

/** The address when it is safe in a link, or null. Checks again, because old rows may not be. */
export function safeExternalUrl(value: string | null | undefined): string | null {
  const url = URL.parse(value?.trim() ?? "");

  return url !== null && SAFE_PROTOCOLS.has(url.protocol) ? url.href : null;
}

/** Strict HTTPS address without embedded credentials, used for redirects and embedded forms. */
export function safeHttpsUrl(value: string | null | undefined): string | null {
  const url = URL.parse(value?.trim() ?? "");

  return url !== null &&
    url.protocol === "https:" &&
    url.username === "" &&
    url.password === "" &&
    url.hostname.length > 0
    ? url.href
    : null;
}
