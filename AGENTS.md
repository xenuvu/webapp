# Development and deployment

GitHub is the source of truth for application code. Use Cloudflare Workers for production hosting and D1 for persistence. Do not deploy through ChatGPT Sites.

- Commit every source change before deployment; write English commit messages without personal information or secrets.
- Keep all runtime credentials in Cloudflare Worker secrets. Never commit API keys, login codes or private email addresses.
- Before changing production DNS, reconcile the source with the currently published site, run the build, verify authentication and email delivery, and confirm the new deployment. Do not redirect production traffic to an older snapshot.
- Preserve the existing database and apply only reviewed, necessary migrations. Do not export personal login records into GitHub.
- Prefer GitHub-triggered Cloudflare deployments after the production build and secrets have been verified.

## Build

Run `node worker/build.mjs`, then `node --input-type=module --check < dist/server/index.js`.

## Production migration

The existing repository and Cloudflare Worker are not yet verified against the current production site. Obtain the current production source, reconcile it with this repository, and configure the required runtime secrets before enabling automated deployment or moving DNS. Keep the existing production endpoint available until the new endpoint passes smoke tests. Retire the obsolete endpoint only after cutover succeeds.
