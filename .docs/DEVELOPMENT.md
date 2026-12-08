# Development Guide

Day-to-day development for the SuperBenefit Governance Site.

## Prerequisites

- **Node.js** 22.23.4 or newer (see `.nvmrc`; Astro 7 requires it)
- **npm**
- **Git** with submodule support

## Installation

```bash
git clone --recurse-submodules https://github.com/superbenefit/governance-site.git
cd governance-site
npm install
```

If you cloned without submodules:

```bash
git submodule update --init
```

## Commands

| Command | Action |
|---------|--------|
| `npm run dev` | Dev server at `localhost:4321` (runs on-demand routes in `workerd`) |
| `npm run check` | `astro check` (type check) |
| `npm run build` | Build into `./dist/`: static pages in `dist/client/`, the Worker in `dist/server/` |
| `npm test` | Check `dist/` (run `npm run build` first), including running the built Worker with `wrangler dev` |
| `npm run preview` | Preview the built Worker locally |
| `npm run api:types` | Regenerate `types/governance-api.d.ts` from the server's `/v1/openapi.json` |

CI (`.github/workflows/ci.yml`) runs `npm ci`, `npm run check`, `npm run build` and `npm test` on every push and pull request.

### Running the built Worker

```bash
npm run build
npx wrangler dev --config dist/server/wrangler.json
curl http://localhost:8787/governance/
```

`wrangler dev` runs locally and needs no Cloudflare account. Deploys are not part of the development workflow.

### Governance data in local dev

Governance pages read the governance server's API through the live loader. Locally there are two ways to reach it:

- **Service binding:** run the server with `wrangler dev` in its own checkout. Wrangler connects the site's `GOVERNANCE` binding to it (the bindings table shows `local [connected]`).
- **`GOVERNANCE_URL`:** put `GOVERNANCE_URL=http://127.0.0.1:8787` (or any server origin) in `.dev.vars`, or pass `--var GOVERNANCE_URL:<origin>` to `wrangler dev`. It takes precedence over the binding.

Without either, governance pages get an error from the loader and show their "data unavailable" state.

The test fixtures' status is from December 2025, so against them every governance page shows the "Data may be out of date" warning. That is expected.

### Regenerating the API types

`types/governance-api.d.ts` is generated and committed. When the server's API changes:

```bash
npm run api:types                                    # /v1/openapi.json on GOVERNANCE_URL, else the server's public origin
npm run api:types -- ../governance-server/openapi.json  # or the server repository's committed document
```

The server's committed `openapi.json` is byte-identical to what it serves at `/v1/openapi.json`. Then run `npm run check`: it fails wherever the loader uses a field that changed.

## Project Structure

```
governance-site/
├── .docs/                     # Technical documentation
├── .github/workflows/         # CI and the submodule update workflow
├── public/                    # Static assets (favicon)
├── src/
│   ├── content/
│   │   ├── governance/        # Git submodule (governance repo) - never edit here
│   │   └── docs -> governance # Symlink: Starlight's docs directory
│   ├── components/            # DataAge, DataUnavailable, EvidenceLinks
│   ├── governance/            # Pure functions behind the governance pages:
│   │                          #   age.ts (data age), describe.ts (bodies, plain language),
│   │                          #   links.ts (paths, explorer links), members.ts,
│   │                          #   proposal.ts (one proposal), proposals.ts (list, filters)
│   ├── loaders/
│   │   └── governance.ts      # The live loader: the only code that knows the server
│   ├── pages/                 # On-demand governance routes
│   │   ├── governance/        # /governance, /governance/[body]
│   │   ├── proposals/         # /proposals, /proposals/[slug]
│   │   └── members/           # /members, /members/[address]
│   ├── cache.ts               # cachePage(): route caching for governance pages
│   ├── styles/
│   │   ├── design-tokens.css  # SuperBenefit design tokens
│   │   └── custom.css         # Maps the tokens onto Starlight's theme
│   ├── sidebar.mjs            # The fixed sidebar
│   ├── content.config.ts      # The docs collection
│   └── live.config.ts         # Live collections: bodies, proposals, members, activities, status
├── scripts/api-types.mjs      # `npm run api:types`
├── test/                      # Build-output and loader tests (node:test)
├── types/                     # Generated API types and the cloudflare:workers declaration
├── astro.config.mjs           # Astro, Starlight and adapter config
├── wrangler.jsonc             # Worker settings (merged into dist/server/wrangler.json)
└── LICENSE                    # MIT
```

## Common Tasks

### Updating governance content

See [CONTENT.md](./CONTENT.md).

```bash
git submodule update --remote src/content/governance
git add src/content/governance
git commit -m "chore: Update governance submodule"
```

### Adding an on-demand page

Create a page under `src/pages/` with `export const prerender = false` and wrap it in `<StarlightPage>`:

```astro
---
import StarlightPage from '@astrojs/starlight/components/StarlightPage.astro';
export const prerender = false;
---
<StarlightPage frontmatter={{ title: 'Members' }}>...</StarlightPage>
```

It gets the site sidebar automatically. Everything else stays prerendered.

A governance page also adds its route to `routeRules` in `astro.config.mjs` (and to the set `test/cache.test.mjs` expects) if it is new, reads the `status` entry for its data-age line, puts `<DataAge>` first inside every `<StarlightPage>` it renders, and calls `cachePage()` from `src/cache.ts` with all its live collection results (and, on a proposal page, the proposal):

```astro
---
import StarlightPage from '@astrojs/starlight/components/StarlightPage.astro';
import { getLiveEntry } from 'astro:content';
import DataAge from '../../components/DataAge.astro';
import { cachePage } from '../../cache.ts';
import { STATUS_ID } from '../../loaders/governance.ts';
export const prerender = false;
const [result, status] = await Promise.all([getLiveEntry('proposals', Astro.params.slug ?? ''), getLiveEntry('status', STATUS_ID)]);
cachePage(Astro.cache, [result, status], result.entry?.data);
---
<StarlightPage frontmatter={{ title: 'Proposal' }}>
	<DataAge status={status} />
	...
</StarlightPage>
```

Do not import from `@astrojs/starlight/components` (the barrel pulls Expressive Code into the Worker and breaks its build); import `StarlightPage` by its file path as above. Only `src/loaders/governance.ts` may name the binding, `GOVERNANCE_URL` or an API path (`test/repo.test.mjs` checks this).

See [Caching](ARCHITECTURE.md#caching). Route caching is off in `astro dev`, and local `wrangler dev` sends the cache headers but does not cache; caching itself only happens on Cloudflare.

### Navigation

The sidebar is fixed in `src/sidebar.mjs`: Governance, Proposals, Members, Agreements, Policies. Agreements and Policies list their pages automatically from the submodule.

## Troubleshooting

- **Submodule empty:** `git submodule update --init`
- **Port in use:** `npm run dev -- --port 3000`
- **Stale build:** `rm -rf .astro dist && npm run build`

## Further Reading

- [Content Management](./CONTENT.md)
- [Architecture](./ARCHITECTURE.md)
- [System plan](https://github.com/superbenefit/governance-server/blob/main/docs/PLAN.md)
- [Contributing](../CONTRIBUTING.md)
