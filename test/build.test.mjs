// Checks on the production build in dist/. Run `npm run build` first.
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { before, test } from 'node:test';
import {
	SIDEBAR,
	assertBuilt,
	client,
	markdownFiles,
	server,
	submodule,
	topLevelSidebarLabels,
	urlPathFor,
} from './helpers.mjs';

before(assertBuilt);

const published = [
	...markdownFiles(join(submodule, 'agreements')),
	...markdownFiles(join(submodule, 'policies')),
];

test('the submodule is initialised and has agreements and policies', () => {
	assert.ok(markdownFiles(join(submodule, 'agreements')).length > 0);
	assert.ok(markdownFiles(join(submodule, 'policies')).length > 0);
});

test('every agreement and policy is prerendered to HTML', () => {
	for (const file of published) {
		const page = join(client, urlPathFor(file), 'index.html');
		assert.ok(existsSync(page), `missing ${page} for ${file}`);
		const title = readFileSync(file, 'utf8').match(/^title:\s*(.+)$/m)?.[1].trim();
		assert.ok(title, `${file} has a title`);
		assert.match(readFileSync(page, 'utf8'), new RegExp(`<h1[^>]*>${title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}</h1>`));
	}
});

test('the generated Wrangler config has no KV namespace and no Images binding', () => {
	const config = JSON.parse(readFileSync(join(server, 'wrangler.json'), 'utf8'));
	assert.deepEqual(config.kv_namespaces ?? [], []);
	assert.equal(config.images, undefined);
});

test('the Cloudflare cache provider turns on Workers Cache in the generated Wrangler config', () => {
	// docs/PLAN.md §7: cacheCloudflare() turns on Workers Cache for the site.
	const config = JSON.parse(readFileSync(join(server, 'wrangler.json'), 'utf8'));
	assert.deepEqual(config.cache, { enabled: true });
});

test('the Wrangler config binds the governance server as a fetch service binding', () => {
	// docs/PLAN.md §2: fetch, not RPC methods, because Workers Cache only
	// covers fetch. No `entrypoint` means the server's default fetch handler.
	const expected = [{ binding: 'GOVERNANCE', service: 'governance-server' }];
	const config = JSON.parse(readFileSync(join(server, 'wrangler.json'), 'utf8'));
	assert.deepEqual(config.services, expected);
	const source = readFileSync(join(server, '..', '..', 'wrangler.jsonc'), 'utf8');
	const services = source.match(/"services":\s*(\[[\s\S]*?\])/);
	assert.ok(services, 'wrangler.jsonc declares services');
	assert.deepEqual(JSON.parse(services[1]), expected);
});

test('the on-demand governance routes are not prerendered', () => {
	assert.equal(existsSync(join(client, 'governance')), false);
	assert.equal(existsSync(join(client, 'governance.html')), false);
	// ...but they are in the Worker bundle.
	const chunks = readdirSync(join(server, 'chunks')).map((name) => readFileSync(join(server, 'chunks', name), 'utf8'));
	for (const [page, marker] of [
		['/governance', 'For other tools'],
		['/governance/[body]', 'Who can do what'],
	]) {
		assert.ok(chunks.some((code) => code.includes(marker)), `${page} is in the server bundle`);
	}
});

test('the sidebar shows exactly Governance, Proposals, Members, Agreements, Policies', () => {
	for (const path of ['/', '/agreements/', '/policies/metagovernance/voting-policy/']) {
		const html = readFileSync(join(client, path, 'index.html'), 'utf8');
		assert.deepEqual(topLevelSidebarLabels(html), SIDEBAR, path);
	}
});
