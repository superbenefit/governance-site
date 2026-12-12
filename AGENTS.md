# AGENTS.md

SuperBenefit DAO's governance site: Astro 7 and Starlight, built as a Cloudflare Worker with `@astrojs/cloudflare`.

- Agreements and policies come from the [governance](https://github.com/superbenefit/governance) repository. The governance server loads them on every push and serves them at `/api/v1/documents`; the build reads them from there and prerenders them. When they change, the server starts a site build through its Workers Builds deploy hook.
- `/governance`, `/proposals`, `/members` and their detail pages render on request in the Worker. They read the [governance server](https://github.com/superbenefit/governance-server)'s DAOIP-2 API through Astro live collections.

## Stack

- Node 26.15.0 (`.node-version`), npm 11.21.3 (`packageManager`)
- astro 7.5.1, @astrojs/starlight 0.43.3, @astrojs/cloudflare 15.0.0, cf 1.1.0 (the Cloudflare CLI), TypeScript 6.0.3
- Worker config is `cloudflare.config.ts` (read by the adapter and `cf`). There is no Wrangler config and no Wrangler.
- `astro` and `@astrojs/cloudflare` are pinned to exact versions because the Cloudflare cache provider is experimental (`test/cache.test.mjs` checks this). Upgrade them together.

## Commands

```bash
npm ci
npm run dev        # dev server at localhost:4321
npm run check      # astro check
npm run build      # Build Output in .cloudflare/output/v1/: assets (static pages) and bundle (the Worker)
npm test           # node:test suites; run after npm run build (runs the built Worker in Miniflare)
npm run api:types  # regenerate types/governance-api.d.ts from the server's OpenAPI document
```

CI (`.github/workflows/ci.yml`) runs `npm ci`, `npm run check`, `npm run build` and `npm test` on every push and pull request.

`npm run check`, `npm run build` and `npm test` read the governance documents from `https://governance.superbenefit.org/api/v1/documents`, or from `GOVERNANCE_URL` when it is set in the shell (for a local server: `GOVERNANCE_URL=http://localhost:8787 npm run build`). They fail when the server can't be reached.

## Layout

- `src/content.config.ts`: Starlight's `docs` collection and `rootDocs` (code of conduct, contributing guide), both filled by `documentsLoader` from the server. Change a document in the governance repository, never here.
- `src/live.config.ts`: live collections `bodies`, `proposals`, `members`, `activities`.
- `src/loaders/governance.ts`: the live loader and the documents loader; the only file under `src/` that may name the `GOVERNANCE` binding, `GOVERNANCE_URL` or a `/api/v1/` path (`test/loader.test.mjs` enforces this).
- `src/governance/`: pure TypeScript behind the pages (Node tests import these files directly).
- `src/pages/`: the on-demand routes, each with `export const prerender = false`, and the prerendered `/code-of-conduct` and `/contributing` pages.
- `src/plugins/governance-links.mjs`: a Sätteri Markdown plugin that points links between governance documents at site pages, or at GitHub for files the server doesn't publish.
- `src/legacy-redirects.mjs`: the fixed map from the old site's proposal URLs to `/proposals/<n>-L`.
- `src/cache.ts`: `cachePage()`, called by every governance page with the live results it rendered.
- `src/sidebar.mjs`: the fixed sidebar (`test/helpers.mjs` holds the expected one).
- `src/styles/`: design tokens and the Starlight theme mapping.
- `test/`: node:test suites; `test/fixtures/governance/` holds server responses for the loader, documents and Worker tests.
- `types/`: generated API types and the `cloudflare:workers` declaration.
- `.docs/`: ARCHITECTURE.md, CONTENT.md, DEVELOPMENT.md and research notes.

## Rules

- Import `StarlightPage` from `@astrojs/starlight/components/StarlightPage.astro`, never from the `@astrojs/starlight/components` barrel, which breaks the Worker build.
- A new governance route goes in `routeRules` in `astro.config.mjs` and in `test/cache.test.mjs`.
- Call the governance server with `fetch` over the service binding, never RPC methods: Workers Cache only covers `fetch`.
- After a server API change, run `npm run api:types`, commit `types/governance-api.d.ts`, and run `npm run check`.

## Deploy

- Workers Builds deploys the site when a change merges to the production branch (`main`): build command `npx cf build`, deploy command `npx cf deploy --prebuilt`. Never run `cf deploy` or upload versions by hand.
- Domains and routes are set by a person in the Cloudflare dashboard, not in config. `cloudflare.config.ts` commits no account ID and no domain: Workers Builds supplies the account, and locally `CLOUDFLARE_ACCOUNT_ID` does. The site holds governance.superbenefit.org as a custom domain, and the server Worker answers governance.superbenefit.org/api/* through a route.
- `bindings.text()` holds non-secret values only. Secrets are declared with `bindings.secret()` and set as Worker secrets.
- The Worker's only binding besides `ASSETS` is `GOVERNANCE`, a service binding to the `governance-server` Worker. `GOVERNANCE_URL` is declared only in `development` mode (`astro dev`).
