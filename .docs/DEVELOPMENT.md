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
| `npm run build` | Build the Build Output into `.cloudflare/output/v1/`: static pages in `workers/default/assets/`, the Worker in `workers/default/bundle/` |
| `npm test` | Check the Build Output (run `npm run build` first), including running the built Worker in Miniflare |
| `npm run preview` | `astro preview`: run the built Worker locally in `workerd` |
| `npm run deploy` | `cf deploy`: build and deploy to Cloudflare. Not part of the development workflow; Workers Builds deploys |
| `npm run api:types` | Regenerate `types/governance-api.d.ts` from the server's `/api/v1/openapi.json` |

CI (`.github/workflows/ci.yml`) runs `npm ci`, `npm run check`, `npm run build` and `npm test` on every push and pull request.

`dev`, `check`, `build` and `npm test` read the governance documents from the governance server: `https://governance.superbenefit.org/api/v1/documents`, or `GOVERNANCE_URL` when it is set in the shell. They fail when the server can't be reached. `GOVERNANCE_URL` in `.dev.vars` only points the on-demand routes at a local server in `astro dev`; set it in the shell as well to read the documents from there.

### Running the built Worker

```bash
npm run build
npm run preview
curl http://localhost:4321/governance/
```

`astro preview` runs the Build Output locally in `workerd` and needs no Cloudflare account. Deploys are not part of the development workflow.

### Governance data in local dev

Governance pages read the governance server's API through the live loader. In `npm run dev`, set `GOVERNANCE_URL` to a server origin (for example `http://127.0.0.1:8787` when the server runs locally) in `.dev.vars` or in the environment. `cloudflare.config.ts` declares `GOVERNANCE_URL` as a secret in `development` mode only, so builds never carry it. It takes precedence over the `GOVERNANCE` binding.

Without it, governance pages get an error from the loader and show their "data unavailable" state.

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
├── .github/workflows/         # CI
├── public/                    # Static assets (favicon)
├── src/
│   ├── components/            # DataUnavailable, EvidenceLinks, Head (fonts)
│   ├── governance/            # Pure functions behind the governance pages:
│   │                          #   describe.ts (bodies, plain language),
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
│   │   ├── tokens.css         # SuperBenefit design tokens, copied from design-system
│   │   └── custom.css         # Maps the tokens onto Starlight's theme
│   ├── sidebar.mjs            # The fixed sidebar
│   ├── content.config.ts      # The docs collection
│   └── live.config.ts         # Live collections: bodies, proposals, members, activities
├── scripts/api-types.mjs      # `npm run api:types`
├── test/                      # Build-output and loader tests (node:test)
├── types/                     # Generated API types and the cloudflare:workers declaration
├── astro.config.mjs           # Astro, Starlight and adapter config
├── cloudflare.config.ts       # Worker settings (written into the Build Output's worker.config.json)
└── LICENSE                    # MIT
```

## Common Tasks

### Updating governance content

Change the [governance repository](https://github.com/superbenefit/governance). The governance server loads the change and starts a site build; nothing is needed here. See [CONTENT.md](./CONTENT.md).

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

A governance page also adds its route to `routeRules` in `astro.config.mjs` (and to the set `test/cache.test.mjs` expects) if it is new, and calls `cachePage()` from `src/cache.ts` with all its live collection results (and, on a page that never changes, such as an archived or legacy proposal, `true` to cache it for 30 days):

```astro
---
import StarlightPage from '@astrojs/starlight/components/StarlightPage.astro';
import { getLiveCollection } from 'astro:content';
import { cachePage } from '../../cache.ts';
export const prerender = false;
const bodies = await getLiveCollection('bodies');
cachePage(Astro.cache, [bodies]);
---
<StarlightPage frontmatter={{ title: 'Bodies' }}>
	...
</StarlightPage>
```

Do not import from `@astrojs/starlight/components` (the barrel pulls Expressive Code into the Worker and breaks its build); import `StarlightPage` by its file path as above. Only `src/loaders/governance.ts` may name the binding, `GOVERNANCE_URL` or an API path (`test/repo.test.mjs` checks this).

See [Caching](ARCHITECTURE.md#caching). Route caching is off in `astro dev`, and `astro preview` sends the cache headers but does not cache; caching itself only happens on Cloudflare.

### Navigation

The sidebar is fixed in `src/sidebar.mjs`: Governance, Proposals, Members, Agreements, Policies. Agreements and Policies list their pages automatically from the governance documents.

## Troubleshooting

- **Build fails reading the documents:** check that the server answers `/api/v1/documents` at `GOVERNANCE_URL` (or `https://governance.superbenefit.org`) and lists documents
- **Port in use:** `npm run dev -- --port 3000`
- **Stale build:** `rm -rf .astro dist && npm run build`

## Further Reading

- [Content Management](./CONTENT.md)
- [Architecture](./ARCHITECTURE.md)
- [System plan](https://github.com/superbenefit/governance-server/blob/main/docs/PLAN.md)
- [Contributing](../CONTRIBUTING.md)
