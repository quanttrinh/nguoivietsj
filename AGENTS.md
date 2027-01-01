# Agent guide: conventions, verified anti-patterns, and verification

This file records rules learned the hard way on this repo. Read it before changing code in
`tools/`, `src/platform/i18n/`, or any Preact component.

Top-level layout keeps concerns separate: `src/` is the runtime app, `infra/` is cloud OpenTofu
infrastructure, `tools/` holds build, database, and local dev tooling (including the Mailtrap mock),
and `tests/` holds tests.

## 0. Non-negotiable repo conventions

- Tools are pinned in `mise.toml` and `mise.lock`; run its tasks with `mise run <task>` (`mise tasks` lists
  them). After changing a tool's version, run `mise lock --platform linux-x64,linux-arm64,macos-arm64,macos-x64`.
- **No synchronous Node fs APIs** in build tooling (`readFileSync`, `existsSync`, `mkdirSync`,
  `readdirSync`, `writeFileSync`, `rmSync`). Use `node:fs/promises` and `await`/`Promise.all`.
  `oxlint` also enforces `no-await-in-loop`: parallelize independent fs work.
- **Never use `!` non-null assertions or unsafe `as` casts.** Narrow with type guards
  (`isObject`, `isNode`, `isLeaf`, `isArray`, `Map.get()` checks, optional chaining + `undefined`
  checks). Index signatures should be `Record<string, unknown>`, not fake precise interfaces.
- Lint uses oxlint's `correctness`, `suspicious`, `pedantic` and `perf` categories,
  typescript-eslint's strict rules, and style consistency rules (`func-style: declaration`,
  `curly: all`, `object-shorthand`, `prefer-template`, `array-type`, `consistent-type-definitions`,
  `consistent-type-imports`). Formatting uses oxfmt's defaults. Turn a rule off only with a
  one-line reason in `oxlint.config.ts`; unused suppressions are errors.
- All new code must pass `mise run check`, `mise run test` and `mise run build`.
- One `tsconfig.json` covers everything, tests included, and `astro check` is the type check.
- knip fails on unused files, exports and packages. Delete them instead of ignoring them.
- Use `console` directly for logs. There is no logger.
- The content policy is `security.csp` in `astro.config.ts`; other response headers are in `public/_headers`.
- Zone policy is code in `infra/cloudflare`. Add a variable only for a value that belongs to the account.
- Workflow steps that print secrets or resource details write to a log in R2, because the repository is public.

## 0.1 Agent skills and MCP

- Agent capabilities are declared in `apm.yml` and locked in `apm.lock.yaml`; the APM CLI is pinned in `mise.toml`. Do not hand-edit deployed skill files — change `apm.yml` and run `apm install`.
- `mise run setup` and CI run `apm install --frozen`.
- Verify agent config with `apm audit --ci` before finishing a change that touches `apm.yml`, deployed skills, or MCP config; CI runs the same check.
- Skills deploy to `.agents/skills/` (Claude Code also gets `.claude/skills/`). MCP servers are written per harness: `opencode.json`, `.mcp.json`, `.codex/config.toml`. Remote servers use OAuth — sign in via the harness (`/mcps` in OpenCode).
- Renovate groups skill updates with the matching npm libraries (ArkType, Hono, Cloudflare). Keep those groups intact rather than bumping skill refs by hand.
- The `hono` skill's `routes` / `request` / `batch` / `snapshot` workflow needs the pinned `@hono/cli`; run it with `hono ...`.

## 1. Preact 11 (`@astrojs/preact`, compat OFF by default)

Verified against Preact docs/source (https://preactjs.com/guide/v11/,
https://preactjs.com/guide/v11/context/, https://preactjs.com/guide/v11/hooks/,
https://github.com/preactjs/preact/blob/main/src/create-context.js).

### Context and provider value identity

- **DO** create context at module scope: `createContext<Translator | null>(null)`. The default is
  used only when there is no provider above the consumer. `useT()` throwing outside a provider is
  a correct fail-fast pattern.
- **DO** keep the provider's `value` reference stable. Preact compares provider values with loose
  `!=` and force-updates **every** consumer when it changes. An inline `value={{...}}` or a fresh
  function each render re-renders all `useT()` consumers.
- **DO** keep the `useMemo` around the context value in `withI18n`. It is about
  reference identity, not expensive computation: it prevents context broadcasts and stops
  `[t]` effects from re-running on every provider render. Do **not** flag it as premature
  optimization (decision D19; the "no memoization" D12 rule applies only to the API `dict[code]`
  path).
- **DON'T** call `createT(...)` inside each `useT()` consumer or inside render.
- **DON'T** use the legacy context API (`getChildContext` / second render arg). It tears when an
  intermediate component bails out.
- Preact matches children by `(key, type)`. React-specific advice about `Object.is` context
  comparison and React 19 `<Ctx value>` does **not** apply; Preact needs `<Ctx.Provider value>`.

### `withI18n(Component)` HOC

- **DO** call `withI18n` once at module scope (`export default withI18n(X)`), and only on a component
  that an `.astro` file renders. Calling it inside a render remounts the subtree and loses its state.
- Preact core has **no `forwardRef`**; `ref` for function components stays in props. Don't import
  `forwardRef` from `react` unless `preact({ compat: true })` is enabled and aliased. `key` is a
  vnode property, never a prop — it cannot be forwarded via `{...props}`.
- Prefer hooks over HOCs for app-level abstraction; this HOC is acceptable only as a thin
  build-time bridge at island roots.

### Hooks and effects

- **DO** call `useT()` (and every hook) unconditionally at the top level. Preact hooks are
  positional (`currentIndex++`); conditional calls desync hook state.
- **DO** use `useLocale()` from `~/platform/i18n/preact` for locale-dependent formatting instead
  of threading a `locale` prop through components.
- **DO** keep effects dependent on **stable** values (`t` from context) or primitives. Avoid
  re-creating objects in render and depending on them; use functional `setState` updates or
  Preact v11 `useEffectEvent` (`preact/compat`) for callbacks that read latest values.
- `preact/debug` warns "Hook can only be invoked from render methods" — run with devtools enabled
  when debugging hook issues. React-specific `eslint-plugin-react-hooks` is not part of this repo.

### SSR, islands and hydration

- **DO** keep the provider **inside each island root**. Astro context wrappers cannot share state
  across separately hydrated islands.
- **DO** pass translations as a plain serializable object prop (`i18n`). Astro supports plain
  objects, arrays, `Map`, `Set`, `Date`, `URL`, typed arrays, but **not functions, class instances,
  symbols or render props**. Never serialize secrets into island props — they are embedded in the
  prerendered HTML.
- **DO** pass `i18n` to every component an `.astro` file renders, with or without `client:*`.
- **DO** verify `client:only="preact"` islands: SSR is skipped but props are still serialized, and
  the transform must wrap the same export shape in both client and server builds. A mismatch
  between SSR and client trees breaks hydration.
- Preact warns on browser-corrected HTML (e.g. `<tr>` outside `<tbody>`); fix markup rather than
  suppressing the warning.

### Preact conventions (don't port React mechanically)

- Import from `preact` and `preact/hooks`, never `react` (compat is off).
- `class` is idiomatic; JSX compiles to `h()`, not `React.createElement`. `onInput` has React's
  `onChange` semantics only with compat.
- Keys must be unique among siblings; `<>…</>` cannot take a `key` — use `<Fragment key>` in loops.
- `memo`, `StrictMode`, `useTransition`, `useDeferredValue` are compat-only/no-ops in core Preact.
  Don't rely on React-exclusive behavior.

## 2. Vite 8 / Astro 7 plugins and integrations

Verified against https://vite.dev/guide/api-plugin, https://vite.dev/guide/api-environment-plugins,
https://docs.astro.build/en/reference/integrations-reference/, https://rolldown.rs/apis/plugin-api.

- **Hook lifecycle:** `options` → `buildStart` → `resolveId` → `load` → `transform` →
  `buildEnd`. In dev, `buildStart` runs **once on server start**; `transform` runs per module.
  Never treat `buildStart` as per-request state initialization. In dev, `buildEnd` is client-only
  unless `perEnvironmentStartEndDuringDev: true`.
- **`enforce` and hook `order` are separate mechanisms.** Use `enforce: 'pre'` to see raw source
  before Vite core transforms; set `transform.order: 'pre'` deliberately. Don't rely on array
  insertion order alone.
- **`resolveId` returns an id, never code.** Return `null` for ids you don't own. Virtual modules
  use the `\0` prefix (`\0virtual:example`); hooks see the decoded id, dev URLs show
  `/@id/__x00__virtual:...`. Sub-modules of real files (e.g. `.astro` script blocks) must **not**
  use `\0` — it breaks sourcemap mapping.
- **SSR guards:** `options.ssr` is deprecated in Vite 8. Use `this.environment` /
  `this.environment.config.consumer === 'server'` (Astro adds `client`, `ssr`, `prerender`,
  `astro` environments). Keep server-only modules out of client chunks; verify with a build.
- **Async fs only** in `load`/`transform`; prefer hook `filter` or early id/code checks so the
  plugin doesn't parse every module. Cache per environment, never key state on a single implicit
  environment unkeyed.
- **Sourcemaps:** any `transform` that changes code must return a map (`magic-string`
  `generateMap({ hires: true })`); all offsets refer to the original string. Rolldown validates
  maps strictly — dangling sources/names can fail the build.
- **Compiler offsets:** `@astrojs/compiler-rs` `parse()` returns **UTF-16 offsets that align with
  JS string indices** since 0.4.0 — safe for `magic-string`. The legacy Go compiler used UTF-8
  byte offsets; never feed those to `magic-string`. Add non-ASCII fixtures when changing offsets.
- **HMR:** if a transform depends on files outside the module graph (translations, config), call
  `this.addWatchFile(absolutePath)` inside the transform. Use `hotUpdate` (per-environment) rather
  than the deprecated `handleHotUpdate`; guard client HMR code with `if (import.meta.hot)`.
- **Astro integrations:** modify Vite config in `astro:config:setup` via `updateConfig`, not by
  mutating a snapshot. `config` there is pre-resolution; use `astro:config:done` for final config.
  Generate types via `injectTypes` in `astro:config:done`; generate data files in a codegen dir
  and expose them through virtual modules.
- **Rolldown/Vite 8 specifics:** all parallel hooks behave sequentially; Rolldown's internal
  TS/JSX transform runs _after_ plugin `transform`, so the plugin must handle TS/JSX itself.
  Use `build.rolldownOptions`, not the deprecated `build.rollupOptions`.

## 3. Translations

- Add a key to all three `translations/*.json` files. TypeScript reads the keys from `en.json`, and a
  key missing from another language is a type error. There is no plugin and nothing to generate.
- `.astro` files use `getT(Astro.currentLocale)` from `~/platform/i18n/catalogs`. That module holds
  every language, so browser code can't import it.
- `.astro` files pass `i18n={publicI18n(Astro.currentLocale)}` or `staffI18n(...)` to components
  wrapped in `withI18n`. Inside them, `useT()` reads the public groups and `useStaffT()` also the staff
  groups. `keys.ts` lists the groups each one gets.
- `~/platform/i18n` re-exports `localeCodes as locales`, so consumers use an array.
- Blog fields are listed twice, in `src/content.config.ts` and `.pages.yml`. Change both together.
  `draft` is per-language; `date`, `author`, `category`, `cover`, and `event` stay shared across translations.
- `.astro` files read the locale with `getLocale(Astro.url)`. `useLocale()` is a hook for components.
- **ArkType AOT trap:** do **not** define `type("string").narrow(isLocale)` in a shared module
  imported by `.astro` files (e.g. `src/platform/i18n/index.ts`). `astro build` fails with
  `styles.message reads message, which a standalone validator lacks`. Keep such schemas in the
  server schema file that uses them.

## 4. Verification checklist before reporting done

1. `mise run check`: format, lint, types, unused code, migrations, workflows, agent files and OpenTofu.
2. `mise run test`: unit, integration and browser tests.
3. `mise run build`, then assert that
   `grep -c 'No upcoming events right now' .cloudflare/output/v1/workers/default/bundle/entry.mjs` prints `0` (no UI strings in the Worker).

## 5. Coding style for readable, maintainable code

Verified against ts.dev style guide, Hono/Astro/Preact official docs, refactoring and
test-smell literature. **P0** = correctness/security, **P1** = readability, **P2** = polish.

### General TypeScript

- **[P0] DON'T** use `!`, unsafe `as`, or `@ts-ignore`; narrow with guards instead (§0).
  Prefer `const x: Foo = {...}` over `const x = {...} as Foo` — `as` hides stale fields.
- **[P0] DON'T** hide magic strings/numbers in handlers; derive them from config/enums/literal
  unions. No lint rule checks this, so it is review-enforced.
- **[P1] DO** use guard clauses and early returns; keep nesting ≤2–3 levels. Keep functions
  single-purpose and short. Oxlint doesn't count lines, so this is review-enforced.
- **[P1] DON'T** use primitive obsession or boolean traps (`fn(true, false, true)`). Use literal
  unions/branded types and named object params with destructuring.
- **[P1] DON'T** write speculative abstractions, generic factories for one call site, or deeply
  nested re-export barrels. Import from the defining module; extract only on real repetition
  (rule of three).
- **[P1] DON'T** let features import each other unless `layers` in `oxlint.config.ts` allows
  it; imports go app → features → platform. Browser code (`ui/`, `client/`) and `server/` can't
  import each other, except for types. `no-restricted-imports` enforces both by folder.
- **[P1] DO** prefer native Web/JS/platform APIs (`URL.parse`, `Map.groupBy`,
  `Uint8Array.toHex`/`toBase64`/`fromBase64`, `AbortSignal.timeout`, cached `Intl.*` in
  `~/platform/utils/format`) over ad-hoc regexes or extra dependencies.
- **[P1] DO** name reusable interfaces and helpers generically (`Ability<TAction>`, `Column<TRow>`,
  `indexBy<TItem, TKey>`).
- **[P1] DON'T** write comments that restate code or types. Use `/** JSDoc */` for exported APIs
  and `//` for non-obvious _why_.
- **[P2] DO** use `const` by default, `===`/`!==` (repo permits `== null`), `new Error(...)`, and
  named `function` declarations (`oxlint` enforces `func-style`, `curly`, `object-shorthand`,
  `prefer-template`, `array-type`, `consistent-type-definitions`, and `consistent-type-imports`).

### Hono (`src/**/server/api/**`, middleware)

- **[P0] DON'T** call `c.req.json()`/`.text()` without schema validation. Put the validator in the
  route chain (`sValidator(target, arktypeSchema, onInvalid)` from `@hono/standard-validator`) and read
  `c.req.valid('json' | 'query' | 'param' | 'header' | 'cookie')`. Validators in global `app.use`
  lose per-route type inference.
- **[P0] DON'T** re-validate already-validated data deeper in the stack; validate once at the HTTP
  boundary.
- **[P0] DO** centralize failures: throw `HTTPException`, handle in `app.onError`, return a generic
  500 for unknown errors. Never leak stack traces or DB errors into responses. `next()` never
  throws — don't wrap it in try/catch.
- **[P1] DO** order middleware deliberately (`logger → cors → auth → handler`) and always
  `await next()`.
- **[P1] DON'T** hand-roll schema parsing per handler; centralize ArkType schemas. Don't use
  promise chains in handlers (`Promise.resolve().then()` breaks Hono RPC inference) — use
  `async`/`await`.
- **[P1] DON'T** pass the whole `Context` into deep helpers; pass the narrow validated data.
  Use `c.set`/`c.var` (typed via `createMiddleware<{ Variables: ... }>`) for cross-cutting values.
- **[P1] DO** use `loadEvent` from `server/api/admin/shared.ts` on staff routes that need the event,
  after the validators. It answers 404, and `ctx.get("event")` is never null.
- **[P1] DO** guard staff routes with `requirePermission()`, and add them to `tests/integration/api/permissions.test.ts`.
  What a permission includes is in `auth/server/ability.ts`. Screens use `useCan()`; permission evaluation stays on the server.
- **[P1] DO** use `getDb(ctx)` from `~/platform/server/db/context` in routes and middleware (one
  Drizzle wrapper per D1 binding). Use `drizzle(env.DB.withSession("first-unconstrained"))` on
  public read-only routes to hit D1 read replicas.
- **[P0] DO** batch independent D1 reads/writes with `db.batch([...])` to minimize round trips, and
  **never** put `.innerJoin()` queries whose tables share column names inside `db.batch()` (D1
  batches mix up identically-named columns).
- **[P1] DO** normalize inputs inside ArkType schemas at the HTTP boundary (e.g. `emailSchema` in
  `~/platform/server/email/schema` applies `string.trim` + `string.lower`) instead of ad-hoc
  normalization helpers, and keep ArkType schemas out of attendee-downloaded modules.
- **[P1] DO** answer with the helpers in `~/platform/server/api/responses`, and limit routes with `rateLimit(policy)`.
  New public routes that cost something also go in `rate_limited_paths` in `infra/cloudflare/main.tf`.
- **[P0] DO** write only the fields a request changed. Saving a whole record puts back what someone else just removed.
- **[P0] DON'T** return staff-only or payment details from public routes. `publicForm` picks what attendees see.
- **[P1] DO** find a session and its owner in one query, by joining on `isSession()`.
- **[P1] DO** register routes that only read before `notifyAttendeeChanges`, or each read makes every open page reload.
- **[P1] DO** put rules between event fields in `validateEvent`, so creating and updating share them.
- **[P1] DO** split large `app.ts` files into route modules composed with `app.route('/x', xRoutes)`
  and export `type AppType = typeof routes` for RPC.
- **Tests:** send `Content-Type: application/json` with `app.request()`, use lowercase keys in
  `validator('header', ...)`, prefer real `app.request()` integration tests over mocks.

### Astro (`.astro` components and pages)

- **[P0] DON'T** serialize secrets or server-only modules into island props/scripts; island props
  are embedded in prerendered HTML.
- **[P1] DON'T** put business logic or large transforms in frontmatter. Keep it to imports,
  `interface Props`, and minimal data selection; move logic into testable server modules.
- **[P1] DO** declare `interface Props` and destructure from `Astro.props` with defaults.
- **[P1] DON'T** prop-drill through `.astro` layers; use slots and layouts. DON'T repeat
  `<html>/<head>/<body>` markup — centralize in a base layout.
- **[P1] DO** load data with top-level `await` in frontmatter for `output: "static"`; don't fetch
  in client-side effects (no runtime SSR here).
- **[P1] DON'T** use `is:inline` scripts/styles by default; processed `<script>` is bundled,
  typed and deduped. For repeated DOM instances use a custom element with
  `this.querySelector()`, not global `querySelectorAll`.
- **[P1] DON'T** use `<style is:global>` or inline `style={{...}}` by default — this repo uses
  Panda CSS tokens/recipes with `no-dynamic-styling`, `prefer-token`, `no-physical-properties`.
- **[P1] DO** verify `client:only="preact"` islands explicitly (§1).

### UI & design direction

- Committed direction in `DESIGN.md`: **Warm Editorial × Tactile Pass** (light mode only — warm
  cream ground `#fffaf3`, white bordered cards, terracotta primary `#b63817`, jade success, gold
  warning, `Literata` display serif + system sans, `tabular-nums` for numbers and prices).
- **[P1] DO** prefer `@quanttrinh/qui` components (`qui-button`, `qui-card`, `qui-menu`,
  `qui-tabs`, `qui-dialog`, `qui-disclosure`, `qui-input`, etc.) over inventing custom primitives.
  Use `ActionMenu` for row/item action menus and `DataTable` for tables.
- **[P1] DO** style with Panda CSS tokens and recipes (`src/platform/ui/recipes.ts`) using logical
  CSS properties only.

### Preact components

- **[P0]** hooks at top level only (§1); stable provider value; stable unique keys (no array
  indices for reorderable lists, no `key` on `<>…</>`).
- **[P1] DON'T** store derived values in state and sync with `useEffect` — compute during render
  (or `useMemo` only when expensive). DON'T reset state in an Effect when a prop changes — use a
  `key` or store the minimal representation.
- **[P1] DON'T** put event-specific logic in Effects or push child data up via
  `useEffect(onChange)`; keep it in event handlers. DON'T chain Effects that set state to trigger
  the next Effect — compute final state in the handler.
- **[P1] DO** give Effects cleanup and depend on stable values (`t`, primitives). DON'T create
  objects in render and depend on them.
- **[P1] DON'T** prop-drill deeply; lift shared state or use context for genuinely cross-cutting
  data (`useT()`). DON'T build giant components — keep JSX depth ≤8.
- **[P1] DON'T** use HOCs as a general abstraction — prefer hooks. Exception: `withI18n` is the
  accepted thin build-time bridge at island roots (§1).
- **[P1] DO** send changes with `useAction()`, which tracks the pending state, logs failures and keeps the message to show.
  Load data with `queryStore` and `readApiData`. Don't write `try`/`catch` around requests in screens.
- **[P1] DON'T** import ArkType schemas from code that attendees download. Schemas live in
  `form-schema.ts` and `server/schemas`; `form.ts` only has types.
- **[P1] DO** import `define-date-controls` only on screens with date or time pickers.
- **[P0] DO** send people to an address from a link only through `safeRedirect()`. A path such as `//example.com` leaves the site.
- **[P2] DO** import from `preact` / `preact/hooks`, use `class`, `onInput`, `Fragment key`;
  React-only APIs (`forwardRef`, `memo`, `StrictMode`, `useTransition`) are unavailable (compat off).

### Tests

- **[P1] DON'T** over-mock; mock only external boundaries (network, clock, DB) and exercise real
  code. DON'T assert mock call order or private internals — assert observable behavior.
- **[P1] DON'T** snapshot large rendered trees; snapshot small stable units and assert specific
  content/interactions elsewhere.
- **[P1] DON'T** duplicate fixtures across files or build one giant `beforeEach` fixture; use
  focused fixture factories with defaults and per-test overrides.
- **[P1] DO** prefer real integration tests with Hono `app.request()` for route behavior; reserve
  unit tests for pure logic. `restoreMocks: true` is already configured.
- **[P2] DON'T** chase 100% coverage with trivial assertions; cover meaningful branches.

### Advice that does NOT apply here

- `preact/compat` rules (`forwardRef`, `className`, React `onChange`, `memo`, `StrictMode`,
  `useTransition`, `useEffectEvent`) — compat is off.
- React 19 context semantics (`Object.is`, `<Ctx value>`) — Preact uses loose `!=` and
  `<Ctx.Provider value>`.
- `eslint-plugin-react-hooks` is not installed; hook correctness is enforced by Preact's
  positional model plus review.
- "No default exports" is false for `.tsx`/`.astro`/configs/tests — islands need default exports
  (no lint rule bans them).
- Request-time Astro features (`Astro.request`, server islands, sessions) don't apply to
  `output: "static"`, `session: false`.
- `useMemo` in `withI18n` is required for reference identity (D19), not premature
  optimization.
- The deliberate `~/platform/i18n` re-export `localeCodes as locales` is not a barrel smell to
  "fix" by reintroducing a second array.

## Sources

- Preact: https://preactjs.com/guide/v11/, /context/, /hooks/, /differences-to-react/,
  /debugging/, https://github.com/preactjs/preact (create-context.js, create-element.js,
  diff/children.js, hooks/src/index.js)
- Astro: https://docs.astro.build/en/concepts/islands/, /guides/framework-components/,
  /reference/directives-reference/, /reference/integrations-reference/, https://astro.build/blog/astro-7/
- Vite/Rolldown: https://vite.dev/guide/api-plugin, /guide/api-environment-plugins, /guide/ssr,
  /guide/migration, /guide/performance, https://rolldown.rs/apis/plugin-api,
  https://rollupjs.org/plugin-development/
