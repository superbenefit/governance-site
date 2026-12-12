// Helpers for the build-output tests. Run `npm run build` before `npm test`.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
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
export function assertBuilt() {
	if (!existsSync(client) || !existsSync(server) || !existsSync(workerConfigPath)) {
		throw new Error('.cloudflare/output/ is missing: run `npm run build` before `npm test`.');
	}
}

/**
 * The governance documents the build read: `/api/v1/documents` from the same
 * origin as the build (GOVERNANCE_URL, else the server's public origin).
 * @returns {Promise<{ path: string, title: string, body: string }[]>}
 */
export async function builtDocuments() {
	const origin = process.env.GOVERNANCE_URL?.trim() || 'https://governance.superbenefit.org';
	const response = await fetch(new URL('/api/v1/documents', origin), { headers: { Accept: 'application/json' } });
	if (!response.ok) throw new Error(`${origin}/api/v1/documents answered ${response.status}`);
	return (await response.json()).documents;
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
