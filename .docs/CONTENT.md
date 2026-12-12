# Content Management

This guide explains how governance content is organized and managed through the git submodule system.

## Content Source

The governance documentation content is maintained in a **separate repository**: [superbenefit/governance](https://github.com/superbenefit/governance)

This content is integrated into the site using a **git submodule** located at `src/content/governance/`. This approach maintains a single source of truth for governance content while Starlight prerenders one page per file at build time.

## Content Structure

The governance submodule contains three main directories:

```
src/content/governance/
├── agreements/           # Relational foundations and core agreements
│   ├── index.md         # Agreements landing page content
│   └── dao/             # DAO-specific agreements
├── policies/            # Coordination mechanisms by domain
│   ├── index.md         # Policies landing page content
│   ├── metagovernance/  # Meta-governance policies
│   ├── operations/      # Operational policies
│   └── platforms/       # Platform-specific policies
└── proposals/           # (Not published - proposals come from the governance server)
    └── index.md         # Proposals landing page content
```

## First-Time Setup

When cloning this repository for the first time, you need to initialize the submodule.

### Option 1: Clone with Submodules

Clone the repository with submodules in one step:

```bash
git clone --recurse-submodules https://github.com/superbenefit/governance-site.git
```

### Option 2: Initialize After Cloning

If you've already cloned the repository:

```bash
cd governance-site
git submodule init
git submodule update
```

## Updating Governance Content

Updates happen without a manual step. When the governance repository's `main` branch changes, its `notify-site.yml` sends a `governance-updated` repository dispatch to this repository. `.github/workflows/update-submodule.yml` then moves the submodule to the latest commit, opens a pull request and merges it into `main`, where Workers Builds builds and deploys the site. The same workflow also runs every 12 hours, in case a dispatch doesn't arrive, and can be started by hand from the Actions tab.

To pull the latest governance content by hand:

```bash
git submodule update --remote src/content/governance
```

This updates the submodule to the latest commit from the governance repository's main branch.

After updating, you'll need to commit the new submodule reference:

```bash
git add src/content/governance
git commit -m "Update governance submodule to latest"
```

## Important Rules

### Do NOT Edit Submodule Files Directly

**Never edit files in `src/content/governance/` directly** in this repository. This directory contains the submodule, and changes here won't be tracked properly.

### Where to Make Changes

- **Governance content** (agreements, policies, etc.) → Make changes in the [governance repository](https://github.com/superbenefit/governance)
- **Site functionality** (pages, components, styles) → Make changes in this repository

## Checking Submodule Status

To see the current state of the submodule:

```bash
git submodule status
```

This shows:
- The current commit hash the submodule is pointing to
- Whether the submodule has uncommitted changes
- The submodule path

Example output:
```
 a1b2c3d4 src/content/governance (heads/main)
```

To see if the submodule is behind the remote:

```bash
cd src/content/governance
git fetch
git status
```

## Content Schema

Published files use [Starlight's frontmatter](https://starlight.astro.build/reference/frontmatter/). `title` is required:

```yaml
---
title: Document Title
description: A brief description of this document
---
```

`readme.md` files are maintainer notes and are not published, so they need no frontmatter.

## How Content Becomes Pages

1. **Docs collection** - Starlight's `docs` collection reads `index.md`, `agreements/` and `policies/` through `src/content/docs`, a symlink to the submodule (`src/content.config.ts`).
2. **Schema validation** - Each file is validated against Starlight's docs schema; a missing `title` fails the build.
3. **Prerendering** - Starlight prerenders one page per file at build time.
4. **Navigation** - The Agreements and Policies sidebar groups list the pages automatically.

### URL Mapping

| File Path | URL |
|-----------|-----|
| `index.md` | `/` |
| `agreements/index.md` | `/agreements/` |
| `agreements/dao/operating-agreement.md` | `/agreements/dao/operating-agreement/` |
| `policies/operations/authority-delegation.md` | `/policies/operations/authority-delegation/` |

## Troubleshooting

### Submodule Appears Empty

If `src/content/governance/` is empty after cloning:

```bash
git submodule update --init --recursive
```

### Submodule Shows Uncommitted Changes

This usually means you accidentally edited files in the submodule. To reset:

```bash
cd src/content/governance
git reset --hard
git clean -fd
cd ../..
```

### Can't Pull Latest Submodule Content

If `git submodule update --remote` fails:

```bash
cd src/content/governance
git fetch origin
git checkout main
git pull origin main
cd ../..
git add src/content/governance
```

### Build Fails After Submodule Update

Check that all governance content has valid frontmatter:

```bash
npm run astro check
```

Look for schema validation errors and fix them in the governance repository.

### Merge Conflicts with Submodule

If you see a merge conflict in `.gitmodules` or `src/content/governance`:

```bash
# Accept incoming changes
git checkout --theirs src/content/governance
git add src/content/governance

# Or accept your changes
git checkout --ours src/content/governance
git add src/content/governance

# Then complete the merge
git commit
```

## Working with Both Repositories

If you're actively developing both the site and governance content:

1. Keep both repositories cloned separately
2. Make governance changes in the standalone governance repo
3. Push those changes to the governance repository
4. Update the submodule in the site repository
5. Test locally with `npm run dev`
6. Commit the submodule reference update

This workflow ensures governance content changes go through proper review in the governance repository.

## Advanced: Changing Submodule Branch

By default, the submodule tracks the `main` branch. To track a different branch:

```bash
cd src/content/governance
git checkout feature-branch
cd ../..
git add src/content/governance
git commit -m "Track feature-branch in governance submodule"
```

To switch back:

```bash
cd src/content/governance
git checkout main
cd ../..
git add src/content/governance
git commit -m "Switch governance submodule back to main"
```

## Further Reading

- [ARCHITECTURE.md](./ARCHITECTURE.md#content) - How content becomes pages
- [DEVELOPMENT.md](./DEVELOPMENT.md#project-structure) - Project structure overview
- [Git Submodules Documentation](https://git-scm.com/book/en/v2/Git-Tools-Submodules)
- [Governance Repository](https://github.com/superbenefit/governance)
