# Shoppingmart Global

Shoppingmart Global is a global one-stop sourcing platform.

- Website: https://shoppingmartglobal.com
- Sales: global.sales@shoppingmartglobal.com
- Project identifier: `shoppingmart-global`

Use Node.js 22.23.1 or a later 22.x release (the SQLite regression tests require
Node 22). Run `npm ci --ignore-scripts --no-fund --no-audit`, `npm run audit:deps`,
and `npm run check` to verify a checkout. This checks dependency consistency and
runs worker and client form tests,
regenerates the sitemap, builds all language routes, and checks the generated HTML.
The production build is written to `dist/shoppingmart-global/browser`.

See [the migration checklist](docs/global-migration-checklist.md) for deployment
and email setup still requiring confirmation.

See [search discovery and measurement](docs/search-discovery.md) for SEO, answer
content, language URLs, crawler policy, and post-deployment checks.

See [the predeployment review](docs/predeployment-review.md) for verified fixes,
security checks, and unresolved launch requirements.

See [quotation delivery and release order](docs/quotation-delivery.md) for the
required additive database migration, retry behavior and notification monitoring.
`npm run deploy` requires a clean advisory audit and all code checks to pass.
