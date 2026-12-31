import { mkdir, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";

import { parse as parseAstro } from "@astrojs/compiler-rs";
import type { AstroIntegration } from "astro";
import { MagicString } from "magic-string";
import { parseSync } from "oxc-parser";
import type { Plugin } from "vite";

export interface I18nOptions {
  defaultLocale: string;
  /** Locale code -> display name; the single source for the supported locales. */
  locales: Record<string, string>;
  /** Id of the server-only virtual dictionary module. */
  virtualModuleId: string;
  /** Specifier of the `withI18n` provider module. */
  withI18nSpecifier: string;
  /** Namespace suffix marking API message catalogs. */
  apiSuffix: string;
  /** Directory holding `{locale}.json` files. */
  translationsDir: string;
  /** Source root used for key extraction and local import resolution. */
  sourceDir: string;
  /** Output directory for `keys.ts`, `apiMessages.ts` and `locales.ts`. */
  generatedDir: string;
}

type Leaf = string | string[];
type Values = Record<string, unknown>;
interface AstNode {
  type: string;
  start?: number;
  end?: number;
  [key: string]: unknown;
}
type SourceMap = ReturnType<MagicString["generateMap"]>;
interface Transform {
  code: string;
  map: SourceMap;
}

// ---------------------------------------------------------------------------
// Type guards
// ---------------------------------------------------------------------------

function isObject(value: unknown): value is Values {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isArray(value: unknown): value is unknown[] {
  return Array.isArray(value);
}

function isNode(value: unknown): value is AstNode {
  return isObject(value) && typeof value.type === "string";
}

function isLeaf(value: unknown): value is Leaf {
  return (
    typeof value === "string" || (isArray(value) && value.every((item) => typeof item === "string"))
  );
}

async function exists(file: string): Promise<boolean> {
  try {
    await stat(file);
    return true;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// Translations
// ---------------------------------------------------------------------------

function kind(value: unknown): "string" | "array" | "object" | "invalid" {
  if (typeof value === "string") {
    return "string";
  }
  if (isArray(value)) {
    return value.every((item) => typeof item === "string") ? "array" : "invalid";
  }
  return isObject(value) ? "object" : "invalid";
}

function assertShape(reference: unknown, value: unknown, where: string): void {
  const expected = kind(reference);
  const actual = kind(value);
  if (expected === "invalid" || actual === "invalid" || expected !== actual) {
    throw new Error(`i18n: value shape mismatch at "${where}"`);
  }
  if (expected !== "object" || !isObject(reference) || !isObject(value)) {
    return;
  }
  for (const key of Object.keys(reference)) {
    if (!Object.hasOwn(value, key)) {
      throw new Error(`i18n: missing key "${where}.${key}"`);
    }
    assertShape(reference[key], value[key], `${where}.${key}`);
  }
  for (const key of Object.keys(value)) {
    if (!Object.hasOwn(reference, key)) {
      throw new Error(`i18n: unexpected key "${where}.${key}" (absent from default locale)`);
    }
  }
}

function assertCatalog(value: unknown, where: string): void {
  if (kind(value) !== "object" || !isObject(value)) {
    throw new Error(`i18n: value at "${where}" must be an object`);
  }
  for (const [key, child] of Object.entries(value)) {
    const childKind = kind(child);
    if (childKind === "invalid") {
      throw new Error(`i18n: invalid value at "${where}.${key}"`);
    }
    if (childKind === "object") {
      assertCatalog(child, `${where}.${key}`);
    }
  }
}

interface LoadedMessages {
  messages: Map<string, Values>;
  reference: Values;
}

function localesOf(options: I18nOptions): string[] {
  return Object.keys(options.locales);
}

async function loadMessages(options: I18nOptions): Promise<LoadedMessages> {
  const locales = localesOf(options);
  if (!locales.includes(options.defaultLocale)) {
    throw new Error(`i18n: defaultLocale "${options.defaultLocale}" is not in locales`);
  }
  const catalogs = await Promise.all(
    locales.map(async (locale): Promise<[string, Values]> => {
      const file = path.join(path.resolve(options.translationsDir), `${locale}.json`);
      if (!(await exists(file))) {
        throw new Error(`i18n: missing translation file ${file}`);
      }
      let parsed: unknown;
      try {
        parsed = JSON.parse(await readFile(file, "utf8"));
      } catch (error) {
        throw new Error(`i18n: invalid JSON in ${file}`, { cause: error });
      }
      if (!isObject(parsed)) {
        throw new Error(`i18n: ${file} must contain a JSON object`);
      }
      for (const [namespace, content] of Object.entries(parsed)) {
        if (kind(content) !== "object") {
          throw new Error(`i18n: namespace "${namespace}" must be an object`);
        }
        assertCatalog(content, namespace);
      }
      return [locale, parsed];
    }),
  );
  const messages = new Map(catalogs);
  const reference = messages.get(options.defaultLocale);
  if (reference === undefined) {
    throw new Error(`i18n: missing default locale messages for "${options.defaultLocale}"`);
  }
  for (const locale of locales) {
    if (locale !== options.defaultLocale) {
      const catalog = messages.get(locale);
      if (catalog === undefined) {
        throw new Error(`i18n: missing messages for locale "${locale}"`);
      }
      assertShape(reference, catalog, "translations");
    }
  }
  return { messages, reference };
}

function catalogOf(messages: ReadonlyMap<string, Values>, locale: string): Values {
  const catalog = messages.get(locale);
  if (catalog === undefined) {
    throw new Error(`i18n: missing messages for locale "${locale}"`);
  }
  return catalog;
}

function leaves(object: Values, prefix = ""): string[] {
  const result: string[] = [];
  for (const [key, value] of Object.entries(object)) {
    const current = prefix.length === 0 ? key : `${prefix}.${key}`;
    if (isObject(value)) {
      result.push(...leaves(value, current));
    } else {
      result.push(current);
    }
  }
  return result;
}

function at(messages: Values, dotted: string): Leaf {
  let current: unknown = messages;
  for (const segment of dotted.split(".")) {
    if (!isObject(current) || !Object.hasOwn(current, segment)) {
      throw new Error(`i18n: unknown key "${dotted}"`);
    }
    current = current[segment];
  }
  if (!isLeaf(current)) {
    throw new Error(`i18n: key "${dotted}" is not a leaf`);
  }
  return current;
}

// ---------------------------------------------------------------------------
// Source analysis
// ---------------------------------------------------------------------------

function walk(
  value: unknown,
  visit: (node: AstNode, parent: AstNode | null) => void,
  parent: AstNode | null = null,
): void {
  if (isArray(value)) {
    for (const item of value) {
      walk(item, visit, parent);
    }
    return;
  }
  if (!isObject(value)) {
    return;
  }
  const node = isNode(value) ? value : null;
  if (node !== null) {
    visit(node, parent);
  }
  for (const [key, child] of Object.entries(value)) {
    if (key !== "type" && key !== "start" && key !== "end") {
      walk(child, visit, node ?? parent);
    }
  }
}

function nameOf(value: unknown): string | null {
  return isObject(value) && typeof value.name === "string" ? value.name : null;
}

function programOf(code: string, filename: string): AstNode | null {
  if (filename.endsWith(".astro")) {
    const parsed = parseAstro(code);
    const error = parsed.diagnostics.find((item) => item.severity === "error");
    if (error !== undefined) {
      throw new Error(`i18n: failed to parse ${filename}: ${error.text}`);
    }
    const ast: unknown = parsed.ast;
    if (!isObject(ast)) {
      throw new Error(`i18n: failed to parse ${filename}: invalid AST`);
    }
    const frontmatter = ast.frontmatter;
    if (!isObject(frontmatter)) {
      return null;
    }
    const program = frontmatter.program;
    return isNode(program) ? program : null;
  }
  const parsed = parseSync(filename, code, {
    lang: filename.endsWith(".tsx") ? "tsx" : "ts",
    sourceType: "module",
  });
  const firstError = parsed.errors.at(0);
  if (firstError !== undefined) {
    throw new Error(`i18n: failed to parse ${filename}: ${firstError.message}`);
  }
  return isNode(parsed.program) ? parsed.program : null;
}

const TRANSLATOR_FACTORIES = ["useT", "createT"] as const;

function isBarrel(program: AstNode | null): boolean {
  if (program === null) {
    return false;
  }
  let found = false;
  walk(program, (node) => {
    if (
      (node.type === "ExportNamedDeclaration" || node.type === "ExportAllDeclaration") &&
      isNode(node.source)
    ) {
      found = true;
    }
  });
  return found;
}

function hasPickerImport(ast: unknown, virtualModuleId: string): boolean {
  let found = false;
  walk(ast, (node) => {
    if (
      node.type !== "ImportDeclaration" ||
      !isNode(node.source) ||
      node.source.value !== virtualModuleId ||
      !isArray(node.specifiers)
    ) {
      return;
    }
    for (const specifier of node.specifiers) {
      if (isNode(specifier) && nameOf(specifier.imported) === "__pickI18n") {
        found = true;
      }
    }
  });
  return found;
}

function mentionsType(annotation: unknown, name: string): boolean {
  let found = false;
  walk(annotation, (node) => {
    if (node.type === "Identifier" && nameOf(node) === name) {
      found = true;
    }
  });
  return found;
}

function isFactoryCall(value: unknown): boolean {
  if (!isNode(value) || value.type !== "CallExpression") {
    return false;
  }
  const factory = nameOf(value.callee);
  if (factory !== null && TRANSLATOR_FACTORIES.some((name) => name === factory)) {
    return true;
  }
  if (factory !== "useMemo" || !isArray(value.arguments)) {
    return false;
  }
  const initializer = value.arguments.at(0);
  if (!isNode(initializer) || initializer.type !== "ArrowFunctionExpression") {
    return false;
  }
  const body = initializer.body;
  return isNode(body) && body.type === "CallExpression" && isFactoryCall(body);
}

function isTranslatorCall(callee: unknown, translators: ReadonlySet<string>): boolean {
  const direct = nameOf(callee);
  if (direct !== null) {
    return translators.has(direct);
  }
  if (!isNode(callee)) {
    return false;
  }
  if (callee.type === "CallExpression") {
    const factory = nameOf(callee.callee);
    return factory !== null && TRANSLATOR_FACTORIES.some((name) => name === factory);
  }
  if (callee.type !== "MemberExpression") {
    return false;
  }
  const object = nameOf(callee.object);
  return object !== null && translators.has(object) && nameOf(callee.property) === "list";
}

/** Literal `t("key")` calls. Dynamic keys fail with a file/line diagnostic. */
function extractKeysFromProgram(
  program: AstNode | null,
  code: string,
  filename: string,
): Set<string> {
  if (program === null) {
    return new Set();
  }
  const translators = new Set<string>();
  const boundNames = new Set<string>();
  const bind = (local: string | null, translator: boolean): void => {
    if (local === null) {
      return;
    }
    boundNames.add(local);
    if (translator) {
      translators.add(local);
    }
  };
  walk(program, (node) => {
    if (node.type === "VariableDeclarator") {
      const factoryCall = isFactoryCall(node.init);
      const id = node.id;
      if (isNode(id) && id.type === "ObjectPattern" && isArray(id.properties)) {
        for (const property of id.properties) {
          if (!isNode(property)) {
            continue;
          }
          bind(
            nameOf(property.value ?? property.argument),
            factoryCall && nameOf(property.key) === "t",
          );
        }
      } else {
        bind(nameOf(id), factoryCall);
      }
      return;
    }
    if (node.type === "ImportDeclaration" && isArray(node.specifiers)) {
      for (const specifier of node.specifiers) {
        if (!isNode(specifier)) {
          continue;
        }
        const local = nameOf(specifier.local);
        if (local !== null) {
          bind(local, local === "t" || nameOf(specifier.imported) === "t");
        }
      }
      return;
    }
    if (isArray(node.params)) {
      for (const param of node.params) {
        const local = nameOf(param);
        if (local !== null) {
          bind(local, mentionsType(isNode(param) ? param.typeAnnotation : undefined, "Translator"));
        }
      }
    }
    if (
      (node.type === "FunctionDeclaration" || node.type === "ClassDeclaration") &&
      isObject(node.id)
    ) {
      const local = nameOf(node.id);
      if (local !== null) {
        boundNames.add(local);
      }
    }
  });
  if (!boundNames.has("t")) {
    translators.add("t");
  }
  const keys = new Set<string>();
  walk(program, (node) => {
    if (node.type !== "CallExpression" || !isTranslatorCall(node.callee, translators)) {
      return;
    }
    const arg = isArray(node.arguments) ? node.arguments.at(0) : undefined;
    if (isNode(arg) && arg.type === "Literal" && typeof arg.value === "string") {
      keys.add(arg.value);
      return;
    }
    const offset = isNode(arg) && typeof arg.start === "number" ? arg.start : (node.start ?? 0);
    const line = code.slice(0, offset).split("\n").length;
    throw new Error(`i18n: dynamic translation key at ${filename}:${line} (use a string literal)`);
  });
  return keys;
}

/** Literal `t("key")` calls. Dynamic keys fail with a file/line diagnostic. */
export function extractTranslationKeys(code: string, filename: string): Set<string> {
  return extractKeysFromProgram(programOf(code, filename), code, filename);
}

async function sourceFiles(
  dir: string,
  extension: string,
  skip: ReadonlySet<string>,
): Promise<string[]> {
  if (!(await exists(dir))) {
    return [];
  }
  const ignored = new Set(["node_modules", ".astro", "dist", "generated"]);
  const entries = await readdir(dir, { recursive: true, withFileTypes: true });
  return entries
    .filter(
      (entry) => entry.isFile() && entry.name.endsWith(extension) && !entry.name.endsWith(".d.ts"),
    )
    .map((entry) => path.join(entry.parentPath, entry.name))
    .filter((file) => {
      const segments = path.relative(dir, file).split(path.sep);
      if (segments.some((part) => ignored.has(part))) {
        return false;
      }
      return ![...skip].some((skipped) => file.startsWith(`${skipped}${path.sep}`));
    })
    .toSorted();
}

async function resolveLocal(
  root: string,
  importer: string,
  specifier: string,
): Promise<string | null> {
  if (!specifier.startsWith(".") && !specifier.startsWith("~/")) {
    return null;
  }
  const base = specifier.startsWith("~/")
    ? path.join(root, specifier.slice(2))
    : path.resolve(path.dirname(importer), specifier);
  if (!base.startsWith(`${root}${path.sep}`)) {
    return null;
  }
  if (/\.[jt]sx?$/u.test(base) && (await exists(base))) {
    return base;
  }
  const candidates = [
    `${base}.tsx`,
    `${base}.ts`,
    path.join(base, "index.tsx"),
    path.join(base, "index.ts"),
  ];
  const existing = await Promise.all(
    candidates.map(async (candidate) => ((await exists(candidate)) ? candidate : null)),
  );
  return existing.find((candidate) => candidate !== null) ?? null;
}

function importsOf(program: AstNode | null): [string, string][] {
  const result: [string, string][] = [];
  walk(program, (node) => {
    // Lazy pages, loaded with `import("./page")`.
    if (node.type === "ImportExpression") {
      if (isNode(node.source) && typeof node.source.value === "string") {
        result.push(["", node.source.value]);
      }
      return;
    }
    if (
      node.type !== "ImportDeclaration" &&
      node.type !== "ExportNamedDeclaration" &&
      node.type !== "ExportAllDeclaration"
    ) {
      return;
    }
    const source = node.source;
    if (!isNode(source) || typeof source.value !== "string") {
      return;
    }
    if (node.type === "ExportAllDeclaration") {
      result.push(["default", source.value]);
      return;
    }
    for (const item of isArray(node.specifiers) ? node.specifiers : []) {
      const local = nameOf(isNode(item) ? item.local : undefined);
      if (local !== null) {
        result.push([local, source.value]);
      }
    }
  });
  return result;
}

interface Scan {
  /** Component file -> transitive literal keys; populated before any transform. */
  roots: Map<string, string[]>;
}

/** Pre-scan every page and its local component tree; no transform ordering race. */
export async function scanSources(options: I18nOptions): Promise<Scan> {
  const root = path.resolve(options.sourceDir);
  const skip = new Set([path.resolve(options.generatedDir)]);
  const cache = new Map<
    string,
    { imports: string[]; keys: Set<string>; program: AstNode | null }
  >();
  const info = async (file: string) => {
    let found = cache.get(file);
    if (found === undefined) {
      const code = await readFile(file, "utf8");
      const program = programOf(code, file);
      found = {
        imports: importsOf(program).map(([, specifier]) => specifier),
        keys: extractKeysFromProgram(program, code, file),
        program,
      };
      cache.set(file, found);
    }
    return found;
  };
  const keysFor = async (file: string, seen: Set<string>): Promise<Set<string>> => {
    if (seen.has(file)) {
      return new Set();
    }
    seen.add(file);
    const found = await info(file);
    const result = new Set(found.keys);
    const targets = await Promise.all(
      found.imports.map(async (specifier) => resolveLocal(root, file, specifier)),
    );
    const transitive = await Promise.all(
      targets.map(async (target) => {
        if (target !== null && /\.[jt]sx?$/u.test(target)) {
          return keysFor(target, seen);
        }
        return new Set<string>();
      }),
    );
    for (const keys of transitive) {
      for (const key of keys) {
        result.add(key);
      }
    }
    return result;
  };

  const roots = new Map<string, string[]>();
  const register = async (target: string, seen: Set<string>): Promise<void> => {
    if (seen.has(target)) {
      return;
    }
    seen.add(target);
    const keys = [...(await keysFor(target, new Set()))].toSorted();
    if (keys.length > 0) {
      roots.set(target, keys);
    }
    const barrel = await info(target);
    if (isBarrel(barrel.program)) {
      const nested = await Promise.all(
        barrel.imports.map(async (specifier) => resolveLocal(root, target, specifier)),
      );
      await Promise.all(
        nested.map(async (next) => {
          if (next !== null) {
            await register(next, seen);
          }
        }),
      );
    }
  };
  const processPage = async (page: string): Promise<void> => {
    const code = await readFile(page, "utf8");
    const program = programOf(code, page);
    extractKeysFromProgram(program, code, page);
    const targets = await Promise.all(
      importsOf(program).map(async ([, specifier]) => resolveLocal(root, page, specifier)),
    );
    await Promise.all(
      targets.map(async (target) => {
        if (target !== null) {
          await register(target, new Set());
        }
      }),
    );
  };
  const pages = await sourceFiles(root, ".astro", skip);
  await Promise.all(pages.map(async (page) => processPage(page)));
  return { roots };
}

// ---------------------------------------------------------------------------
// In-memory transforms
// ---------------------------------------------------------------------------

interface AstroTransformContext {
  roots: ReadonlyMap<string, string[]>;
  sourceRoot: string;
  virtualModuleId: string;
}

export async function transformAstro(
  code: string,
  id: string,
  context: AstroTransformContext,
): Promise<Transform | null> {
  const { roots, sourceRoot, virtualModuleId } = context;
  const parsed = parseAstro(code);
  const diagnostic = parsed.diagnostics.find((item) => item.severity === "error");
  if (diagnostic !== undefined) {
    throw new Error(`i18n: failed to parse ${id}: ${diagnostic.text}`);
  }
  const ast: unknown = parsed.ast;
  const frontmatter = isObject(ast) ? ast.frontmatter : undefined;
  const frontmatterProgram =
    isObject(frontmatter) && isNode(frontmatter.program) ? frontmatter.program : null;
  const imports = importsOf(frontmatterProgram);
  const resolved = await Promise.all(
    imports.map(async ([local, specifier]) => ({
      local,
      target: await resolveLocal(sourceRoot, id, specifier),
    })),
  );
  const components = new Map<string, string[]>();
  for (const { local, target } of resolved) {
    if (target !== null) {
      const keys = roots.get(target);
      if (keys !== undefined) {
        components.set(local, keys);
      }
    }
  }
  const magic = new MagicString(code);
  const state = { injected: false };
  walk(ast, (node) => {
    if (node.type !== "JSXOpeningElement" || !isNode(node.name)) {
      return;
    }
    const keys = components.get(nameOf(node.name) ?? "");
    if (keys === undefined || keys.length === 0) {
      return;
    }
    const attributes = isArray(node.attributes) ? node.attributes : [];
    if (
      attributes.some((attribute) => {
        const name = nameOf(isNode(attribute) ? attribute.name : undefined);
        return name === "__i18n" || name === "__locale";
      })
    ) {
      return;
    }
    const end = typeof node.end === "number" ? node.end : code.length;
    const insertion = end - (node.selfClosing === true ? 2 : 1);
    magic.appendLeft(
      insertion,
      ` __i18n={__pickI18n(Astro.currentLocale, ${JSON.stringify(keys)})} __locale={Astro.currentLocale}`,
    );
    state.injected = true;
  });
  if (!state.injected) {
    return null;
  }
  if (!hasPickerImport(ast, virtualModuleId)) {
    const statement = `import { __pickI18n } from "${virtualModuleId}";\n`;
    if (isNode(frontmatterProgram)) {
      magic.appendLeft(frontmatterProgram.start ?? 0, statement);
    } else {
      magic.prepend(`---\n${statement}---\n`);
    }
  }
  return { code: magic.toString(), map: magic.generateMap({ hires: true }) };
}

export function transformComponent(
  code: string,
  id: string,
  withI18nSpecifier: string,
): Transform | null {
  const program = programOf(code, id);
  if (program === null) {
    return null;
  }
  const magic = new MagicString(code);
  const state: { changed: boolean; importName: string | null } = {
    changed: false,
    importName: null,
  };
  walk(program, (node) => {
    if (
      node.type !== "ImportDeclaration" ||
      !isNode(node.source) ||
      node.source.value !== withI18nSpecifier ||
      !isArray(node.specifiers)
    ) {
      return;
    }
    for (const specifier of node.specifiers) {
      if (isNode(specifier) && nameOf(specifier.imported) === "withI18n") {
        const local = nameOf(specifier.local);
        if (local !== null) {
          state.importName = local;
        }
      }
    }
  });
  const wrapper = state.importName ?? "withI18n";
  walk(program, (node) => {
    if (node.type !== "ExportDefaultDeclaration") {
      return;
    }
    const declaration = node.declaration;
    if (!isNode(declaration)) {
      return;
    }
    if (declaration.type === "Identifier") {
      const name = nameOf(declaration);
      if (name === null) {
        return;
      }
      magic.overwrite(declaration.start ?? 0, declaration.end ?? 0, `${wrapper}(${name})`);
      state.changed = true;
    } else if (
      declaration.type === "FunctionDeclaration" ||
      declaration.type === "ClassDeclaration"
    ) {
      const declared = isObject(declaration.id) ? nameOf(declaration.id) : null;
      const name = declared ?? "I18nDefaultExport";
      if (declared === null) {
        magic.overwrite(node.start ?? 0, declaration.start ?? 0, `const ${name} = `);
      } else {
        magic.remove(node.start ?? 0, declaration.start ?? 0);
      }
      magic.appendRight(code.length, `\nexport default ${wrapper}(${name});\n`);
      state.changed = true;
    }
  });
  if (!state.changed) {
    return null;
  }
  if (state.importName === null) {
    magic.prepend(`import { withI18n } from "${withI18nSpecifier}";\n`);
  }
  return { code: magic.toString(), map: magic.generateMap({ hires: true }) };
}

// ---------------------------------------------------------------------------
// Emission
// ---------------------------------------------------------------------------

function keyType(keys: string[]): string {
  return keys.length === 0 ? "never" : keys.map((key) => `  | ${JSON.stringify(key)}`).join("\n");
}

/** UI catalogs exclude `*ApiMessages` namespaces; those belong to the server-only API pipeline. */
function uiMessages(options: I18nOptions, reference: Values): Values {
  return Object.fromEntries(
    Object.entries(reference).filter(([namespace]) => !namespace.endsWith(options.apiSuffix)),
  );
}

function emitKeys(options: I18nOptions, reference: Values): string {
  const ui = uiMessages(options, reference);
  const keys = leaves(ui).toSorted();
  const listKeys = keys.filter((key) => isArray(at(ui, key)));
  return [
    "// Generated by plugins/i18n.ts — do not edit by hand.",
    "export type TranslationKey =",
    `${keyType(keys)};`,
    "",
    "export type TranslationListKey =",
    `${keyType(listKeys)};`,
    "",
  ].join("\n");
}

function emitApiMessages(
  options: I18nOptions,
  messages: ReadonlyMap<string, Values>,
  reference: Values,
): string {
  const namespaces = Object.keys(reference)
    .filter((name) => name.endsWith(options.apiSuffix))
    .toSorted();
  const owners = new Map<string, string>();
  for (const namespace of namespaces) {
    const content = reference[namespace];
    if (isObject(content)) {
      for (const key of leaves(content)) {
        if (owners.has(key)) {
          throw new Error(
            `i18n: duplicate API code "${key}" in ${namespace} and ${owners.get(key) ?? ""}`,
          );
        }
        owners.set(key, `${namespace}.${key}`);
      }
    }
  }
  const entries = [...owners.entries()].toSorted(([left], [right]) => {
    const first = left[0] ?? "";
    const second = right[0] ?? "";
    if (first === second) {
      return 0;
    }
    return first < second ? -1 : 1;
  });
  const codes = entries.map(([code]) => code);
  const locales = localesOf(options);
  const emitted = locales.map((locale) => {
    const catalog = catalogOf(messages, locale);
    const values = entries.map(
      ([code, owner]) => `    ${JSON.stringify(code)}: ${JSON.stringify(at(catalog, owner))}`,
    );
    return `  ${JSON.stringify(locale)}: {\n${values.join(",\n")},\n  }`;
  });
  return [
    "// Generated by plugins/i18n.ts — do not edit by hand.",
    'import type { Locale } from "./locales";',
    "export type ApiCode =",
    `${keyType(codes)};`,
    "",
    "export type ApiDictionary = Record<ApiCode, string> & { [key: string]: string | undefined };",
    "",
    "export const dictionaries: Record<Locale, ApiDictionary> = {",
    `${emitted.join(",\n")},`,
    "};",
    "",
  ].join("\n");
}

function emitLocales(options: I18nOptions): string {
  return [
    "// Generated by plugins/i18n.ts — do not edit by hand.",
    `export const locales = ${JSON.stringify(options.locales)} as const;`,
    "export type Locale = keyof typeof locales;",
    `export const localeCodes = ${JSON.stringify(localesOf(options))} as const satisfies readonly Locale[];`,
    `export const defaultLocale: Locale = ${JSON.stringify(options.defaultLocale)};`,
    "",
    "export function isLocale(value: string): value is Locale {",
    "  return Object.hasOwn(locales, value);",
    "}",
    "",
  ].join("\n");
}

async function writeIfChanged(file: string, content: string): Promise<void> {
  const current = (await exists(file)) ? await readFile(file, "utf8") : undefined;
  if (current === content) {
    return;
  }
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, content, "utf8");
}

async function prune(dir: string, keep: (name: string) => boolean): Promise<void> {
  if (!(await exists(dir))) {
    return;
  }
  const names = await readdir(dir);
  const stale = names.filter((name) => name.endsWith(".ts") && !keep(name));
  const contents = await Promise.all(
    stale.map(async (name) => readFile(path.join(dir, name), "utf8")),
  );
  await Promise.all(
    stale.map(async (name, index) => {
      if (contents[index]?.startsWith("// Generated by plugins/i18n.ts") === true) {
        await rm(path.join(dir, name));
      }
    }),
  );
}

/** Write the generated artifacts and prune stale files from the generated directory. */
export async function generateI18n(options: I18nOptions): Promise<void> {
  const { messages, reference } = await loadMessages(options);
  const dir = path.resolve(options.generatedDir);
  await writeIfChanged(path.join(dir, "keys.ts"), emitKeys(options, reference));
  await writeIfChanged(
    path.join(dir, "apiMessages.ts"),
    emitApiMessages(options, messages, reference),
  );
  await writeIfChanged(path.join(dir, "locales.ts"), emitLocales(options));
  await prune(dir, (name) => ["keys.ts", "apiMessages.ts", "locales.ts"].includes(name));
}

export function virtualModule(
  options: I18nOptions,
  messages: ReadonlyMap<string, Values>,
  reference: Values,
): string {
  const keys = leaves(uiMessages(options, reference)).toSorted();
  const catalogs = Object.fromEntries(
    localesOf(options).map((locale) => {
      const catalog = catalogOf(messages, locale);
      return [locale, Object.fromEntries(keys.map((key) => [key, at(catalog, key)]))];
    }),
  );
  return [
    "// Generated by plugins/i18n.ts (virtual:i18n-picker) — do not edit.",
    `import { createT } from "~/platform/i18n/translate";`,
    `const catalogs = ${JSON.stringify(catalogs)};`,
    `const fallback = ${JSON.stringify(options.defaultLocale)};`,
    "function dictionary(locale) {",
    "  return catalogs[locale] ?? catalogs[fallback];",
    "}",
    "export function __pickI18n(locale, keys) {",
    "  const source = dictionary(locale);",
    "  const picked = {};",
    "  for (const key of keys) picked[key] = source[key];",
    "  return picked;",
    "}",
    "export function useT(locale) {",
    "  return createT(dictionary(locale));",
    "}",
    "",
  ].join("\n");
}

// ---------------------------------------------------------------------------
// Vite plugin
// ---------------------------------------------------------------------------

interface PluginState {
  messages: Map<string, Values>;
  reference: Values;
  scan: Scan;
}

/** Vite 8 exposes the environment on `this`; older callers may only pass the deprecated `ssr` flag. */
function isClientEnvironment(context: unknown, ssr?: boolean): boolean {
  if (!isObject(context)) {
    return ssr === false;
  }
  const environment = context.environment;
  if (!isObject(environment) || !isObject(environment.config)) {
    return ssr === false;
  }
  return environment.config.consumer === "client";
}

/** Server/build-only Vite plugin. Kept in memory; no wrapper or scope files. */
export function createI18nVitePlugin(options: I18nOptions): Plugin {
  const { virtualModuleId, withI18nSpecifier } = options;
  const resolvedVirtualId = `\0${virtualModuleId}`;
  let pending: Promise<PluginState> | undefined;
  const ensureState = (): Promise<PluginState> => {
    pending ??= (async () => {
      try {
        const loaded = await loadMessages(options);
        return { ...loaded, scan: await scanSources(options) };
      } catch (error) {
        pending = undefined;
        throw error;
      }
    })();
    return pending;
  };
  return {
    name: "i18n-vite",
    enforce: "pre",
    async buildStart() {
      const translations = path.resolve(options.translationsDir);
      for (const locale of localesOf(options)) {
        this.addWatchFile(path.join(translations, `${locale}.json`));
      }
      await ensureState();
    },
    hotUpdate({ file }) {
      const translations = path.resolve(options.translationsDir);
      const sourceRoot = path.resolve(options.sourceDir);
      if (
        file.startsWith(`${translations}${path.sep}`) ||
        file.startsWith(`${sourceRoot}${path.sep}`)
      ) {
        pending = undefined;
        const virtualNode = this.environment.moduleGraph.getModuleById(resolvedVirtualId);
        if (virtualNode !== undefined) {
          this.environment.moduleGraph.invalidateModule(virtualNode);
        }
      }
    },
    resolveId(id, importer) {
      if (id !== virtualModuleId) {
        return null;
      }
      if (
        isClientEnvironment(this) ||
        (importer !== undefined &&
          (/\.tsx?$/u.test(importer) || /(?:^|\/)client\//u.test(importer)))
      ) {
        throw new Error(`i18n: ${virtualModuleId} is server-only but imported by ${importer}`);
      }
      return resolvedVirtualId;
    },
    async load(id) {
      if (id !== resolvedVirtualId) {
        return null;
      }
      if (isClientEnvironment(this)) {
        throw new Error(`i18n: ${virtualModuleId} cannot be loaded in client code (${id})`);
      }
      const { messages, reference } = await ensureState();
      return virtualModule(options, messages, reference);
    },
    transform: {
      // Astro's own compiler hook is registered by core ahead of user plugins;
      // an explicit hook-level pre order lets us see raw `.astro` source first.
      order: "pre",
      async handler(code, id, transformOptions) {
        if (id === resolvedVirtualId) {
          if (isClientEnvironment(this, transformOptions.ssr)) {
            throw new Error(`i18n: ${virtualModuleId} cannot be bundled into client code (${id})`);
          }
          return null;
        }
        const file = id.split("?")[0] ?? id;
        const sourceRoot = path.resolve(options.sourceDir);
        const { scan } = await ensureState();
        if (id === file && file.endsWith(".astro") && file.startsWith(`${sourceRoot}${path.sep}`)) {
          return transformAstro(code, file, {
            roots: scan.roots,
            sourceRoot,
            virtualModuleId,
          });
        }
        if (scan.roots.has(file) && /\.[jt]sx?$/u.test(file)) {
          return transformComponent(code, file, withI18nSpecifier);
        }
        return null;
      },
    },
  };
}

export function i18nIntegration(options: I18nOptions): AstroIntegration {
  return {
    name: "i18n",
    hooks: {
      "astro:config:setup": async ({ updateConfig }) => {
        await generateI18n(options);
        updateConfig({ vite: { plugins: [createI18nVitePlugin(options)] } });
      },
    },
  };
}
