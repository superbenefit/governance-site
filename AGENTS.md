# AGENTS.md

SuperBenefit's governance site (governance.superbenefit.org): plain Astro 7, built as a Cloudflare Worker with `@astrojs/cloudflare`. Every fact a page states comes from the governance data or the governance documents. Copy is plain, direct English.

- Agreements and policies come from the [governance](https://github.com/superbenefit/governance) repository. The governance server loads them on every push and serves them at `/api/v1/documents`; the build reads them from there and prerenders a page for each, plus `/policies/` (the index of every agreement, policy and template), `/code-of-conduct/` and `/contributing/`. `/participate/`, `/metagovernance/` and `/members/cells/join/` are prerendered too. `/legal/` takes its facts from the front matter of `agreements/dao/legal.md` and its contracts from the API. When they change, the server starts a site build through its Workers Builds deploy hook.
- The overview (`/`), the three governing bodies' pages (`/community/`, `/dao/`, `/general-circle/`), `/legal/`, `/proposals/`, `/members/` (the roles), `/members/directory/`, `/members/cells/`, `/search/` and the proposal and member detail pages (`/members/directory/<address>/`; the old `/members/<address>/` and `/members/?...` links redirect there) render on request in the Worker. They read the [governance server](https://github.com/superbenefit/governance-server)'s DAOIP-2 API through Astro live collections.
- Each body's page holds everything about that body: what it decides, how it votes, its proposals, its people, its agreements and policies, and its contract and permissions. `/members/` holds the roles, the admins included. `/participate/` holds the steps for taking part, and `/metagovernance/` how governance itself works and changes: how a change is decided, how the repository is kept, the metadata standards, and the API. Keep day-to-day governance content out of it.

## Stack

- Node 26.15.0 (`.node-version`), npm 11.21.3 (`packageManager`)
- astro 7.5.1, @astrojs/cloudflare 15.0.0, cf 1.1.0 (the Cloudflare CLI), TypeScript 6.0.3
- Worker config is `cloudflare.config.ts` (read by the adapter and `cf`). There is no Wrangler config and no Wrangler.
- `astro` and `@astrojs/cloudflare` are pinned to exact versions because the Cloudflare cache provider is experimental. Upgrade them together.

## Commands

```bash
npm ci
npm run dev        # dev server at localhost:4321
npm run check      # astro check
npm test           # Node's test runner, with a stand-in governance server and no network
npm run build      # Build Output in .cloudflare/output/v1/: assets (static pages) and bundle (the Worker)
npm run api:types  # regenerate types/governance-api.d.ts from the server's OpenAPI document
```

After a server API change, run `npm run api:types`, commit `types/governance-api.d.ts`, and run `npm run check`.

`npm run dev`, `npm run check` and `npm run build` read the governance server at `https://governance.superbenefit.org`, or at `GOVERNANCE_URL` when it is set in the shell (for a local server: `GOVERNANCE_URL=http://localhost:8787 npm run build`). They fail when the server can't be reached.

## Layout

- `src/content.config.ts`: the `docs` collection, filled by `documentsLoader` from the server, with each document's repository path in `path`, and the `snapshotProposals` collection, the Markdown text of each legacy Snapshot proposal, and the `cellTexts` collection, the longer description in each cell's file. Change a document in the governance repository, never here.
- `src/live.config.ts`: live collections `bodies`, `proposals`, `members`, `activities`, `cells`, `contracts`.
- `src/loaders/governance.ts`: the live loader and the documents loader; the only file under `src/` that may name the `GOVERNANCE` binding, `GOVERNANCE_URL` or a `/api/v1/` path. It calls the server with `fetch` over the service binding, never RPC methods: Workers Cache only covers `fetch`.
- `src/governance/`: pure TypeScript behind the pages.
- `src/pages/`: the on-demand routes, each with `export const prerender = false`, and the prerendered document pages (`[...slug].astro`, `/policies/`, `/code-of-conduct/`, `/contributing/`), `/participate/`, `/metagovernance/` and `/members/cells/join/`.
- `src/layouts/`: `Base` (header, footer) and `Docs` (sidebar, page, "On this page", and the bar that replaces both on phones).
- `src/components/`: the design's components (`PageHead` and `TitleBlock` for titles, `PageSection` for sections, `Disclosure` for detail that starts closed, `Ledger`, `DocumentList`, `ProposalCard` and others), `BodyPage` (the shared body page) and `DocPage` (a governance document).
- `src/site/`: pure TypeScript for the page structure: the pages in their four groups, which every menu lists (`nav.ts`), the documents by topic (`docs.ts`), the site's names for the bodies (`bodies.ts`), proposal filters and statuses.
- `src/plugins/governance-links.mjs`: a Sätteri Markdown plugin that points links between governance documents at site pages, or at GitHub for files the server doesn't publish. `src/plugins/snapshot-proposals.mjs`: a Sätteri Markdown plugin for legacy Snapshot proposal text.
- `src/legacy-redirects.mjs`: the fixed map from the old site's proposal URLs to `/proposals/<n>-L`, from older body pages to the new ones, and from governance documents and folder pages that moved.
- `src/cache.ts`: `cachePage()`, called by every governance page with the live results it rendered. Call it in the page file, never in a component: a component's frontmatter runs after the response headers are sent, so its caching is lost. The body pages load their data with `loadBodyPageData()` (`src/site/body-data.ts`) for this reason.
- `src/styles/`: the global stylesheets.
- `public/cell-logos/`: one logo per cell, named by the cell's slug. A cell file in the governance repository links its logo in `avatar`.
- `test/`: the tests. `pages.test.ts` runs the site with Astro's dev server and reads its pages; `data.test.ts` tests `src/governance/` and `src/site/`; `server.ts` is the stand-in for the governance server.
- `types/`: the API types generated from the governance server's OpenAPI document (`npm run api:types`). The `cloudflare:workers` types are the ones `@astrojs/cloudflare` generates in `.cloudflare/types/`.
- `astro.config.mjs`: integrations, the Markdown processor and `routeRules`. A new governance route goes in `routeRules`.
- `.docs/`: ARCHITECTURE.md, CONTENT.md, DEVELOPMENT.md and research notes.

## Rules

- **Requirement:** documented best practice and reliable, conventional code. No unnecessary hand-rolled code, no hacks, no departures from Astro's loader and content model, and no hand-rolled Markdown.
- **Markdown:** all Markdown is rendered by Astro's renderer, through a build-time loader's `renderMarkdown()`, and shown with `render()` and `<Content />`. HTML from the server reaches pages through a live entry's `rendered.html`. Never build HTML from Markdown with regular expressions or string templates. If the server's data doesn't fit, change the server.
- **Loaders:** `filePath` and `fileURL` only for real files. Data the site needs goes in the collection schema. Markdown plugins get data through frontmatter. No global variables.
- **Styles:** global CSS is only `tokens.css`, `base.css` and `prose.css`. Everything else goes in the component's scoped `<style>`. No inline `style` attributes, no `!important`, no rule that undoes another.
- **Values that can change** (thresholds, approvals, members, addresses) are read from the governance data. Never write one into a page.
- **Long pages:** put the facts first and close what most readers can skip in a `Disclosure`. Its id is inside the `<details>`, so a link to it opens it without a script.
- **Mockup kit:** a picture of how pages look. Never copy its CSS, markup, class names or comments.
- **Interaction:** the header menu follows Starlight's [`MobileMenuToggle.astro`](https://github.com/withastro/starlight/blob/main/packages/starlight/src/components/MobileMenuToggle.astro) and [`PageFrame.astro`](https://github.com/withastro/starlight/blob/main/packages/starlight/src/components/PageFrame.astro): one button with `popovertarget`, one popover pane, the open state styled with `:popover-open`, and a script only for focus. Other disclosures use the element MDN documents for them, such as `<details>` elements sharing a `name`. Check them in Firefox (Gecko), Chromium and WebKit, and with JavaScript off, before calling them done.
- **Search:** Pagefind, run at build time the way Starlight runs it. Don't write text search by hand.
- **Types and config:** use the types `cf` generates; no hand-written module declarations. Plain values in `bindings.text()`, secrets through `cf`.
- **Comments** describe this repository's code. Other repositories are linked by full URL. No references to files, tests or tools that aren't here.
- **Tests:** write one where a fault would hurt: what a page says when the server fails or has nothing, how results, votes and voting power are worded, links between documents, old addresses. Not for layout, copy or what a type already guarantees. A bug fix comes with a test that fails without it. Tests never reach the real server.
- **Not without asking the owner:** CI, workflows, Dependabot or new dependencies.
- **Done means checked:** `npm run check`, `npm test` and `npm run build` pass, and each changed page is compared with its mockup at 1440px and 390px. The PR description lists each Astro, Starlight, Cloudflare, Pagefind or MDN page the work was checked against.
- **PRs:** plain, descriptive titles and descriptions with no jargon. Dependent PRs are linked as a native GitHub stack.

## Deploy

- Workers Builds deploys the site when a change merges to the production branch (`main`): build command `npx cf build`, deploy command `npx cf deploy --prebuilt`. Never run `cf deploy` or upload versions by hand.
- Domains and routes are set by a person in the Cloudflare dashboard, not in config. `cloudflare.config.ts` commits no account ID and no domain: Workers Builds supplies the account, and locally `CLOUDFLARE_ACCOUNT_ID` does. The site holds governance.superbenefit.org as a custom domain, and the server Worker answers governance.superbenefit.org/api/* through a route.
- `bindings.text()` holds non-secret values only. Secrets are declared with `bindings.secret()` and set as Worker secrets.
- The Worker's only binding besides `ASSETS` is `GOVERNANCE`, a service binding to the `governance-server` Worker. `GOVERNANCE_URL` is not a Worker variable: it is an `astro:env` variable in `astro.config.mjs`, read by builds and `astro dev`. The deployed Worker always reads the server through `GOVERNANCE`.
