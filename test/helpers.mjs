// Helpers for the build-output tests. Run `npm run build` before `npm test`.
import { existsSync, readdirSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = fileURLToPath(new URL('..', import.meta.url));
/** The Worker in the Build Output that `astro build` writes. */
export const worker = join(root, '.cloudflare', 'output', 'v1', 'workers', 'default');
/** Static assets: the prerendered pages. */
export const client = join(worker, 'assets');
/** The Worker's code. */
export const server = join(worker, 'bundle');
/** The Worker's config as built: name, compatibility, bindings, cache. */
export const workerConfigPath = join(worker, 'worker.config.json');
export const submodule = join(root, 'src', 'content', 'governance');

export function assertBuilt() {
	if (!existsSync(client) || !existsSync(server) || !existsSync(workerConfigPath)) {
		throw new Error('.cloudflare/output/ is missing: run `npm run build` before `npm test`.');
	}
}

/** Every published Markdown file under `dir` (readme.md files are not published). */
export function markdownFiles(dir) {
	const out = [];
	for (const name of readdirSync(dir)) {
		const path = join(dir, name);
		if (statSync(path).isDirectory()) out.push(...markdownFiles(path));
		else if (name.endsWith('.md') && name.toLowerCase() !== 'readme.md') out.push(path);
	}
	return out;
}

/** The URL path Starlight gives a submodule file, e.g. `agreements/dao/index.md` -> `/agreements/dao/`. */
export function urlPathFor(file) {
	const rel = relative(submodule, file).split(sep).join('/').replace(/\.md$/, '');
	const slug = rel.replace(/(^|\/)index$/, '');
	return slug ? `/${slug}/` : '/';
}

/** Labels of the top-level sidebar entries, in order, from a Starlight page. */
export function topLevelSidebarLabels(html) {
	const start = html.indexOf('<ul class="top-level"');
	if (start === -1) throw new Error('no Starlight sidebar in page');
	const tag = /<(\/?)(ul|li)\b[^>]*>/g;
	tag.lastIndex = start;
	const labels = [];
	let depth = 0;
	let m;
	while ((m = tag.exec(html))) {
		const closing = m[1] === '/';
		if (m[2] === 'ul') {
			depth += closing ? -1 : 1;
			if (depth === 0) break;
		} else if (!closing && depth === 1) {
			const label = html.slice(tag.lastIndex).match(/class="large"[^>]*>(?:<span[^>]*>)?([^<]+)</);
			if (!label) throw new Error('top-level sidebar entry without a label');
			labels.push(label[1].trim());
		}
	}
	return labels;
}

export const SIDEBAR = ['Governance', 'Proposals', 'Members', 'Agreements', 'Policies'];
