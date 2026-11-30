// @boundary client
/** Load Cloudflare Web Analytics from a hashed module so a strict CSP permits it. */

const BEACON_URL = "https://static.cloudflareinsights.com/beacon.min.js";

let loader: Promise<void> | null = null;

/** Inject the beacon script once. Called from a bundled module, so `strict-dynamic` trusts it. */
export function loadAnalytics(token: string): Promise<void> {
  if (token.length === 0) {
    return Promise.resolve();
  }

  // oxlint-disable-next-line promise/avoid-new -- a script `load` event is a callback, not a promise.
  loader ??= new Promise<void>((resolve) => {
    const script = document.createElement("script");
    script.defer = true;
    script.src = BEACON_URL;
    script.dataset.cfBeacon = JSON.stringify({ token });
    const loaded = () => {
      resolve();
    };
    script.addEventListener("load", loaded);
    script.addEventListener("error", loaded);
    // oxlint-disable-next-line unicorn/prefer-dom-node-append -- Workers types shadow the DOM append signature.
    document.head.appendChild(script);
  });

  return loader;
}
