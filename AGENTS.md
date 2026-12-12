# AGENTS.md

SuperBenefit's governance site (governance.superbenefit.org): plain Astro 7, built as a Cloudflare Worker with `@astrojs/cloudflare`. Its design is SuperBenefit's relaunch design: `src/styles/relaunch.css` holds its tokens and components.

- Agreements and policies come from the [governance](https://github.com/superbenefit/governance) repository. The governance server loads them on every push and serves them at `/api/v1/documents`; the build reads them from there and prerenders a page for each, plus `/policies/` (the index of every agreement, policy and template), `/code-of-conduct/` and `/contributing/`. When they change, the server starts a site build through its Workers Builds deploy hook.
- The overview (`/`), the three governing bodies' pages (`/community/`, `/dao/`, `/administration/`), `/metagovernance/`, `/proposals/`, `/members/`, `/search/` and the proposal and member detail pages render on request in the Worker. They read the [governance server](https://github.com/superbenefit/governance-server)'s DAOIP-2 API through Astro live collections.
- Each body's page holds everything about that body: what it decides, how it votes, its proposals, its people and its agreements and policies. `/metagovernance/` holds how governance itself works and changes: the amendment process, the on-chain setup and permissions of each body (admins included), the repository rules, the document and metadata standards, and the API. Keep day-to-day governance content out of it.

## Stack

- Node 26.15.0 (`.node-version`), npm 11.21.3 (`packageManager`)
- astro 7.5.1, @astrojs/cloudflare 15.0.0, cf 1.1.0 (the Cloudflare CLI), TypeScript 6.0.3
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

- `src/content.config.ts`: the `docs` collection and `rootDocs` (code of conduct, contributing guide), both filled by `documentsLoader` from the server. Change a document in the governance repository, never here.
- `src/live.config.ts`: live collections `bodies`, `proposals`, `members`, `activities`.
- `src/loaders/governance.ts`: the live loader and the documents loader; the only file under `src/` that may name the `GOVERNANCE` binding, `GOVERNANCE_URL` or a `/api/v1/` path (`test/loader.test.mjs` enforces this).
- `src/governance/`: pure TypeScript behind the pages (Node tests import these files directly).
- `src/pages/`: the on-demand routes, each with `export const prerender = false`, and the prerendered document pages (`[...slug].astro`, `/policies/`, `/code-of-conduct/`, `/contributing/`).
- `src/layouts/`: `Base` (header, footer) and `Docs` (sidebar, page, table of contents, mobile section menu).
- `src/components/`: the design's components (`Header`, `Footer`, `Side`, `Toc`, `Mbar`, `ProposalCard`, `StatusPill`, `Callout` and others), `BodyPage` (the shared body page) and `DocPage` (a governance document).
- `src/site/`: pure TypeScript for the page structure: navigation and sidebar (`nav.ts`), the site's names for the bodies (`bodies.ts`), proposal filters, statuses and counts.
- `src/plugins/governance-links.mjs`: a Sätteri Markdown plugin that points links between governance documents at site pages, or at GitHub for files the server doesn't publish.
- `src/legacy-redirects.mjs`: the fixed map from the old site's proposal URLs to `/proposals/<n>-L`, and from the old `/governance/` body pages to the new ones.
- `src/cache.ts`: `cachePage()`, called by every governance page with the live results it rendered. Call it in the page file, never in a component: a component's frontmatter runs after the response headers are sent, so its caching is lost. The body pages load their data with `loadBodyPageData()` (`src/site/body-data.ts`) for this reason.
- `src/styles/`: `relaunch.css` (the design's tokens and components) and `governance.css` (the governance pages' own parts).
- `test/`: node:test suites; `test/fixtures/governance/` holds server responses for the loader, documents and Worker tests.
- `types/`: generated API types and the `cloudflare:workers` declaration.
- `.docs/`: ARCHITECTURE.md, CONTENT.md, DEVELOPMENT.md and research notes.

## Rules

- New pages reuse the layouts in `src/layouts/`, the components in `src/components/` and the classes in `relaunch.css`. Check a rendered page at desktop and mobile widths before calling it done.
- Every fact a page states comes from the governance data or the governance documents. Write copy in plain, direct English.
- The header navigation and the sidebar groups live in `src/site/nav.ts`; `test/helpers.mjs` holds the expected sidebar.
- A new governance route goes in `routeRules` in `astro.config.mjs` and in `test/cache.test.mjs`.
- Call the governance server with `fetch` over the service binding, never RPC methods: Workers Cache only covers `fetch`.
- After a server API change, run `npm run api:types`, commit `types/governance-api.d.ts`, and run `npm run check`.

## Deploy

- Workers Builds deploys the site when a change merges to the production branch (`main`): build command `npx cf build`, deploy command `npx cf deploy --prebuilt`. Never run `cf deploy` or upload versions by hand.
- Domains and routes are set by a person in the Cloudflare dashboard, not in config. `cloudflare.config.ts` commits no account ID and no domain: Workers Builds supplies the account, and locally `CLOUDFLARE_ACCOUNT_ID` does. The site holds governance.superbenefit.org as a custom domain, and the server Worker answers governance.superbenefit.org/api/* through a route.
- `bindings.text()` holds non-secret values only. Secrets are declared with `bindings.secret()` and set as Worker secrets.
- The Worker's only binding besides `ASSETS` is `GOVERNANCE`, a service binding to the `governance-server` Worker. `GOVERNANCE_URL` is declared only in `development` mode (`astro dev`).
