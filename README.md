<p align="center"><img src="docs/brand/banner.svg" alt="Klangatlas — Irish folk music and migration" width="100%"></p>

# Klangatlas

An interactive classroom atlas exploring Irish folk music, Irish history and migration across the North Atlantic.

The atlas connects four locations — Kilfenora, Strokestown, Cobh and Ellis Island — through maps, photographs, historical context and listening exercises. A short interactive assignment brings the stations together.

**Live application:** [atlas.srjakob.com](https://atlas.srjakob.com/) · **Source:** private repository

Klangatlas has its own visual identity: an Irish harp symbol, forest-green and warm-gold accents, dark and light themes, and restrained motion. Motion respects the system's reduced-motion preference. The Xenuvu pixel sphere is solely the developer's signature, not the project logo.

## Features

- Interactive maps of Ireland and the North Atlantic
- Four educational stations with photographs, audio examples and source references
- Classroom access through a shared, time-limited six-digit code
- Email-based administrator sign-in and delegated administrator accounts
- Session management, access revocation and maintenance mode
- Daily page-view analytics with a CSV export of aggregate totals
- Optional automatic dashboard refresh and session-status filters
- Responsive layouts, light and dark themes, and reduced-motion support

## Architecture

The public atlas is built with HTML, CSS and vanilla JavaScript. The administration console is a separate React application under `console/`, built with reusable open-source components, Tailwind CSS and local geographic data. Cloudflare Workers serves both the frontend and the access-control API. Cloudflare D1 stores access codes, session records, administrator accounts and daily page-view totals. Resend handles transactional email.

There is no separate application server. The Node.js build bundles the administration UI locally and packages static assets and HTML templates into a deployable Worker.

| Path | Purpose |
| --- | --- |
| `dist/` | Atlas interface, maps, photographs, audio and favicon |
| `docs/brand/` | Klangatlas project artwork and separate developer signature |
| `worker/access.mjs` | HTTP routing, authentication, sessions and administration |
| `worker/access.html` | Classroom sign-in |
| `worker/admin-login.html` | Administrator sign-in |
| `worker/admin.html` | Administration entry point |
| `console/` | Administration interface, data access, charts, maps and browser tests |
| `dist/stations.js` | Historical and musical content, map coordinates, and media credits |
| `worker/legal*.html`, `worker/legal-content.mjs` | Public legal information |
| `worker/build.mjs` | Worker build script |
| `drizzle/` | D1 schema migrations |
| `wrangler.jsonc` | Cloudflare deployment configuration |

## Build and deployment

Requirements: a current Node.js LTS release, npm, and access to a Cloudflare account with Workers and D1 enabled.

Build the Worker from the repository root:

```sh
npm install
npm run build
```

The generated entry point is `dist/server/index.js`. It is not tracked in Git.

For a new environment, create a D1 database, update the database binding in `wrangler.jsonc`, configure the required secrets, and apply all migrations. Do not reuse the production database for development or testing.

```sh
npx wrangler d1 migrations apply klangatlas --local
npx wrangler dev
```

For a deliberately selected remote environment, apply the migrations before deployment:

```sh
npx wrangler d1 migrations apply klangatlas --remote
npm run build
npx wrangler deploy
```

The production environment is hosted on Cloudflare Workers. Deployment and database permissions should be restricted to maintainers.

## Configuration

Set the following values as Worker secrets. Never place their values in source files, commits, build output or client-side JavaScript.

| Secret | Purpose |
| --- | --- |
| `RESEND_API_KEY` | Transactional email API credential |
| `ATLAS_MAIL_FROM` | Verified sender address |
| `ATLAS_CLASS_EMAIL` | Recipient of classroom access codes |
| `ATLAS_ADMIN_EMAIL` | Owner account email address |
| `ATLAS_OTP_SECRET` | High-entropy HMAC key for access codes and rate-limit identifiers |

Use a randomly generated HMAC key of at least 32 bytes. Configure secrets with the Cloudflare dashboard or `wrangler secret put`. For local development, keep any `.dev.vars` file outside version control.

The public legal pages use `LEGAL_OPERATOR`, `LEGAL_ADDRESS` and `LEGAL_EMAIL`. These values are intentionally displayed on the site and must be supplied by the responsible operator; avoid committing personal contact details.

## Access control

Classroom codes contain six digits and are valid for 30 minutes from issuance. The code is emailed to the designated classroom recipient and shared with authorised participants. Visitor sessions expire with the code.

Administrators sign in using a personal alias and a separate six-digit email code, valid for ten minutes and limited to five verification attempts. The owner account manages delegated administrator access. The console also supports revoking individual sessions and pausing the atlas. The owner can end all currently valid visitor sessions without disabling the classroom code; participants may sign in again while the code remains valid.

Codes are stored as keyed digests, session tokens as hashes, and session cookies are marked Secure and HttpOnly. Authentication and authorisation are enforced by the Worker, not by the frontend.

Class access does not require names or personal accounts. Visitor sessions contain only access-control metadata and are removed after expiry or revocation on the scheduled cleanup. Admin sessions retain their alias for up to 24 hours. Neither session type stores IP addresses, device data or location information. Admin-only security limits use keyed IP-derived identifiers; class access uses shared limits. The page-view chart uses aggregate UTC-day totals, not individual tracking.

## Public information and sources

The public legal pages are available at `/datenschutz`, `/impressum` and `/hinweise`. Before using the atlas in a classroom, the operator should confirm the applicable school policies, privacy obligations, retention rules and processor agreements.

Image, map and audio credits are available within the atlas. Third-party material remains subject to its respective licence; repository access does not imply a licence to redistribute it.

## Maintenance

Report bugs or potential security issues privately to the project maintainer. Do not include live access codes, API keys, session cookies or personal data in GitHub issues.

## Development

```text
⢠⣶⣿⣿⣶⡄
⣿⣿⣿⡿⣟⢮   xenuvu
⠘⠿⡻⣝⠮⠃   Developed by
```

## Interface and verification

The atlas frontend is written for Hallmark’s [Dusk theme](https://github.com/Nutlope/hallmark/blob/04977e15f3dfd6ee4b74c887dac3eb52665d6c92/skills/hallmark/references/themes/dusk.md) using the shore, periwinkle/apricot, and smoked-glass treatment. Its route combines a station index, a dedicated audio player, and a synchronized map. The original Dusk estuary image is [by Matt Harrop](https://commons.wikimedia.org/wiki/File:Conwy_Estuary_at_dusk_-_geograph.org.uk_-_4556293.jpg), [CC BY-SA 2.0](https://creativecommons.org/licenses/by-sa/2.0/). The login provides six animated code fields, the administration uses [Astryx](https://github.com/meta/astryx), and the visit indicator is adapted from [21st.dev](ui/21st/LICENSE). Fonts are self-hosted Wix Madefor Display and Wix Madefor Text. Visual review uses [Unslop](https://github.com/heydamir/unslop).

Run the production build and browser suite from the repository root:

```sh
npm install
npm run build
npx playwright install chromium
npm run test:ui
```

The browser suite uses synthetic data. The end-to-end Worker tests use in-memory SQLite and intercept requests to Resend, so they can check authentication and mail payloads without sending email. User preferences are stored locally. The current classroom code is fetched only by the owner through an authenticated, same-origin POST and is cleared from the interface when the tab is hidden or after 15 seconds. Migration `0007_sealed_class_code.sql` supplies the compatible optional ciphertext field.

With Telegram configured, the Worker edits class-code messages after expiry or manual disabling and checks new commits on `main` and `telegram-class-code` plus public issue comments, new issues, and newly completed issue checklist items every five minutes. Existing issues are baselined on first run; issue #5 is explicitly included. Commit notifications use the GitHub mark from [Octicons](https://github.com/primer/octicons), under its [MIT license](docs/licenses/github-octicons-MIT.txt).

Set `GITHUB_READ_TOKEN` as a Cloudflare Worker secret for authenticated GitHub polling. Use a fine-grained GitHub token restricted to this repository with read access to Contents and Issues. Requests without the secret are subject to GitHub's unauthenticated rate limit.

To route GitHub notifications to a Telegram forum topic, enable Topics in the existing group, create a GitHub topic, and set `TELEGRAM_GITHUB_TOPIC_ID` in the Worker to the numeric topic ID from its link. For example, the topic ID is `42` in `https://t.me/c/1234567890/42`. Classroom codes use the group's General chat. Without a topic ID, GitHub notifications also go to General.

To send GitHub notifications to a separate channel, give the bot permission to post there and set `TELEGRAM_GITHUB_CHAT_ID` to the channel's numeric chat ID. The channel setting takes precedence over the group topic.

Admins link their Telegram account under **Website & Zugang → Telegram verbinden** and then tap **Start** in the private bot chat. The link is valid once for five minutes. The owner can assign maintenance and group-message permissions separately under **Admin-Konten**. The private chat supports `/help`, `/whoami`, `/status`, `/offline [minutes]`, `/online`, and `/msg <text>`. A timed pause defaults to 30 minutes. `/msg` publishes to General with the admin alias. Commands use the existing minute trigger and Telegram's `getUpdates` API. A Telegram bot using this polling setup cannot have an active webhook.

Set `TELEGRAM_STATUS_TOPIC_ID` for a status message in the group or `TELEGRAM_STATUS_CHAT_ID` for a separate channel. The channel setting takes precedence over the group topic. When GitHub and status use the same channel, the bot posts a new status below each new commit, new issue, completed checklist item or queued project document, then deletes the previous status. Issue comments do not repost the status. The bot checks figures every minute and refreshes the same status message and timestamp at least every ten minutes. The message shows site availability, class-code status, the number of valid visitor logins, and aliases with active admin sessions.

Set `TELEGRAM_CLASS_TOPIC_ID` to deliver classroom codes to a specific Telegram group topic. Set `TELEGRAM_CLASS_CHAT_ID` as well if that topic is in a different group, or use it by itself for a separate private channel. A group uses its General chat without a topic ID or with topic ID `1`. With a topic ID configured and permission to pin messages in the group, the bot pins the newest code on its next minute check and unpins the previous code.

The operator can queue the approved Issue #5 PDF privately in the D1 activity stream `community-document:issue-5`. The Worker sends it to the existing GitHub notification destination, records successful delivery and clears the encoded document from the queue. Do not commit the PDF or any secret values.

### Assigned teacher access

The owner can create, rotate, extend or revoke assigned six-digit codes under Website & Zugang. The separate `/teacher` entry never requests a classroom code. The verifier uses the dedicated `ATLAS_ASSIGNED_SECRET` Worker secret (at least 32 characters). Apply `drizzle/0099_assigned_access.sql` before deploying. Codes and secrets must never be committed. Assigned codes expire in seven days; sessions last at most 30 minutes and are invalidated immediately when the assignment is removed or rotated.

### Hard public shutdown (staged cutover)

The timed public availability switch can remove the public DNS record rather than
serve a branded pause screen. The project keeps the existing D1 database and
existing administrator OTP authentication. The following deployment changes must
be completed together, only after validating the current production build:

- Administrative origin: `https://admin.srjakob.com/admin` (new custom domain on the
  existing Worker). The login and its legal notices stay available on this origin.
  The public origin cannot access administrative routes, and the admin origin
  cannot serve classroom content.
- Public origin: `https://atlas.srjakob.com/` (ordinary Workers route
  `atlas.srjakob.com/*`, not a Worker custom domain). Do not use any wildcard DNS
  record that causes this hostname to keep resolving while the managed record
  is absent.
- Worker variables: `ATLAS_ADMIN_HOST=admin.srjakob.com`,
  `ATLAS_PUBLIC_HOST=atlas.srjakob.com`, `ATLAS_PUBLIC_ZONE_ID` (the Cloudflare
  zone ID for srjakob.com). Set the Worker secret `ATLAS_PUBLIC_DNS_TOKEN` to a
  dedicated API token limited to DNS Edit for **only srjakob.com**. Do not use
  a Global API Key, an account-wide Workers token, or any secret committed to Git.
- Keep workers.dev and preview URLs disabled. Inspect all other project
  deployments/aliases for public copies before considering the cutover complete.

**Cutover order:** Stage and build the exact committed source, confirm the
production bindings and current availability are correct, add the new admin
custom domain without redirecting the existing domain, test the protected
admin login and real mail delivery, then enable the split-host variables.
Remove the old public custom-domain attachment only after the new admin login
has been verified. Configure the ordinary public route, remove any old managed
public DNS record, and verify that the public name has no remaining DNS record
or wildcard. Configure the restricted secret and verify an authorised, timed
activation and subsequent automatic shutdown. Do not open the website for
classroom use until operator details, privacy and school approval are resolved.
Preserve the previous version and domain mapping for rollback, and verify the
protected admin remains reachable before any traffic cutover.

The dashboard activates a maximum of 60 minutes and blocks publication if the DNS
API cannot confirm activation. A scheduled check every minute retries DNS removal;
the Worker independently refuses all public paths with an empty, uncacheable 404
at the exact stored deadline (including legal pages, artwork and direct assets).
Cached DNS responses and network/control-plane propagation may outlast the
deadline. The dashboard distinguishes confirmed record removal from DNS errors.
Only its tagged proxied AAAA record at the exact public hostname is managed; it
refuses to modify unexpected A/AAAA/CNAME records. The legacy configuration
continues to serve the pause screen until the split-host deployment is enabled.

Verification: `npm run build && node --test worker/public-dns.test.mjs` uses an
in-memory database, simulated email and a fake Cloudflare API. It does not send
a real email or modify real DNS.
