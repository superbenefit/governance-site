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

/** The headings of the sidebar's groups, in order, from a built page (src/components/Side.astro). */
export function topLevelSidebarLabels(html) {
	const nav = html.match(/<nav class="side"[^>]*>([\s\S]*?)<\/nav>/);
	if (!nav) throw new Error('no sidebar in page');
	return [...nav[1].matchAll(/<h2 class="caps"[^>]*>([^<]+)<\/h2>/g)].map((m) => m[1].trim());
}

/** The sidebar's groups (SIDEBAR in src/site/nav.ts). */
export const SIDEBAR = ['Community', 'DAO', 'Administration', 'Rules for every body', 'Metagovernance', 'Records'];
