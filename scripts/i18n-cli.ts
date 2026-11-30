#!/usr/bin/env node
/** Regenerate i18n artifacts: `node scripts/i18n-cli.ts i18n.config.ts`. */
import path from "node:path";
import { pathToFileURL } from "node:url";

import { generateI18n, type I18nOptions } from "../plugins/i18n.ts";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNonEmpty(value: unknown): value is string {
  return typeof value === "string" && value.length > 0;
}

function isI18nOptions(value: unknown): value is I18nOptions {
  return (
    isRecord(value) &&
    isNonEmpty(value.defaultLocale) &&
    isRecord(value.locales) &&
    Object.keys(value.locales).length > 0 &&
    Object.values(value.locales).every((name) => typeof name === "string" && name.length > 0) &&
    Object.keys(value.locales).includes(value.defaultLocale) &&
    isNonEmpty(value.virtualModuleId) &&
    isNonEmpty(value.withI18nSpecifier) &&
    isNonEmpty(value.apiSuffix) &&
    isNonEmpty(value.translationsDir) &&
    isNonEmpty(value.sourceDir) &&
    isNonEmpty(value.generatedDir)
  );
}

const [configPath = "i18n.config.ts"] = process.argv.slice(2);
const imported: unknown = await import(pathToFileURL(path.resolve(configPath)).href);
if (!isRecord(imported) || !("i18nConfig" in imported)) {
  throw new Error(`i18n: ${configPath} must export i18nConfig`);
}

const config: unknown = imported.i18nConfig;
if (!isI18nOptions(config)) {
  throw new Error(`i18n: invalid i18nConfig in ${configPath}`);
}

await generateI18n(config);
