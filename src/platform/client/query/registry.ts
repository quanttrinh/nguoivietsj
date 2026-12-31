import type { FetcherStore } from "@nanostores/query";

import { createFetcherStore, invalidateKeys } from "./client";

const MAX_QUERY_STORES = 100;

const stores = new Map<string, FetcherStore<unknown>>();

/** Forget the oldest answer that no screen shows, so long sessions don't use more and more memory. */
function forgetOldest() {
  const oldest = stores.entries().find(([, store]) => store.lc === 0);

  if (oldest !== undefined) {
    invalidateKeys(oldest[0]);
    stores.delete(oldest[0]);
  }
}

/** The one store for a request. Its key must hold everything the request depends on. */
export function queryStore<TData>(key: string, fetcher: () => Promise<TData>): FetcherStore<TData> {
  const saved = stores.get(key);

  if (saved !== undefined) {
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the key decides the type.
    return saved as FetcherStore<TData>;
  }

  if (stores.size >= MAX_QUERY_STORES) {
    forgetOldest();
  }

  const store = createFetcherStore<TData>(key, { fetcher });
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the key decides the type.
  stores.set(key, store as FetcherStore<unknown>);

  return store;
}
