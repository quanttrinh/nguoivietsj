# Testing

Vitest runs three projects:

- `unit`: plain modules in Node, in `tests/unit/`
- `integration`: the API against a real local D1 database, in `tests/integration/`
- `browser`: Preact components in Chromium, in `tests/browser/`

```sh
mise run test
vitest run --project unit
```

`mise run setup` installs the browser.

## Coverage and reports

`vitest run --project unit --project integration --coverage` covers the server code with the `unit` and `integration` projects.

## Fuzzing and security

- `tests/integration/api/fuzz/` sends random input to every API endpoint, and checks that nothing returns a 500 or is partly saved. A failure prints a seed that replays it. `FUZZ_RUNS` changes the default of 20 runs.
- `tests/integration/api/security/` covers headers, cross-site requests, sessions, injection, Turnstile, rate limits and guessing sign-in codes.

## Before opening a pull request

```sh
mise run check
mise run test
mise run build
```

CI runs the same three.
