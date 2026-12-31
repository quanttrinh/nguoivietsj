# Design: Vite-compiled i18n with Astro-owned dictionaries

Status: **implemented**. This document is the audit record for the i18n simplification:
original state, decisions, architecture, and verification.

## 1. Purpose and scope

Simplify UI i18n to:

- compile **only the strings each route/island uses**;
- keep **Astro as the owner** of the translation object and its serialization into HTML;
- keep the **client JS chunk identical for every locale**;
- let nested Preact components use `useT()` without prop drilling;
- avoid generating dozens of scope/wrapper files;
- keep the Worker bundle free of UI strings.

**Out of scope:** API error i18n redesign beyond the already-decided single catalog, ICU,
runtime locale switching, translation-management tooling.

## 2. Context: how i18n worked before this change

| Concern           | Current implementation                                                                                                                  |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| Source            | `translations/{en,fr,vi}.json`, nested objects                                                                                          |
| Config            | `i18n.config.ts`                                                                                                                        |
| Generator         | `plugins/i18n.ts`: JSON validation, AST source tracking, import graph, path selection, module emission                                  |
| Generated output  | `src/generated/i18n-types.ts`, `src/generated/client/*.ts` (~268 KB, 25 modules), `src/generated/server/*.ts`                           |
| Astro             | `output: "static"`, Cloudflare adapter, `i18n.prefixDefaultLocale: true`, 23 locale routes                                              |
| Page consumption  | 25 files import `localized as all` from `all.ts` (98 KB / 2,283 lines) and hand-build `messages={{...}}`                                |
| Islands           | 16 `client:load`, 2 `client:only="preact"` (`EventForm`, `FormEditor`)                                                                  |
| Nested children   | No context; labels are prop-drilled                                                                                                     |
| Tooling available | `vite@8.4.0`, `oxc-parser@0.160.0`, `@astrojs/compiler-rs@0.5.3`, `magic-string@1.4.5` (transitive today — must be declared explicitly) |

### API i18n (separate pipeline, unchanged contracts)

`resolveRequestLocale()` (`src/platform/i18n/resolve.ts`), generated server catalogs
(`sharedApiMessages`, `eventApiMessages`), `sharedApiError` / `eventApiError` factories,
`localizeAuthResponse()` in `src/features/auth/server/api/auth.ts`. All error responses
use the standardized `{status, data, error, meta}` envelope.

### Baseline measurements (audit reference)

| Metric                     | Value               | Command                                                                                         |
| -------------------------- | ------------------- | ----------------------------------------------------------------------------------------------- |
| `all.ts`                   | 98 KB / 2,283 lines | `wc -c -l src/generated/client/all.ts`                                                          |
| Pages importing `all`      | 25                  | `grep -rl 'generated/client/all' src --include='*.astro'`                                       |
| Generated client modules   | ~268 KB             | `du -ch src/generated/client/*.ts`                                                              |
| `EventList` island props   | 257 bytes           | prerendered `.cloudflare/output/v1/workers/default/assets/en/events/index.html`                 |
| Client JS total            | ~493 KB             | `find .cloudflare/output/v1/workers/default/assets -name '*.js' -printf '%s\n'`                 |
| Worker entry               | 1.8 MB              | `ls -lh .cloudflare/output/v1/workers/default/bundle/entry.mjs`                                 |
| UI strings in Worker entry | **0** (verified)    | `grep -c 'No upcoming events right now' .cloudflare/output/v1/workers/default/bundle/entry.mjs` |

The last row is important: the Worker is already clean of UI strings; the design must
**keep** it that way with an assertion, not fix a current leak.

## 3. Problem statement

1. Every page imports the 98 KB full catalog, bloating the module graph.
2. Island label props are hand-written in pages — a second key list.
3. Preact children receive labels via props instead of `useT()`.
4. The generator emits dozens of files for what is essentially
   "collect literal `t()` keys and inject a dictionary".

## 4. Non-negotiable invariants

1. No runtime i18n interpreter and no full catalog in client JS.
2. Client JS chunks identical across locales; differences only in prerendered HTML props.
3. Generated files drift-clean; only three generated files remain, all under `src/generated/i18n/`.
4. API error envelopes and locale-resolution order unchanged.
5. Typed keys (`t()` accepts only known keys) and fail-fast missing keys in dev.
6. Worker bundle contains zero UI strings.

## 5. Decision log

| #    | Decision                                                             | Rationale                                                                                                | Rejected alternative                                                  |
| ---- | -------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| D1   | Typed `t("key")`                                                     | Trivial extraction; generated union gives checking                                                       | Typed object access with full catalog in pages                        |
| D2   | Vite transform owns key collection and prop injection                | No generated scope files; pages stay clean                                                               | Generating `scopes/*.ts` per file/page                                |
| D3   | Astro owns the dictionary and prerenders it into HTML/island props   | Keeps locale data out of client JS                                                                       | Creating dictionaries inside client components                        |
| D4   | Preact context + `useT()` inside islands                             | No prop drilling in nested children                                                                      | Passing labels through every component                                |
| D5   | Keep nested translation JSON                                         | Existing validation stays valid                                                                          | Flat JSON migration                                                   |
| D6   | No ICU/plural runtime                                                | Labels are plain strings; keep runtime tiny                                                              | MessageFormat/CLDR                                                    |
| D7   | Full migration in one pass                                           | Avoid two coexisting i18n systems                                                                        | Pilot route                                                           |
| D8   | Dynamic keys fail the build                                          | Exact compilation and auditability                                                                       | Runtime wildcard fallback                                             |
| D9   | Wrap island roots **in memory** via Vite transform                   | No `wrappers/*.tsx` files, no manual provider nesting                                                    | Generated wrapper modules or hand-written providers                   |
| D10  | API i18n stays a separate pipeline                                   | Different runtime path; same JSON source                                                                 | Sharing UI and API runtime                                            |
| D11  | Typed generated API error codes                                      | Build-time typo detection                                                                                | `code: string`                                                        |
| D12  | **No memoization** (removed)                                         | `dict[code]` is already O(1); a Map keyed by string allocates more than it saves                         | Caching `(catalog, code, locale)`                                     |
| D13  | One flat API catalog + one `apiError()` helper                       | Removes two factories and three wrappers across ~47 call sites                                           | Per-feature catalogs/factories                                        |
| D14  | Virtual `i18n-picker` is server/build-only                           | Guarantees UI strings cannot enter client or Worker bundles                                              | Importing generated catalogs from components                          |
| D15  | No `{param}` interpolation                                           | Verified: no `{...}` placeholders in translation strings today                                           | Keeping ~40 bytes of replacement code                                 |
| D16  | Pre-scan all `.astro` files in `buildStart`                          | Vite transform order is not guaranteed; island roots must be known before any `.tsx` transform           | Discovering island roots while transforming pages (ordering race)     |
| D17  | Inject for SSR-only components too                                   | Any `.tsx` using `useT()` needs a dictionary, not only `client:*` mounts                                 | Restricting injection to hydrated islands (SSR-only `useT()` crashes) |
| D18  | `withI18n` honours an explicit `__i18n` prop                         | Vitest renders components directly, without the `.astro` transform                                       | Unconditional wrapper + dev throw breaks component tests              |
| D19  | Store the translator function, not the dictionary, in Preact context | One closure per island instead of one per `useT()` call; stable reference avoids effect dependency churn | Calling `createT(dict)` inside every `useT()`                         |
| D20  | Use `magic-string` for `.astro` / `.tsx` transforms                  | Offset-safe multi-edit handling and automatic sourcemaps for dev stack traces                            | Manual string slicing with shifting offsets                           |
| D20a | Declare `magic-string` explicitly in `devDependencies`               | `plugins/i18n.ts` must not rely on Vite's transitive graph (phantom dependency)                          | Importing an undeclared transitive package                            |
| D21  | Generate `TranslationListKey` and typed `t.list(key)`                | Two labels are arrays; casts are forbidden, so list keys get a typed accessor                            | Casting array labels with `as unknown as ...`                         |
| D22  | No translator prop drilling or one-line redirect exports             | Components call `useT()` at the top; API uses one `apiError` and `messageFor`                            | Passing translators through helpers; `authMessage`-style wrappers     |

## 6. Target architecture

### 6.1 Tooling and generated files

Only **three** generated files remain, all emitted by `plugins/i18n.ts` into `src/generated/i18n/`:

```ts
// src/generated/i18n/keys.ts
export type TranslationKey = "shared.events" | "engineEvents.noEvents" | ...;
export type TranslationListKey = "engineAdmin.pageOfParts" | "engineRegistration.event.remainingParts";

// src/generated/i18n/locales.ts
export const locales = { en: "English", fr: "Français", vi: "Tiếng Việt" } as const;
export type Locale = keyof typeof locales;
export const localeCodes = ["en", "fr", "vi"] as const satisfies readonly Locale[];
export const defaultLocale: Locale = "en";
export function isLocale(value: string): value is Locale;

// src/generated/i18n/apiMessages.ts
export type ApiCode = "unauthorized" | "event_not_found" | ...;
export type ApiDictionary = Record<ApiCode, string> & { [key: string]: string | undefined };
export const dictionaries: Record<Locale, ApiDictionary>;
```

Everything else is produced in memory by a Vite plugin using the already
installed `oxc-parser` and `@astrojs/compiler-rs`.

### 6.2 Vite plugin responsibilities

1. **`buildStart` pre-scan (must run before any `transform()`).** Scan `src/**/*.astro`
   once, resolve JSX tag names to local component files, and populate
   `Scan.roots: Map<string, string[]>`. Vite/Rolldown transform order is not guaranteed — a `.tsx`
   island can be transformed before its page — so discovering roots during `.astro`
   transforms is a race in both `astro dev` and `astro build`.
2. **Load and validate** translations; emit `keys.ts`, `locales.ts` and `apiMessages.ts`.
   Dynamic keys are build errors with file/line. Locale key parity is enforced. The ambient
   declaration `declare module "virtual:i18n-picker"` is handwritten in
   `src/types/virtual-i18n.d.ts`.
3. **`.astro` pre-transform (`enforce: "pre"`).**
   - For every locally imported `.tsx` component with a non-empty transitive key set,
     inject `__i18n={__pickI18n(Astro.currentLocale, [...keys])}` onto its tag and add
     `import { __pickI18n } from "virtual:i18n-picker"` to frontmatter.
   - Apply this to **all** such components, not only `client:*` mounts. SSR-only Preact
     components that call `useT()` need a dictionary during prerender too; Astro emits
     0 KB client JS and no props for them, so there is no bundle cost.
   - Transitive walk covers local `./`, `../`, `~/` imports, fixing multi-file trees
     (`AdminEventDetail` → `EventDetailHeader`, `TicketTypesPanel`; `FormEditor` →
     `NoteBlockFields`; `AdminSupport` → `RegistrationCards`).
   - All edits use `magic-string` with character offsets from `@astrojs/compiler-rs`
     (`.astro`) and `oxc-parser` (`.tsx`); return the transformed code plus a sourcemap so
     dev stack traces point at source.
4. **Island/SSR component transform.** For every component in `Scan.roots`, transform its
   default/named export in memory to `withI18n(Component)`. Handle both
   `export default function X` and `export function X; export default X` (both exist today).
   No `wrappers/*.tsx` files are written.
5. **Virtual server module `virtual:i18n-picker`.** Exports:
   - `__pickI18n(locale: string | undefined, keys: TranslationKey[]) → Record<string,string>`
   - `useT(locale: string | undefined) → (key: TranslationKey) => string` for `.astro`
     Reads JSON at build time only. Fail the build if imported from client code.
6. **HMR:** the plugin watches translation files and resets its cached scan in `hotUpdate`, then
   invalidates the virtual module. Source edits are already tracked by Vite's module graph.

### 6.3 Runtime (handwritten, ~40 bytes of logic)

```ts
// src/platform/i18n/translate.ts
createT(dict) -> Translator:
  t(key: TranslationKey) => dict[key] ?? key;
  t.list(key: TranslationListKey) => readonly string[];
// DEV: throw when !(key in dict) so missed extraction fails immediately.

// src/platform/i18n/preact.tsx
const I18nContext = createContext<Translator | null>(null);

I18nProvider({ dictionary, children });
  const t = useMemo(() => createT(dictionary), [dictionary]);
  // stores t in context; referentially stable even when the island root re-renders
useT(); // useContext(I18nContext); throws outside provider; stable function reference
withI18n(Component); // used by the Vite transform, not by application code.
// withI18n(props): if props.__i18n is present -> wrap in I18nProvider;
// otherwise render Component directly so Vitest can supply its own provider.
```

The dictionary is static for an island's lifetime, so no child re-creates `t` on render.
This avoids effect-dependency churn (for example, `EventList.tsx` uses a label string in a
`useEffect` dependency array today) and keeps hook calls allocation-free.

`dictionary()` / `__pickI18n()` accept `string | undefined` and fall back to the default
locale, so pages need no `useLocale()` call or cast solely for typing.

### 6.4 Authoring

```astro
---
import EventList from "~/features/events/list/ui/EventList"; // real component
import { useT } from "virtual:i18n-picker";

const t = useT(Astro.currentLocale); // no dictionary imports, no scope wiring
---

<h1>{t("shared.events")}</h1>
<EventList client:load />
```

The plugin adds `__i18n` to `<EventList>`; Astro serializes it into the prerendered HTML.
The island root is wrapped in `withI18n` in memory, so its children call `useT()`.

`client:only="preact"` islands are handled the same way; no labels are hand-passed.
SSR-only Preact components that call `useT()` are injected during prerender too, with
zero client JS and no serialized props.

### 6.5 Why this satisfies the earlier audit findings

- **Multi-file islands:** transitive walk from each island root, not per-file scopes.
- **Dev fail-fast:** missing keys throw in `import.meta.env.DEV`.
- **Page boilerplate:** pages import real components only; no `scopes/*` or `wrappers/*`.
- **Export shape:** plugin detects default vs named exports before wrapping.
- **Worker purity:** virtual module is server-only; CI assertion guards the bundle.

## 7. API i18n simplification (D13, no D12)

One generated `src/generated/i18n/apiMessages.ts` merges all `*ApiMessages` JSON
namespaces and exports a flat `ApiCode` union. One `apiError(ctx, code: ApiCode, status,
options)` helper replaces `sharedApiError`, `eventApiError` and their factories;
`common-responses.ts` becomes thin wrappers. `localizeAuthResponse()` uses the same
`messageFor(code, locale)` resolver and parses a clone of the body so pass-through paths can
return the original Response untouched.

Kept unchanged: standardized envelopes, status codes, locale order
(`?locale` for auth only → `x-locale` → `Accept-Language` by q → `en`), and Vary headers.

## 8. Migration plan

1. Replace `plugins/i18n.ts` with the Vite plugin + virtual module; keep `keys.ts`,
   `locales.ts` and `apiMessages.ts` as generated files. Add `magic-string` to `devDependencies` as part
   of this change (it is currently only transitive).
2. Add the ~40-byte runtime (`createT`, `I18nProvider`, `useT`, `withI18n`).
3. Convert 23 locale routes, 404, and shared `.astro` wrappers to `useT()` + real component
   imports; remove all hand-written `messages={{...}}`.
4. Convert nested Preact children to `useT()`; island roots need no source changes beyond
   removing label props.
5. Simplify API errors to one catalog/helper across ~47 call sites.
6. Update tests: generator extraction (including transitive children), dev fail-fast,
   API envelope parity, drift checks.
7. Verify, build, deploy, measure.

## 9. Verification plan (audit commands)

```sh
pnpm codegen && git diff --exit-code -- src/generated
pnpm check && pnpm lint && pnpm fmt:check && pnpm ark:check
pnpm test
TURNSTILE_SITE_KEY=dummy TURNSTILE_SCRIPT_URL=https://example.com/script.js pnpm exec astro build
grep -rl 'generated/client/all' src        # expect no matches
grep -c 'No upcoming events right now' .cloudflare/output/v1/workers/default/bundle/entry.mjs   # expect 0
grep -rl 'virtual:i18n-picker' .cloudflare/output/v1/workers/default/assets/_astro/*.js         # expect no matches
```

Additional assertions:

- All locale builds produce identical `.cloudflare/output/v1/workers/default/assets/_astro/*.js` hashes; only HTML differs.
- Prerendered `<astro-island props>` contains only the used dictionary for that island.
- Every component with a non-empty transitive key set mounted in `.astro` — hydrated or
  SSR-only — receives `__i18n` and has its export wrapped with `withI18n`.
- `Scan.roots` is populated in `buildStart`; generator tests transform a `.tsx` before
  its page to prove there is no ordering race.
- Generated `keys.ts` contains only UI keys; `*ApiMessages` namespaces are excluded and live
  only in the server-only `apiMessages.ts`.
- Component tests render directly through Vitest without `__i18n` and pass with their own
  `I18nProvider`; tests that pass `__i18n` also work.
- `useT()` returns the same function reference across re-renders (guaranteed by `useMemo` in `I18nProvider`).
- `.astro` and `.tsx` transforms return valid sourcemaps; `astro dev` stack traces map to
  source files rather than generated code.
- No `wrappers/` or `scopes/` files exist; only three generated files under `src/generated/i18n/`.
- `package.json` declares `magic-string` in `devDependencies` and the lockfile is updated.
- Error responses byte-identical before/after API simplification; Worker bundle not larger.
- Warm auth error-path CPU measured before/after (baseline ~1–9 ms p95).

## 10. Risks and mitigations

| Risk                                        | Mitigation                                                                                         |
| ------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `.astro` pre-transform fragility            | Use `@astrojs/compiler-rs` AST, not raw regex; generator tests with representative pages           |
| Transitive key walk misses a child          | Unit tests with multi-file island fixtures; dev fail-fast throws on missing key                    |
| Island export shape mismatch                | Plugin handles both default and named exports; test both                                           |
| Transform ordering race                     | `buildStart` pre-scan of all `.astro` files before any `transform()`                               |
| SSR-only `useT()` crashes at prerender      | Inject `__i18n` for every mounted component with keys, not just `client:*`                         |
| Component tests break under dev fail-fast   | `withI18n` renders directly when `__i18n` is absent; tests use their own provider                  |
| `astro check` cannot resolve virtual module | Ambient `declare module "virtual:i18n-picker"` in handwritten `src/types/virtual-i18n.d.ts`        |
| Virtual module imported from client         | Build guard + CI grep of client chunks                                                             |
| Per-render `t` allocations / effect churn   | Context stores `TranslateFn` created once in the provider; rerender test asserts stable reference  |
| Offset drift in multi-edit transforms       | `magic-string` with parser offsets and sourcemaps; dev stack-trace check                           |
| UI strings leak into Worker                 | CI assertion on `.cloudflare/output/v1/workers/default/bundle/entry.mjs` for known UI-only strings |
| Runtime grows                               | Review limit: no new runtime files; `{param}` omitted (verified unused)                            |

## 11. Progress tracker

- [x] Phase 1 — Vite plugin: `buildStart` pre-scan, JSON validation, extraction, `.astro` transform, SSR/hydrated component transform, virtual module, ambient typing
- [x] Phase 2 — runtime: `createT`, `I18nProvider` (stores `t` once), `useT`, `withI18n`, dev fail-fast
- [x] Phase 3 — migrate 23 routes, 404, shared `.astro` wrappers; delete hand-written message props
- [x] Phase 4 — migrate nested Preact children to `useT()`; remove island label props
- [x] Phase 5 — API: one catalog, one helper, no memoization; migrate ~47 call sites
- [x] Phase 6 — verification, measurements, staging smoke, PR

## 12. Open questions

- Is the `.astro` transform reliable enough for all 25 pages, or should injection be done
  through a small Astro wrapper component instead? (Default: try the transform first;
  the wrapper is the fallback.)
- Should dev fail-fast be upgraded to a build-time error for missing keys? (Default: no —
  a missing key at build means the extractor missed a call; dev throw is sufficient to
  catch it early.)
