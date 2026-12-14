# Laundry 101

A small site for booking a 15-minute household lesson. A guest picks one open time, optionally leaves a US mobile number, and gets a private page at `/booked/<token>` to view or change that time. Two guests cannot hold the same slot.

The names, place, dates, domain, database, and assistant webhook are configuration. The copy in this repository uses sample values (`Alex`, `the household`) so the project can be published without a real household in it.

## Architecture

The browser is a React app. It talks only to this app's API. It never sees the webhook URL or the webhook secret, and it never calls the assistant itself.

```
browser
  |  GET /api/slots
  |  POST /api/bookings
  |  GET /api/bookings/:token
  v
Cloudflare Worker (Hono)
  |-- honeypot, rate limit, name, phone, and slot checks
  |-- D1 (SQLite): UNIQUE(slot_iso) so a slot can be saved once
  |-- webhook, only after the row is saved
  v
owner's assistant (WEBHOOK_URL + WEBHOOK_SECRET)

HTML, CSS, and JavaScript are static assets.
Those requests do not run the Worker. Only /api does.
```

Local development uses the same SQL on Node's built-in SQLite file (`.data/laundry.sqlite`). Production uses Cloudflare D1. The double-booking rule is the unique index, not a check-then-insert in the browser.

A booking is confirmed to the guest as soon as the row is saved. The webhook runs after that, up to three attempts. If the assistant is down, the row stays and the error is stored on the booking. This app does not send SMS or email. Texting, if it happens, is done by the owner's assistant, and only when the guest left a number.

Lesson days live in configuration (`SESSION_DATES`), not in the screen code. Change the dates and redeploy to reschedule. Bookings already saved keep their old times.

## Run locally

Requires Node.js 22 or newer.

```bash
npm install
cp .env.example .dev.vars
npm run dev
```

Open http://127.0.0.1:5173. The API listens on http://127.0.0.1:8788 and Vite proxies `/api` to it.

Edit `.dev.vars` (gitignored) for local names, dates, and secrets. `WEBHOOK_SECRET` can stay empty. Bookings still save. The webhook is marked failed with `not configured`, and no request is sent.

To ping a real assistant later, put `WEBHOOK_URL` and `WEBHOOK_SECRET` in `.dev.vars` and run:

```bash
npm run webhook:test
```

That sends one JSON body, `{"test": true, "name": "TEST", "slot": "test ping"}`, with `Authorization: Bearer <WEBHOOK_SECRET>`. It prints the HTTP status. It does not print the secret or the URL. The automated tests do not call a real webhook.

`npm start` serves the API, and the built site too if `dist/client` exists (`npm run build && npm start`).

## Tests

```bash
npm test
```

That typechecks and runs the unit tests: slot generation (including the past-slot rule, the spring-forward gap, and the repeated fall-back hour), validation, the booking lock, the webhook client, and the three-screen flow. Webhook calls are mocked. The suite runs with `TZ=UTC` so the Eastern offsets do not depend on the machine's zone.

## Configuration

Committed files hold sample values only. Real values go in gitignored files or in Cloudflare secrets.

| Variable | Local | Production | Purpose |
| --- | --- | --- | --- |
| `WEBHOOK_SECRET` | `.dev.vars` | `npx wrangler secret put WEBHOOK_SECRET --config wrangler.local.toml` | Bearer token for the assistant. Never put this in the repo, the client, or logs. |
| `WEBHOOK_URL` | `.dev.vars` | `npx wrangler secret put WEBHOOK_URL --config wrangler.local.toml` | Assistant webhook. The URL is a capability: the path is unguessable, so treat it as a secret even though a bearer token is also required. |
| `PUBLIC_BASE_URL` | `.dev.vars` | `[vars]` in `wrangler.local.toml` | Origin used in manage links sent to the assistant. If unset, the worker uses the request origin. |
| `SESSION_DATES` | `.dev.vars` | `[vars]` | Comma-separated `YYYY-MM-DD` lesson dates, in `SESSION_TIMEZONE`. |
| `SESSION_TIMEZONE` | `.dev.vars` | `[vars]` | Default `America/New_York`. |
| `SESSION_START` | `.dev.vars` | `[vars]` | First slot, default `09:00`. |
| `SESSION_END` | `.dev.vars` | `[vars]` | Last slot, default `19:45`. |
| `SESSION_INTERVAL_MINUTES` | `.dev.vars` | `[vars]` | Default `15`. Whole number from 5 to 60. |
| `QUICK_NAMES` | `.dev.vars` | `[vars]` | Up to eight signup buttons. Default `Alex,Jordan,Riley,Casey`. |
| `HOST_NAME` | `.dev.vars` | `[vars]` | Name used in the invitation and confirmation. Default `Alex`. |
| `PLACE_NAME` | `.dev.vars` | `[vars]` | Short place. Default `the household`. |
| `PLACE_DETAIL` | `.dev.vars` | `[vars]` | Optional city or neighborhood. Empty hides it. |
| `PORT` | `.dev.vars` | local only | API port, default `8788`. |

`npm run dev` reads `.dev.vars` and the process environment. It does not read `wrangler.toml`. The Worker reads `[vars]` and secrets from the Wrangler config you deploy.

To point a deploy at a real household without committing those values:

```bash
cp wrangler.toml wrangler.local.toml
```

Then edit `wrangler.local.toml`:

- Replace the nil `database_id` with the id printed by `wrangler d1 create`.
- Set `QUICK_NAMES`, `HOST_NAME`, `PLACE_NAME`, and `PLACE_DETAIL`.
- Set `PUBLIC_BASE_URL` to the origin guests use, for example `https://laundry.example.com`.
- Add a custom domain only in that file: `routes = [{ pattern = "laundry.example.com", custom_domain = true }]`.

`wrangler.local.toml` is gitignored. Do not commit it.

The sample dates in the template are 9 and 10 December 2026. Change `SESSION_DATES` to reschedule. No application code change. Old rows do not block a new date.

See failed assistant notifications without printing phone numbers:

```bash
npx wrangler d1 execute laundry-101 --remote --config wrangler.local.toml \
  --command "SELECT name, slot_iso, webhook_status, webhook_attempts, webhook_error FROM bookings;"
```

## Deploy

Host this on Cloudflare Workers with D1 and static assets. A household signup fits the Workers free plan: page views are static assets, and only `/api` invokes the Worker. The `workers.dev` hostname is enough. A custom domain is optional and belongs in `wrangler.local.toml`, not in the template.

1. Create a Cloudflare account and an API token that can edit Workers and D1.
2. Create the database and apply the migration.

```bash
npm install
export CLOUDFLARE_API_TOKEN="the token from the Cloudflare dashboard"
npx wrangler d1 create laundry-101
cp wrangler.toml wrangler.local.toml
```

Put the printed `database_id` into `wrangler.local.toml`, replacing `00000000-0000-0000-0000-000000000000`.

```bash
npx wrangler d1 migrations apply laundry-101 --remote --config wrangler.local.toml
npx wrangler secret put WEBHOOK_SECRET --config wrangler.local.toml
npx wrangler secret put WEBHOOK_URL --config wrangler.local.toml
npm run deploy
```

`wrangler secret put` prompts for the value. Cloudflare stores it. It is not written into a file in this repo. `npm run deploy` builds the client and deploys with `wrangler.local.toml`. It refuses to run until that file exists, so a deploy cannot silently use the nil database id.

`npx wrangler login` works instead of an API token if you prefer a browser login.

After deploy, from a machine that has the secret in `.dev.vars` or the environment:

```bash
npm run webhook:test
```

A `2xx` status means the assistant received the test ping.

## Abuse protection

- Slots, names, and phones are checked on the server. Names are limited to letters and ordinary punctuation. Phones must be a US number or blank.
- Only generated, still-future slot values can be saved. Past times in the session zone are rejected. A clock time that does not exist on a spring-forward morning is not offered. When a fall-back clock time happens twice, the earlier instant is used.
- `UNIQUE(slot_iso)` is the lock. A rebook is one `UPDATE` of that row, which frees the previous time. A race between two submits cannot create two rows for one time.
- Each IP address gets 20 booking attempts per 10 minutes, counted in fixed windows.
- A hidden honeypot field (`website`) must be empty.
- The webhook uses `redirect: "manual"` so the bearer token is not forwarded to another host, and it will not call a non-http(s) URL.
- Manage links use a UUID. The calendar file's UID is a hash of that token, not the token itself.
- API responses send `Referrer-Policy: no-referrer`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, and a locked-down `Permissions-Policy`. The built HTML document also gets a Content-Security-Policy. `web/public/_headers` applies those document headers on Cloudflare.

The live page ships with `<meta name="robots" content="noindex">` and a `robots.txt` that disallows crawlers. That is appropriate for a private signup. Remove both if you intend the page to be indexed.

## Review

[REVIEW.md](REVIEW.md) is a code review of this tree: what is solid, what was changed for a public repository, and what a follow-on booking project should not copy.

## License

This repository does not include a license file. Until one is added, the default is that you can read the code and no reuse is granted. Add a license before making the repository public if other people should be able to use it. A suggestion is in REVIEW.md.
