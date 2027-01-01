import { defineCollection } from 'astro:content';
import { z } from 'astro/zod';
import { cellTextsLoader, documentsLoader, proposalListLoader, snapshotProposalsLoader } from './loaders/governance.ts';

/** A list of legal facts, each with a value, or the repository path of the document that gives it. */
const legalFacts = z.array(z.object({ label: z.string(), value: z.string().optional(), path: z.string().optional(), href: z.url().optional() })).optional();

/**
 * The governance repository's documents, read from the governance server at
 * build time (documentsLoader in src/loaders/governance.ts). Each entry keeps
 * its repository path in `path`.
 *
 * src/pages/[...slug].astro prerenders each document at its repository path:
 *
 * - agreements/**\/*.md            -> /agreements/...
 * - policies/**\/*.md              -> /policies/...
 * - proposals/templates/*.md      -> /proposals/templates/...
 *
 * The code of conduct and the contributing guide have pages of their own
 * (src/pages/code-of-conduct.astro and contributing.astro). index.md and
 * policies/index.md are not published: the home page and the Policies index
 * (src/pages) take their places.
 *
 * The server publishes only these (its `readme.md` files are maintainer notes
 * and stay in the repository).
 */
export const collections = {
	docs: defineCollection({
		loader: documentsLoader(),
		// What the site reads. `status` is draft, in effect or not written yet,
		// and `filed` the day an agreement was filed; both can be missing.
		// Other front matter keys are kept.
		schema: z.looseObject({
			title: z.string(),
			description: z.string().optional(),
			path: z.string(),
			status: z.string().optional(),
			filed: z.string().optional(),
			// The legal facts, in agreements/dao/legal.md only (src/pages/legal/index.astro).
			company: legalFacts,
			documents: legalFacts,
			money: legalFacts,
		}),
	}),
	/**
	 * SuperBenefit's 16 legacy Snapshot proposals, by slug (`14-L`), with
	 * their Markdown text as signed (snapshotProposalsLoader). They never
	 * change. src/pages/proposals/[slug].astro renders the text with
	 * render(); the rest of a legacy proposal comes from the live
	 * `proposals` collection.
	 */
	snapshotProposals: defineCollection({
		loader: snapshotProposalsLoader(),
		schema: z.object({ authors: z.array(z.string()).optional() }),
	}),
	/**
	 * The longer description in each cell's file, by the cell's slug
	 * (cellTextsLoader). src/pages/members/cells/index.astro renders it with
	 * render() beside the cell's live data.
	 */
	cellTexts: defineCollection({ loader: cellTextsLoader(), schema: z.object({}) }),
	/**
	 * Every proposal's title, body and source as of the build, by slug
	 * (proposalListLoader). src/pages/og/[...slug].ts draws a link preview
	 * image for each. A proposal made after the last build has no image
	 * until the next build, and its page shows the site's image instead.
	 * Status is left out on purpose: it changes between builds.
	 */
	proposalList: defineCollection({
		loader: proposalListLoader(),
		schema: z.object({ name: z.string().optional(), body: z.string().optional(), source: z.enum(['aragon', 'snapshot']) }),
	}),
};
