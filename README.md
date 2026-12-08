# SuperBenefit Governance Site

[![Built with Starlight](https://astro.badg.es/v2/built-with-starlight/tiny.svg)](https://starlight.astro.build)

The official documentation website for SuperBenefit DAO's governance framework, built with [Astro](https://astro.build) and [Starlight](https://starlight.astro.build/).

**Live Site:** [governance.superbenefit.dev](https://governance.superbenefit.dev)

## About

This website provides accessible and searchable access to SuperBenefit DAO's governance documentation:

- **Agreements** - Relational foundations that define how community members work together
- **Policies** - Practical coordination mechanisms across operational domains
- **Governance, Proposals and Members** - SuperBenefit DAO's on-chain structure, proposals and members, rendered on request from the [governance server](https://github.com/superbenefit/governance-server)'s read-only DAOIP-2 API, with links to the on-chain evidence

SuperBenefit DAO embraces "minimum viable coordination"—establishing just enough structure to enable effective collaboration while preserving contributor autonomy.

## Quick Start

```bash
# Clone with submodules
git clone --recurse-submodules https://github.com/superbenefit/governance-site.git
cd governance-site

# Install dependencies
npm install

# Start development server
npm run dev
```

Visit `http://localhost:4321` to see the site.

```bash
npm run check   # astro check
npm run build   # build the Worker and the static pages into dist/
npm test        # check dist/, including running the Worker locally with wrangler dev
```

## Documentation

Comprehensive documentation is available in the [.docs](.docs/) directory:

- **[Development Guide](.docs/DEVELOPMENT.md)** - Setup, commands, and common tasks
- **[Architecture Guide](.docs/ARCHITECTURE.md)** - Technical architecture and design decisions
- **[Content Guide](.docs/CONTENT.md)** - Managing governance content and submodules
- **[System plan](https://github.com/superbenefit/governance-server/blob/main/docs/PLAN.md)** - Requirements and design for the site and its server

## Contributing

We welcome contributions! Please see [CONTRIBUTING.md](CONTRIBUTING.md) for:

- Development workflow
- Branching strategy
- Commit message conventions
- Pull request process

**Note:** Governance content contributions should be made to the [governance repository](https://github.com/superbenefit/governance), not this repository.

## Technology Stack

- **[Astro 7](https://astro.build)** - Static output, with on-demand routes where needed
- **[Starlight](https://starlight.astro.build/)** - Documentation theme and page layout
- **[@astrojs/cloudflare](https://docs.astro.build/en/guides/integrations-guide/cloudflare/)** - Builds the site as a Cloudflare Worker
- **TypeScript** - Type-safe development
- **Git Submodules** - Integration with governance repository

## Architecture Highlights

- **Single Source of Truth** - Governance content lives in separate [governance repository](https://github.com/superbenefit/governance)
- **Static by default** - Agreements and policies are prerendered from the submodule
- **On demand where needed** - Governance routes render in the Worker inside Starlight's layout
- **Fixed navigation** - Governance, Proposals, Members, Agreements, Policies
- **Live governance data** - Bodies, proposals and members are read through Astro live collections from the governance server, cached for 5 minutes
- **Data age** - Every governance page says which block its data is from, and warns when the sync has stalled or reported a problem
- **No JavaScript needed** - Every page's content is in its HTML

See [Architecture Guide](.docs/ARCHITECTURE.md) for detailed information.

## Project Structure

```
governance-site/
├── .docs/                    # Technical documentation
├── src/
│   ├── content/
│   │   ├── governance/       # Git submodule (governance repository)
│   │   └── docs -> governance  # Symlink read by Starlight's docs collection
│   ├── components/           # DataAge, DataUnavailable, EvidenceLinks
│   ├── governance/           # Pure functions behind the governance pages
│   ├── loaders/governance.ts # The live loader: the only code that knows the server
│   ├── pages/                # On-demand routes: governance/, proposals/, members/
│   ├── styles/               # Design tokens and Starlight theme mapping
│   ├── sidebar.mjs           # The fixed sidebar
│   ├── cache.ts              # Route caching for governance pages
│   ├── content.config.ts     # The docs collection
│   └── live.config.ts        # Live collections: bodies, proposals, members, activities, status
├── test/                     # Unit, loader and Worker tests (npm test)
├── types/                    # Generated API types (npm run api:types)
├── public/                   # Static assets
├── wrangler.jsonc            # Worker settings
├── CONTRIBUTING.md           # Contribution guidelines
├── CLAUDE.md                 # AI assistant guidance
└── README.md                 # This file
```

## Resources

- **Live Site:** [governance.superbenefit.dev](https://governance.superbenefit.dev)
- **Governance Repository:** [github.com/superbenefit/governance](https://github.com/superbenefit/governance)
- **SuperBenefit Website:** [superbenefit.org](https://superbenefit.org)
- **Discord:** [discord.gg/superbenefit](https://discord.gg/superbenefit)
- **Astro Docs:** [docs.astro.build](https://docs.astro.build)
- **Starlight Docs:** [starlight.astro.build](https://starlight.astro.build/)

## License

The website code is licensed under the [MIT License](LICENSE). The governance content is licensed under CC0-1.0 in the governance repository.

---

Built with care by the SuperBenefit community.
