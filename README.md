<p align="center"><img src="docs/brand/banner.svg" alt="Klangatlas — Irish folk music, history and migration" width="100%"></p>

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
- Interactive pixel map of approximate login regions, with role-coloured markers and local city labels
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

Session records are retained for approximately 24 hours and cleaned up on a 15-minute schedule. Device and network-location information is approximate and should not be treated as precise location data. Login-map coordinates are rounded to a 0.5-degree grid before storage, share the session retention period, and are rendered locally without external map requests. The page-view chart uses aggregate UTC-day totals, not individual tracking.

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

## Administration console

The new console uses the original MIT-licensed Dashboard Shell, Number Animation and command primitives alongside shadcn/ui card, chart, table, form and feedback components. The project-specific application uses the existing authenticated Worker API; it does not depend on the previous administration markup or demo data. The local map uses Natural Earth country boundaries distributed through world-atlas, with approximate login-region markers. Chart values and session tables come from the Worker.

```sh
npm install
npm run build
npx playwright install chromium
npm run test:ui
```

Browser tests use synthetic data in an isolated local server, not production credentials or sessions. The public atlas, authentication, and database remain unchanged.

Third-party license notices: [component library](docs/licenses/obsidianui.txt) and [shadcn/ui](docs/licenses/shadcn.txt).

## Appearance and code display

The atlas and administration pages use a locally rendered pixel background with optional pointer interaction. The administration console includes a locally bundled, MIT-licensed shine border component ([license](docs/licenses/magicui.txt)). Appearance and workspace preferences remain in browser storage. The current classroom code can be revealed only by the owner through a separate authenticated, same-origin POST; the code is never included in the dashboard payload or browser storage. New codes retain their HMAC verification value and a generation-bound AES-GCM ciphertext with a domain-separated HKDF key. Existing hash-only codes cannot be recovered. Apply migration `0007_sealed_class_code.sql` before deploying this version. The encrypted display value is cleared after expiration during scheduled cleanup or on revocation. Administrator email codes remain hash-only.
