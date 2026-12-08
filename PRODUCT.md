# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- Vietnamese families, individuals, students, and newcomers in Saint John, New Brunswick.
- Community members and allies who want to find gatherings, celebrate Vietnamese culture, and stay connected.
- Event attendees who need to register, pay, and check in without friction.
- Volunteer organizers and staff who publish events and manage registrations.

## Product Purpose

The Greater Saint John Vietnamese Association's public site is the community's front door. It welcomes people into the local Vietnamese community, explains what the association does, and makes the next community event easy to find and register for. Success means a first-time visitor understands who this community is and a ready visitor can register in one clear path.

## Positioning

A local, relationship-first Vietnamese community association — not a generic event platform. The site joins cultural belonging to practical event registration for Saint John.

## Operating Context

- Community gatherings, Tết celebrations, and family-oriented events in Saint John.
- Public registration with ticket selection, e-transfer or cash payment, and QR check-in.
- The site is available in English, French, and Vietnamese, with the locale in the URL.
- The public events section is temporarily handed off to the old Google Apps Script registration page; the new API and staff pages are disabled until the events engine is ready.
- The site is a static Astro build served on Cloudflare Workers, with Preact islands and Panda CSS.

## Capabilities and Constraints

- Static, prerendered pages; no runtime sessions or server-side rendering for public pages.
- Three complete locales: en, fr, vi.
- Existing event engine supports registration, payments, status lookup, and staff check-in.
- The temporary events handoff and disabled API/admin surfaces are deployment-time configuration, not permanent product behavior.
- No current photo library, testimonials, sponsor logos, or confirmed next-event details are available in the repository. Do not invent them for production; mark illustrative placeholders clearly.

## Brand Commitments

- Name: Greater Saint John Vietnamese Association; short brand: Người Việt SJ.
- Existing logo: red maple leaf and "SAINT JOHN" wordmark, paired with the association name.
- Voice: warm, welcoming, community-first, proud of Vietnamese heritage, grounded in Saint John.
- Existing palette: warm cream surfaces, terracotta primary, jade tertiary, gold secondary; serif display type.
- Multilingual by default; English, French, and Vietnamese are first-class.

## Evidence on Hand

- `src/assets/logo.png` and `src/assets/favicon.png`.
- Existing public copy in `translations/en.json`, `fr.json`, and `vi.json` for the home page, events, and registration.
- A working event engine and registration flow in the codebase.
- No real event photography, attendee quotes, sponsor marks, or next-event facts are present.

## Product Principles

1. Registration first: the next event and its registration action should be unmistakable.
2. Belonging before marketing: show the community as people and neighbours, not as a brand campaign.
3. Local and specific: Saint John, Vietnamese culture, and real community rhythms beat generic event-site language.
4. Multilingual clarity: every locale gets the same hierarchy and the same easy path to register.
5. Honest in transition: while the events engine is being finished, do not promise features or content the site cannot yet deliver.
