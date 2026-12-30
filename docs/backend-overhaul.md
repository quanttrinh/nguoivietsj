# Backend overhaul

Tracks the plan, decisions and progress for the backend and infrastructure rebuild. Update it in the same commit as the work it describes.

- **Branch:** `refactor/backend` (local, push only when asked)
- **Started:** 2026-12-30
- **Status:** step 1 in progress
- **Constraints:** there is no live production data, so the schema and databases can be replaced freely. Everything must run on the Workers free plan

## Progress

### 1. Foundation

- [x] Tables for events, slugs, ticket types, form versions, registrations, tickets and payments
- [ ] Tables for status codes, status sessions, emails and the audit log
- [ ] Capacity trigger
- [ ] Update Hono to 5, ArkType to 3 stable and Better Auth to 1.7.32
- [ ] Replace `jose` with the built-in base64 methods, and list `lru-cache` in `package.json`
- [ ] One database binding, one fresh migration and new seed data
- [ ] `app.onError` with one error type and the localized JSON response
- [ ] Health check that reports the database correctly

### 2. Features

Move one area at a time, with its tests. Each area holds its routes, rules and queries.

- [ ] Auth
  - [ ] Password, then an emailed code, for every staff account
  - [ ] Replace the `emailOTP` plugin with `twoFactor`, because `emailOTP` allows sign-in without a password
  - [ ] Block the endpoints that turn the second step on or off
  - [ ] Hash passwords with built-in scrypt at the OWASP settings, inside a Durable Object
  - [ ] Rate limit password attempts before hashing
  - [ ] Change password page that asks for the current password and signs out other devices
  - [ ] Sign the person out everywhere when an admin sets their password
- [ ] Events, slugs and ticket types
- [ ] Forms
- [ ] Registrations and search
- [ ] Payments
- [ ] Check-ins, with live counts
- [ ] Status page
- [ ] Remove the old tables, repositories, unused code and dead error branches
- [ ] Lint rule for one-way imports

### 3. Emails

- [ ] One email module shared by auth and events
- [ ] Save the pending email in the same transaction as the registration or payment
- [ ] Frequent job that requeues unsent emails
- [ ] Queue messages that carry only IDs, with the status link created when sending
- [ ] Mailtrap behind a small interface
- [ ] Translate the hard-coded English, and use the registration's language
- [ ] Correct the "can be used once" wording, because the link works for 90 days

### 4. Infrastructure

- [ ] Astro 7.5 and `@astrojs/cloudflare` 15, tried on a separate branch first
- [ ] `cloudflare.config.ts` and `cf` in place of `wrangler.json` and Wrangler
- [ ] Shared resource names in a small JSON file, because OpenTofu reads `wrangler.json` today
- [ ] One D1 database with an eastern North America location hint
- [ ] Remove the unused `AUTH_SESSION_KV` store
- [ ] Remove `scripts/deploy.py`
- [ ] Deploy order: build, verify, record a restore point, migrate, deploy, check `/api/health`
- [ ] Require passing CI for production
- [ ] Keep all logs and sample only traces
- [ ] Give each deploy log its own name in R2
- [ ] Pause to review OpenTofu plans before applying them
- [ ] Document database restore
- [ ] Update `getting-started.md`, `testing.md` and `backfills.md`
- [ ] Delete the old databases, only after the owner confirms staging and production can be wiped

## Architecture

```text
Browser ─► Static Astro pages
   │
   └─► Worker /api ─► auth, events ─► D1 (one database)
            │                            │ emails still owed
            │         frequent job ◄─────┘
            │              └─► queue ─► same Worker ─► Mailtrap
            ├─► one Durable Object per event ─► live check-in counts
            └─► Durable Object ─► password hashing
```

```text
src/
  server/        app, onError, worker, cron and queue wiring
  platform/      database, email, HTTP and rate-limit tools
  features/
    auth/
    events/
      domain/    rules and types
      server/
        db/  events/  forms/  registrations/  payments/  check-ins/  status/
```

- Imports go one way: `server` → `features` → `platform`. Features never import each other.
- Routes stay thin and call functions such as `confirmPayment` and `checkIn`.
- The database records what must happen. The queue only delivers it.
- A check-in is saved to D1 first, then the Durable Object broadcasts the new count. Phones reload the count from D1 when they reconnect.
- OpenTofu creates resources, `cf` deploys code and Doppler holds secrets.

## Data model

15 tables replace 24. All dates are UTC epoch milliseconds, and money is in minor units.

| Table                                        | Purpose                                                                | State  |
| -------------------------------------------- | ---------------------------------------------------------------------- | ------ |
| `user`, `session`, `account`, `verification` | Better Auth                                                            | exists |
| `events`                                     | Status, dates, limits, and JSON for text, location and payment options | done   |
| `event_slugs`                                | Main and old slugs                                                     | done   |
| `ticket_types`                               | Price, limits, capacity and labels                                     | done   |
| `form_versions`                              | Form definitions, at most one published per event                      | done   |
| `registrations`                              | Person, contact details, answers, amount due and check-in              | done   |
| `registration_tickets`                       | Quantity, with price and label copied at purchase                      | done   |
| `payments`                                   | At most one per registration                                           | done   |
| `status_codes`, `status_sessions`            | Status page access                                                     | to do  |
| `emails`                                     | Pending and sent registration emails                                   | to do  |
| `audit_log`                                  | Who changed what, and when                                             | to do  |

Rules the database enforces:

- Public registrations can't repeat an email, or the same phone and name, within an event. Staff registrations can.
- Public registrations need consent.
- An event with registrations can't be deleted.
- Deleting a registration removes its tickets, payment, emails, status access and audit entries.
- Deleting a staff account keeps payments and check-ins but clears the staff link.
- Public registrations can't exceed ticket type or event capacity (to do).

The app checks per-registration ticket limits. Ticket totals are added up when needed instead of being stored.

Audit entries for changes that may not happen use `INSERT ... SELECT ... WHERE changes() > 0` in the same batch.

## Decisions

| Decision                                                                   | Reason                                                                                              |
| -------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| One database instead of two                                                | D1 batches are atomic only within one database                                                      |
| One Worker                                                                 | No need found for separate releases or access                                                       |
| One payment per registration                                               | Matches how the app works today. Deposits and partial refunds would need a new table design         |
| One email, phone and address per registration                              | The public form never sends more                                                                    |
| Event status is draft, published or archived                               | "Upcoming" and "active" behaved the same                                                            |
| Remove event type and edition year                                         | Only used in admin screens and one uniqueness rule                                                  |
| Check-in stored on the registration                                        | There is at most one. The audit log keeps history                                                   |
| Direct search with `instr()` instead of a search table                     | Simpler, and D1 limits `LIKE` patterns to 50 bytes                                                  |
| Audit payments, check-ins, event edits, form publishing and ticket changes | Only payments were covered                                                                          |
| Durable Objects only for live counts and password hashing                  | D1 already prevents overselling, and the free plan gives a Worker only 10 ms of CPU                 |
| Sign-in codes go straight to the queue                                     | They expire too quickly for retries to help                                                         |
| Staff sign in with a password, then an emailed code                        | Two separate steps, so a stolen inbox isn't enough                                                  |
| Only an admin or the signed-in person can change a password                | An emailed reset would let anyone with the inbox skip the password                                  |
| Keep Better Auth instead of a small module                                 | It covers this sign-in flow with settings, and a custom module would mean owning the security fixes |
| No Cloudflare Access for staff sign-in                                     | Too restrictive                                                                                     |
| Keep Hono, ArkType, Better Auth, Drizzle and `uuid`                        | They fit the design                                                                                 |
| Stay on Drizzle 1.0 rc.6                                                   | Going back to 0.45 would mean rewriting code twice                                                  |
| No Effect, logging library or WebSocket library                            | Built-in features are enough                                                                        |
| Keep API responses the same where possible                                 | The current frontend keeps working until its own overhaul                                           |

## Problems this fixes

| Problem                                                            | How it was found |
| ------------------------------------------------------------------ | ---------------- |
| A failed database call returns plain text, not the JSON error      | Reproduced       |
| A registration is saved but its email is lost if the queue is down | Reproduced       |
| Removing a payment can leave no audit entry                        | Reproduced       |
| The health check reports both databases down when one fails        | Reproduced       |
| Contact changes scan the whole search table                        | Measured         |
| Searching "Duc" doesn't find "Đức"                                 | Reproduced       |
| Some foreign phone numbers become Canadian ones                    | Read in code     |
| Status links with tokens sit in queue messages                     | Read in code     |
| Production logs are sampled at 20%                                 | Read in config   |
| The database is migrated before the build is checked               | Read in workflow |

## Test results

- **Baseline:** 848 unit and integration tests pass on `main` without the private qui packages.
- **Updated Hono, ArkType and Better Auth:** the same 848 tests pass without code changes. Lint and build are still to run.
- **Draft model in local D1:** duplicates, sold-out tickets, repeat check-ins and rollback behaved correctly. With about 5,000 registrations, search took 2 ms and removing them all took 2.1 s.
- **Committed tables:** the generated migration applies, and the main rules pass in local D1.
- **Password and emailed code in Better Auth 1.7.32:** sign-in, password changes, admin resets and the five-guess limit work with settings only. Sessions stay active after an admin reset, so the app must revoke them.
- **Password hashing on Cloudflare, in a free temporary account:** scrypt at the OWASP settings passed all 350 requests in a Durable Object, typically in 0.4 to 0.5 s. In a plain Worker, 112 of 160 passed. If the Durable Object route stops working, hash in the browser and store a keyed hash.

The API tests change with the schema. Each step should end with the full suite passing.

## Open items

- [ ] Repeat the password hashing test on the project's own Cloudflare account
- [ ] Doppler and access to the private qui package on the Mac, needed for lint, `astro check` and the build
- [ ] Decide on `libphonenumber-js` for phone numbers
- [ ] Load test on staging before a large event

## Later

- **Cloudflare Email Sending** isn't an option for now, because emailing attendees needs the paid plan.
- **Smart Placement** needs steady traffic from several locations.
- **`@cloudflare/vitest-plugin`** for tests of the API and Durable Object inside the Workers runtime. Add it with the live counts.

## Frontend overhaul

Waits for `@quanttrinh/qui@1.0.0-rc.1`.

- [ ] Move to qui 1.0: `/loader`, one shared stylesheet, SSR middleware and the Preact and Astro types
- [ ] Replace the 10 number inputs with `qui-number-input`
- [ ] Update dialogs, checkbox labels, select placeholders and the password field
- [ ] One shared `invalid` handler for the three forms
- [ ] Adopt the new API fields: event status, single contacts and live check-in counts
- [ ] Reduce the form engine's show/hide rules to single conditions
- [ ] Split `EventForm.tsx` and `AdminUsers.tsx`
- [ ] Update Preact, Panda and TypeScript 7
- [ ] Optional: date and time pickers, `qui-dialog` for confirmations, `qui-otp-input` for the login code

## References

- D1: [batches](https://developers.cloudflare.com/d1/worker-api/d1-database/), [limits](https://developers.cloudflare.com/d1/platform/limits/), [location](https://developers.cloudflare.com/d1/configuration/data-location/), [restore](https://developers.cloudflare.com/d1/reference/time-travel/)
- [Durable Objects: when to use them](https://developers.cloudflare.com/durable-objects/best-practices/rules-of-durable-objects/)
- [`cloudflare.config.ts`](https://developers.cloudflare.com/cf/projects/cloudflare-config/) and [`cf` 1.0](https://developers.cloudflare.com/changelog/post/2026-12-08-general-availability/)
- [Astro Cloudflare adapter 15](https://github.com/withastro/astro/releases/tag/@astrojs/cloudflare@15.0.0)
- [Workers best practices](https://developers.cloudflare.com/workers/best-practices/)
- [Workers Vitest integration](https://developers.cloudflare.com/workers/testing/vitest-integration/)
- [Durable Object limits](https://developers.cloudflare.com/durable-objects/platform/limits/)
- [OWASP password storage](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html)
- [Better Auth two-factor](https://better-auth.com/docs/plugins/2fa)
- Hono: [best practices](https://hono.dev/docs/guides/best-practices), [version 5 migration](https://hono.dev/docs/guides/migrating-to-v5)
- [Drizzle 1.0 upgrade](https://orm.drizzle.team/docs/upgrade-v1)
- [Cloudflare Email Service](https://developers.cloudflare.com/email-service/)
