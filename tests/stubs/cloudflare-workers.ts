/** Node stand-in for the Workers-only `cloudflare:workers` module. */
export function waitUntil(promise: Promise<unknown>): void {
  void (async () => {
    try {
      await promise;
    } catch {
      // Background task failures are logged by Better Auth in production.
    }
  })();
}
