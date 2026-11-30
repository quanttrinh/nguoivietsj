// @boundary shared
/** Small bounded cache shared by client formatters and server-side memos. */

export interface BoundedCache<TKey, TValue> {
  get: (key: TKey) => TValue | undefined;
  set: (key: TKey, value: TValue) => TValue;
  getOrSet: (key: TKey, create: () => TValue) => TValue;
}

/**
 * FIFO/LRU cache with a hard size cap.
 *
 * Values are assumed to be non-nullish. By default a hit refreshes recency so
 * the least recently used entry is evicted first; `refreshOnGet: false` keeps
 * insertion order instead (useful when every key should age out together).
 */
export function boundedCache<TKey, TValue>(
  max: number,
  options: { refreshOnGet?: boolean } = {},
): BoundedCache<TKey, TValue> {
  const entries = new Map<TKey, TValue>();
  const refreshOnGet = options.refreshOnGet ?? true;

  const get = (key: TKey): TValue | undefined => {
    const value = entries.get(key);

    if (value === undefined || !refreshOnGet) {
      return value;
    }

    entries.delete(key);
    entries.set(key, value);
    return value;
  };

  const set = (key: TKey, value: TValue): TValue => {
    entries.set(key, value);

    if (entries.size > max) {
      const oldest = entries.keys().next().value;

      if (oldest !== undefined) {
        entries.delete(oldest);
      }
    }

    return value;
  };

  return {
    get,
    set,
    getOrSet: (key, create) => get(key) ?? set(key, create()),
  };
}
