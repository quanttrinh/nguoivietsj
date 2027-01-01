# Backend overhaul

Tracks the plan, decisions and progress for the backend and infrastructure rebuild. Update it in the same commit as the work it describes.

- **Branch:** `refactor/backend` (local, push only when asked)
- **Started:** 2026-12-30
- **Status:** qui upgrade, theme and staff sign-in done. Next is moving events to the new database
- **Constraints:** there is no live production data, so the schema and databases can be replaced freely. Everything must run on the Workers free plan

## Releases

The first release replaces the old Google registration page. Anything not listed under "After launch" is part of it.

**First release:** staff sign-in, events, registration, payments, emails, status page, check-in, event pages, event totals and export. Forms are edited as JSON.

**After launch:**

- [ ] Blog written by volunteers, as described in [Blog](#blog). It doesn't depend on the new backend
- [x] Visual form builder
- [x] Live updates
- [x] Attendees fix their email or phone, or cancel until they pay. A new email address gets the registration link, and links sent to the old one stop working
- [x] Messages to everyone, or only to people who have or haven't paid. Reminders go out a day before the event, or earlier when it has more than 80 attendees. Together they use at most 80 of the 110 daily emails, so registrations always have room
- [x] Add to calendar link
- [ ] Waitlist, only if events often sell out

## Progress

### 1. Foundation

- [x] Tables for events, slugs, ticket types, form versions, registrations, tickets and payments
- [x] Tables and shared functions for emailed codes and sessions, used by staff sign-in and the status page
- [x] Tables for emails and the audit log
- [x] Triggers for capacity, tickets sold, amount paid and check-in
- [x] Update Hono to 5 and ArkType to 3 stable
- [x] Replace `jose` with the built-in base64 methods, and `lru-cache` with the app's own cache helper
- [x] One database binding, one fresh migration and new seed data
- [x] `app.onError` with one error type and the localized JSON response
- [x] Health check that reports the database correctly

### 2. Features

Move one area at a time, with its tests. Each area holds its routes, rules and queries.

- [ ] Auth
  - [x] Staff sign-in, sign-out and session routes on the shared codes and sessions
  - [x] Give the same answer for known and unknown emails
  - [x] Hono's CSRF check and secure cookies
  - [x] Permissions for each person, as described in [Staff access](#staff-access)
  - [x] Staff list with create, edit, remove and sign out everywhere
  - [x] Small sign-in client on the existing API client
  - [x] Remove Better Auth, its adapter, schema generator and config
  - [ ] Turn on two-step verification for staff email accounts
- [x] Events, slugs and ticket types
  - [x] Cache public event pages for about 30 seconds instead of up to 5 minutes
- [x] Forms, as described in [Form engine](#form-engine)
  - [x] One format and one set of checks for the builder, JSON tab, public form and server
  - [x] Show rules, limited to earlier questions and tickets
  - [x] Edit drafts in place, and never change a published version
  - [x] Convert the sample forms, then remove groups, nested conditions and placement
- [x] Registrations and search
  - [x] Register in two database trips: load the event, tickets and form, then save. The unique indexes replace the duplicate check
- [x] Payments
  - [x] Reminder, automatic cancellation and "I've sent payment" as database functions
  - [x] Set the pay-by date at registration, and show it in emails and on the status page
  - [x] Record, change and remove payments
  - [x] Refund payments
  - [x] Staff actions: extend, cancel and restore
  - [x] Staff lists: due soon, to confirm, partly paid and refund due
  - [x] Schedule reminders and cancellation, every 5 minutes
- [x] Check-ins
- [x] Status page
- [x] Live updates
  - [x] One Durable Object per event tells open staff and status pages that something changed. It stores nothing, and sleeps while connections are idle
  - [x] Check the origin and the staff or status session before connecting
  - [x] Pages connect only while visible, reconnect after growing random delays, and load again on "changed"
  - [x] Sockets carry no data, so signing out or an event ending needs no extra step: loading again checks access
- [ ] Event pages
  - [x] One link per event in each language, such as `/vi/events/tet-2027`, with old slugs redirecting
  - [x] Title, date and image in the HTML for link previews. The Worker fills in the static page with [HTMLRewriter](https://developers.cloudflare.com/workers/runtime-apis/html-rewriter/)
  - [ ] At launch, keep only the last three rules in `public/_redirects`, which serve the staff app. The others send event pages to the old Google app and turn off the API. Then add `runWorkerFirst: ["/api/*", "/en/events/*", "/fr/events/*", "/vi/events/*"]` to `assets` in `cloudflare.config.ts`
- [x] Event totals: save registrations, tickets, attendance and money, without personal data, before old registrations are deleted
- [x] Export registrations to CSV and a printable check-in list, for admins only and recorded in the audit log
- [x] Remove the old tables, repositories, unused code and dead error branches
- [x] Lint rule for one-way imports

### 3. Emails

- [x] One email module shared by auth and events
- [x] Save the pending email in the same transaction as the registration or payment
- [x] Send it right after responding, with the status link created when sending
- [x] Job every 5 minutes that retries unsent emails, up to 20 per request to Mailtrap's batch API
- [x] Claim emails before sending by setting their next retry time, and stop after five attempts
- [x] Skip a payment reminder if the registration was paid or cancelled in the meantime
- [x] Send sign-in codes directly, with "resend" as the retry
- [x] Daily limit: at most 110 registration emails in any 24 hours, leaving 40 of Mailtrap's 150 for codes, with 10 of those for staff
- [x] Over the limit, emails wait without using up a retry. Confirmations go before reminders
- [x] Show staff how many emails are waiting or failed on each event, and what was sent on each registration
- [x] Show the status link right after registering, so a late email doesn't block anyone
- [x] Remove both queues, their consumer and the delivery table
- [ ] Check on staging that one bad address doesn't reject a whole batch
- [x] Mailtrap behind a small interface
- [x] Translate the hard-coded English, and use the registration's language. One shared template replaces six, with the wording in the app
- [x] Correct the "can be used once" wording, because the link works for 90 days

### 4. Infrastructure

- [x] Astro 7.5 and `@astrojs/cloudflare` 15, tried on a separate branch first
- [x] `cloudflare.config.ts` and `cf` in place of `wrangler.json` and Wrangler
- [x] Shared resource names in a small JSON file, because OpenTofu reads `wrangler.json` today
- [x] One D1 database with an eastern North America location hint
- [x] Remove the unused `AUTH_SESSION_KV` store
- [x] Remove `scripts/deploy.py`
- [x] Deploy order: build, verify, record a restore point, migrate, deploy, check `/api/health`
- [x] Require passing CI for production
- [x] Keep all logs and sample only traces
- [x] Give each deploy log its own name in R2
- [x] Pause to review OpenTofu plans before applying them
- [x] Document database restore
- [x] Update `getting-started.md`, `testing.md` and `backfills.md`
- [ ] Delete the old staging and production databases once the new ones work. The owner approved this
- [x] Remove the `wrangler` agent skill
- [x] mise in place of aqua: one `mise.toml` with a lock file has every tool and task, for CI, the dev container and local work. It replaces the custom registry, checksum file, checksum workflow, setup action, container file and package scripts
- [x] CI runs `check`, `test` and `build` side by side from one job definition, and one `checks` job gives the result. Workflow files are checked by arbitre and zizmor
- [x] The deploy workflow reads the Turnstile values straight from OpenTofu, so GitHub no longer needs a Doppler token that can write
- [x] Cloudflare zone policy is in the code. Only the staging emails, DNS records and the Turnstile switch are variables
- [x] The zone rate limit covers `/api/auth/sign-in` and `/api/auth/code`. The example settings still had the old sign-in addresses
- [ ] Vite stays on 8.4.5 until [Astro fixes its dev server on 8.4.6](https://github.com/withastro/astro/issues/19189). Then remove the Vite rule in `renovate.json`
- [ ] Try the new deploy and infrastructure workflows on staging. They were checked locally, not run on GitHub

### 5. Security and correctness review

Security:

- [x] The address to return to after sign-in can no longer send staff to another website
- [x] Changing an email also ends codes sent to the old address, not only links
- [x] The public event no longer includes the e-Transfer email or cash address. Attendees see them on their status page
- [x] The status page opens only with its cookie. The extra request header is gone
- [x] Saving a staff account writes only what changed, so an old page can't give back a permission someone just removed
- [x] Cloudflare's email hiding is off, because the content policy blocks the script that shows addresses again

Correctness:

- [x] Events without an end time also have their registrations removed after three months
- [x] Names such as "St. Pierre" and "Jr." are accepted
- [x] Calendar files say when they were made, as the format requires
- [x] Failed scheduled jobs log the real error
- [x] Plain sign-in opens the staff area in the same language
- [x] `mise install` works on Intel Macs

Simpler and faster:

- [x] One query instead of two finds who is signed in, on every staff and status request
- [x] A registration sends its `locale` instead of a free-form `metadata` object, and has one `emailQueued` flag instead of that plus a warning
- [x] Removed the unused coverage setup, duplicate headers and several small helpers

To decide:

- [x] Anyone who knows a staff email can use up its 10 codes for the day. People already signed in are not affected. Turnstile on the sign-in page (`POST /api/auth/code`) now prevents it
- [x] Bot Fight Mode adds [a script to every page](https://developers.cloudflare.com/cloudflare-challenges/challenge-types/javascript-detections/) that the content policy blocks. Turned off (`fight_mode` and `enable_js`), and forms keep Turnstile and rate limits
- [x] Changes to staff permissions are recorded in `staff_audit_log`
- [x] A public event without an end time comes off the public list automatically 24 hours after its start time

## Architecture

```text
Browser ─► Static Astro pages
   │
   └─► Worker /api ─► auth, events ─► D1 (one database)
            │                            │ unsent emails
            ├─► Mailtrap ◄─ 5-minute job ◄┘
            └─► one Durable Object per event ─► "changed" to open staff and status pages
```

```text
src/
  app.ts, worker.ts, maintenance.ts, jobs/, pages/   put the features together
  platform/      database, email, HTTP and rate-limit tools
  features/
    auth/
    events/
      domain/    rules and types
      server/
        db/  events/  forms/  registrations/  payments/  check-ins/  status/
```

- Imports go one way: app → `features` → `platform`. A feature may use another only when `oxlint.config.ts` lists it: events uses auth and shell, and shell uses auth.
- Routes stay thin and call functions such as `confirmPayment` and `checkIn`.
- The database records which emails are owed, so a failed send is retried from there.
- Changes are saved to D1 first, then the Durable Object sends "changed" with no personal data. Pages reload through the normal API, which checks access again. If live updates fail, pages still work and refresh when reopened.
- OpenTofu creates resources, `cf` deploys code and Doppler holds secrets.

## Data model

16 tables replace 24. All dates are UTC epoch milliseconds, and money is in minor units.

| Table                             | Purpose                                                                              | State |
| --------------------------------- | ------------------------------------------------------------------------------------ | ----- |
| `user`                            | Staff accounts and permissions                                                       | done  |
| `staff_audit_log`                 | Who changed staff permissions, and when                                              | done  |
| `staff_codes`, `staff_sessions`   | Staff sign-in                                                                        | done  |
| `events`                          | Status, dates, limits, payment hold, and JSON for text, location and payment options | done  |
| `event_slugs`                     | Main and old slugs                                                                   | done  |
| `ticket_types`                    | Price, limits, capacity, tickets sold and labels                                     | done  |
| `form_versions`                   | Form definitions, at most one published per event                                    | done  |
| `registrations`                   | Person, contact details, answers, amount due and paid, cancellation and check-in     | done  |
| `payments`                        | Money received and refunded, any number per registration                             | done  |
| `registration_tickets`            | Quantity, with price and label copied at purchase                                    | done  |
| `status_codes`, `status_sessions` | Status page access                                                                   | done  |
| `emails`                          | Pending and sent registration emails                                                 | done  |
| `messages`                        | What staff wrote to attendees                                                        | done  |
| `audit_log`                       | Who changed what, and when                                                           | done  |

A registration's state is worked out from its dates and the amount paid, never stored:

```text
awaiting payment ─► payment reported ─► partly paid ─► confirmed ─► checked in
       │                    │                │             │
       └─ overdue or staff ─┴───── staff ────┴─────────────┴─► cancelled ─► restored if tickets are left
```

A registration can skip steps, such as going straight from awaiting payment to confirmed.

Rules the database enforces:

- Public registrations can't repeat an email, or the same phone and name, within an event. Staff registrations can, and cancelled ones don't count.
- Public registrations need consent.
- An event with registrations can't be deleted.
- Deleting a registration removes its tickets, payments, emails, status access and audit entries.
- Deleting a staff account keeps payments and check-ins but clears the staff link.
- Public registrations can't exceed ticket type or event capacity.
- The amount paid is completed payments minus refunds.
- Check-in needs the full amount paid and a registration that isn't cancelled.
- A refund can't be larger than its payment, and an online payment can't be recorded twice.

The app checks per-registration ticket limits. Real payments are always recorded, even after cancellation, and then show as a refund due. Triggers keep the number of tickets sold, because adding them up on every page view would use the free daily reads.

Audit entries for changes that may not happen use `INSERT ... SELECT ... WHERE changes() > 0` in the same batch.

## Form engine

A form is one JSON document. The builder and the JSON tab edit the same document, so anything made in one can be edited in the other. Nothing is JSON-only.

```json
{
  "version": 5,
  "sections": [
    {
      "title": { "en": "Your details" },
      "questions": [
        { "type": "name" },
        { "type": "email" },
        { "type": "phone", "required": false },
        { "type": "tickets" },
        {
          "type": "select",
          "key": "tshirtSize",
          "label": { "en": "T-shirt size", "vi": "Cỡ áo" },
          "required": true,
          "options": [
            { "value": "s", "label": { "en": "Small" } },
            { "value": "m", "label": { "en": "Medium" } }
          ],
          "showWhen": [{ "ticket": "general" }]
        },
        { "type": "checkbox", "key": "volunteer", "label": { "en": "I can volunteer" } },
        {
          "type": "radio",
          "key": "shift",
          "label": { "en": "Which shift?" },
          "options": [
            { "value": "am", "label": { "en": "Morning" } },
            { "value": "pm", "label": { "en": "Afternoon" } }
          ],
          "showWhen": [{ "question": "volunteer", "is": [true] }]
        },
        { "type": "consent" }
      ]
    }
  ]
}
```

- **Built-in questions:** name, email, phone, address, tickets and consent. Name, email, tickets and consent must each appear once. Phone and address can be left out, optional or required.
- **Custom questions:** short text, long text, number, dropdown, radio, checkbox and choose several.
- **Information text:** a block with no answer, for instructions between questions.
- **Order and layout:** list order is display order. A question can be full or half width.
- **Show rules:** every rule in the list must match. A rule checks a radio, dropdown, checkbox or choose-several answer, or that at least one of a ticket is selected. It can only use questions above it.
- **Hidden questions:** never required, and their answers aren't saved.
- **Answers:** one set per registration, not per person.
- **Keys and option values:** the builder creates them from the label and keeps them when the label changes, so exports stay consistent.
- **Versions:** drafts can be edited. A published version never changes, and each registration keeps the version it used.
- **New question types:** add the settings, checks and field in one place, then the builder and JSON tab both support it.

The JSON tab stays a plain text box. ArkType can produce a JSON Schema for autocomplete in an outside editor. Checks it can't express, such as rule order, still run in the app.

## Blog

Posts are Markdown files in this repo, built into static pages with Astro content collections. Volunteers write them in Pages CMS, signing in by email without a GitHub account. The blog uses no database, API or Worker requests.

```text
Volunteer ─► Pages CMS ─► commit to GitHub ─► checks and build ─► static pages
```

- **Files:** one folder per language, such as `src/content/blog/vi/tet-2027-recap.md`. Pages CMS can't use one folder per post.
- **Shared by all languages:** date, author, category, cover image, related event and draft. The build fails if they differ between languages.
- **For each language:** title, summary, cover image description and text.
- **Categories:** News, Event recap and Culture.
- **Links:** `/vi/blog/tet-2027-recap`, the same in every language.
- **Missing translations:** other languages still list the post, labelled with the language it is written in.
- **Pages:** blog list, post, the latest three posts on the home page, link previews and an RSS feed per language.
- **Safety:** plain Markdown only, without HTML or components. Volunteers can edit only posts and their images.
- **Left out:** comments, likes and search.

Tasks:

- [x] Content collection with checked fields, and the pages above
- [x] `.pages.yml` limited to posts and their images
- [ ] Test it in Pages CMS with all three languages, once it can open the repo
- [ ] Let Pages CMS save to `main` without opening code to volunteers. Check this against the branch rules first
- [x] Deploy to production when only post files change and checks pass. This also publishes code already merged to `main`, so `main` must always be ready to release
- [x] Open a GitHub issue for the owner when a post fails to build or deploy, because volunteers won't see the error
- [x] Link to the posts in Pages CMS from the staff area, for people with the [blog permission](#staff-access)
- [x] [Short guide for volunteers](blog-guide.md): writing, translating, drafts, image descriptions, and asking before posting photos of people

## Staff access

Each person has a list of permissions. There are no roles.

| Permission                | Allows                                                                | Also includes |
| ------------------------- | --------------------------------------------------------------------- | ------------- |
| Check-in                  | See published events and check people in                              |               |
| Registrations             | Find and view registrations and activity, and register people by hand |               |
| Payments                  | Record payments and give more time to pay                             | Registrations |
| Refunds and cancellations | Refund, cancel and restore registrations                              | Registrations |
| Events                    | Create and edit events, forms and ticket types                        |               |
| Messages                  | Email the people registered for an event                              |               |
| Attendee list             | Print or download everyone registered                                 | Registrations |
| Blog                      | See the link to Pages CMS                                             |               |
| Staff accounts            | Add people and choose their permissions, which amounts to full access |               |

- **Stored** as a JSON list on the person, and read on every request, so changes apply at once. A new permission needs no migration.
- **Checked on the server only**, with [CASL](https://casl.js.org/v7/en/guide/intro). Its aliases say what each permission includes, in `src/features/auth/server/ability.ts`.
- **Screens get a plain list** of what the person can do, to show or hide buttons. CASL never reaches the browser.
- **Nobody can change their own permissions** or remove themselves, so someone can always manage staff.
- **Pages CMS has its own list of people.** Invite blog writers there too, and remove them there when they leave.

Tasks:

- [x] Replace roles with permissions, in the database, API and staff form
- [x] Give check-in staff the list of published events, with links straight to check-in
- [x] Test what every permission allows, and which one each route needs
- [x] Record permission changes in `staff_audit_log`

Left out: limits per event, and rules that depend on the data, such as "only their own events". CASL supports both on the server if they are needed.

## Decisions

| Decision                                                                   | Reason                                                                                                        |
| -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| One database instead of two                                                | D1 batches are atomic only within one database                                                                |
| One Worker                                                                 | No need found for separate releases or access                                                                 |
| Any number of payments per registration, in their own table                | Leaves room for deposits, part payments, refunds and online payments                                          |
| Payment methods checked only by the app                                    | A new method needs no migration                                                                               |
| Unpaid registrations are held for 7 days, then cancelled                   | Set per event, and can be turned off. The deadline is at least a day before the event                         |
| "I've sent payment" or any part payment stops automatic cancellation       | Payments are confirmed by hand, so the app can't tell late payment from late confirmation                     |
| One email, phone and address per registration                              | The public form never sends more                                                                              |
| Event status is draft, published or archived                               | "Upcoming" and "active" behaved the same                                                                      |
| Remove event type and edition year                                         | Only used in admin screens and one uniqueness rule                                                            |
| Check-in stored on the registration                                        | There is at most one. The audit log keeps history                                                             |
| One form document for the builder and JSON                                 | Two formats would drift apart and lose changes                                                                |
| Simple show rules instead of nested conditions                             | The builder can show every rule, and circular rules can't happen                                              |
| Move buttons instead of a drag-and-drop library                            | They work by keyboard and touch with no new dependency                                                        |
| Stay on Mailtrap's free plan with a daily limit in the app                 | It allows 150 emails a day, and a paid registration needs about two                                           |
| Check in a whole registration at once                                      | Families rarely arrive separately                                                                             |
| Smaller first release                                                      | Replaces the Google page sooner, and a real event shows what matters next                                     |
| Blog posts as files in the repo, edited in Pages CMS                       | No editor, image upload or page rendering to build and maintain. The posts stay ours if the editor shuts down |
| Staff area as one app, public pages static                                 | Staff screens share data, sign-in and navigation. Public pages need fast loading and search results           |
| `preact-iso` for staff links                                               | Small, and maintained by the Preact team                                                                      |
| Keep Panda and Preact                                                      | qui is built for Panda, and a new framework would add work without fixing the problems                        |
| Direct search with `instr()` instead of a search table                     | Simpler, and D1 limits `LIKE` patterns to 50 bytes                                                            |
| Audit payments, check-ins, event edits, form publishing and ticket changes | Only payments were covered                                                                                    |
| Durable Objects only for live updates                                      | D1 already prevents overselling, and events need its links, reports and shared transactions                   |
| Hibernating WebSockets for live updates instead of SSE                     | An open SSE stream keeps the Durable Object running and uses the free daily allowance                         |
| Live updates for staff screens and the status page, not public event pages | Both use the same Durable Object. Public pages are cached for about 30 seconds instead                        |
| No joined reads inside a D1 batch                                          | D1 mixes up joined columns that share a name, which broke every event email in a test                         |
| No email queue                                                             | D1 already records unsent emails. Queued messages expire after 24 hours on the free plan                      |
| No Workers Cache                                                           | It would count free page and image requests towards the daily limit                                           |
| Sign-in codes are sent directly                                            | They expire too quickly for retries to help                                                                   |
| Staff sign in with an emailed code only                                    | Simplest option, and how the app works today. Whoever controls the inbox controls the account                 |
| No passwords                                                               | They need hashing in a Durable Object on the free plan, plus reset and change screens                         |
| Our own small module instead of Better Auth                                | The app uses little of it, and it is over half of the API bundle. Security fixes become our job               |
| No Cloudflare Access for staff sign-in                                     | Too restrictive                                                                                               |
| Keep Hono, ArkType, Drizzle and `uuid`                                     | They fit the design                                                                                           |
| Stay on Drizzle 1.0 rc.6                                                   | Going back to 0.45 would mean rewriting code twice                                                            |
| No Effect, logging library or WebSocket library                            | Built-in features are enough                                                                                  |
| Keep API responses the same where possible                                 | The current frontend keeps working until its own overhaul                                                     |

## Problems this fixes

| Problem                                                            | How it was found |
| ------------------------------------------------------------------ | ---------------- |
| A failed database call returns plain text, not the JSON error      | Reproduced       |
| A registration is saved but its email is lost if the queue is down | Reproduced       |
| Removing a payment can leave no audit entry                        | Reproduced       |
| The health check reports both databases down when one fails        | Reproduced       |
| Contact changes scan the whole search table                        | Measured         |
| Searching "Duc" doesn't find "Đức"                                 | Reproduced       |
| Status links with tokens sit in queue messages                     | Read in code     |
| Production logs are sampled at 20%                                 | Read in config   |
| The database is migrated before the build is checked               | Read in workflow |

## Test results

- **Baseline:** 848 unit and integration tests pass on `main` without the private qui packages.
- **After the qui upgrade:** 894 unit and integration tests, the browser test, lint, types, `astro check` and the build pass. In Chrome, sign-in, registration, both dialogs and a payment work against local D1.
- **After the new sign-in:** 778 unit and integration tests pass. The total is lower because the tests for Better Auth and its build plugin are gone. In Chrome, wrong and correct codes, sign-out, adding a user and "Sign out everywhere" work.
- **After moving everything to one database:** 701 unit and integration tests, the browser test, lint, types, `astro check` and the build pass. The old queue, email ledger and repository tests are gone. In Chrome, registering, both emails, recording a payment, check-in, the status link and the activity list work.
- **Updated Hono, ArkType and Better Auth:** the same 848 tests pass without code changes. Lint and build are still to run.
- **Draft model in local D1:** duplicates, sold-out tickets, repeat check-ins and rollback behaved correctly. With about 5,000 registrations, search took 2 ms and removing them all took 2.1 s.
- **Committed tables:** the generated migration applies in local D1. 18 tests cover holds, capacity and registration rules.
- **Tickets left, with 1,000 registrations:** reading the stored count takes 1 row, and adding tickets up takes about 2,000.
- **After the security review:** 692 unit and integration tests and the browser test pass. In Chrome, sign-in, registering, changing an email, cancelling, payments, tickets and messages work.
- **Codes and sessions in local D1:** 14 tests pass. With 50 guesses at once, only five are checked.
- **Password hashing, not used now, on Cloudflare, in a free temporary account:** scrypt at the OWASP settings passed all 350 requests in a Durable Object, typically in 0.4 to 0.5 s. In a plain Worker, 112 of 160 passed. If the Durable Object route stops working, hash in the browser and store a keyed hash.

- **After the second simplification:** 681 unit and integration tests, the browser test, all checks and the build pass. The total is lower because the tests of removed helpers are gone. In Chrome and phone-size WebKit, sign-in, registration, messages, payments, cancelling, ticket types and both form editors work.

The API tests change with the schema. Each step should end with the full suite passing.

## Open items

- [x] Update `pnpm-lock.yaml` for the private qui package. A frozen install with the project's `aube` version passes
- [ ] Before deploying: rename `BETTER_AUTH_SECRET` to `AUTH_SECRET` in Doppler, and remove `AUTH_PASSWORD_CONFIG`
- [ ] Before deploying: apply `infra/mailtrap` to publish the shared email template. No email is sent, including sign-in codes, until `MAILTRAP_TEMPLATE` is set
- [ ] Before deploying: compare the OpenTofu plan with the zone. Rate limits, HSTS, Turnstile and bot settings in `TERRAFORM_TFVARS` are no longer read
- [ ] Before deploying: apply `infra/cloudflare` to create the new databases. It stops managing the old databases, store and queues without deleting them. Delete them by hand once the new ones work
- [x] Attendees don't see staff payment notes. The status page receives only the payment method and date
- [x] Phone numbers: the form formats Canadian and US numbers and accepts others after `+`. The Worker checks them with `libphonenumber-js` and stores one format
- [ ] Load test on staging before a large event

## Later

- **Date questions** would use the browser's date input and save a plain date with no time zone, such as `2027-07-01`.
- **File upload questions** would keep files in a private R2 bucket and only a reference in the answers. Decide on allowed types, size limits, who can open files, when they are deleted, and cleanup of uploads that were never submitted.
- **Online payments** would use the provider's hosted page and a verified webhook. Decide what happens when a checkout is still open at the deadline.
- **Passkeys for admins** would resist fake sign-in pages and avoid waiting for email.
- **Cloudflare Email Sending** isn't an option for now, because emailing attendees needs the paid plan.
- **Smart Placement** needs steady traffic from several locations.
- **`@cloudflare/vitest-plugin`** for tests inside the Workers runtime. The Durable Object is about 20 lines, so the browser checks cover it for now.

## Frontend overhaul

The look in the event page and check-in mockups is approved: terracotta event header with a photo and serif title, tickets, form and total in one white panel, a fixed register bar on phones, and plain compact staff screens.

### 1. Upgrade qui

On the same branch as everything else. Behaviour stays the same.

- [x] Pin `1.0.0-rc.2`, and remove `@quanttrinh/qui-unplugin` and `Qui.vite()`. Load components with `@quanttrinh/qui/loader`
- [x] Remove the `theme.css` link. `app.css` already imports `styles.css`, which now holds the theme, and stays the one `data-qui-styles` stylesheet
- [x] Add the Astro types beside the Preact ones
- [x] Render components in the built HTML with a build step (`plugins/qui-ssr.ts`), so they are styled before JavaScript loads and the 550 KB renderer stays out of the Worker
- [x] Remove `QuiFormRuntime.astro`. `qui-button` now submits forms itself
- [x] Two dialogs: drop `qui-dialog-content`, use `closedby="closerequest"`, and replace the two `qui-icon` elements with `<svg>`
- [x] 10 number fields become `qui-number-input`, with `integer` for whole numbers and `no-grouping` for the year
- [x] Checkbox, radio and select text moves into content and slots
- [x] Define form controls before Preact renders them (`define-form-controls.ts`). The loader alone runs too late, and starting values were lost
- [x] Prerendered inputs use attribute names such as `max-length`, because hydration doesn't set properties
- [x] Forms keep using the browser's own `reportValidity()`, so no shared `invalid` handler is needed
- [x] Check `::part()` styles and the fixed light colours against the new design

### 2. Styling

qui supplies controls and colours, a small set of shared app components supplies layout, and pages only arrange them.

```text
qui controls and theme ─► src/platform/ui components ─► pages
```

- [x] Shared components: page header, panel, section, form field, notice, action row, table, empty state and confirmation dialog. Use `qui-card`, `qui-field` and `qui-dialog` inside them where they fit
- [x] Replace the copied styles. Panels, fields, notices and action rows are each defined several times, and the table styles are defined twice
- [x] Panda recipes for variants such as notice tone and panel size. Page files keep only layout
- [x] Set the theme in `panda.config.ts` under `html:root`, so it wins over qui's `:root`. `app.css` is only the entry point for qui's stylesheet and Panda's layers. The seed alone gives a muted brick, so the brand colours stay as overrides
- [x] Headings in Literata through Astro's font support, because the old serif lacked some Vietnamese letters
- [x] Remove the unused brand palettes. Only two of their colours are used
- [x] 10 text sizes in place of more than 20
- [x] One table that turns into cards on phones with CSS, instead of building both versions
- [x] Light mode only
- [x] `/en/components` shows every shared component and state in development. It isn't built or published
- [x] Event page in the approved design, with tickets, form and total in one panel and a register bar on phones. The photo waits for a photo field on events

### 3. Structure

Public pages stay static with small interactive parts. The staff area becomes one app, because its 15 event pages are really screens sharing the same data.

- [x] One staff app per language with `preact-iso`, Preact's own router, loading each screen when it is opened
- [x] Real links, such as `/en/admin/events/<id>/check-in`, served by one static page through a `200` rule in `_redirects`, without using Worker requests
- [x] One place for the sign-in check, header, breadcrumbs, page title and errors
- [x] Remove what the separate pages needed: shared title store, title loader, refresh button and sign-in gate
- [x] After a change, refresh everything cached for that event with one rule, instead of a hand-kept list for each action
- [x] The browser's own page transitions in place of Astro's `ClientRouter`, which also removes `router-links.ts` and most of the Turnstile code. The rule is inline in the page, because Chrome ignores it in the stylesheet
- [x] Remove `module-preloads.ts`. On a slow phone connection, content now shows 0.3 to 0.4 seconds sooner, and pages can be used 0.1 to 0.45 seconds later
- [x] Check-in screen in the approved design: the camera stays on, unpaid people show what they owe, and staff can record cash and check in at once. A new `check-ins` endpoint gives counts and search to people who may only check in
- [x] Group files by task: `events/public` for list, registration and status, and `events/staff` for the staff app

### Tooling

- [x] Lint uses oxlint's `correctness`, `suspicious`, `pedantic` and `perf` groups plus typescript-eslint's strict rules, in place of every rule with about 50 exceptions. Unused suppressions are errors
- [x] Native `no-restricted-imports` rules by folder, in place of a custom lint plugin and a marker comment in every file
- [x] oxfmt defaults with import sorting
- [x] One TypeScript config for the browser, server and tests, checked by `astro check`
- [x] knip finds unused files, exports and packages
- [x] Vitest's own GitHub report, in place of JUnit, HTML and a third-party action
- [x] Remove the 1,090-line translation plugin and its generated files. TypeScript now reads the keys from `translations/*.json`, and a missing translation is a type error. Paraglide, the best-maintained library, still [sends every language to the browser with Astro](https://github.com/opral/paraglide-js/issues/88)

### Smaller code and pages

- [x] Attendees no longer download the form validator or date pickers: the registration page has 101 KB of compressed JavaScript instead of 118 KB
- [x] Split the 1,075-line staff API file by topic. One `loadEvent` step finds the event or answers 404
- [x] Creating and updating an event share the same rules. An event that ends before it starts is now refused, instead of failing with a server error
- [x] One ticket check for the public form and staff, in place of two sets of options
- [x] The messages screen updates by itself once emails are sent
- [x] Four database commands in one small file, in place of the runner, backfills and schema comparison. Example data is typed code instead of JSON
- [x] One `useAction()` for saving and showing errors, in place of a copy in ten screens. A payment that fails now says so inside its dialog
- [x] Removed the wrappers around logging, caching, QR drawing, validation and response building. The libraries and browser already do these
- [x] One rate-limit function with a short policy per route
- [x] `jiti`, which drizzle-kit already installs, runs the database commands, in place of our own loader. One `src/env.d.ts` in place of four type files
- [x] Security headers are a plain `public/_headers` file and Astro settings, in place of a plugin. `plugins/qui-ssr.ts` is the only plugin left
- [x] The stylesheet was checked and left alone: 14 of its 774 classes are unused in the build, for blog pages without posts yet

### 4. Improve the screens

- [x] Date and time pickers for event start and end, in the event's time zone instead of the browser's. `@internationalized/date` converts the times, because Safari only gained the built-in `Temporal` in December 2026
- [x] `qui-otp-input` for sign-in and status codes
- [x] `required` and `readOnly` go on `qui-field`. Qui ignores them on a control inside a field, so several staff forms did not check required fields
- [x] Shared confirmation dialog in place of browser confirmation boxes
- [x] Split `EventForm.tsx` and `AdminUsers.tsx`. Cloning an event now uses the new address typed in the form

### 5. With the new backend

- [x] Email-only sign-in, and no password field in the staff list
- [x] New API fields: event status, payments, pay-by date, and one email, phone and address per registration in place of a list of contacts
- [x] Public form on the new form format
- [x] Preact 11.3 and Panda 2.8, the latest versions
- [ ] TypeScript 7, once Astro and `@astrojs/check` accept it. Both still require version 6
- [x] Form builder with a JSON tab and live preview
  - [x] Add, edit, copy, remove and move questions and sections, by mouse and keyboard
  - [x] Settings for each question type, labels in each language, and show rules
  - [x] Show errors on the matching question in the builder, or by path in JSON
  - [x] Import and export by copying and pasting in the JSON tab

### Checks for each step

- [x] Types, lint, tests and build pass
- [x] No console errors, rendering warnings or unstyled flash on a hard reload
- [x] Forms submit, reset and validate. Dialogs and selects work by mouse and keyboard
- [x] Every page fits on phone and desktop in all three languages
- [x] Focus, disabled and error states look right. Error messages are checked in all three languages
- [x] The site works in WebKit, Safari's engine
- [ ] Try the site on a real iPhone and Android phone, including the check-in camera

## References

- Blog: [Astro content collections](https://docs.astro.build/en/guides/content-collections/), Pages CMS [collaborators](https://pagescms.org/docs/guides/collaborators/) and [languages](https://pagescms.org/docs/configuration/localization/)
- Mailtrap: [plan limits](https://mailtrap.io/pricing/), [batch sending](https://docs.mailtrap.io/developers/email-sending/transactional/batch-send-emails)
- Staff app: [preact-iso](https://github.com/preactjs/preact-iso), [`_redirects` rules](https://developers.cloudflare.com/workers/static-assets/redirects/)
- qui: [release notes](https://github.com/quanttrinh/qui/blob/main/packages/qui/CHANGELOG.md), [server rendering example](https://github.com/quanttrinh/qui/blob/main/apps/site/src/middleware.ts)
- D1: [batches](https://developers.cloudflare.com/d1/worker-api/d1-database/), [limits](https://developers.cloudflare.com/d1/platform/limits/), [location](https://developers.cloudflare.com/d1/configuration/data-location/), [restore](https://developers.cloudflare.com/d1/reference/time-travel/)
- [Durable Objects: when to use them](https://developers.cloudflare.com/durable-objects/best-practices/rules-of-durable-objects/)
- [Durable Objects: WebSocket hibernation](https://developers.cloudflare.com/durable-objects/best-practices/websockets/)
- [`cloudflare.config.ts`](https://developers.cloudflare.com/cf/projects/cloudflare-config/) and [`cf` 1.0](https://developers.cloudflare.com/changelog/post/2026-12-08-general-availability/)
- [Astro Cloudflare adapter 15](https://github.com/withastro/astro/releases/tag/@astrojs/cloudflare@15.0.0)
- [Workers best practices](https://developers.cloudflare.com/workers/best-practices/)
- [Workers Vitest integration](https://developers.cloudflare.com/workers/testing/vitest-integration/)
- [Lucia's session example](https://github.com/lucia-auth/lucia/blob/main/code/auth_session.ts)
- Hono: [best practices](https://hono.dev/docs/guides/best-practices), [version 5 migration](https://hono.dev/docs/guides/migrating-to-v5)
- [Drizzle 1.0 upgrade](https://orm.drizzle.team/docs/upgrade-v1)
- [Cloudflare Email Service](https://developers.cloudflare.com/email-service/)
