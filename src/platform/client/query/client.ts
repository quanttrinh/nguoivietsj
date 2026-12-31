import { nanoquery } from "@nanostores/query";

import { ApiRequestError } from "../api/client";

/** Saved answers for this page. They load again only after a change, a refresh or a reload. */
export const [createFetcherStore, , { invalidateKeys, revalidateKeys }] = nanoquery({
  dedupeTime: Infinity,
  cacheLifetime: Infinity,
  // The same request would be refused again. Other failures can pass.
  onErrorRetry: ({ error, retryCount }): number | null =>
    error instanceof ApiRequestError && error.status < 500
      ? null
      : Math.min(30_000, 2 ** Math.min(retryCount, 5) * 1000),
});
