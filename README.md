# Laundry 101

A small signup page for a 15-minute laundry lesson with Lee Macdonald, at the Macdonald household in Roswell, Georgia.

Guests see three screens: the invitation, a time picker, and a confirmation. Choosing a time saves it. Two people cannot book the same slot.

## Architecture

The browser is a React app. It talks only to this app's API. It never sees the webhook secret and it never calls the assistant webhook itself.

```
iPhone browser
  |  GET /api/slots
  |  POST /api/bookings
  |  GET /api/bookings/:token
  v
Cloudflare Worker (Hono)
  |-- checks the honeypot, rate limit, name, phone, and slot
  |-- D1 (SQLite): UNIQUE(slot_iso) so a slot can be saved once
  |-- webhook, only if the row was saved
  v
Owner's assistant (WEBHOOK_URL + WEBHOOK_SECRET)

The HTML, CSS, and JavaScript are static assets.
Those requests do not run the Worker.
```

Local development uses the same SQL on Node's built-in SQLite file (`.data/laundry.sqlite`). Production uses Cloudflare D1. The double-booking rule is the unique index, not a check-then-insert in the browser.

A booking is confirmed to the guest as soon as the row is saved. The webhook runs after that. If the assistant is down, the row stays, the failure is retried up to three times, and the error is stored on the booking. Nothing in this app sends SMS or email. Texting is done by Lee.

Lesson days live in configuration (`SESSION_DATES`), not in the screen code. Change the dates and redeploy to reschedule.

## Run locally

Requires Node.js 22 or newer.

```bash
npm install
cp .env.example .dev.vars
npm run dev
```

Open http://127.0.0.1:5173. The API listens on http://127.0.0.1:8788 and Vite proxies `/api` to it.

`WEBHOOK_SECRET` can stay empty locally. Bookings still save. The webhook is marked failed with `not configured`, and no request is sent.

To exercise the real assistant later, put the secret in `.dev.vars` and run:

```bash
npm run webhook:test
```

That sends one JSON body, `{"test": true, "name": "TEST", "slot": "test ping"}`, with `Authorization: Bearer <WEBHOOK_SECRET>`. It prints the HTTP status. It does not print the secret. The automated tests do not call the real webhook.

`npm start` serves the API, and the built site too if `dist/client` exists (`npm run build && npm start`).

## Tests

```bash
npm test
```

That typechecks and runs the unit tests: Eastern slot generation (including the past-slot rule and daylight saving), validation, the booking lock, the webhook client, and the three-screen flow. Webhook calls are mocked.

## Configuration

Copy `.env.example` to `.dev.vars` for local use. `.dev.vars` is gitignored.

| Variable | Where it lives in production | Purpose |
| --- | --- | --- |
| `WEBHOOK_SECRET` | `npx wrangler secret put WEBHOOK_SECRET` | Bearer token for the assistant. Never put this in the repo, the client, or logs. |
| `WEBHOOK_URL` | `wrangler.toml` `[vars]` | Assistant webhook. The URL is not the secret. |
| `SESSION_DATES` | `wrangler.toml` `[vars]` | Comma-separated `YYYY-MM-DD` lesson dates, Eastern time. |
| `SESSION_TIMEZONE` | `wrangler.toml` `[vars]` | Default `America/New_York`. |
| `SESSION_START` | `wrangler.toml` `[vars]` | First slot, default `09:00`. |
| `SESSION_END` | `wrangler.toml` `[vars]` | Last slot, default `19:45`. |
| `SESSION_INTERVAL_MINUTES` | `wrangler.toml` `[vars]` | Default `15`. |
| `QUICK_NAMES` | `wrangler.toml` `[vars]` | Default `Lee,April,Reta,Ethan`. |
| `PORT` | local only | API port, default `8788`. |

To reschedule, edit `SESSION_DATES` in `wrangler.toml` (and in `.dev.vars` if you want local to match) and redeploy. No application code change. Bookings already saved keep their old times; new dates show a new grid. Old rows do not block a new date.

See failed assistant notifications without printing phone numbers:

```bash
npx wrangler d1 execute laundry-101 --remote --command "SELECT name, slot_iso, webhook_status, webhook_attempts, webhook_error FROM bookings;"
```

## Deploy

Host: **Cloudflare Workers + D1 + static assets**. One CLI token. The household site fits the free plan.

Cost:

- The Cloudflare account and the Workers Free plan are **$0**. No credit card is required to sign up or to stay on the free plan.
- Workers Free includes 100,000 requests a day and 10 ms of CPU time per invocation. Page views are static assets, which Cloudflare does not bill and does not count as Worker requests. Only `/api` runs the Worker.
- D1 on the free plan includes 5 million row reads a day, 100,000 row writes a day, and 5 GB. This signup will not get near those limits.
- The `workers.dev` address is free. A custom domain is optional. Attaching a domain you already own does not add a Cloudflare charge. Buying a domain would cost money, and this project does not need one.
- The only way this starts costing money is if you later choose the Workers Paid plan (about $5 a month) after outgrowing the free limits. You do not need that for a household signup.

What the owner needs:

1. A free Cloudflare account: https://dash.cloudflare.com/sign-up
2. An API token. In the dashboard: My Profile → API Tokens → Create Token → start from **Edit Cloudflare Workers**, then add permission **Account → D1 → Edit**. You can leave zone resources empty if you use the `workers.dev` address.
3. The assistant's `WEBHOOK_SECRET` (it is not in this repo).

```bash
npm install
export CLOUDFLARE_API_TOKEN="the token from the step above"
npx wrangler d1 create laundry-101
```

Copy the printed `database_id` into `wrangler.toml`, replacing `00000000-0000-0000-0000-000000000000`.

```bash
npx wrangler d1 migrations apply laundry-101 --remote
npx wrangler secret put WEBHOOK_SECRET
npm run deploy
```

`wrangler secret put` prompts for the secret. It is stored by Cloudflare, not in a file. `npm run deploy` prints a URL like `https://laundry-101.<your-subdomain>.workers.dev`.

`npx wrangler login` works instead of a token if you prefer a browser login. The token is the one-step path.

After deploy, from a machine that has the secret in `.dev.vars` or the environment:

```bash
npm run webhook:test
```

A `2xx` status means the assistant received the test ping.

## Abuse protection

- Slots, names, and phones are checked on the server. Names are limited to letters and ordinary punctuation. Phones must be a US number or blank.
- Only generated, still-future slot values can be saved. Past times (Eastern) are rejected.
- `UNIQUE(slot_iso)` is the lock. A rebook is one `UPDATE` of that row, which frees the previous time. A race between two submits cannot create two rows for one time.
- Each IP address gets 20 booking attempts per 10 minutes.
- A hidden honeypot field (`website`) must be empty.
- The webhook uses `redirect: "manual"` so the bearer token is not forwarded to another host.
