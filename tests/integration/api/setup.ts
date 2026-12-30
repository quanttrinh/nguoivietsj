/*
 * Hono's cache middleware decides at route-module load time whether caching is
 * available. Setup files run before every test module, so a shared miss-only
 * CacheStorage keeps public reads hitting D1 without leaking state across files.
 */
Reflect.set(globalThis, "caches", {
  open: () =>
    Promise.resolve({
      match: () => Promise.resolve(undefined),
      put: () => Promise.resolve(undefined),
    }),
});

// oxlint-disable-next-line unicorn/require-module-specifiers -- side-effect-only setup module.
export {};
