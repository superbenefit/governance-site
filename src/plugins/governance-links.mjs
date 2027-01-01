// @ts-check
/**
 * Rewrites relative links between governance documents to site URLs.
 *
 * The governance repository links its Markdown files to each other
 * (`../voting-policy.md`), which works on GitHub but not on the site. For each
 * relative link to a `.md` file in a governance document, this plugin looks
 * the target up among the published documents (ignoring letter case, as
 * GitHub's links tolerate it) and points the link at the page the site
 * publishes for it. A relative link to a folder (`agreements/`) points at the
 * page that takes the place of that folder's index.md, or for `proposals/` at the site's list of
 * proposals. A target the server doesn't publish links to the file or folder
 * in the governance repository on GitHub instead. A link that leaves the
 * repository is left as it is.
 *
 * The documents loader (src/loaders/governance.ts) renders each governance
 * document with a `governance` front matter key that holds the document's
 * repository path and every published path. Markdown without that key is
 * not a governance document and is left alone.
 */
import { posix } from 'node:path';
import { documentHref } from '../site/docs.ts';

const githubBase = 'https://github.com/superbenefit/governance/blob/main/';
const githubTree = 'https://github.com/superbenefit/governance/tree/main/';

/**
 * Folders of the repository that the site shows as its own pages.
 * @type {Record<string, string>}
 */
const sitePages = {
	'proposals/': '/proposals/',
};

/**
 * The published document at `path`, matched exactly or else without regard
 * to letter case, as the server spells it; or undefined.
 * @param {readonly string[]} published
 * @param {string} path
 */
function findDocument(published, path) {
	return published.find((p) => p === path) ?? published.find((p) => p.toLowerCase() === path.toLowerCase());
}

/**
 * The site's link to a published document. A folder page's link already leads
 * to a section of the Policies page, so it keeps that.
 * @param {string} path
 * @param {string} hash
 */
function pageLink(path, hash) {
	const href = documentHref(path);
	return href.includes('#') ? href : href + hash;
}

/**
 * The rewritten URL for a link in `source` (a path in the governance
 * repository), or undefined to leave it.
 * @param {string} source
 * @param {readonly string[]} published
 * @param {string} url
 */
function rewriteGovernanceLink(source, published, url) {
	const folder = url.match(/^([^:#?/][^:#?]*\/)(#.*)?$/);
	if (folder) {
		const dir = posix.normalize(posix.join(posix.dirname(source), decodeURI(folder[1])));
		if (dir.startsWith('..')) return undefined;
		const hash = folder[2] ?? '';
		if (dir === './') return '/' + hash;
		if (sitePages[dir]) return sitePages[dir] + hash;
		const index = findDocument(published, `${dir}index.md`);
		return index ? pageLink(index, hash) : githubTree + encodeURI(dir) + hash;
	}
	const match = url.match(/^([^:#?]+\.md)(#.*)?$/i);
	if (!match || match[1].startsWith('/')) return undefined;
	const target = posix.normalize(posix.join(posix.dirname(source), decodeURI(match[1])));
	if (target.startsWith('..')) return undefined;
	const hash = match[2] ?? '';
	const found = findDocument(published, target);
	return found ? pageLink(found, hash) : githubBase + encodeURI(target) + hash;
}

/**
 * Sätteri mdast plugin (astro.config.mjs). It changes a link's `url` with
 * `ctx.setField()`, as Sätteri's plugin API documents for MDAST fields.
 * @type {NonNullable<import('@astrojs/markdown-satteri').SatteriProcessorOptions['mdastPlugins']>[number]}
 */
export const governanceLinks = {
	name: 'governance-links',
	link(node, ctx) {
		rewrite(node, ctx);
	},
	definition(node, ctx) {
		rewrite(node, ctx);
	},
};

/**
 * @param {{ url: string }} node
 * @param {any} ctx
 */
function rewrite(node, ctx) {
	const governance = ctx.data.astro?.frontmatter?.governance;
	if (typeof governance?.path !== 'string' || !Array.isArray(governance.published)) return;
	const url = rewriteGovernanceLink(governance.path, governance.published, node.url);
	if (url) ctx.setField(node, 'url', url);
}
