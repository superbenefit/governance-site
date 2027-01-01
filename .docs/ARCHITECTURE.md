# Architecture

The design is fixed by the [system plan](https://github.com/superbenefit/governance-server/blob/main/docs/PLAN.md) (§7 for the site). This page describes the site as built.

## Overview

The site is a plain Astro 7 project built as a Cloudflare Worker with `@astrojs/cloudflare`. It used Starlight until the relaunch rebuild; Starlight's fixed docs layout, sidebar and theme could not carry the relaunch design's structure (body pages, proposal cards, a section menu on mobile), so the site now has its own layouts and components.

- **Rendering mode:** Astro's default static output. Every page is prerendered unless it sets `export const prerender = false`; those render on request in the Worker.
- **Agreements and policies** come from the governance server's `/api/v1/documents` at build time and are prerendered (`src/pages/[...slug].astro`, `/policies/`, `/code-of-conduct/`, `/contributing/`). They only change when the server starts a new build.
- **Governance routes** render on request: the overview `/`, the body pages `/community/`, `/dao/` and `/general-circle/`, `/legal/`, `/proposals/`, `/proposals/[slug]`, `/members/`, `/members/directory/`, `/members/directory/[address]`, `/members/cells/` and `/search/`. They read the governance server through Astro live collections (plan §7, see below).
- **No live data:** the server collects data every 12 hours (plan §1 Refresh) and nothing on the site tries to be current between runs. A finished proposal is archived by the server once and never changes; an open one shows only its basic information, who can vote and a link to the Aragon app.
- **No sessions:** `session: false` in `astro.config.mjs`, so the adapter configures no KV namespace.
- **No image service binding:** the adapter uses `imageService: 'passthrough'`; the site has no images to transform.
- Pages render fully without JavaScript. The one exception is the document results on `/search/`, which come from the Pagefind index in the browser.

## Content

The governance server loads the [governance repository](https://github.com/superbenefit/governance)'s published documents on every push to its `main` branch and serves them at `/api/v1/documents` (plan §4 Documents). The `docs` collection (`src/content.config.ts`) uses `documentsLoader` from `src/loaders/governance.ts`, which reads that document once per build, from `GOVERNANCE_URL` in the build's environment or else `https://governance.superbenefit.org`. Each entry gets the id Astro's `glob()` loader would give the same file (`documentId()` in `src/site/docs.ts`) and keeps its repository path in `path`. Entries are rendered with the site's Markdown processor, with the document's path and the published paths in a `governance` front matter key, which `src/plugins/governance-links.mjs` reads to point links between documents at their pages. A build that can't read the documents, or gets none, fails, so the live site stays as it was.

The `snapshotProposals` collection, filled by `snapshotProposalsLoader` from the same file, holds the Markdown text of each legacy Snapshot proposal (`markdown` in `/api/v1/proposals/{slug}`), keyed by slug, with any `authors` the server lists. Snapshot proposals never change, so they are read once per build. The entries are rendered with the site's Markdown processor and a `source: snapshot` front matter key, which `src/plugins/snapshot-proposals.mjs` reads. A build fails if the server sends no Markdown for a legacy proposal.

The `cellTexts` collection, filled by `cellTextsLoader`, holds the longer description in each cell's file (`about` in `/api/v1/cells`), which is Markdown, by the cell's slug. The Cells page shows it beside the cell's live data.

When a push changes the documents, the server calls the site's Workers Builds deploy hook, and the build that follows publishes them.

| Repository file | URL |
|---|---|
| `agreements/**/*.md` | `/agreements/...` |
| `policies/**/*.md` | `/policies/...` |
| `proposals/templates/*.md` | `/proposals/templates/...` (listed under Templates on `/policies/`) |
| `CODE_OF_CONDUCT.md` | `/code-of-conduct/` |
| `CONTRIBUTING.md` | `/contributing/` |

The server publishes only these; `readme.md` files are maintainer notes. The repository's folder pages (`index.md`, `policies/index.md` and others) are not given pages: the site's own pages stand in their place (see Navigation). Front matter needs a `title`; `description` is used as the page's lede and meta description. Each document renders through `src/components/DocPage.astro`: crumbs, title, description, where it stands, the content and an Edit on GitHub link. `status` (`draft`, `in effect` or `not written yet`) and `filed` (the day an agreement was filed) come from the document's front matter; a document without them shows neither. The code of conduct and contributing guide are in the same collection and have pages of their own, `src/pages/code-of-conduct.astro` and `src/pages/contributing.astro`, which load them with `getEntry()`.

Links between governance files are written for GitHub (`../voting-policy.md`). `src/plugins/governance-links.mjs`, a Sätteri mdast plugin set in `astro.config.mjs`, rewrites each relative `.md` link to the page the site publishes for that file, matching file names without regard to case, or to the file on GitHub when the server doesn't publish it. A link to a folder (`agreements/`) goes to the page that takes its place (`/policies/#agreements`). It reads the published paths from the `governance` front matter key the documents loader adds.

## Old proposal URLs

The old site served Snapshot proposals at `/proposals/<Snapshot proposal id>`, and the first version of this site had body pages under `/governance/`. `src/legacy-redirects.mjs` maps each of the 16 proposal URLs to `/proposals/<n>-L`, and `/governance/`, `/governance/sbp`, the DAO body's address, `/governance/gcp`, `/governance/admin` and `/proposals/templates` to `/`, `/community/`, `/dao/`, `/general-circle/`, `/members/#admin` and `/policies/#templates`. `/administration/`, the General Circle's address until January 2027, leads to `/general-circle/`, the repository's folder pages lead to their part of `/policies/`, and `/agreements/dao/legal/` leads to `/legal/`. It also maps the addresses of governance documents that moved. Astro's `redirects` turns the map into 301 redirects, both in the static assets' `_redirects` file and in the Worker's router, where they take precedence over `/proposals/[slug]`.

`astro.config.mjs` adds one more redirect, a 302 from `/api` to `/api/v1/`, the governance server's API reference. The server's Worker route is `/api/*`, which doesn't cover `/api` without a slash, so that address comes to this site.

## Live collections

`src/live.config.ts` defines six live collections that mirror the server's documents (plan §6, §7). All are backed by one loader, `src/loaders/governance.ts`, the only code in the site that knows the server: no other file under `src/` names the binding, `GOVERNANCE_URL` or an API path.

| Collection | Server document | Entry id | Collection filter |
|---|---|---|---|
| `bodies` | `/api/v1/bodies` | the body key: its slug lowercased (`gcp`), or its lowercase address while its metadata is pending (`bodyKey()`) | `kind` |
| `proposals` | `/api/v1/proposals`; entries from `/api/v1/proposals/{slug}` | the slug (`GCP-1`, `1-L`) | `body` (key, CAIP-10 id or address), `status` (`OPEN` or an outcome, case-insensitive), `type` (DAOIP-4), `source` |
| `members` | `/api/v1/members` | the checksummed address | `body` (CAIP-10 id or address) |
| `activities` | `/api/v1/activity` (archived and legacy proposals only) | the DAOIP-2 activity id | `proposal` (slug), `member` (CAIP-10 id or address), `kind` |
| `cells` | `/api/v1/cells` | the cell's slug, or its account's lowercase address while it has no file | none |
| `contracts` | `/api/v1/contracts` | the lowercase address | none |

- `loadCollection` fetches the whole document and filters it in the loader. `loadEntry` fetches `/api/v1/proposals/{slug}` for a proposal (the entry then also has `actions` and, once archived, `activities`; an Aragon proposal's description, which the server sends as HTML, is the entry's `rendered` HTML, shown with `render()`) and picks a body, member or activity from its document. A body or member can be looked up by key, CAIP-10 id or address.
- **Server access:** the `GOVERNANCE` service binding, called with `fetch` (never RPC methods: Workers Cache only covers `fetch`). In `astro dev` the loader reads `GOVERNANCE_URL` (an `astro:env` variable set in the shell), or else `https://governance.superbenefit.org`, with the global `fetch`. `cloudflare:workers` is imported on first use, because `astro sync` (run by `astro check` and `astro build`) loads the live config in Node, where that module does not exist. Its types are the ones `@astrojs/cloudflare` generates in `.cloudflare/types/`.
- **Cache hints:** every entry has `tags` (`bodies` + `body:<key>`, `proposals` + `proposal:<slug>`, `members` + `member:<lowercase address>`, `activities` + `proposal:<slug>`, `cells` + `cell:<slug>`, `contracts`). A collection result also carries its collection tag.
- **Errors:** nothing throws. A server that is unreachable, answers non-2xx or sends an unexpected body gives `error`, a `GovernanceError` (`GovernanceError.is(error)`, `error.status` is the HTTP status when there was one). An unknown entry gives Astro's `LiveEntryNotFoundError` (`LiveEntryNotFoundError.is(error)`), so pages can tell "not found" (404) from "data unavailable".
- **Types:** `types/governance-api.d.ts` is generated from the server's `/api/v1/openapi.json` by `npm run api:types` and committed. The loader's `LiveLoader<…>` generics use it, so `astro check` fails where the loader uses a field the API no longer has. There is no second schema in the site.

## Pages

The site is organised for a reader who wants to understand how SuperBenefit governs itself. The header menu has a search box, then the site's pages in four groups (see Navigation). The menu is built the way Starlight builds its mobile menu: a Menu button with `popovertarget` and a `popover` pane in the header (`src/components/Header.astro`). The browser opens and closes it, with or without JavaScript, and the pane's full-screen styles apply only under `:popover-open`. A small script makes the rest of the page inert while the menu is open.

| Route | File | Shows |
|---|---|---|
| `/` | `src/pages/index.astro` | a search box, who decides, the latest decision or the open votes, the ways to take part, and the official record |
| `/community/`, `/dao/`, `/general-circle/` | `src/components/BodyPage.astro`, with data loaded and caching set in each page file | everything about one body: its key facts, what it decides, how a vote works, its proposals, its people and its agreements and policies, with its contract and permissions closed until asked for |
| `/legal/` | `src/pages/legal/index.astro` | the company, its documents, its contracts and the address of the official record. The facts are lists in the front matter of `agreements/dao/legal.md` (`company`, `documents`, `money`), so a fact added there shows without a change here; the contracts come from the `contracts` collection (`src/site/contracts.ts` says what each is for) |
| `/participate/` | `src/pages/participate/index.astro` | how to vote, make a proposal, work in a cell and raise a dispute, as steps; prerendered |
| `/metagovernance/` | `src/pages/metagovernance/index.astro` | how governance changes: how a change is decided, how the repository is kept, the document and proposal standards, and the API; prerendered |
| `/proposals/` | `src/pages/proposals/index.astro` | every proposal: current ones as cards, the admins' setup actions and the older Snapshot votes as tables, most of them closed until asked for, with a search box and body and status dropdowns |
| `/proposals/[slug]` | `src/pages/proposals/[slug].astro` | the open, archived or legacy view (see Proposal page below) |
| `/members/` | `src/pages/members/index.astro` | the five roles (`src/site/roles.ts`), each with who holds it now and what they can do, with its commitments closed until asked for |
| `/members/directory/` | `src/pages/members/directory/index.astro` | every member by voting power, ten at a time, with a search box and a body dropdown |
| `/members/directory/[address]` | `src/pages/members/directory/[address].astro` | each membership (body, role, evidence), a token holder's voting power beside its balance and delegate, and the member's votes and approvals |
| `/members/cells/` | `src/pages/members/cells/index.astro` | each of the DAO's cells that is set up: what it does and its people, with its account and when it was last read closed until asked for, and how a team joins |
| `/members/cells/join/` | `src/pages/members/cells/join.astro` | how a cell sets itself up; prerendered |
| `/search/` | `src/pages/search/index.astro` | the pages and documents that match, part by part, from the Pagefind index, then the proposals, cells and members that match every word of the query (see Search) |
| `/policies/` | `src/pages/policies/index.astro` | every agreement, policy and template, by topic, with its status; the guides and templates are closed until asked for |

The body pages use the site's own names for the bodies (`src/site/bodies.ts`): the server's SBP is SuperBenefit Community, the 2-of-2 multisig is SuperBenefit DAO, GCP is the General Circle, and ADMIN is listed as Admin on the Members page only. Old keys (`sbp`, `gcp`, the DAO's address) still work in filters.

- **Plain language** comes from `src/governance/describe.ts`, pure functions of the server's documents: `permissionLines()` ("Anyone can execute a proposal in this body once it has passed.", grants to anyone first) with `conditionText()` ("Its condition currently allows only setMetadata on the DAO."; a plugin's own create-proposal condition is described from its settings, as "The listed members" or a minimum of voting power) and `membershipsIn()` (token holders by voting power). Token amounts assume 18 decimals (GovernanceERC20); ratios use Aragon's 10^6 = 100%.
- **Evidence** (R4): `src/governance/links.ts` `evidenceLinks({ tx, logIndex })` gives one Etherscan and one Blockscout link, rendered by `src/components/EvidenceLinks.astro`. Neither explorer has a stable URL for a single log, so the link is the transaction's log tab (`https://etherscan.io/tx/<tx>#eventlog`, `https://eth.blockscout.com/tx/<tx>?tab=logs`) and the link text names the log (`Etherscan (log 647)`). Each permission (on a body's page), each membership, each vote or approval and each proposal record has them. In tables the links are short (`Etherscan · Blockscout`).
- **Proposal filters** are one GET form (no JavaScript): a search box and two native `<select>` dropdowns (`FilterSelect.astro`) in a `Disclosure` with an Apply filters button, the same at every screen width. A filtered list shows every match, with nothing closed. The URL is `/proposals/?body=general-circle&status=passed&q=signer`. `body` is `community`, `dao`, `general-circle`, `admin` or `legacy` (old keys `sbp`, `gcp`, `administration` and `off-chain` still work); `status` is `open`, `ended`, `passed` or `failed`; `q` matches the slug, title and summary. `src/site/proposals.ts` holds the parameters, the dropdowns' options (the body options count the proposals each would show) and the order (newest first); `src/site/status.ts` maps each proposal to the status shown on its pill.
- **Proposal page** (`/proposals/[slug]`): `src/governance/proposal.ts` holds its pure functions. `proposalView()` picks one of three views (plan §7):
  - **Open** (an Aragon proposal with status `OPEN`): the status pill, title and summary, who decides ("General Circle, 3 of its 6 signers must approve"), who proposed it, when voting opened and ends, the description, where it stands, the on-chain record and a "Vote in Aragon" button. Once its end date has passed (`votingEnded()`, from the row's `endDate` and the render time only) the pill reads "Voting ended, result pending" and the button "Open in Aragon". No tally or votes: the server records them when it archives the proposal.
  - **Archived** (status `EXECUTED`, `EXPIRED`, `ACCEPTED` or `REJECTED`): the same, with the result (tally bars for token voting, "It passed with 3 approvals. It needed 3." for a multisig), who approved or voted (only the voter's `current` vote counts; a replaced one is struck through) and what it changed in words (`changesOf()` in `src/site/record.ts`, for the calls the site knows). The decoded calls with their raw calldata (`actionViews()`) and the creation and execution records (`recordRows()`) are closed until asked for.
  - **Legacy** (a Snapshot `-L` proposal): the vote's dates and result, the description (the proposal's Markdown text from the server, which the `snapshotProposals` collection renders with Astro's Markdown processor; `src/plugins/snapshot-proposals.mjs` keeps Snapshot's line breaks, puts its headings under the page's own and turns IPFS images into links), the tally and the votes, each vote with a "Signed vote" link to its message on IPFS (`ipfsUrl()` in `links.ts`, the IPFS Foundation's `ipfs.io` gateway), the votes and a Snapshot record closed until asked for, with a note on how Snapshot records votes, the signed proposal on IPFS (from `contentURI`) and the Ethereum block voting power was read at (`snapshotBlock`), and "Open on Snapshot", never Aragon. Each part shows only when the server sends its field.

  Evidence links (Etherscan and Blockscout) go with each vote or approval and each record. The proposer, voters and creators link to their member page only when they are in the `members` collection (`accountLink()` in `links.ts`); anyone else (a removed signer, a former token holder, a legacy voter who holds no tokens now) links to their Etherscan address page, since `/members/directory/[address]` is a 404 for them. If the members collection cannot be read, every account links to Etherscan and the page is not cached. An unknown or malformed slug is a 404 ("Proposal not found"). The page calls `cachePage(Astro.cache, [proposal, bodies, members], archived)`, where `archived` is true for the archived and legacy views (see Caching).
- **Member pages** (`/members/directory/`, `/members/directory/[address]`): `src/governance/members.ts` holds their pure functions. The old member URLs (`/members/<address>/`, and `/members/` with `q`, `body` or `all`) redirect to them with a 301. `[address]` is the checksummed address (`memberPath()` in `links.ts`); any letter case and the CAIP-10 id resolve too, an ENS name does not. The list sorts members by their voting power in SuperBenefit Community, shows ten until asked for all, and filters by body with a dropdown (`FilterSelect.astro`) in the same kind of GET form as the proposals. `membershipViews()` gives each membership's body name and link, role, evidence and, for a token holder, voting power (`weight`), balance and delegate ("Themselves", "Never delegated" or the address). `memberVotes()` lists the member's `vote` and `approval` activities newest first, with every vote shown and a replaced one struck through as "Replaced by a later vote", as on the proposal page; legacy Snapshot votes link to their signed message on IPFS ("Signed vote") instead of a transaction, or read "Snapshot" if the server sends no IPFS address. The member page reads the `members` entry, the member's `activities` and `bodies` together (3 server requests) and calls `cachePage(Astro.cache, [member, activities, bodies])`; the activity log holds only archived and legacy proposals, so votes on an open proposal appear once it is archived; if the activities fail, only the Votes section shows "data unavailable".
- **Errors:** an unknown body, proposal or member sets HTTP 404 and renders "Body not found", "Proposal not found" or "Member not found" (`isNotFound()` checks for `LiveEntryNotFoundError`). A `GovernanceError` renders `src/components/DataUnavailable.astro` with HTTP 200. Either way `cachePage()` stops the page being cached.

## Caching

Governance pages are cached in Workers Cache by Astro route caching with the Cloudflare provider (plan §7 Caching).

- **Provider:** `cache: { provider: cacheCloudflare() }` in `astro.config.mjs` (`cacheCloudflare` from `@astrojs/cloudflare/cache`). It sends `Cloudflare-CDN-Cache-Control` and `Cache-Tag` headers and turns on `"cache": { "enabled": true }` in the Worker's config in the Build Output (`.cloudflare/output/v1/workers/default/worker.config.json`). Responses that declare no cache intent get `Cloudflare-CDN-Cache-Control: no-store` from the adapter, so prerendered pages and uncached routes are never cached by accident.
- **Route rules:** `routeRules` give `/`, `/community`, `/dao`, `/general-circle`, `/legal`, `/proposals`, `/proposals/[slug]`, `/members`, `/members/directory`, `/members/directory/[address]` and `/members/cells` `{ maxAge: 43200 }`: 12 hours, since the server collects data every 12 hours. There is no `swr`. The rules match with or without a trailing slash.
- **Pages:** each governance page calls `cachePage(Astro.cache, results, archived)` from `src/cache.ts` with every `getLiveEntry` / `getLiveCollection` result it rendered from:
  - each result's `cacheHint` tags are passed to `Astro.cache.set()` and accumulate into the `Cache-Tag` header;
  - an archived or legacy proposal page passes `archived`, which sets `Astro.cache.set({ maxAge: 2592000 })` (`ARCHIVE_RULE`, 30 days): its record never changes. A page that shows an open vote is kept only until the first such vote ends, so it never says that voting is open when it isn't. "Voting ended, result pending" can still show for up to 12 hours, until the server has the result;
  - if any result has an `error` (server unavailable, or not found), the page calls `Astro.cache.set(false)`: a "data unavailable" page or a 404 is never cached, whatever `archived` says.
- **No purge:** pages expire on their own, so nothing calls `Astro.cache.invalidate()`.
- **Pinned versions:** the Cloudflare provider is still experimental, so `astro` and `@astrojs/cloudflare` are pinned to exact versions in `package.json` (no `^` or `~`). Upgrade them together and re-run the checks.

### Fallback: caching by hand

If the Cloudflare provider changes or is withdrawn, do the same thing by hand:

1. Remove `cache` (and `routeRules`) from `astro.config.mjs`.
2. Turn on Workers Cache for the site in `cloudflare.config.ts`, under `worker`:

   ```ts
   cache: { enabled: true },
   ```

3. Have `cachePage()` in `src/cache.ts` set the headers itself instead of calling `Astro.cache.set()`: `Astro.response.headers.set('Cache-Control', 'public, max-age=43200')` on every governance page, `public, max-age=2592000` on an archived or legacy proposal page, and `Cache-Control: no-store` when a result has an error. Pages keep calling `cachePage()` unchanged.

There is still no purge.

## Navigation

`src/site/nav.ts` holds the site's pages in four groups that follow how SuperBenefit is organized: Bodies (who decides), People, Record (what was decided and agreed) and Process (how governance itself works). The header menu, the sidebar and the phone bar all read that one list.

- **Sidebar** (`src/components/Side.astro`, from 1024px): all four groups, in view while the page scrolls. On the Policies page and on every governance document, the documents are listed under Policies. The open page is marked with its body's colour, or orange.
- **Phone bar** (`src/components/Mbar.astro`, under 1024px): stays at the top of the screen with two dropdowns, the pages of the current group and "On this page". On a governance document the first one lists the other documents. They are `<details>` elements that share a `name`, so opening one closes the other, and a small script closes the list after a tap on a link to a section of the same page.
- **On this page** (`src/components/Toc.astro`, from 1024px): stays in view and marks the section being read with an `IntersectionObserver`, as Starlight's table of contents does.
- **Documents:** `TOPICS` in `src/site/docs.ts` groups the documents by subject and sets their order. A new document lands in its folder's topic without a code change. The repository's folder pages (`index.md` files that only list their folder) have no page here: `SITE_PAGES` says which page takes each one's place, and their addresses redirect there.

## Search

Search follows [Starlight's site search](https://starlight.astro.build/guides/site-search/), with [Pagefind](https://pagefind.app/):

- **Index:** the `pagefind-index` integration in `astro.config.mjs` runs Pagefind's [Node API](https://pagefind.app/docs/node-api/) in the `astro:build:done` hook, as Starlight's [`integrations/pagefind.ts`](https://github.com/withastro/starlight/blob/main/packages/starlight/src/integrations/pagefind.ts) does. It reads the prerendered HTML in the build output and writes the index to `pagefind/` there, which the Worker serves as static files.
- **What is indexed:** pages that pass `searchable` to the Docs layout, which puts `data-pagefind-body` on `<main>`: every governance document, the Policies index, Participate, Metagovernance, Code of conduct and Contributing. The edit link carries `data-pagefind-ignore`.
- **Pages rendered on request** have no HTML file in the build output, so Pagefind can't read them. `src/site/search-records.ts` holds a short text for each of their sections, and the integration adds each one with Pagefind's [`addCustomRecord`](https://pagefind.app/docs/node-api/#indexaddcustomrecord). A new section on one of those pages needs a record there. They hold no live values, because the index only changes with a build. `/search/` matches proposals (number, title, summary), cells (name, description) and members (ENS name, address) from the live collections on the server.
- **The page:** `/search/?q=` lists the live matches. A script loads `/pagefind/pagefind.js` with Pagefind's [JavaScript API](https://pagefind.app/docs/api/) and adds the page results above them: one result for each part of a page that matches ([sub-results](https://pagefind.app/docs/sub-results/)), with Pagefind's highlighted excerpt. Without JavaScript, or under `astro dev` where there is no index, the page shows the live matches only.

## Styling

Each component and page styles its own markup in a scoped `<style>` ([Astro: scoped styles](https://docs.astro.build/en/guides/styling/#scoped-styles)). A page that places a component passes it a `class` and sets its spacing under that class ([passing a class to a child component](https://docs.astro.build/en/guides/styling/#passing-a-class-to-a-child-component)). The only global stylesheets, imported once in `src/layouts/Base.astro`, are:

- `src/styles/tokens.css`: the design's custom properties (colours, fonts, text sizes, spacing, radii, the rule and the colour band).
- `src/styles/base.css`: element defaults, the page-width container (`.wrap`) and the shared text styles (`.display`, `.h2`, `.h3`, `.muted`, `.mono`), which pages share as Starlight's pages share the classes in its global [`util.css`](https://github.com/withastro/starlight/blob/main/packages/starlight/src/style/util.css).
- `src/styles/prose.css`: rendered Markdown and proposal text, which can't carry a component's scope ([Astro: styling Markdown](https://docs.astro.build/en/guides/styling/#markdown-styling)).

There are no inline `style` attributes and no `!important`. A bar whose length comes from data (vote tallies, voting power shares) is an SVG `<rect>` whose `width` is an attribute, in `src/components/Bar.astro`.
- Fonts: Playfair Display and Inter come from Astro's fonts config in `astro.config.mjs`.

## Worker

`cloudflare.config.ts` holds the Worker's name, compatibility settings and bindings. It names no account and no domain: Workers Builds supplies the account, and locally `CLOUDFLARE_ACCOUNT_ID` does, and the domains are set in the Cloudflare dashboard. `@astrojs/cloudflare` 15 reads it, and `astro build` writes the Build Output to `.cloudflare/output/v1/`: the Worker's config in `workers/default/worker.config.json`, its code in `workers/default/bundle/` and the static pages in `workers/default/assets/`. `cf deploy --prebuilt` deploys that output. Its only binding besides `ASSETS` is the `GOVERNANCE` service binding to the `governance-server` Worker (no `exportName`, so the server's `fetch` handler). It has no KV, D1 or R2. `GOVERNANCE_URL` is not a Worker variable (see Live collections). The built config also has `"cache": { "enabled": true }`, added by the Cloudflare cache provider (see Caching).

## Checks

- `npm run check`: `astro check`.
- `npm test`: the tests.
- `npm run build`.
