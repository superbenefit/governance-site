// @ts-check
/**
 * Rewrites relative links between governance documents to site URLs.
 *
 * The governance repository links its Markdown files to each other
 * (`../voting-policy.md`), which works on GitHub but not on the site. For each
 * relative link to a `.md` file in a governance document, this plugin looks
 * the target up among the documents the build read from the governance server
 * (ignoring letter case, as GitHub's links tolerate it) and points the link at
 * the page the site publishes for it. A relative link to a folder
 * (`agreements/`) points at the page of that folder's index.md, or for
 * `proposals/` at the site's list of proposals. A target the server doesn't
 * publish links to the file or folder in the governance repository on GitHub
 * instead. A link that leaves the repository is left as it is.
 *
 * The published paths come from src/loaders/governance.ts, which leaves them
 * under `Symbol.for('superbenefit.governance.documentPaths')` before it renders
 * the first document. Documents are rendered with a file URL under
 * src/content/docs/ (the files themselves don't exist), which is how this
 * plugin tells a governance document from other Markdown.
 */
import { posix, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { slug } from 'github-slugger';

const docsRoot = fileURLToPath(new URL('../content/docs/', import.meta.url));
const githubBase = 'https://github.com/superbenefit/governance/blob/main/';
const githubTree = 'https://github.com/superbenefit/governance/tree/main/';

/**
 * Folders of the repository that the site shows as its own pages.
 * @type {Record<string, string>}
 */
const sitePages = {
	'proposals/': '/proposals/',
};
const DOCUMENT_PATHS = Symbol.for('superbenefit.governance.documentPaths');

/**
 * Root documents the site renders at their own routes (src/pages).
 * @type {Record<string, string>}
 */
const rootPages = {
	'CODE_OF_CONDUCT.md': '/code-of-conduct/',
	'CONTRIBUTING.md': '/contributing/',
};

/** @returns {string[]} */
function publishedPaths() {
	const paths = /** @type {Record<symbol, unknown>} */ (globalThis)[DOCUMENT_PATHS];
	return Array.isArray(paths) ? paths : [];
}

/**
 * The published document at `path`, matched exactly or else without regard
 * to letter case, as the server spells it; or undefined.
 * @param {string} path
 */
function findDocument(path) {
	const paths = publishedPaths();
	return paths.find((p) => p === path) ?? paths.find((p) => p.toLowerCase() === path.toLowerCase());
}

/**
 * The site URL of a published document: the same slug as its entry id
 * (documentId in src/loaders/governance.ts).
 * @param {string} path
 */
export function urlForGovernanceFile(path) {
	if (rootPages[path]) return rootPages[path];
	const id = path.replace(/\.md$/, '').split('/').map((segment) => slug(segment)).join('/').replace(/(^|\/)index$/, '');
	return id ? `/${id}/` : '/';
}

/**
 * The rewritten URL for a link in `source` (a path in the governance
 * repository), or undefined to leave it.
 * @param {string} source
 * @param {string} url
 */
export function rewriteGovernanceLink(source, url) {
	const folder = url.match(/^([^:#?/][^:#?]*\/)(#.*)?$/);
	if (folder) {
		const dir = posix.normalize(posix.join(posix.dirname(source), decodeURI(folder[1])));
		if (dir.startsWith('..')) return undefined;
		const hash = folder[2] ?? '';
		if (dir === './') return '/' + hash;
		if (sitePages[dir]) return sitePages[dir] + hash;
		const index = findDocument(`${dir}index.md`);
		return index ? urlForGovernanceFile(index) + hash : githubTree + encodeURI(dir) + hash;
	}
	const match = url.match(/^([^:#?]+\.md)(#.*)?$/i);
	if (!match || match[1].startsWith('/')) return undefined;
	const target = posix.normalize(posix.join(posix.dirname(source), decodeURI(match[1])));
	if (target.startsWith('..')) return undefined;
	const hash = match[2] ?? '';
	const published = findDocument(target);
	return published ? urlForGovernanceFile(published) + hash : githubBase + encodeURI(target) + hash;
}

/**
 * Sätteri mdast plugin (astro.config.mjs).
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
	if (!ctx.fileURL) return;
	const source = relative(docsRoot, fileURLToPath(ctx.fileURL)).split(sep).join('/');
	if (source.startsWith('..')) return;
	const url = rewriteGovernanceLink(source, node.url);
	if (url) ctx.setProperty(node, 'url', url);
}
