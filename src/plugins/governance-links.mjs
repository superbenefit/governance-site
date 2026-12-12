// @ts-check
/**
 * Rewrites relative links between governance documents to site URLs.
 *
 * The governance repository links its Markdown files to each other
 * (`../voting-policy.md`), which works on GitHub but not on the site. For each
 * relative link to a `.md` file, this plugin finds the file in the submodule
 * (ignoring letter case, as GitHub's links tolerate it) and points the link at
 * the page the site publishes for it. A file the site doesn't publish links to
 * the file on GitHub instead. A link to a file that doesn't exist is left as it
 * is.
 */
import { existsSync, readdirSync, realpathSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const governanceRoot = realpathSync(fileURLToPath(new URL('../content/governance', import.meta.url)));
const githubBase = 'https://github.com/superbenefit/governance/blob/main/';

/**
 * Root documents the site renders at their own routes (src/pages).
 * @type {Record<string, string>}
 */
const rootPages = {
	'CODE_OF_CONDUCT.md': '/code-of-conduct/',
	'CONTRIBUTING.md': '/contributing/',
};

/**
 * Whether a path relative to the submodule is in the docs collection
 * (src/content.config.ts).
 * @param {string} path
 */
function isPublished(path) {
	if (/(^|\/)readme\.md$/i.test(path)) return false;
	return path === 'index.md' || /^(agreements|policies)\/.+\.md$/.test(path) || /^proposals\/templates\/[^/]+\.md$/.test(path);
}

/**
 * Finds `path` under the submodule, matching each segment without regard to
 * letter case. Returns the path as it is on disk, or undefined.
 * @param {string} path
 */
function findFile(path) {
	let found = '';
	for (const segment of path.split('/')) {
		const dir = join(governanceRoot, found);
		if (!existsSync(dir)) return undefined;
		const match = readdirSync(dir).find((name) => name === segment) ?? readdirSync(dir).find((name) => name.toLowerCase() === segment.toLowerCase());
		if (!match) return undefined;
		found = found ? `${found}/${match}` : match;
	}
	return found;
}

/**
 * The site URL for a file in the submodule.
 * @param {string} path
 */
export function urlForGovernanceFile(path) {
	if (rootPages[path]) return rootPages[path];
	if (!isPublished(path)) return githubBase + path;
	const slug = path.toLowerCase().replace(/\.md$/, '').replace(/(^|\/)index$/, '');
	return slug ? `/${slug}/` : '/';
}

/**
 * The rewritten URL for a link in `source` (a path relative to the submodule),
 * or undefined to leave it.
 * @param {string} source
 * @param {string} url
 */
export function rewriteGovernanceLink(source, url) {
	const match = url.match(/^([^:#?]+\.md)(#.*)?$/i);
	if (!match || match[1].startsWith('/')) return undefined;
	const target = join(dirname(source), decodeURI(match[1])).split(sep).join('/');
	const onDisk = target.startsWith('..') ? undefined : findFile(target);
	return onDisk ? urlForGovernanceFile(onDisk) + (match[2] ?? '') : undefined;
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
	const source = relative(governanceRoot, realpathSync(fileURLToPath(ctx.fileURL))).split(sep).join('/');
	if (source.startsWith('..')) return;
	const url = rewriteGovernanceLink(source, node.url);
	if (url) ctx.setProperty(node, 'url', url);
}
