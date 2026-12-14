# Code review

Reviewed the tree after the public-readiness scrub. The baseline import on `main` is the December 2026 deploy. This branch is the diff to review before the repository is made public. Nothing here was deployed, and the GitHub visibility of the repository was not changed.

Severity is about the current tree. "High" means a guest, or a stranger with the repository, can take over a booking, read someone's phone number, or trigger the assistant without a secret that is hard to guess. "Medium" means a real product or privacy gap that does not fall to guessing. "Low" means hardening or clarity. Line numbers refer to this branch.

## What this branch changed

Household first names, a surname, and a city were removed from defaults, UI copy, the calendar file, tests, and the README. The sample household is `Alex` at `the household`, set by `HOST_NAME`, `PLACE_NAME`, `PLACE_DETAIL`, and `QUICK_NAMES` (`src/config.ts:12-15`). The client reads those fields from `GET /api/slots` and falls back to the same defaults (`web/src/branding.ts`).

The assistant webhook URL is no longer a committed variable. It is a capability URL (the path is unguessable), so production sets it with `wrangler secret put WEBHOOK_URL`, same as `WEBHOOK_SECRET`. `.env.example` uses a placeholder on `example.com`. The committed `wrangler.toml` has the nil D1 id `00000000-0000-0000-0000-000000000000`, no custom-domain route, and no `PUBLIC_BASE_URL`. Real values belong in gitignored `wrangler.local.toml` and `.dev.vars`. `npm run deploy` refuses to run until `wrangler.local.toml` exists (`scripts/deploy.ts`).

Small fixes on this branch, called out again under the findings they close:

- Calendar UID is a SHA-256 of the manage token, not the token (`src/ics.ts:9-12`).
- The webhook client rejects non-http(s) URLs and URLs with embedded userinfo, and it redacts the URL from error text (`src/webhook.ts:5-12`, `src/log.ts:4-10`).
- Document responses send a referrer policy, nosniff, frame denial, a permissions policy, and a content security policy (`src/http-headers.ts`, `web/public/_headers`). The local static server sends the same document headers and serves `.webp` as `image/webp` (`src/server.ts:41-54`, `src/server.ts:94-100`).
- The local server ignores a `Host` header that is not loopback, and it stops reading a body past 8 KB (`src/server.ts:63-74`, `src/server.ts:103-114`).
- The hours label follows the configured time zone instead of always saying "Eastern" (`src/slots.ts:26-28`, `src/slots.ts:94`).

## Findings

### High

None in the current tree. The manage token is a UUID from `crypto.randomUUID()` (`src/store/sql-store.ts:48`), which is 122 bits from a CSPRNG. Guessing it, or guessing the webhook URL after this scrub, is not a practical attack. The item below is high only if someone builds it the obvious way.

**Do not add the dispatcher as an unauthenticated page.** An admin or dispatcher view was never built. There is no staff login, no role, and no second credential anywhere in `src/app.ts`. A page that listed every booking would publish every name and phone number to anyone who could open it. If that page is added, authenticate it separately from the guest manage token, authorize every mutation on the server, and do not reuse the guest's link as the staff credential.

### Medium

**The manage link is a bearer capability, and it is copied into several places.** Possession of the UUID is the whole permission model: `GET /api/bookings/:token` returns the name, slot, and phone (`src/app.ts:79-91`), and `POST /api/bookings` with that token rewrites the name, phone, and slot (`src/store/sql-store.ts:63-74`). The same value is stored in `localStorage` (`web/src/memory.ts:5-11`) and put in a query string on "Change time" (`web/src/Confirmed.tsx:87`, `web/src/Pitch.tsx:59`). Query strings leak via history, screenshots, and any future analytics more easily than a path. `Referrer-Policy: no-referrer` on API responses and on the built document (`src/http-headers.ts:4`, `web/public/_headers`) stops the browser from sending the URL on navigation, which closes the common referrer leak. It does not stop a person from forwarding the link. The webhook body includes `manageUrl`, so the assistant receives a working link to the booking (`src/webhook.ts:75-82`). That is useful for the owner and is also another copy of the capability. There is no expiry and no second factor.

**Guests cannot cancel.** The only mutation is create or rebook. There is no delete route. A guest who cannot attend keeps the slot until they move it or someone deletes the row in SQL. Rebook does free the old slot in the same `UPDATE` that takes the new one, and a unique violation leaves the old row unchanged (`src/store/sql-store.ts:63-77`). Cancel should work the same way: one statement that removes or voids the row and therefore frees `slot_iso`.

**A missing phone is a successful booking, and a webhook 2xx is not proof a text was sent.** Blank phone input is valid (`src/validate.ts:27-30`). The UI says the number is optional (`web/src/Schedule.tsx:381`) and the confirmation warns that no text may be sent. The row is still saved and the slot is still taken. `deliverWebhook` records `sent` when the assistant returns a 2xx (`src/webhook.ts:31-48` and the retry loop below it). This process does not send SMS, does not schedule the reminder, and does not store a provider message id. `webhook_status` is the HTTP result of one POST. If the assistant accepts the call and then fails to text, the row says `sent`.

**There is no explicit closed state.** Past slots are rejected: a slot must be one the generator would emit and its start must be strictly in the future (`src/slots.ts:70-71`). After the last configured start time, new bookings fail and the grid shows them as past. That is not the same as closing the event. While any configured slot is still in the future, the invitation stays open. There is no flag to stop bookings, hide the page, or tell a returning guest that the lesson is over. Old manage links keep working, and they still return the phone number.

**The assistant call is not a delivery log.** Retries are three attempts, 250 ms apart, only for network errors, HTTP 429, and HTTP 5xx (`src/webhook.ts:25-28`). A 4xx is not retried. The stored error is a short string. There is no per-attempt history, no provider id, and no distinction between "the assistant accepted this" and "a handset received a text."

### Low

**Rate limiting is a fixed window, only on create/rebook, and the count is not one transaction.** The limit is 20 attempts per 10 minutes per IP (`src/deps.ts:25`), applied only to `POST /api/bookings` (`src/app.ts:94-104`). The counter increments, then reads the new count (`src/store/sql-store.ts:88-102`). Two overlapping requests can both pass at the boundary, and a burst at the end of one window plus the start of the next can double the allowance. Reads of a token are not limited. That is acceptable while tokens are UUIDs. It would not be acceptable for a shorter code. The table stores the raw IP for up to 24 hours (`src/store/sql-store.ts:91`). On Cloudflare, `cf-connecting-ip` is the right client address and is preferred (`src/app.ts:28-30`). The `x-real-ip` fallback exists so the local server can pass the socket address after stripping a client-supplied `cf-connecting-ip` (`src/server.ts` sets that header from the socket). If the Worker were ever reached without Cloudflare in front, a client could supply `x-real-ip` and skip the shared bucket.

**The honeypot is easy to skip and it tells the caller it fired.** `website` must be empty (`src/app.ts:127-130`). A client that omits the field is accepted. The 400 body is a distinct message (`src/messages.ts:8`), so a bot can tell the trap from a normal validation error. It is a speed bump, not a control. The real controls are the slot check, the unique index, and the rate limit.

**`isUuid` accepts any RFC variant UUID of version 1 through 8, not only version 4** (`src/validate.ts:47-48`). Tokens are created as version 4. Accepting other versions does not make them guessable. It does mean a non-random id would be treated as well-formed if one were ever inserted.

**Production manage links follow the request origin when `PUBLIC_BASE_URL` is unset** (`src/webhook.ts:69-71`). On Cloudflare that origin is the URL the Worker was reached on, which is usually right. Set `PUBLIC_BASE_URL` in `wrangler.local.toml` before relying on texts, so a preview hostname is not what gets sent. The local server no longer honors a non-loopback `Host` header.

**The content security policy is not applied to the Vite dev server.** The dev client needs its own scripts and a websocket (`src/http-headers.ts:9-12`). Production HTML, via `web/public/_headers` and `npm start`, gets the policy. It allows Google Fonts (`web/index.html:15-19`). Those requests tell Google the visitor's IP. Self-hosting the two font files would remove that.

**Confirm the hero images before the repository is public.** `web/public/laundry-pair-900.webp` and `laundry-pair-1600.webp` are photographs of a laundry room. They contain no names and no faces. They do show a styled interior, including clothes on a rack. Confirm they are licensed for a public repository and that they are not photographs of the private house.

**No retention rule.** Bookings, phone numbers, and webhook errors stay until someone deletes the database. Rate-limit rows are pruned after 24 hours. There is no guest-facing delete, which is the same gap as cancel.

## Security, in one pass

| Topic | Assessment |
| --- | --- |
| Token generation | `crypto.randomUUID()`, 122 bits. Strong. |
| Token exposure | Medium, as above: API body, `localStorage`, query string, webhook `manageUrl`. The calendar file no longer embeds it. |
| Rate limiting | Present on booking posts. Fixed window, not on reads. Low. |
| Input validation | Names are Unicode letters plus ordinary punctuation, 1–60 characters (`src/validate.ts:14`). Phones are blank or a US number. Slots must match a generated future slot. JSON bodies are capped at 8 KB. SQL is parameterized. |
| Honeypot | Present, weak, distinguishable. Low. |
| Webhook auth | Bearer token, `redirect: "manual"` so the token is not followed to another host (`src/webhook.ts:43`), timeout 4 seconds, non-http(s) URLs refused. The URL is now a secret. Logs drop keys that look like secrets, phones, or tokens, and they strip the bearer value and the configured URL (`src/log.ts`). |
| CORS | No `Access-Control-Allow-Origin`. A browser on another site cannot read responses. A JSON `POST` requires a preflight, which this app does not answer, so a browser on another site cannot submit either. A non-browser client can still POST. That is normal. |
| Headers | Nosniff, no-referrer, `X-Frame-Options: DENY`, and a permissions policy on API responses (`src/app.ts` middleware). The document adds a content security policy. HSTS is left to Cloudflare. |

## Correctness

**Double booking.** `slot_iso` is `NOT NULL UNIQUE` (`migrations/0001_init.sql:5`). Inserts catch the unique violation and return "taken" (`src/store/sql-store.ts:57-59`). Two concurrent creates of one slot cannot both commit. Tests cover that race on the local SQLite driver.

**Rebook.** One `UPDATE ... RETURNING` changes the row's slot. The previous slot becomes free because it is no longer stored. If the new slot is taken, the statement fails the unique index and the old row stays. Rebooking the slot you already hold is allowed, because the row keeps its own key. The in-memory check of "open slots" is only a display hint: `GET /api/slots?token=` hides the caller's own slot from the taken set so they can keep it (`src/app.ts:47-54`). The database is the lock.

**Time zones.** Wall times are converted with `Intl` and checked by formatting the result back (`src/time.ts:56-76`). A spring-forward gap returns null and the slot is skipped. A repeated fall-back hour uses the earlier instant, so 1:30 on that morning is offered once, at the first occurrence, and the later occurrence is not on the grid. Tests lock both the gap and the repeated hour. Slot strings include the UTC offset (`2026-12-09T09:00:00-05:00`), so a stored booking does not depend on guessing the zone later. The calendar file converts that instant to UTC. Labels for `America/New_York` say "ET" / "Eastern"; any other zone uses its IANA name in the hours line.

**Slot generation.** Slots run from `SESSION_START` through `SESSION_END` inclusive, stepping by the interval (`src/slots.ts:30`). A slot whose start equals "now" is already past (`startUtcMs > nowMs` is strict). That matches the tests.

## Missing product pieces

These are gaps, not bugs to patch in this pass.

- No dispatcher. See the high note above. Do not ship a list of bookings without authentication.
- No guest cancel.
- Phone is optional, so a held slot can have no text path, and nothing in this app records that a text was delivered.
- No closed or ended state beyond "every generated slot is now in the past."
- No reminder scheduler. The single webhook fires on create and on rebook. A reminder would be a second send, and it does not exist here.

## Data handling

The database stores name, phone, slot, timestamps, and the webhook outcome (`migrations/0001_init.sql`). The browser stores the guest's own token, name, and phone in `localStorage` so the form can be prefilled. That copy survives after the server has forgotten the token: a missing booking drops the token and keeps the name and phone (`web/src/memory.ts`). The phone is not written to logs by key name. It is sent to the assistant when the guest provided one, which is the point of the webhook. It is also returned to anyone who has the manage link.

There is no account, no password, and no third-party analytics script. Google Fonts is the third-party request. `robots.txt` disallows crawlers and the HTML sets `noindex`. Leave those in place for a private signup; remove them only if the page should be indexed.

Tests use the reserved fictional US exchange so they can exercise phone parsing. They are not anyone's number. The area code in those fixtures is not the household's.

## Tests

`npm test` typechecks and runs 63 tests with `TZ=UTC`. Coverage is strong for the size of the app: unique-index races, rebook versus a slot someone else holds, the rate-limit window, past and invented slots, the honeypot, webhook retries, redirect refusal, secret redaction, the spring gap, the repeated fall hour, and the three-screen UI with the on-device memory.

Gaps, in order:

- The UI tests stub `fetch`. They do not run the Worker, D1, or a real browser. D1's `RETURNING` and `ON CONFLICT` are assumed to match Node's `node:sqlite`. That is a reasonable assumption and it is still an assumption.
- Nothing asserts the local `Host` allowlist or the 8 KB body cap. Both are small and local-only.
- There is no test that a cancel is impossible, because there is no cancel API to call. A future cancel needs a test that the slot is free afterward and that a second guest can take it.
- The production content security policy is checked as a string in `web/public/_headers`. It is not exercised in a browser.

## Code quality

The split is easy to follow: HTTP in `src/app.ts`, SQL in `src/store/sql-store.ts`, time in `src/time.ts`, config in `src/config.ts`. The Worker and the local server share `createRuntime`. Guest-facing errors are a fixed set of strings (`src/messages.ts`), so a database error does not reach the browser. The client and the server share the name and phone validators.

The security-header list exists twice, in `src/http-headers.ts` and `web/public/_headers`, because Cloudflare reads the static file and does not import TypeScript. A test compares them.

`generateSlots` is called again for every lookup. With two days of 15-minute slots that is under a hundred rows. Fine until the date list grows a lot.

`.npmrc` sets `legacy-peer-deps` because npm 10 can crash on Vitest's optional peers. The comment in that file says so. Leave it until a newer npm is the one you install with.

## Dependency hygiene

`npm audit` on this lockfile reports 0 vulnerabilities (info, low, moderate, high, and critical all 0). Direct dependencies are current for this app: Hono 4, React 19, Vite 7, Vitest 4, Wrangler 4, TypeScript 5.9, Node 22 or newer. `package.json` `"private": true` only blocks `npm publish`. It does not affect GitHub visibility.

No dependency was upgraded in this pass. Audit output is a point in time. Re-run `npm audit` before a later deploy.

## License

This repository has no `LICENSE` file, on purpose, until you choose one. With no license, people can look at the code and you have not granted them the right to copy it. That is a reasonable holding state. Before you make the repository public, add a license if you want the project to be reusable. MIT is the usual choice for a small portfolio app. Apache-2.0 is the alternative if you want an explicit patent grant. Either way, add the file yourself when you decide. This review does not add one.

## Lessons for a ride-booking sibling

A "Dad Uber" library (a dispatcher board, accept / decline / propose-a-time, rider cancel, a required mobile number, and a log of each text) should keep the parts of this app that are already right, and should not copy the gaps.

- **The dispatcher is a different person from the rider.** Give that board its own authentication. Do not protect it with the rider's manage token, and do not ship it as a public URL. Check the staff credential on every accept, decline, and propose.
- **Save is not the same as confirmed.** This app confirms the guest when the row commits, then tells an assistant afterward. A ride needs states: requested, accepted, declined, counter-proposed, cancelled. Propose-a-time must not occupy the slot the way an acceptance does, or you will block the original time and the proposed time at once. Decide which state holds the slot, and make the database enforce it.
- **Cancel has to free the slot in the same statement that records the cancel.** Copy the rebook pattern: one `UPDATE` (or a delete) whose failure cannot leave the old time taken and the new state half-applied. The unique index stays the lock. The UI must not be the lock.
- **Require the mobile number before the ride exists.** This signup allows a blank number and then hopes a text happens. A ride the dispatcher cannot text should not be confirmed. Validate the number on the server, and reject the save when it is missing or not a real mobile number.
- **Log the text, not just the webhook.** Store one row per attempt: when it was sent, the provider message id, and whether the handset accepted it. A 2xx from an assistant means the assistant heard you. It does not mean a text was delivered. This app's `webhook_status` is only that HTTP result, with no history of the retries.
- **Keep capabilities small.** A UUID manage token is a good guest secret. Do not also put it in a calendar UID, a query string, or a response field the screen does not need. The phone number should be returned to the dispatcher who will dial it, not to every view that only needs to say "we will text you."
- **Keep the clock code, and decide the ambiguous hour up front.** Wall time plus an offset, a null for the spring gap, and an explicit rule for the repeated fall hour are the right model. This app keeps the earlier instant and does not offer the later one. A "propose 1:30" action on that morning needs the same rule written down, with a test.
- **Add an off switch.** "The slot is in the past" is not enough for a service that should stop taking rides while times are still in the future.
