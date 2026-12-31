# Development Guide

Day-to-day development for the SuperBenefit Governance Site.

## Prerequisites

- **Node.js** 26.15.0 (pinned in `.node-version`; Astro 7 needs 22.23.4 or newer)
- **npm**
- **Git**

## Installation

```bash
git clone https://github.com/superbenefit/governance-site.git
cd governance-site
npm install
```

## Commands

| Command | Action |
|---------|--------|
| `npm run dev` | Dev server at `localhost:4321` (runs on-demand routes in `workerd`) |
| `npm run check` | `astro check` (type check) |
| `npm test` | the tests in `test/`, with Node's test runner and a stand-in governance server |
| `npm run build` | Build the Build Output into `.cloudflare/output/v1/`: static pages in `workers/default/assets/`, the Worker in `workers/default/bundle/` |
| `npm run preview` | `astro preview`: run the built Worker locally in `workerd` |
| `npm run deploy` | `cf deploy`: build and deploy to Cloudflare. Not part of the development workflow; Workers Builds deploys |
| `npm run api:types` | Regenerate `types/governance-api.d.ts` from the server's `/api/v1/openapi.json` |

`dev`, `check` and `build` read the governance server at `https://governance.superbenefit.org`, or at `GOVERNANCE_URL` when it is set in the shell. They fail when the server can't be reached. `GOVERNANCE_URL` is an `astro:env` variable (`astro.config.mjs`), so it can also be set in a `.env` file.

### Running the built Worker

```bash
npm run build
npm run preview
curl http://localhost:4321/administration/
```

`astro preview` runs the Build Output locally in `workerd` and needs no Cloudflare account. Deploys are not part of the development workflow.

The search index is built by `npm run build`, so document results on `/search/` show only in `npm run preview`. Under `npm run dev` the page lists proposals and members only.

### Governance data in local dev

Governance pages read the governance server's API through the live loader. In `npm run dev` it reads `https://governance.superbenefit.org`, or `GOVERNANCE_URL` when it is set (for example `http://127.0.0.1:8787` when the server runs locally). The deployed Worker always uses the `GOVERNANCE` service binding.

When the server can't be reached, governance pages show their "data unavailable" state.

### Regenerating the API types

`types/governance-api.d.ts` is generated and committed. When the server's API changes:

```bash
npm run api:types                                    # /api/v1/openapi.json on GOVERNANCE_URL, else the server's public origin
npm run api:types -- ../governance-server/openapi.json  # or the server repository's committed document
```

The server's committed `openapi.json` is byte-identical to what it serves at `/api/v1/openapi.json`. Then run `npm run check`: it fails wherever the loader uses a field that changed.

## Project Structure

```
governance-site/
├── .docs/                     # Technical documentation
├── public/                    # Static assets (favicon)
├── src/
│   ├── components/            # Header, Footer, Side, Toc, Mbar, ProposalCard, BodyPage, DocPage and others
│   ├── layouts/               # Base (header, footer) and Docs (sidebar, page, contents)
│   ├── governance/            # Pure functions behind the governance pages:
│   │                          #   describe.ts (bodies, plain language),
│   │                          #   links.ts (paths, explorer links), members.ts,
│   │                          #   proposal.ts (one proposal), proposals.ts (titles, order)
│   ├── site/                  # Page structure: nav.ts (header and sidebar groups), sidebar.ts (documents
│   │                          #   nested into the sidebar), bodies.ts (the bodies' names),
│   │                          #   proposals.ts (filters), status.ts, counts.ts, docs.ts, record.ts
│   ├── loaders/
│   │   └── governance.ts      # The live loader: the only code that knows the server
│   ├── pages/                 # index (overview), community, dao, administration, metagovernance,
│   │                          #   proposals, members, search, policies, [...slug] (documents)
│   ├── plugins/               # governance-links.mjs (links between documents), snapshot-proposals.mjs (legacy proposal text)
│   ├── cache.ts               # cachePage(): route caching for governance pages
│   ├── legacy-redirects.mjs   # Old proposal, body and document URLs
│   ├── styles/
│   │   ├── tokens.css         # The design's custom properties: colours, fonts, sizes, spacing
│   │   ├── base.css           # Element defaults, the page-width container, shared text styles
│   │   └── prose.css          # Rendered Markdown and proposal text
│   ├── content.config.ts      # The docs and snapshotProposals collections
│   └── live.config.ts         # Live collections: bodies, proposals, members, activities, cells
├── scripts/api-types.mjs      # `npm run api:types`
├── types/                     # Generated API types
├── astro.config.mjs           # Astro and adapter config
├── cloudflare.config.ts       # Worker settings (written into the Build Output's worker.config.json)
└── LICENSE                    # MIT
```

## Common Tasks

### Updating governance content

Change the [governance repository](https://github.com/superbenefit/governance). The governance server loads the change and starts a site build; nothing is needed here. See [CONTENT.md](./CONTENT.md).

### Adding an on-demand page

Create a page under `src/pages/` with `export const prerender = false` and wrap it in the `Docs` layout, which gives it the header, sidebar, footer and mobile section menu. `section` names the sidebar group it belongs to:

```astro
---
import Docs from '../../layouts/Docs.astro';
import { getLiveCollection } from 'astro:content';
import { cachePage } from '../../cache.ts';
export const prerender = false;
const bodies = await getLiveCollection('bodies');
cachePage(Astro.cache, [bodies]);
---
<Docs title="Bodies" description="One short sentence." section="Metagovernance">
	...
</Docs>
```

A governance page also adds its route to `routeRules` in `astro.config.mjs` and calls `cachePage()` from `src/cache.ts` with all its live collection results (and, on a page that never changes, such as an archived or legacy proposal, `true` to cache it for 30 days). Reuse the layouts and components, follow the rules in AGENTS.md, and compare the page with its mockup at 1440px and 390px. Only `src/loaders/governance.ts` may name the binding, `GOVERNANCE_URL` or an API path.

See [Caching](ARCHITECTURE.md#caching). Route caching is off in `astro dev`, and `astro preview` sends the cache headers but does not cache; caching itself only happens on Cloudflare.

### Navigation

The header links and the sidebar's groups are set in `src/site/nav.ts`. The sidebar groups are Members, Community, DAO, Administration, Proposals, Policies and Metagovernance; `src/site/sidebar.ts` adds each group's governance documents after its own pages, so a new document appears in its section's group without a code change. Which section owns a document is set by `DOC_OWNERS` in `src/site/nav.ts`.

## Troubleshooting

- **Build fails reading the documents:** check that the server answers `/api/v1/documents` at `GOVERNANCE_URL` (or `https://governance.superbenefit.org`) and lists documents
- **Port in use:** `npm run dev -- --port 3000`
- **Stale build:** `rm -rf .astro dist && npm run build`

## Further Reading

- [Content Management](./CONTENT.md)
- [Architecture](./ARCHITECTURE.md)
- [System plan](https://github.com/superbenefit/governance-server/blob/main/docs/PLAN.md)
- [Contributing](../CONTRIBUTING.md)
