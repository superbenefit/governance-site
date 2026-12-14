import { defineCollection } from 'astro:content';
import { z } from 'astro/zod';
import { documentsLoader } from './loaders/governance.ts';

/**
 * The governance repository's documents, read from the governance server at
 * build time (documentsLoader in src/loaders/governance.ts).
 *
 * `docs` holds every document but the root ones. src/pages/[...slug].astro
 * prerenders each at its repository path:
 *
 * - agreements/**\/*.md            -> /agreements/...
 * - policies/**\/*.md              -> /policies/...
 * - proposals/templates/*.md      -> /proposals/templates/...
 *
 * index.md and policies/index.md are not published: the home page and the
 * Policies index (src/pages) take their places.
 *
 * The server publishes only these (its `readme.md` files are maintainer notes
 * and stay in the repository).
 *
 * `rootDocs` holds the governance repository's code of conduct and contributing
 * guide, which src/pages/code-of-conduct.astro and contributing.astro render.
 */
export const collections = {
	docs: defineCollection({
		loader: documentsLoader('docs'),
		// title and description are what the site reads; other front matter
		// keys (such as showHero) are kept.
		schema: z.looseObject({ title: z.string(), description: z.string().optional() }),
	}),
	rootDocs: defineCollection({
		loader: documentsLoader('rootDocs'),
		schema: z.object({ title: z.string(), description: z.string().optional() }),
	}),
};
