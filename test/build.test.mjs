// Checks on the production build in .cloudflare/output/. Run `npm run build` first.
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { before, test } from 'node:test';
import {
	SIDEBAR,
	assertBuilt,
	client,
	builtDocuments,
	root,
	server,
	topLevelSidebarLabels,
	workerConfigPath,
} from './helpers.mjs';

const { urlForGovernanceFile } = await import('../src/plugins/governance-links.mjs');

before(assertBuilt);

/** @type {{ path: string, title: string }[]} */
let documents = [];
before(async () => {
	documents = await builtDocuments();
});

const escapeHtml = (text) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

test('the server has documents, with agreements, policies and proposal templates', () => {
	for (const dir of ['agreements/', 'policies/', 'proposals/templates/']) {
		assert.ok(documents.some((doc) => doc.path.startsWith(dir)), `no ${dir} documents`);
	}
});

// The home page and the Policies index are pages of their own, so the
// repository's index.md and policies/index.md are not published.
const OWN_PAGES = new Set(['index.md', 'policies/index.md']);

test('every governance document is prerendered to HTML with its title', () => {
	for (const doc of documents.filter((d) => !OWN_PAGES.has(d.path))) {
		const page = join(client, urlForGovernanceFile(doc.path), 'index.html');
		assert.ok(existsSync(page), `missing ${page} for ${doc.path}`);
		assert.match(readFileSync(page, 'utf8'), new RegExp(`<h1[^>]*>${escapeRegExp(escapeHtml(doc.title))}</h1>`), doc.path);
	}
});

test('the built Worker config has no KV namespace and no Images binding', () => {
	const config = JSON.parse(readFileSync(workerConfigPath, 'utf8'));
	const types = Object.values(config.env ?? {}).map((binding) => binding.type);
	assert.ok(!types.includes('kv'), 'no KV namespace');
	assert.ok(!types.includes('images'), 'no Images binding');
});

test('the Cloudflare cache provider turns on Workers Cache in the built Worker config', () => {
	// docs/PLAN.md §7: cacheCloudflare() turns on Workers Cache for the site.
	const config = JSON.parse(readFileSync(workerConfigPath, 'utf8'));
	assert.deepEqual(config.cache, { enabled: true });
});

test('the built Worker binds the governance server as a fetch service binding and nothing else', () => {
	// docs/PLAN.md §2: fetch, not RPC methods, because Workers Cache only
	// covers fetch. No `exportName` means the server's default fetch handler.
	// GOVERNANCE_URL is declared only for `astro dev`, never in a build.
	const config = JSON.parse(readFileSync(workerConfigPath, 'utf8'));
	assert.deepEqual(config.env, {
		ASSETS: { type: 'assets' },
		GOVERNANCE: { type: 'worker', worker: 'governance-server' },
	});
	const source = readFileSync(join(root, 'cloudflare.config.ts'), 'utf8');
	assert.match(source, /GOVERNANCE: bindings\.worker\(\{ worker: 'governance-server' \}\)/);
});

test('the on-demand governance routes are not prerendered', () => {
	for (const dir of ['community', 'dao', 'administration', 'metagovernance', 'search', 'members']) {
		assert.equal(existsSync(join(client, dir, 'index.html')), false, dir);
	}
	assert.equal(existsSync(join(client, 'index.html')), false, 'home page');
	// ...but they are in the Worker bundle.
	const chunks = readdirSync(join(server, 'chunks')).map((name) => readFileSync(join(server, 'chunks', name), 'utf8'));
	for (const [page, marker] of [
		['/metagovernance', 'Repository Update Policy'],
		['/community', 'Community governance'],
	]) {
		assert.ok(chunks.some((code) => code.includes(marker)), `${page} is in the server bundle`);
	}
});

test('the Policies index lists the documents, and has the proposal templates', () => {
	const html = readFileSync(join(client, 'policies', 'index.html'), 'utf8');
	assert.match(html, /<h1[^>]*>Agreements and policies<\/h1>/);
	assert.match(html, /id="templates"/);
	for (const doc of documents.filter((d) => d.path.startsWith('proposals/templates/'))) {
		assert.ok(html.includes(`href="${urlForGovernanceFile(doc.path)}"`), doc.path);
	}
});

test('the sidebar shows the six groups', () => {
	for (const path of ['/agreements/', '/policies/', '/policies/metagovernance/voting-policy/', '/code-of-conduct/']) {
		const html = readFileSync(join(client, path, 'index.html'), 'utf8');
		assert.deepEqual(topLevelSidebarLabels(html), SIDEBAR, path);
	}
});

test('no published page links to a relative .md file', () => {
	const pages = readdirSync(client, { recursive: true, encoding: 'utf8' }).filter((name) => name.endsWith('.html'));
	for (const name of pages) {
		const hrefs = [...readFileSync(join(client, name), 'utf8').matchAll(/href="([^"]+)"/g)].map((m) => m[1]);
		const relative = hrefs.filter((href) => !/^[a-z]+:/i.test(href) && /\.md(#|$)/i.test(href));
		assert.deepEqual(relative, [], `${name} links to ${relative.join(', ')}`);
	}
});
