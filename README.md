# SuperBenefit Governance Site

The records of SuperBenefit's norms and governance activities: its governing bodies, proposals, members, agreements and policies. Built with [Astro](https://astro.build).

**Live Site:** [governance.superbenefit.org](https://governance.superbenefit.org)

## About

The site shows how SuperBenefit governs itself:

- **Agreements and policies** from the [governance repository](https://github.com/superbenefit/governance), turned into pages when the site is built.
- **Governing bodies, proposals and members** from the [governance server](https://github.com/superbenefit/governance-server)'s read-only DAOIP-2 API, rendered on request, with links to the on-chain records.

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
npm test        # tests, against a stand-in governance server
npm run build   # build the Worker and the static pages into .cloudflare/output/
```

## Documentation

The [.docs](.docs/) folder has the details:

- **[Development Guide](.docs/DEVELOPMENT.md)**: setup, commands and common tasks
- **[Architecture Guide](.docs/ARCHITECTURE.md)**: how the site is built and why
- **[Content Guide](.docs/CONTENT.md)**: where the governance content comes from and how it reaches the site
- **[System plan](https://github.com/superbenefit/governance-server/blob/main/docs/PLAN.md)**: requirements and design for the site and its server

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Changes to agreements, policies and other governance text go to the [governance repository](https://github.com/superbenefit/governance), not here.

## Technology Stack

- **[Astro 7](https://astro.build)**: static output, with on-demand routes where needed
- **[@astrojs/cloudflare](https://docs.astro.build/en/guides/integrations-guide/cloudflare/)**: builds the site as a Cloudflare Worker
- **TypeScript**

## How it works

- Governance text lives in the [governance repository](https://github.com/superbenefit/governance). The governance server loads it on every push and starts a site build, which prerenders a page for each agreement and policy.
- The overview, the body pages, Legal, proposals, members and search render in the Worker. They read bodies, proposals and members through Astro live collections from the governance server, which collects them every 12 hours. Pages are cached for 12 hours, archived and legacy proposals for 30 days.
- The Community, the DAO and the General Circle each have one page with everything about that body. Legal covers the company and its contracts, Participate the steps for taking part, and Metagovernance how governance itself works and changes.
- Every page's content is in its HTML. The one exception is the search page's document results, which come from a [Pagefind](https://pagefind.app/) index built with the site.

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
│   ├── styles/               # tokens.css, base.css and prose.css: the only global CSS
│   ├── cache.ts              # Route caching for governance pages
│   ├── content.config.ts     # The docs collection
│   └── live.config.ts        # Live collections: bodies, proposals, members, activities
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

