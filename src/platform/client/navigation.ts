/** The page named by `?redirect=`, or the fallback when it isn't one of ours. */
export function safeRedirect(
  search: string,
  { origin, fallback }: { origin: string; fallback: string },
): string {
  const target = URL.parse(new URLSearchParams(search).get("redirect") ?? fallback, origin);

  // The full address, because a path such as `//example.com` alone would open another site.
  return target?.origin === origin ? target.href : new URL(fallback, origin).href;
}
