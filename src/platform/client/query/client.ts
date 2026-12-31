import { nanoquery } from "@nanostores/query";

/** Saved answers for this page. They load again only after a change, a refresh or a reload. */
export const [createFetcherStore, , { invalidateKeys, revalidateKeys }] = nanoquery({
  dedupeTime: Infinity,
  cacheLifetime: Infinity,
  // Permanent client errors should surface immediately; transient failures
  // retry with a capped delay so a cached error never traps a page.
  onErrorRetry: ({ error, retryCount }): number | null => {
    if (error instanceof Error) {
      const status = Number(error.message);

      if (Number.isInteger(status) && status >= 400 && status < 500) {
        return null;
      }
    }

    return Math.min(30_000, 2 ** Math.min(retryCount, 5) * 1000);
  },
});
