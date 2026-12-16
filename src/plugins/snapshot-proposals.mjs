// @ts-check
/**
 * Adjusts the text of SuperBenefit's legacy Snapshot proposals for the
 * proposal page. The `snapshotProposals` loader (src/loaders/governance.ts)
 * renders each one with `source: snapshot` in its front matter; other
 * Markdown is left alone.
 *
 * - Headings: the page's own section heading, "The proposal", is an h2, so a
 *   proposal's headings start at h3: `#` and `##` become h3, `###` h4, and so
 *   on, down to h6.
 * - A line break inside a paragraph is kept as a line break, as Snapshot
 *   showed these texts and as the remark-breaks plugin does it: authors wrote
 *   lists of people and steps one per line, without list markers.
 * - Images become links to the image, so nothing loads from a third party.
 * - `ipfs://` addresses point at the IPFS gateway (ipfsUrl in
 *   src/governance/links.ts).
 *
 * Fields are changed with `ctx.setField()` and nodes with `ctx.replaceNode()`,
 * as Sätteri's plugin API documents.
 */
import { ipfsUrl } from '../governance/links.ts';

/** @param {any} ctx */
function isSnapshotText(ctx) {
	return ctx.data.astro?.frontmatter?.source === 'snapshot';
}

/** @param {string} url */
function address(url) {
	return url.startsWith('ipfs://') ? ipfsUrl(url) : url;
}

/**
 * Sätteri mdast plugin (astro.config.mjs).
 * @type {NonNullable<import('@astrojs/markdown-satteri').SatteriProcessorOptions['mdastPlugins']>[number]}
 */
export const snapshotProposals = {
	name: 'snapshot-proposals',
	heading(node, ctx) {
		if (!isSnapshotText(ctx)) return;
		const depth = /** @type {1 | 2 | 3 | 4 | 5 | 6} */ (Math.min(Math.max(node.depth + 1, 3), 6));
		if (depth !== node.depth) ctx.setField(node, 'depth', depth);
	},
	text(node, ctx) {
		if (!isSnapshotText(ctx) || !node.value.includes('\n')) return;
		const lines = node.value.split(/[ \t]*\r?\n[ \t]*/);
		ctx.replaceNode(
			node,
			lines.flatMap((value, i) => (i === 0 ? [{ type: 'text', value }] : [{ type: 'break' }, { type: 'text', value }])),
		);
	},
	image(node, ctx) {
		if (!isSnapshotText(ctx)) return;
		const url = address(node.url);
		ctx.replaceNode(node, { type: 'link', url, children: [{ type: 'text', value: node.alt?.trim() || 'image' }] });
	},
	link(node, ctx) {
		if (!isSnapshotText(ctx)) return;
		if (node.url.startsWith('ipfs://')) ctx.setField(node, 'url', ipfsUrl(node.url));
	},
};
