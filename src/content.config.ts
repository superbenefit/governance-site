import { defineCollection } from 'astro:content';
import { z } from 'astro/zod';
import { docsSchema } from '@astrojs/starlight/schema';
import { documentsLoader } from './loaders/governance.ts';

/**
 * The governance repository's documents, read from the governance server at
 * build time (documentsLoader in src/loaders/governance.ts).
 *
 * `docs` is Starlight's collection. Starlight routes and prerenders every
 * entry:
 *
 * - index.md                      -> /
 * - agreements/**\/*.md            -> /agreements/...
 * - policies/**\/*.md              -> /policies/...
 * - proposals/templates/*.md      -> /proposals/templates/...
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
		schema: docsSchema(),
	}),
	rootDocs: defineCollection({
		loader: documentsLoader('rootDocs'),
		schema: z.object({ title: z.string(), description: z.string().optional() }),
	}),
};
