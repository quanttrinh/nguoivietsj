# Creating an event

Events are created through `POST /api/admin/events`. The request requires an authenticated
user with the `event:create` permission.

The contract is defined by ArkType in:

- `src/features/events/server/schemas/event.ts` — event, limits, location, payments
- `src/features/events/server/schemas/tickets.ts` — ticket types
- `src/features/events/server/schemas/notes.ts` — notes blocks
- `src/features/events/domain/schemas/common.ts` — localized text, URLs, timestamps
- `src/features/events/server/validation.ts` — cross-field checks

## Payload

```ts
{
  slug: string,                      // required
  eventType: string,                 // required
  editionYear: number,               // required
  title: LocalizedText,              // required
  limits: { currency: string, ... }, // required
  ticketTypes: TicketType[],         // required, at least 1

  defaultLocale?: "en" | "fr" | "vi",// default "en"
  aliases?: string[],                // default []
  summary?: LocalizedText,           // default {}
  startsAt?: string | null,          // default null (ISO timestamp)
  endsAt?: string | null,            // default null
  timezone?: string,                 // default "UTC"
  status?: "draft" | "upcoming" | "active" | "archived", // default "draft"
  enabled?: boolean,                 // default false
  registrationOpen?: boolean,        // default false
  location?: Location,               // default empty location
  payments?: Payments,               // default both disabled
  notes?: Notes,                     // default {}
}
```

`LocalizedText` is an object keyed by a supported locale (`en`, `fr`, `vi`), for example
`{ en: "Summer Picnic", fr: "Pique-nique d'été" }`. Each value is 1–500 characters and
unknown locale keys are rejected. If `defaultLocale` is given, `title[defaultLocale]` must be
non-empty.

## Field rules

| Field                              | Rules                                                                                                                                         |
| ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `slug`                             | 1–80 chars, `^[a-z0-9]+(?:-[a-z0-9]+)*$`. Must be globally unique across events **and** aliases; a collision returns `409 event_exists`.      |
| `eventType`                        | 1–40 chars, `^[a-z][a-z0-9-]*$`                                                                                                               |
| `editionYear`                      | integer 2000–2100                                                                                                                             |
| `aliases`                          | max 20 slug strings, unique, none equal to `slug`                                                                                             |
| `startsAt` / `endsAt`              | ISO parseable date string or `null`; normalized to ISO on save. Creation currently does not check `endsAt >= startsAt`; the PATCH route does. |
| `timezone`                         | 1–64 chars, must be a valid IANA zone (checked with `Intl.DateTimeFormat`)                                                                    |
| `limits.currency`                  | exactly 3 uppercase letters, must be in `SUPPORTED_CURRENCY_CODES` (e.g. `CAD`, `USD`, `VND`)                                                 |
| `limits.maxTicketsPerRegistration` | integer 0–1,000,000 or `null` (default `null`)                                                                                                |
| `limits.maxTotalTickets`           | integer 0–1,000,000 or `null` (default `null`)                                                                                                |

### `location` (optional)

- `name` ≤ 200, `address` ≤ 500
- `mapUrl`, `mapEmbedUrl`: valid `http(s)` URL or `null`

### `payments` (optional)

- `etransfer.enabled`, `etransfer.email` — email required when enabled
- `cash.enabled`, `cash.address` (≤ 40, required when enabled), `cash.mapUrl`,
  `cash.mapEmbedUrl` (http(s) or `null`)

### `notes` (optional)

Map of locale → block array (≤ 20 blocks). Block types:

- `{ type: "paragraph", text: string (≤ 1000) }`
- `{ type: "bullets", items: string[] (1–20, each ≤ 300) }`
- `{ type: "link", label: string (≤ 80), href: http(s) URL }`

### `ticketTypes[]` (1–20 entries)

| Field                | Rules                                                                         |
| -------------------- | ----------------------------------------------------------------------------- |
| `key`                | 1–64, `^[a-z][a-z0-9_]{0,63}$`, unique within the array                       |
| `label`              | `LocalizedText` (required)                                                    |
| `description`        | `LocalizedText` or `null` (default `null`)                                    |
| `priceMinor`         | integer 0–100,000,000 (cents, e.g. `2500` = $25.00)                           |
| `minPerRegistration` | integer 0–1000                                                                |
| `maxPerRegistration` | integer 0–1000 or `null` (default `null`); must be ≥ `minPerRegistration`     |
| `defaultQuantity`    | integer 0–1000; must be between `minPerRegistration` and `maxPerRegistration` |
| `capacity`           | integer 0–1,000,000 or `null` (default `null`)                                |
| `active`             | boolean                                                                       |
| `sortOrder`          | integer −1000–1000                                                            |

Cross-field violations return `400` with field paths such as `ticketTypes/0/defaultQuantity`.

## Example

```json
{
  "slug": "summer-picnic-2027",
  "eventType": "conference",
  "editionYear": 2027,
  "defaultLocale": "en",
  "aliases": ["summer-picnic"],
  "title": { "en": "Summer Picnic", "fr": "Pique-nique d'été" },
  "summary": { "en": "A day in the park." },
  "startsAt": "2027-07-10T14:00:00.000Z",
  "endsAt": "2027-07-10T20:00:00.000Z",
  "timezone": "America/Toronto",
  "status": "upcoming",
  "enabled": true,
  "registrationOpen": true,
  "limits": {
    "currency": "CAD",
    "maxTicketsPerRegistration": 6,
    "maxTotalTickets": 250
  },
  "location": {
    "name": "Trinity Bellwoods Park",
    "address": "790 Queen St W, Toronto, ON",
    "mapUrl": "https://maps.google.com/...",
    "mapEmbedUrl": null
  },
  "payments": {
    "etransfer": { "enabled": true, "email": "pay@example.com" },
    "cash": { "enabled": false, "address": null, "mapUrl": null, "mapEmbedUrl": null }
  },
  "notes": {
    "en": [
      { "type": "paragraph", "text": "Bring a blanket." },
      { "type": "bullets", "items": ["Water", "Sunscreen"] },
      {
        "type": "link",
        "label": "Directions",
        "href": "https://maps.google.com/..."
      }
    ]
  },
  "ticketTypes": [
    {
      "key": "general",
      "label": { "en": "General", "fr": "Général" },
      "description": null,
      "priceMinor": 1000,
      "minPerRegistration": 0,
      "maxPerRegistration": 4,
      "defaultQuantity": 1,
      "capacity": 100,
      "active": true,
      "sortOrder": 10
    }
  ]
}
```

## Response and errors

- Success: `201` with `{ data: { event: EventDetail } }`. The server generates the `id` as a
  UUIDv7 and stores the remaining fields.
- Schema or field violations: `400` with an error code such as `event_invalid_payload` and a
  `fields` array (for example `["timezone"]`).
- Duplicate slug or alias: `409 event_exists`.
- Extra keys are rejected by ArkType's closed object schemas.

## Form versions

Creating an event does **not** create its registration form. A new event starts without a
published form; add one with `POST /api/admin/events/:eventId/form-versions` using
`formVersionCreateSchema` from `src/features/events/server/schemas/form.ts`.
