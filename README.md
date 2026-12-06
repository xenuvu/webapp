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

Klangatlas is built with HTML, CSS and vanilla JavaScript. Cloudflare Workers serves both the frontend and the access-control API. Cloudflare D1 stores access codes, session records, administrator accounts and daily page-view totals. Resend handles transactional email.

There is no frontend framework or separate application server. A small Node.js build script packages the static assets and HTML templates into a deployable Worker.

| Path | Purpose |
| --- | --- |
| `dist/` | Atlas interface, maps, photographs, audio and favicon |
| `docs/brand/` | Klangatlas project artwork and separate developer signature |
| `worker/access.mjs` | HTTP routing, authentication, sessions and administration |
| `worker/access.html` | Classroom sign-in |
| `worker/admin-login.html` | Administrator sign-in |
| `worker/admin.html` | Administration console |
| `worker/legal*.html`, `worker/legal-content.mjs` | Public legal information |
| `worker/build.mjs` | Worker build script |
| `drizzle/` | D1 schema migrations |
| `wrangler.jsonc` | Cloudflare deployment configuration |

## Build and deployment

Requirements: a current Node.js LTS release, npm, and access to a Cloudflare account with Workers and D1 enabled.

Build the Worker from the repository root:

```sh
node worker/build.mjs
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
node worker/build.mjs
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

## UI component credits

The eleven featured [ObsidianUI](https://www.obsidianui.dev/components) components (MIT) are represented by native HTML/CSS/JavaScript adaptations: Dashboard Shell, Analytics Dashboard, Active Sessions, Status Bars (recorded page-view activity, not uptime), Discover Button, Split Showcase, Art Gallery (local station images, no WebGL), Hover Image, Draggable Marquee (finite scrollable gallery), Text Reel and Flip Text. The interface also uses raised controls and parallax-inspired image motion. Original CSS excerpts retain their MIT attribution. The project does not import the React runtime, demo data or external image services. See [license notice](docs/licenses/obsidianui.txt).
