# Content Management

This guide explains where the governance content comes from and how it becomes pages on the site.

## Content Source

The governance documents are maintained in a separate repository, [superbenefit/governance](https://github.com/superbenefit/governance). Change them there, through its review process, never in this repository.

The [governance server](https://github.com/superbenefit/governance-server) loads the repository's published documents and serves them at `https://governance.superbenefit.org/api/v1/documents`. The site reads them from there when it is built. The design is in the [system plan](https://github.com/superbenefit/governance-server/blob/main/docs/PLAN.md) (§4 Documents, §7).

## How a Change Reaches the Site

1. A change merges into the governance repository's `main` branch.
2. GitHub sends the push to the governance server's webhook. The server downloads that commit's documents and stores them. If GitHub's delivery is missed, the server's 12-hour run loads `main` too.
3. When the documents changed, the server starts a build of this site through its Workers Builds deploy hook.
4. Workers Builds builds the site, which reads the documents from the server, and deploys it.

`/api/v1/status` on the server shows the commit it loaded last and any error. If a build can't read the documents, it fails and the live site stays as it was.

## What Is Published

| Repository file | URL |
|---|---|
| `index.md` | `/` |
| `agreements/**/*.md` | `/agreements/...` |
| `policies/**/*.md` | `/policies/...` |
| `proposals/templates/*.md` | `/proposals/templates/...` |
| `CODE_OF_CONDUCT.md` | `/code-of-conduct/` |
| `CONTRIBUTING.md` | `/contributing/` |

`readme.md` files are maintainer notes and are not published. Proposals themselves come from the server's governance data, not from these files.

For example, `agreements/dao/operating-agreement.md` is published at `/agreements/dao/operating-agreement/`.

## Content Schema

Published files need a `title` in their front matter; `description` is shown under the title and used as the page's meta description:

```yaml
---
title: Document Title
description: A brief description of this document
---
```

The server refuses a set of documents in which any file has no `title`, and keeps serving the last good set; `/api/v1/status` shows the error.

## How Documents Become Pages

1. **Collections:** `src/content.config.ts` fills the `docs` collection with `documentsLoader` from `src/loaders/governance.ts`. Each entry keeps its repository path in `path`.
2. **Validation:** each document must have a `title`; `description`, `status` and `filed` are optional. `status` is `draft`, `in effect` or `not written yet`, and the site shows it beside the document everywhere it is listed.
3. **Prerendering:** `src/pages/[...slug].astro` prerenders one page per document with `src/components/DocPage.astro`, except the repository's folder pages, whose places are taken by the site's own pages (`FOLDER_PAGES` in `src/site/docs.ts`).
4. **Navigation:** every document is listed by topic on `/policies/` and, on that page and the documents' own pages, in the sidebar. `TOPICS` in `src/site/docs.ts` sets the topics, and `BODY_DOCUMENTS` the documents each body's page lists.
5. **Links:** links between documents, written for GitHub (`../voting-policy.md`), are pointed at the site's pages by `src/plugins/governance-links.mjs`. A link to a file the server doesn't publish goes to that file on GitHub.

## Working with Different Content

To build the site from other content, run the governance server locally, load the commit you want into it, and set `GOVERNANCE_URL` in your shell:

```bash
GOVERNANCE_URL=http://localhost:8787 npm run dev
```

See the governance server's README for running it locally.
