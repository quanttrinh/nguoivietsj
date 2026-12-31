import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { afterEach, describe, expect, test } from "vitest";

import { i18nConfig } from "../../../i18n.config.ts";
import {
  createI18nVitePlugin,
  extractTranslationKeys,
  generateI18n,
  i18nIntegration,
  scanSources,
  transformAstro,
  transformComponent,
  virtualModule,
  type I18nOptions,
} from "../../../plugins/i18n";

const translations = {
  en: {
    shared: { loading: "Loading…", emailLabel: "Email" },
    engineAdmin: { title: "Event administration", meta: { subtitle: "Subtitle" } },
    engineApiMessages: { event_not_found: "Event not found.", bad_request: "Bad request." },
    sharedApiMessages: { unauthorized: "Sign in is required.", forbidden: "Not allowed." },
  },
  fr: {
    shared: { loading: "Chargement…", emailLabel: "Courriel" },
    engineAdmin: { title: "Administration des événements", meta: { subtitle: "Sous-titre" } },
    engineApiMessages: {
      event_not_found: "Événement introuvable.",
      bad_request: "Requête invalide.",
    },
    sharedApiMessages: { unauthorized: "Connexion requise.", forbidden: "Non autorisé." },
  },
  vi: {
    shared: { loading: "Đang tải…", emailLabel: "Email" },
    engineAdmin: { title: "Quản lý sự kiện", meta: { subtitle: "Phụ đề" } },
    engineApiMessages: {
      event_not_found: "Không tìm thấy sự kiện.",
      bad_request: "Yêu cầu không hợp lệ.",
    },
    sharedApiMessages: { unauthorized: "Yêu cầu đăng nhập.", forbidden: "Không được phép." },
  },
} as const;

let tempRoot: string | undefined;

/** Self-contained fixture; nothing is read from the repo's src/ during unit tests. */
function setup(): I18nOptions {
  const root = mkdtempSync(path.join(tmpdir(), "i18n-generator-"));
  tempRoot = root;
  mkdirSync(path.join(root, "translations"), { recursive: true });
  mkdirSync(path.join(root, "src", "ui"), { recursive: true });
  mkdirSync(path.join(root, "src", "pages"), { recursive: true });

  for (const [locale, content] of Object.entries(translations)) {
    writeFileSync(
      path.join(root, "translations", `${locale}.json`),
      JSON.stringify(content, null, 2),
      "utf8",
    );
  }

  writeFileSync(
    path.join(root, "src", "ui", "FakeIsland.tsx"),
    [
      'import { useT } from "~/platform/i18n/preact";',
      "export default function FakeIsland() {",
      "  const t = useT();",
      '  return <div>{t("shared.loading")} {t("engineAdmin.title")}</div>;',
      "}",
      "",
    ].join("\n"),
    "utf8",
  );
  writeFileSync(
    path.join(root, "src", "pages", "index.astro"),
    [
      "---",
      'import FakeIsland from "~/ui/FakeIsland";',
      "---",
      "<FakeIsland client:load />",
      "",
    ].join("\n"),
    "utf8",
  );

  return {
    defaultLocale: "en",
    locales: { en: "English", fr: "Français", vi: "Tiếng Việt" },
    virtualModuleId: "virtual:i18n-picker",
    withI18nSpecifier: "~/platform/i18n/preact",
    apiSuffix: "ApiMessages",
    translationsDir: path.join(root, "translations"),
    sourceDir: path.join(root, "src"),
    generatedDir: path.join(root, "src", "generated", "i18n"),
  };
}

function write(sourceDir: string, relative: string, content: string): string {
  const file = path.join(sourceDir, relative);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, content, "utf8");
  return file;
}

afterEach(() => {
  if (tempRoot !== undefined) {
    rmSync(tempRoot, { recursive: true, force: true });
    tempRoot = undefined;
  }
});

describe("translation extraction", () => {
  test("collects literal t() keys and aliases from useT/createT", () => {
    const code = [
      'import { useT } from "~/platform/i18n/preact";',
      "export default function X() {",
      "  const t = useT();",
      "  const translate = createT({});",
      '  return <p>{t("shared.loading")}{translate("engineAdmin.meta.subtitle")}</p>;',
      "}",
    ].join("\n");

    expect([...extractTranslationKeys(code, "X.tsx")].toSorted()).toEqual([
      "engineAdmin.meta.subtitle",
      "shared.loading",
    ]);
  });

  test("fails with file and line on a dynamic template key", () => {
    const code = [
      "export default function X(key: string) {",
      "  const t = useT();",
      `  return <p>{t(\`shared.\${key}\`)}</p>;`,
      "}",
    ].join("\n");

    expect(() => extractTranslationKeys(code, "/src/ui/Dynamic.tsx")).toThrow(
      /dynamic translation key at \/src\/ui\/Dynamic\.tsx:3/u,
    );
  });

  test("collects keys from a direct useT() call", () => {
    const code = [
      "export default function X() {",
      '  return <p>{useT()("shared.loading")}</p>;',
      "}",
    ].join("\n");

    expect([...extractTranslationKeys(code, "X.tsx")]).toEqual(["shared.loading"]);
  });

  test("collects keys from a Translator-typed parameter", () => {
    const code = [
      "import type { Translator } from '~/platform/i18n/translate';",
      "function label(t: Translator) { return t('shared.loading'); }",
      "label(() => '');",
    ].join("\n");

    expect([...extractTranslationKeys(code, "X.ts")]).toEqual(["shared.loading"]);
  });

  test("a local helper named t is not treated as a translator", () => {
    const code = [
      "export default function X(value: string) {",
      "  const t = (input: string) => input;",
      "  return <p>{t(value)}</p>;",
      "}",
    ].join("\n");

    expect([...extractTranslationKeys(code, "X.tsx")]).toEqual([]);
  });

  test("a dynamic key in any transitive child fails the pre-scan", async () => {
    const options = setup();
    write(
      options.sourceDir,
      "ui/Bad.tsx",
      ["export function Bad(key: string) {", `  return t(\`shared.\${key}\`);`, "}"].join("\n"),
    );
    write(
      options.sourceDir,
      "pages/bad.astro",
      ['---\nimport { Bad } from "~/ui/Bad";\n---\n<Bad />\n'].join("\n"),
    );

    await expect(scanSources(options)).rejects.toThrow(/dynamic translation key at .*Bad\.tsx:2/u);
  });
});

describe("buildStart pre-scan", () => {
  test("collects transitive keys across a multi-file island before any transform", async () => {
    const options = setup();
    write(
      options.sourceDir,
      "ui/ChildA.tsx",
      ['export function ChildA() { return <p>{t("shared.emailLabel")}</p>; }'].join("\n"),
    );
    write(
      options.sourceDir,
      "ui/ChildB.tsx",
      ['export function ChildB() { return <p>{t("engineAdmin.meta.subtitle")}</p>; }'].join("\n"),
    );
    const island = write(
      options.sourceDir,
      "ui/AdminEventDetail.tsx",
      [
        'import { ChildA } from "./ChildA";',
        'import { ChildB } from "~/ui/ChildB";',
        "export default function AdminEventDetail() {",
        "  const t = useT();",
        '  return <div>{t("engineAdmin.title")}<ChildA /><ChildB /></div>;',
        "}",
      ].join("\n"),
    );
    write(
      options.sourceDir,
      "pages/admin.astro",
      [
        '---\nimport AdminEventDetail from "~/ui/AdminEventDetail";\n---\n<AdminEventDetail client:load />\n',
      ].join("\n"),
    );

    const { roots } = await scanSources(options);
    expect(roots.get(island)).toEqual([
      "engineAdmin.meta.subtitle",
      "engineAdmin.title",
      "shared.emailLabel",
    ]);
    // Children are not mounted by a page, so they are not roots themselves.
    // Only FakeIsland and AdminEventDetail are mounted by the two pages.
    expect(roots.size).toBe(2);
  });

  test("includes the text of lazy pages in the island that opens them", async () => {
    const options = setup();
    write(
      options.sourceDir,
      "ui/Later.tsx",
      'export default () => <p>{t("shared.loading")}</p>;\n',
    );
    const app = write(
      options.sourceDir,
      "ui/App.tsx",
      'const Later = lazy(() => import("./Later"));\nexport default () => <Later />;\n',
    );
    write(options.sourceDir, "pages/app.astro", '---\nimport App from "~/ui/App";\n---\n<App />\n');

    const { roots } = await scanSources(options);
    expect(roots.get(app)).toEqual(["shared.loading"]);
  });

  test("finds an island re-exported through a .ts barrel", async () => {
    const options = setup();
    const island = write(
      options.sourceDir,
      "ui/Barrel.tsx",
      'export default function Barrel() { return <p>{t("shared.loading")}</p>; }\n',
    );
    write(options.sourceDir, "ui/index.ts", 'export { default } from "./Barrel";\n');
    const page = write(
      options.sourceDir,
      "pages/barrel.astro",
      ["---", 'import Barrel from "~/ui";', "---", "<Barrel />", ""].join("\n"),
    );

    const { roots } = await scanSources(options);
    expect(roots.has(island)).toBe(true);
    const result = await transformAstro(readFileSync(page, "utf8"), page, {
      roots,
      sourceRoot: options.sourceDir,
      virtualModuleId: options.virtualModuleId,
    });
    expect(result?.code).toContain('__i18n={__pickI18n(Astro.currentLocale, ["shared.loading"])}');
  });

  test("transforms a .tsx root before its page without waiting for .astro transforms", async () => {
    const options = setup();
    const island = path.join(options.sourceDir, "ui", "FakeIsland.tsx");
    const page = path.join(options.sourceDir, "pages", "index.astro");
    const { roots } = await scanSources(options);

    const wrapped = transformComponent(
      readFileSync(island, "utf8"),
      island,
      options.withI18nSpecifier,
    );
    expect(wrapped?.code).toContain("export default withI18n(FakeIsland);");

    const transformed = await transformAstro(readFileSync(page, "utf8"), page, {
      roots,
      sourceRoot: options.sourceDir,
      virtualModuleId: options.virtualModuleId,
    });
    expect(transformed?.code).toContain(
      '__i18n={__pickI18n(Astro.currentLocale, ["engineAdmin.title","shared.loading"])}',
    );
    expect(transformed?.code).toContain("__locale={Astro.currentLocale}");
  });
});

describe("in-memory transforms", () => {
  test("injects __i18n for hydrated and SSR-only components, but not keyless ones", async () => {
    const options = setup();
    write(
      options.sourceDir,
      "ui/SsrOnly.tsx",
      ['export default function SsrOnly() { return <p>{t("shared.loading")}</p>; }'].join("\n"),
    );
    write(
      options.sourceDir,
      "ui/NoKeys.tsx",
      "export default function NoKeys() { return <p />; }\n",
    );
    const page = write(
      options.sourceDir,
      "pages/mixed.astro",
      [
        "---",
        'import FakeIsland from "~/ui/FakeIsland";',
        'import SsrOnly from "~/ui/SsrOnly";',
        'import NoKeys from "~/ui/NoKeys";',
        "---",
        "<FakeIsland client:load />",
        "<SsrOnly />",
        "<NoKeys />",
        "",
      ].join("\n"),
    );

    const { roots } = await scanSources(options);
    const result = await transformAstro(readFileSync(page, "utf8"), page, {
      roots,
      sourceRoot: options.sourceDir,
      virtualModuleId: options.virtualModuleId,
    });
    const code = result?.code ?? "";
    expect(code).toContain('import { __pickI18n } from "virtual:i18n-picker";');
    expect(code).toContain("__i18n={__pickI18n(Astro.currentLocale,");
    expect(code.match(/__i18n=/gu)).toHaveLength(2);
    expect(code.indexOf("<NoKeys />")).toBeGreaterThan(-1);
    expect(code.slice(code.indexOf("<NoKeys />"))).not.toContain("__i18n");
    expect(result?.map.mappings.length).toBeGreaterThan(0);
  });

  test("rejects malformed astro frontmatter", async () => {
    const options = setup();
    await expect(
      transformAstro("---\nconst = ;\n---\n<p />", "broken.astro", {
        roots: new Map(),
        sourceRoot: options.sourceDir,
        virtualModuleId: options.virtualModuleId,
      }),
    ).rejects.toThrow(/failed to parse/u);
  });

  test("does not inject twice when __i18n is already present", async () => {
    const options = setup();
    const page = write(
      options.sourceDir,
      "pages/explicit.astro",
      [
        "---",
        'import FakeIsland from "~/ui/FakeIsland";',
        'import { __pickI18n } from "virtual:i18n-picker";',
        "---",
        "<FakeIsland client:load __i18n={__pickI18n(Astro.currentLocale, [])} />",
        "",
      ].join("\n"),
    );
    const { roots } = await scanSources(options);

    expect(
      await transformAstro(readFileSync(page, "utf8"), page, {
        roots,
        sourceRoot: options.sourceDir,
        virtualModuleId: options.virtualModuleId,
      }),
    ).toBeNull();
  });

  test("wraps a default function export and returns a sourcemap", () => {
    const code = [
      "export default function FakeIsland() {",
      '  return <div>{t("shared.loading")}</div>;',
      "}",
    ].join("\n");
    const result = transformComponent(code, "FakeIsland.tsx", i18nConfig.withI18nSpecifier);

    expect(result?.code).toContain('import { withI18n } from "~/platform/i18n/preact";');
    expect(result?.code).toContain("function FakeIsland() {");
    expect(result?.code).not.toContain("export default function");
    expect(result?.code).toContain("export default withI18n(FakeIsland);");
    expect(result?.map.mappings.length).toBeGreaterThan(0);
  });

  test("wraps a named export with a separate default identifier", () => {
    const code = ["export function Card() { return <div />; }", "export default Card;"].join("\n");
    const result = transformComponent(code, "Card.tsx", i18nConfig.withI18nSpecifier);

    expect(result?.code).toContain("export function Card()");
    expect(result?.code).toContain("export default withI18n(Card);");
    expect(result?.code).toContain('import { withI18n } from "~/platform/i18n/preact";');
  });

  test("uses an aliased withI18n import instead of injecting a duplicate", () => {
    const code = [
      'import { withI18n as wrap } from "~/platform/i18n/preact";',
      "export default function Card() { return <div />; }",
    ].join("\n");
    const result = transformComponent(code, "Card.tsx", i18nConfig.withI18nSpecifier);

    expect(result?.code).toContain("export default wrap(Card);");
    expect(result?.code).not.toContain("import { withI18n }");
  });

  test("wraps an anonymous default export", () => {
    const result = transformComponent(
      "export default function () { return <div />; }",
      "Card.tsx",
      i18nConfig.withI18nSpecifier,
    );

    expect(result?.code).toContain("const I18nDefaultExport = function ()");
    expect(result?.code).toContain("export default withI18n(I18nDefaultExport);");
  });

  test("does not inject a second __pickI18n import when one already exists", async () => {
    const options = setup();
    const page = write(
      options.sourceDir,
      "pages/picker.astro",
      [
        "---",
        'import FakeIsland from "~/ui/FakeIsland";',
        'import { __pickI18n } from "virtual:i18n-picker";',
        "---",
        "<FakeIsland />",
        "",
      ].join("\n"),
    );
    const { roots } = await scanSources(options);
    const result = await transformAstro(readFileSync(page, "utf8"), page, {
      roots,
      sourceRoot: options.sourceDir,
      virtualModuleId: options.virtualModuleId,
    });

    expect(result?.code.match(/import \{ __pickI18n \}/gu)).toHaveLength(1);
  });
});

describe("generateI18n", () => {
  test("emits deterministic keys and one flat API catalog", async () => {
    const options = setup();
    await generateI18n(options);

    const keys = readFileSync(path.join(options.generatedDir, "keys.ts"), "utf8");
    expect(keys).toContain("export type TranslationKey =");
    expect(keys).toContain('  | "shared.loading"');
    expect(keys).toContain('  | "engineAdmin.meta.subtitle"');
    expect(keys).not.toContain('  | "engineApiMessages.event_not_found"');
    // The ambient virtual-module declaration is handwritten in src/types/, not
    // emitted by the generator, so keys.ts stays a pure key-type module.
    expect(keys).not.toContain('declare module "virtual:i18n-picker"');
    expect(keys).not.toContain("export function __pickI18n");
    expect(keys).not.toContain("export function useT");
    expect(keys).not.toContain("export const locales");

    const declarations = readFileSync(
      path.resolve(import.meta.dirname, "../../../src/types/virtual-i18n.d.ts"),
      "utf8",
    );
    expect(declarations).toContain('declare module "virtual:i18n-picker"');
    expect(declarations).toContain("export function __pickI18n(");
    expect(declarations).toContain("keys: readonly TranslationKey[]");
    expect(declarations).toContain("export function useT(locale: string | undefined):");

    const api = readFileSync(path.join(options.generatedDir, "apiMessages.ts"), "utf8");
    expect(api).toContain("export type ApiCode =");
    expect(api).toContain('  | "unauthorized"');
    expect(api).toContain('  | "event_not_found"');
    expect(api).not.toContain("sharedApiMessages.unauthorized");
    expect(api).toContain("export type ApiDictionary = Record<ApiCode, string>");
    expect(api).toContain('import type { Locale } from "./locales";');
    expect(api).toContain("export const dictionaries: Record<Locale, ApiDictionary> = {");
    for (const value of [
      "Sign in is required.",
      "Connexion requise.",
      "Yêu cầu đăng nhập.",
      "Event not found.",
      "Événement introuvable.",
      "Không tìm thấy sự kiện.",
    ]) {
      expect(api).toContain(value);
    }
    expect(api.indexOf('  | "bad_request"')).toBeLessThan(api.indexOf('  | "unauthorized"'));
  });

  test("ordering does not depend on translation JSON key order", async () => {
    const options = setup();
    await generateI18n(options);
    const keysFile = path.join(options.generatedDir, "keys.ts");
    const apiFile = path.join(options.generatedDir, "apiMessages.ts");
    const expectedKeys = readFileSync(keysFile, "utf8");
    const expectedApi = readFileSync(apiFile, "utf8");

    for (const locale of Object.keys(options.locales)) {
      const file = path.join(options.translationsDir, `${locale}.json`);
      const parsed: unknown = JSON.parse(readFileSync(file, "utf8"));
      if (typeof parsed !== "object" || parsed === null) {
        throw new Error(`invalid ${file}`);
      }
      const reversed = Object.fromEntries(Object.entries(parsed).toReversed());
      writeFileSync(file, JSON.stringify(reversed, null, 2), "utf8");
    }
    await generateI18n(options);

    expect(readFileSync(keysFile, "utf8")).toBe(expectedKeys);
    expect(readFileSync(apiFile, "utf8")).toBe(expectedApi);
  });

  test("matches the committed generated files", async () => {
    const repo = path.resolve(import.meta.dirname, "../../..");
    const options = setup();
    options.translationsDir = path.join(repo, "translations");
    await generateI18n(options);

    const generatedKeys = path.join(options.generatedDir, "keys.ts");
    const generatedApi = path.join(options.generatedDir, "apiMessages.ts");
    const committedKeys = path.join(repo, "src", "generated", "i18n", "keys.ts");
    const committedApi = path.join(repo, "src", "generated", "i18n", "apiMessages.ts");
    expect(readFileSync(generatedKeys, "utf8")).toBe(readFileSync(committedKeys, "utf8"));
    expect(readFileSync(generatedApi, "utf8")).toBe(readFileSync(committedApi, "utf8"));
    expect(readFileSync(path.join(options.generatedDir, "locales.ts"), "utf8")).toBe(
      readFileSync(path.join(repo, "src", "generated", "i18n", "locales.ts"), "utf8"),
    );
  });

  test("removes stale files from the generated directory", async () => {
    const options = setup();
    const staleFiles = ["StaleIsland.ts", "engineApiMessages.ts", "sharedApiMessages.ts"].map(
      (name) => path.join(options.generatedDir, name),
    );
    for (const file of staleFiles) {
      mkdirSync(path.dirname(file), { recursive: true });
      writeFileSync(
        file,
        "// Generated by plugins/i18n.ts — do not edit by hand.\nexport {};\n",
        "utf8",
      );
    }

    await generateI18n(options);

    for (const file of staleFiles) {
      expect(existsSync(file)).toBe(false);
    }
    expect(readdirSync(options.generatedDir).toSorted()).toEqual([
      "apiMessages.ts",
      "keys.ts",
      "locales.ts",
    ]);
  });

  test("rejects locale files whose structure differs from the default locale", async () => {
    const options = setup();
    const fr = { ...translations.fr, engineAdmin: { title: translations.fr.engineAdmin.title } };
    writeFileSync(
      path.join(options.translationsDir, "fr.json"),
      JSON.stringify(fr, null, 2),
      "utf8",
    );

    await expect(generateI18n(options)).rejects.toThrow(/missing key/u);
  });

  test("rejects duplicate API codes across namespaces", async () => {
    const options = setup();
    for (const locale of Object.keys(options.locales)) {
      writeFileSync(
        path.join(options.translationsDir, `${locale}.json`),
        JSON.stringify({
          engineApiMessages: { duplicate: "one" },
          sharedApiMessages: { duplicate: "two" },
        }),
        "utf8",
      );
    }

    await expect(generateI18n(options)).rejects.toThrow(/duplicate API code/u);
  });
});

describe("virtual module and integration", () => {
  test("builds a locale-aware dictionary from translations", () => {
    const options = setup();
    const messages = new Map(
      Object.entries({
        en: { shared: { loading: "Loading…" } },
        fr: { shared: { loading: "Chargement…" } },
        vi: { shared: { loading: "Đang tải…" } },
      }),
    );
    const source = virtualModule(options, messages, messages.get("en") ?? {});

    expect(source).toContain("export function __pickI18n(locale, keys)");
    expect(source).toContain("export function useT(locale)");
    expect(source).toContain('"shared.loading":"Loading…"');
    expect(source).toContain('const fallback = "en"');
  });

  test("exposes the Astro integration with a pre-enforced Vite plugin", async () => {
    const options = setup();
    const integration = i18nIntegration(options);
    expect(integration.name).toBe("i18n");

    const vitePlugins: unknown[] = [{ name: "existing" }];
    const hook = integration.hooks["astro:config:setup"];
    expect(typeof hook).toBe("function");
    if (typeof hook === "function") {
      await Reflect.apply(hook, undefined, [
        {
          config: { vite: { plugins: vitePlugins } },
          updateConfig: (update: { vite?: { plugins?: unknown[] } }) => {
            vitePlugins.length = 0;
            vitePlugins.push(...(update.vite?.plugins ?? []));
          },
        },
      ]);
    }
    expect(vitePlugins[0]).toMatchObject({ name: "i18n-vite", enforce: "pre" });
  });

  test("guards the virtual module against client imports", async () => {
    const options = setup();
    const plugin = createI18nVitePlugin(options);

    const resolve = plugin.resolveId as (id: string, importer?: string) => unknown;
    expect(() => resolve.call({}, i18nConfig.virtualModuleId, "/src/ui/FakeIsland.tsx")).toThrow(
      /server-only/u,
    );
    expect(resolve.call({}, i18nConfig.virtualModuleId, "/src/pages/index.astro")).toBe(
      "\0virtual:i18n-picker",
    );

    const hook = plugin.transform as {
      order: string;
      handler: (code: string, id: string, options?: { ssr?: boolean }) => unknown;
    };
    expect(hook.order).toBe("pre");
    const transform = hook.handler;
    await expect(transform.call({}, "", "\0virtual:i18n-picker", { ssr: false })).rejects.toThrow(
      /client code/u,
    );
    await expect(
      transform.call({}, "", "\0virtual:i18n-picker", { ssr: true }),
    ).resolves.toBeNull();

    const clientEnvironment = { environment: { config: { consumer: "client" } } };
    await expect(
      transform.call(clientEnvironment, "", "\0virtual:i18n-picker", {}),
    ).rejects.toThrow(/client code/u);
    const load = plugin.load as (id: string) => unknown;
    await expect(load.call(clientEnvironment, "\0virtual:i18n-picker")).rejects.toThrow(
      /client code/u,
    );
  });
});
