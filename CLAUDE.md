# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

This is SuperBenefit DAO's governance site: an Astro 7 + Starlight project built as a Cloudflare Worker with `@astrojs/cloudflare`.

- **Agreements and policies** come from the governance repository (a git submodule) and are prerendered by Starlight.
- **Governance pages** (`/governance`, `/proposals`, `/members` and their detail pages) render on request in the Worker. They read SuperBenefit DAO's on-chain governance (Aragon bodies, proposals, members, votes) from the [governance server](https://github.com/superbenefit/governance-server)'s read-only DAOIP-2 API through Astro live collections.

The design is fixed by the [system plan](https://github.com/superbenefit/governance-server/blob/main/docs/PLAN.md) (§7 Site, §8 Failure behaviour). The old Snapshot loader, custom sidebar and debug pages are gone; legacy Snapshot proposals are served by the governance server as `-L` proposals.

## Git Commit Attribution

**CRITICAL**: All commits MUST include proper co-author attribution. This is collaborative work between Claude and the project maintainer.

When making commits, ALWAYS include this co-author line in the commit message:

```
Co-authored-by: rathermercurial <rathermercurial@protonmail.com>
```

Example commit format:
```
feat: Add new documentation section

Co-authored-by: rathermercurial <rathermercurial@protonmail.com>
```

This is non-negotiable - every commit must credit the human collaborator who initiated the project, planned the work, wrote the prompts, and reviews all changes.

Use the `.gitmessage` template to automatically include the co-author line:
```bash
git config commit.template .gitmessage
```

## Quick Reference

### Development Commands

All commands are run from the root of the project (Node 22.23.4 or newer, see `.nvmrc`):

```bash
npm install          # Install dependencies
npm run dev          # Dev server at localhost:4321
npm run check        # astro check (type check)
npm run build        # Build into ./dist/ (static pages + the Worker)
npm test             # node:test suites; run after npm run build (runs the Worker with wrangler dev)
npm run api:types    # Regenerate types/governance-api.d.ts from the server's /v1/openapi.json
```

CI runs `npm ci`, `npm run check`, `npm run build` and `npm test` on every push and pull request. Deploys are not part of development: never run `wrangler deploy`.

See [.docs/DEVELOPMENT.md](.docs/DEVELOPMENT.md) for detailed development instructions, including how to point local dev at a governance server (`GOVERNANCE_URL` in `.dev.vars`, or the `GOVERNANCE` service binding to a local `wrangler dev` of the server).

### Project Structure

```
governance-site/
├── .docs/                    # Technical documentation (research/ is reference material)
├── src/
│   ├── content/
│   │   ├── governance/       # Git submodule (governance repo) - never edit here
│   │   └── docs -> governance  # Symlink read by Starlight's docs collection
│   ├── components/           # DataAge, DataUnavailable, EvidenceLinks
│   ├── governance/           # Pure functions behind the pages: age, describe, links,
│   │                         #   members, proposal, proposals
│   ├── loaders/governance.ts # The live loader: the only code that knows the server
│   ├── pages/                # On-demand routes: governance/, proposals/, members/
│   ├── styles/               # Design tokens and Starlight theme mapping
│   ├── cache.ts              # cachePage(): route caching
│   ├── content.config.ts     # Starlight's docs collection (agreements, policies)
│   ├── live.config.ts        # Live collections: bodies, proposals, members, activities, status
│   └── sidebar.mjs           # The fixed sidebar
├── test/                     # node:test suites and fixtures
├── types/                    # Generated API types, cloudflare:workers declaration
├── astro.config.mjs          # Astro, Starlight, adapter, cache provider, routeRules
├── wrangler.jsonc            # Worker settings, GOVERNANCE service binding
├── CONTRIBUTING.md           # Contribution guidelines
└── README.md                 # Project overview
```

## Architecture Overview

See [.docs/ARCHITECTURE.md](.docs/ARCHITECTURE.md) for the full picture. In short:

- **Content:** Starlight's `docs` collection reads `index.md`, `agreements/` and `policies/` from the submodule through the `src/content/docs` symlink. Those pages are prerendered.
- **Live collections** (`src/live.config.ts`): `bodies`, `proposals`, `members`, `activities` and `status`, all backed by `src/loaders/governance.ts`. The loader is the only file under `src/` that may name the `GOVERNANCE` binding, `GOVERNANCE_URL` or a `/v1/` path (`test/repo.test.mjs` enforces this). Pages call `getLiveCollection` / `getLiveEntry`; errors come back as `error` (`GovernanceError` for "data unavailable", `LiveEntryNotFoundError` for a 404).
- **Pages:** each governance route sets `export const prerender = false` and renders inside `<StarlightPage>` (imported from `@astrojs/starlight/components/StarlightPage.astro`, never from the `@astrojs/starlight/components` barrel, which breaks the Worker build). Every one shows `<DataAge>` first and calls `cachePage(Astro.cache, results, proposal?)` from `src/cache.ts` with every live result it rendered from, including `status`.
- **Caching:** Astro route caching with the Cloudflare provider; `routeRules` give every governance route `{ maxAge: 300, swr: 600 }`, settled proposals get a day, errors are never cached.
- **Data age:** every governance page shows "Data as of block N, time" from the `status` entry and a warning when `synced_at` is over 2 hours old or `last_error` is set (`src/governance/age.ts`).
- **Navigation:** the fixed sidebar in `src/sidebar.mjs`: Governance, Proposals, Members, Agreements, Policies.
- **No JavaScript:** every page's content is in its HTML.

### Content Management

**Governance Content:**
- Lives in separate [governance repository](https://github.com/superbenefit/governance)
- Integrated via git submodule at `src/content/governance/`
- **Never edit submodule files directly** - make changes in governance repository

**Update Governance Content:**
```bash
git submodule update --remote src/content/governance
git add src/content/governance
git commit -m "Update governance submodule to latest

Co-authored-by: rathermercurial <rathermercurial@protonmail.com>"
```

See [.docs/CONTENT.md](.docs/CONTENT.md) for detailed submodule workflow.

## Common Tasks

### Adding/Modifying Pages

For agreement and policy pages:
1. Make changes in the [governance repository](https://github.com/superbenefit/governance)
2. Update submodule: `git submodule update --remote src/content/governance`
3. Commit submodule reference update

For governance pages:
1. Put display logic in a pure, erasable-TypeScript module under `src/governance/` (Node tests load these files directly), and keep the `.astro` page to layout.
2. Add a new route to `routeRules` in `astro.config.mjs` and to the set in `test/cache.test.mjs`.
3. Test with unit tests and `test/worker.test.mjs`, which serves the fixtures in `test/fixtures/governance/` from a local server.
4. Commit with proper co-author attribution.

### Changing what the server returns

The site's types come from the server's OpenAPI document. After a server API change, run `npm run api:types` (optionally with a path, e.g. `-- ../governance-server/openapi.json`), commit `types/governance-api.d.ts`, and run `npm run check`.

### Modifying Navigation

Edit `src/sidebar.mjs`. `test/helpers.mjs` holds the expected sidebar.

## Documentation

Comprehensive documentation is organized in the [.docs](.docs/) directory:

- **[DEVELOPMENT.md](.docs/DEVELOPMENT.md)** - Development setup, commands, local governance data, common tasks, troubleshooting
- **[ARCHITECTURE.md](.docs/ARCHITECTURE.md)** - Rendering mode, live collections, pages, data age, caching, Worker, checks
- **[CONTENT.md](.docs/CONTENT.md)** - Content structure, git submodule workflow, schema, troubleshooting
- **[System plan](https://github.com/superbenefit/governance-server/blob/main/docs/PLAN.md)** (in governance-server `docs/PLAN.md`) - Requirements and design for the governance site rebuild and its backend
- **[research/](.docs/research/)** - Aragon tooling research and `sb.dao.eth` on-chain structure

For contribution workflow, see [CONTRIBUTING.md](CONTRIBUTING.md).

## Key Principles

1. **Single Source of Truth** - Governance content lives in the governance repository; governance data comes from the governance server
2. **Co-Author Attribution** - Every commit includes co-author credit
3. **Type Safety** - TypeScript, with API types generated from the server's OpenAPI document
4. **Clear Separation** - Site code separate from governance content; only the loader knows the server
5. **Documentation First** - Update docs when making architectural changes

## Build Output

- `./dist/client/`: prerendered pages and static assets
- `./dist/server/`: the Worker, with `dist/server/wrangler.json` (run it locally with `npx wrangler dev --config dist/server/wrangler.json`)
- Governance pages are not in the static output: they render on request

## Troubleshooting

For development issues, see:
- [.docs/DEVELOPMENT.md](.docs/DEVELOPMENT.md#troubleshooting)
- [.docs/CONTENT.md](.docs/CONTENT.md#troubleshooting)

## External Resources

- [Astro Documentation](https://docs.astro.build)
- [Starlight Documentation](https://starlight.astro.build/)
- [Governance Repository](https://github.com/superbenefit/governance)
- [Governance Server](https://github.com/superbenefit/governance-server)
- [DAOIP-2](https://github.com/metagov/daostar/blob/main/DAOIPs/daoip-2.md)
