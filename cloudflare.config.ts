import { bindings, defineConfig, exports, triggers } from "cf/config";

import config from "./infra/environments.json" with { type: "json" };

function rateLimit(namespace: string, limit: number) {
  return bindings.rateLimit({ namespace, simple: { limit, period: 60 } });
}

export default defineConfig(({ mode }) => {
  const staging = mode === "staging";
  const deployed = staging || mode === "production";
  // The deploy workflow reads the database and template from OpenTofu.
  const databaseId = deployed ? process.env.D1_DATABASE_ID : config.localDatabaseId;
  const localMailtrapUrl = process.env.MAILTRAP_API_URL ?? "";
  const mailtrapApiUrl = deployed
    ? "https://send.api.mailtrap.io/api/send"
    : localMailtrapUrl === ""
      ? "https://send.api.mailtrap.io/api/send"
      : localMailtrapUrl;
  const mailtrapTemplate = deployed
    ? (process.env.MAILTRAP_TEMPLATE ?? "")
    : (process.env.MAILTRAP_TEMPLATE ?? (localMailtrapUrl === "" ? "" : "local"));
  const { worker, hostname, database } = config.environments[staging ? "staging" : "production"];

  return {
    worker: {
      name: worker,
      entrypoint: "./src/worker.ts",
      compatibilityDate: "2026-10-01",
      compatibilityFlags: ["new_module_registry"],
      domains: [hostname],
      workersDev: false,
      previewUrls: false,
      assets: { notFoundHandling: "404-page" },
      cache: { enabled: false },
      triggers: [
        triggers.scheduled({ schedule: "0 3 * * *" }),
        triggers.scheduled({ schedule: "*/5 * * * *" }),
      ],
      observability: {
        enabled: true,
        redactQueryString: true,
        issues: { enabled: true },
        logs: { enabled: true, headSamplingRate: 1 },
        traces: { enabled: true, headSamplingRate: staging ? 1 : 0.2, persist: true },
      },
      exports: { EventChannel: exports.durableObject({ storage: "sqlite" }) },
      env: {
        EVENT_CHANNEL: bindings.durableObject({ worker, exportName: "EventChannel" }),
        DB: bindings.d1({
          name: database,
          ...(databaseId === undefined ? {} : { id: databaseId }),
        }),
        MAILTRAP_TEMPLATE: bindings.text(mailtrapTemplate),
        PUBLIC_ORIGIN: bindings.text(`https://${hostname}`),
        TURNSTILE_SCRIPT_URL: bindings.text(
          "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit",
        ),
        TURNSTILE_SITEVERIFY_URL: bindings.text(
          "https://challenges.cloudflare.com/turnstile/v0/siteverify",
        ),
        MAILTRAP_API_URL: bindings.text(mailtrapApiUrl),
        MAILTRAP_FROM_DOMAIN: bindings.text("nguoivietsj.ca"),
        TURNSTILE_SECRET: bindings.secret(),
        MAILTRAP_API_TOKEN: bindings.secret(),
        AUTH_SECRET: bindings.secret(),
        EVENT_ENGINE_REGISTRATION_RATE_LIMITER: rateLimit(staging ? "1002" : "1001", 10),
        EVENT_ENGINE_STATUS_RATE_LIMITER: rateLimit(staging ? "1004" : "1003", 5),
        AUTH_SEND_OTP_RATE_LIMITER: rateLimit(staging ? "1007" : "1005", 3),
        AUTH_VERIFY_OTP_RATE_LIMITER: rateLimit(staging ? "1008" : "1006", 10),
        ADMIN_PAYMENT_RATE_LIMITER: rateLimit(staging ? "1010" : "1009", 5),
      },
    },
  };
});
