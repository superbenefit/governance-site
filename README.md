# SuperBenefit Governance Site

The records of SuperBenefit's norms and governance activities: its governing bodies, proposals, members, agreements and policies. Built with [Astro](https://astro.build).

**Live Site:** [governance.superbenefit.org](https://governance.superbenefit.org)

## About

This website provides accessible and searchable access to SuperBenefit DAO's governance documentation:

- **Agreements** - Relational foundations that define how community members work together
- **Policies** - Practical coordination mechanisms across operational domains
- **Governance, Proposals and Members** - SuperBenefit DAO's on-chain structure, proposals and members, rendered on request from the [governance server](https://github.com/superbenefit/governance-server)'s read-only DAOIP-2 API, with links to the on-chain evidence

SuperBenefit DAO embraces "minimum viable coordination"—establishing just enough structure to enable effective collaboration while preserving contributor autonomy.

## Quick Start

```bash
git clone https://github.com/superbenefit/governance-site.git
cd governance-site

# Install dependencies
npm install

# Start development server
npm run dev
```

Visit `http://localhost:4321` to see the site. The agreements and policies are read from the governance server at `https://governance.superbenefit.org/api/v1/documents`; set `GOVERNANCE_URL` in your shell to read them from a local server instead.

```bash
npm run check   # astro check
npm run build   # build the Worker and the static pages into .cloudflare/output/
npm test        # check the build, including running the Worker locally in Miniflare
```

## Documentation

Comprehensive documentation is available in the [.docs](.docs/) directory:

- **[Development Guide](.docs/DEVELOPMENT.md)** - Setup, commands, and common tasks
- **[Architecture Guide](.docs/ARCHITECTURE.md)** - Technical architecture and design decisions
- **[Content Guide](.docs/CONTENT.md)** - Where the governance content comes from and how it reaches the site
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
- **[@astrojs/cloudflare](https://docs.astro.build/en/guides/integrations-guide/cloudflare/)** - Builds the site as a Cloudflare Worker
- **TypeScript** - Type-safe development

## Architecture Highlights

- **Single Source of Truth** - Governance content lives in separate [governance repository](https://github.com/superbenefit/governance)
- **Static by default** - Agreements and policies are prerendered from the governance server's documents API, and the site rebuilds when they change
- **On demand where needed** - The overview, the body pages, Metagovernance, proposals, members and search render in the Worker
- **Organised by body** - Community, DAO and Administration each have one page with everything about that body; Metagovernance covers how governance itself works and changes
- **Governance data** - Bodies, proposals and members are read through Astro live collections from the governance server, which collects them every 12 hours; pages are cached for 12 hours, archived and legacy proposals for 30 days
- **No JavaScript needed** - Every page's content is in its HTML

See [Architecture Guide](.docs/ARCHITECTURE.md) for detailed information.

## Project Structure

```
governance-site/
├── .docs/                    # Technical documentation
├── src/
│   ├── components/           # The design's components, BodyPage, DocPage
│   ├── layouts/              # Base and Docs
│   ├── governance/           # Pure functions behind the governance pages
│   ├── loaders/governance.ts # The live and documents loaders: the only code that knows the server
│   ├── pages/                # Overview, body pages, metagovernance, proposals, members, search, policies, documents
│   ├── site/                 # Page structure: navigation, body names, filters, statuses
│   ├── styles/               # relaunch.css (design) and governance.css
│   ├── cache.ts              # Route caching for governance pages
│   ├── content.config.ts     # The docs and rootDocs collections
│   └── live.config.ts        # Live collections: bodies, proposals, members, activities
├── test/                     # Unit, loader and Worker tests (npm test)
├── types/                    # Generated API types (npm run api:types)
├── public/                   # Static assets
├── cloudflare.config.ts      # Worker settings
├── CONTRIBUTING.md           # Contribution guidelines
├── AGENTS.md                 # Guidance for coding agents
└── README.md                 # This file
```

## Resources

- **Live Site:** [governance.superbenefit.org](https://governance.superbenefit.org)
- **Governance Repository:** [github.com/superbenefit/governance](https://github.com/superbenefit/governance)
- **SuperBenefit Website:** [superbenefit.org](https://superbenefit.org)
- **Discord:** [discord.gg/DMezXT7UAt](https://discord.gg/DMezXT7UAt)
- **Astro Docs:** [docs.astro.build](https://docs.astro.build)

## License

The website code is licensed under the [MIT License](LICENSE). The governance content is licensed under CC0-1.0 in the governance repository.

---

Built with care by the SuperBenefit community.
