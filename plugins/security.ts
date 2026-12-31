import { appendFile } from "node:fs/promises";

import type { AstroIntegration } from "astro";

/** Rules for every page, in both Astro's meta tag and the headers. */
const POLICY = [
  "base-uri 'none'",
  "form-action 'self'",
  "object-src 'none'",
  "img-src 'self' data:",
  "font-src 'self'",
  "connect-src 'self' https://challenges.cloudflare.com https://cloudflareinsights.com",
  "frame-src 'self' https://challenges.cloudflare.com https://www.google.com https://maps.google.com",
  "worker-src 'self'",
  "manifest-src 'self'",
  "media-src 'none'",
] as const;

// Without the page's hashes, script and style rules here would block its own scripts and styles.
const HEADER_POLICY = [
  ...POLICY,
  "frame-ancestors 'none'",
  "script-src-attr 'none'",
  "style-src-attr 'none'",
].join("; ");

const HEADERS = `
/*
  Content-Security-Policy: ${HEADER_POLICY}
  X-Content-Type-Options: nosniff
  X-Frame-Options: DENY
  Referrer-Policy: no-referrer
  Permissions-Policy: camera=(self), microphone=(), geolocation=()
`;

/** Astro puts each page's script and style hashes in a meta tag. The rest are headers. */
export function security(): AstroIntegration {
  return {
    name: "security",
    hooks: {
      "astro:config:setup": ({ updateConfig }) => {
        updateConfig({
          security: {
            csp: {
              algorithm: "SHA-256",
              scriptDirective: {
                resources: [
                  "'self'",
                  "https://challenges.cloudflare.com",
                  "https://static.cloudflareinsights.com",
                ],
                strictDynamic: true,
              },
              styleDirective: { resources: ["'self'"] },
              directives: ["default-src 'self'", ...POLICY],
            },
          },
        });
      },
      "astro:build:done": async ({ dir }) => {
        await appendFile(new URL("_headers", dir), HEADERS);
      },
    },
  };
}
