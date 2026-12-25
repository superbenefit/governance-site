# Contributing

This repository is the code for [governance.superbenefit.org](https://governance.superbenefit.org).

## Governance text goes elsewhere

Agreements, policies, proposal templates, the code of conduct and the contributing guide shown at `/contributing/` all come from the [governance repository](https://github.com/superbenefit/governance). Propose changes to them there. When a change merges, the governance server loads it and starts a new build of this site, so nothing needs to change here.

## Changes to the site

Use this repository for the site's pages, layout, design, navigation and its own documentation.

### Setup

You need Node.js 26 (the version in `.node-version`), npm and Git.

```bash
git clone https://github.com/superbenefit/governance-site.git
cd governance-site
npm install
npm run dev
```

Then open `http://localhost:4321`. [.docs/DEVELOPMENT.md](.docs/DEVELOPMENT.md) covers local data, the API types and common tasks.

### Before you open a pull request

```bash
npm run check   # astro check
npm test
npm run build
npm run preview
```

Open the pages you changed in the preview at desktop and phone width. The site follows SuperBenefit's relaunch design: reuse the layouts in `src/layouts/` and the components in `src/components/`. A component's styles go in its own `<style>`; the only global CSS is `src/styles/tokens.css`, `base.css` and `prose.css`. Every fact a page states must come from the governance data or the governance documents.

### Pull requests

- Branch from `main` and keep each pull request to one change.
- Write the title and description in plain words: what a reader sees before the change, what they see after it, and how it works.
- Add before and after screenshots for visual changes.
- Update `.docs/` when you change how something works.

A maintainer reviews and merges. Workers Builds deploys `main` to the live site.

### Trying other governance content

The build reads the governance documents from the governance server. To build against other content, run the [governance server](https://github.com/superbenefit/governance-server) locally, load the commit you want into it, and point the site at it:

```bash
GOVERNANCE_URL=http://localhost:8787 npm run dev
```

See [.docs/CONTENT.md](.docs/CONTENT.md).

## Questions

Open an issue here, or ask in the [SuperBenefit Discord](https://discord.gg/DMezXT7UAt).
