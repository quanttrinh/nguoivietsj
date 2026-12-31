# Testing

Vitest runs three projects:

- `unit`: plain modules in Node, in `tests/unit/`
- `integration`: the API against a real local D1 database, in `tests/integration/`
- `browser`: Preact components in Chromium, in `tests/browser/`

```sh
aubr test
aube exec vitest run --project unit
```

Browser tests need `aube exec playwright install chromium` once.

## Coverage and reports

`aubr test:coverage` covers the server code with the `unit` and `integration` projects. The required percentages are in `vitest.config.ts`. CI adds a **Vitest** check with a note on each failed test, and a **vitest-reports** download.

## Fuzzing and security

- `tests/integration/api/fuzz/` sends random input to every API endpoint, and checks that nothing returns a 500 or is partly saved. A failure prints a seed that replays it. `FUZZ_RUNS` changes the default of 20 runs.
- `tests/integration/api/security/` covers headers, cross-site requests, sessions, injection, Turnstile, rate limits and guessing sign-in codes.

## Before opening a pull request

```sh
aubr codegen
aubr db:migrations
git diff --exit-code -- drizzle src/generated
aubr fmt:check
aubr lint
aubr check
aubr test
doppler run -- aubr astro build
aube exec cf deploy --prebuilt --dry-run
```

CI runs the same checks. On pull requests it only runs the tests affected by the change.
