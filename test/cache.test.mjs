// Route caching (docs/PLAN.md §7 Caching): the config, the pinned versions
// and the cachePage() helper in src/cache.ts.
//
// The helper is run against Astro's own AstroCache and route matcher, seeded
// from astro.config.mjs's routeRules as Astro seeds it per request, and the
// headers come from the Cloudflare provider itself. No network: proposals come
// from the loader over a fake service binding serving test/fixtures/governance/.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { root } from './helpers.mjs';
import { resolve } from './support/hooks.mjs';

registerHooks({ resolve });

const { env } = await import('./support/cloudflare-workers.mjs');
const { default: config } = await import('../astro.config.mjs');
const { cachePage, isSettled, ROUTE_RULE, SETTLED_MAX_AGE, SETTLED_STATUSES } = await import('../src/cache.ts');
const { collections } = await import('../src/live.config.ts');
const { createGetLiveCollection, createGetLiveEntry } = await import('astro/content/runtime');
// Astro's runtime cache and route matching, which `astro` does not export.
const runtime = join(root, 'node_modules', 'astro', 'dist', 'core', 'cache', 'runtime');
const { AstroCache, isCacheActive } = await import(join(runtime, 'cache.js'));
const { compileCacheRoutes, matchCacheRoute } = await import(join(runtime, 'route-matching.js'));
const { default: cloudflareProvider } = await import('@astrojs/cloudflare/cache/provider');

const ROUTES = ['/governance', '/governance/[body]', '/proposals', '/proposals/[slug]', '/members', '/members/[address]'];

const fixture = (name) => JSON.parse(readFileSync(join(root, 'test', 'fixtures', 'governance', `${name}.json`), 'utf8'));
const DOCUMENTS = {
	'/v1/proposals': fixture('proposals'),
	'/v1/status': fixture('status'),
	'/v1/proposals/GCP-1': fixture('proposals_GCP-1'),
	'/v1/proposals/1-L': fixture('proposals_1-L'),
};
const SYNCED_AT = new Date(DOCUMENTS['/v1/status'].status.synced_at * 1000);
let serverUp = true;
env.GOVERNANCE = {
	async fetch(request) {
		if (!serverUp) return new Response('down', { status: 503 });
		const doc = DOCUMENTS[new URL(request.url).pathname];
		return new Response(JSON.stringify(doc ?? fixture('error-404')), {
			status: doc ? 200 : 404,
			headers: { 'Content-Type': 'application/json' },
		});
	},
};
const getLiveCollection = createGetLiveCollection({ liveCollections: collections });
const getLiveEntry = createGetLiveEntry({ liveCollections: collections });

const compiled = compileCacheRoutes(config.routeRules, '/', 'ignore');

/** Astro.cache for a request to `path`, seeded with the matching route rule as Astro does. */
function cacheFor(path) {
	const cache = new AstroCache(null);
	const rule = matchCacheRoute(path, compiled);
	if (rule) cache.set(rule);
	return cache;
}

/** The headers the Cloudflare provider would send for `cache` on `path`. */
const headersFor = (cache, path) =>
	isCacheActive(cache) ? cloudflareProvider().setHeaders(cache.options, new Request(`https://site.test${path}`)) : null;

describe('configuration', () => {
	test('astro and @astrojs/cloudflare are pinned to exact versions', () => {
		const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
		const lock = JSON.parse(readFileSync(join(root, 'package-lock.json'), 'utf8'));
		for (const name of ['astro', '@astrojs/cloudflare']) {
			const range = pkg.dependencies[name];
			assert.match(range, /^\d+\.\d+\.\d+$/, `${name} is pinned (${range})`);
			assert.equal(lock.packages[`node_modules/${name}`].version, range, `${name} is locked at ${range}`);
		}
	});

	test('route caching uses the Cloudflare provider', () => {
		assert.equal(config.cache?.provider?.name, 'cloudflare');
		assert.equal(config.cache?.provider?.entrypoint, '@astrojs/cloudflare/cache/provider');
	});

	test('routeRules give exactly the governance routes { maxAge: 300, swr: 600 }', () => {
		assert.deepEqual(ROUTE_RULE, { maxAge: 300, swr: 600 });
		assert.deepEqual(config.routeRules, Object.fromEntries(ROUTES.map((r) => [r, { maxAge: 300, swr: 600 }])));
	});

	test('the rules match the governance pages, with or without a trailing slash, and nothing else', () => {
		for (const path of ['/governance', '/governance/', '/governance/gcp/', '/proposals/', '/proposals/GCP-1', '/proposals/1-L/', '/members/', '/members/0xAbC/']) {
			assert.deepEqual(matchCacheRoute(path, compiled), { maxAge: 300, swr: 600 }, path);
		}
		for (const path of ['/', '/agreements/dao/operating-agreement/', '/proposals/GCP-1/votes', '/governanceX']) {
			assert.equal(matchCacheRoute(path, compiled), null, path);
		}
	});
});

describe('isSettled', () => {
	const aragon = (status, extra = {}) => ({ source: 'aragon', name: 'A proposal', status, ...extra });

	test('EXECUTED, EXPIRED and REJECTED are settled', () => {
		assert.deepEqual(SETTLED_STATUSES, ['EXECUTED', 'EXPIRED', 'REJECTED']);
		for (const status of SETTLED_STATUSES) assert.equal(isSettled(aragon(status)), true, status);
	});

	test('open statuses and a missing status are not', () => {
		for (const status of ['PENDING', 'ACTIVE', 'EXECUTABLE', 'ACCEPTED', undefined]) {
			assert.equal(isSettled(aragon(status)), false, String(status));
		}
	});

	test('a settled proposal whose metadata is pending is not, since the server retries it', () => {
		assert.equal(isSettled(aragon('EXECUTED', { name: undefined })), false);
	});

	test('legacy Snapshot proposals are static and settled', () => {
		assert.equal(isSettled({ source: 'snapshot', name: 'Legacy', status: 'closed' }), true);
	});
});

describe('cachePage', () => {
	test('given an EXECUTED, EXPIRED or REJECTED proposal, sets maxAge 86400', () => {
		for (const status of ['EXECUTED', 'EXPIRED', 'REJECTED']) {
			const cache = cacheFor('/proposals/GCP-1/');
			cachePage(cache, [], { source: 'aragon', name: 'A proposal', status });
			assert.equal(cache.options.maxAge, SETTLED_MAX_AGE, status);
			assert.equal(cache.options.maxAge, 86400);
			assert.equal(cache.options.swr, 600, 'the route rule swr stays');
		}
	});

	test('given an ACTIVE proposal, leaves the route rule max-age of 300', () => {
		const cache = cacheFor('/proposals/GCP-1/');
		cachePage(cache, [], { source: 'aragon', name: 'A proposal', status: 'ACTIVE' });
		assert.deepEqual({ maxAge: cache.options.maxAge, swr: cache.options.swr }, { maxAge: 300, swr: 600 });
	});

	test('passes the loader cacheHint through: ACTIVE GCP-1 from the loader', async () => {
		const path = '/proposals/GCP-1/';
		const cache = cacheFor(path);
		const result = await getLiveEntry('proposals', 'GCP-1');
		assert.equal(result.entry.data.status, 'ACTIVE');
		cachePage(cache, [result], result.entry.data);
		assert.equal(cache.options.maxAge, 300);
		assert.deepEqual(cache.tags, ['proposals', 'proposal:GCP-1']);
		assert.deepEqual(cache.options.lastModified, SYNCED_AT);
		const headers = headersFor(cache, path);
		assert.equal(headers.get('Cloudflare-CDN-Cache-Control'), 'public, max-age=300, stale-while-revalidate=600');
		assert.equal(headers.get('Cache-Tag'), `proposals,proposal:GCP-1,astro-path:${path}`);
		assert.equal(headers.get('Last-Modified'), SYNCED_AT.toUTCString());
	});

	test('a legacy proposal from the loader is cached for a day', async () => {
		const path = '/proposals/1-L/';
		const cache = cacheFor(path);
		const result = await getLiveEntry('proposals', '1-L');
		cachePage(cache, [result], result.entry.data);
		assert.equal(
			headersFor(cache, path).get('Cloudflare-CDN-Cache-Control'),
			'public, max-age=86400, stale-while-revalidate=600',
		);
	});

	test('an EXECUTED proposal from the list is cached for a day', async () => {
		const path = '/proposals/ADMIN-1/';
		const cache = cacheFor(path);
		const list = await getLiveCollection('proposals');
		const admin = list.entries.find((e) => e.id === 'ADMIN-1');
		assert.equal(admin.data.status, 'EXECUTED');
		cachePage(cache, [list], admin.data);
		assert.equal(cache.options.maxAge, 86400);
		assert.ok(cache.tags.includes('proposal:ADMIN-1'));
	});

	test('merges several results: tags accumulate, the latest lastModified wins', async () => {
		const cache = cacheFor('/governance/');
		const status = await getLiveEntry('status', 'status');
		const later = new Date(SYNCED_AT.getTime() + 1000);
		cachePage(cache, [status, { cacheHint: { tags: ['bodies'], lastModified: later } }]);
		assert.deepEqual(cache.tags, ['status', 'bodies']);
		assert.deepEqual(cache.options.lastModified, later);
		assert.equal(cache.options.maxAge, 300);
	});

	test('a loader error turns caching off for the page, route rule included', async () => {
		serverUp = false;
		try {
			const cache = cacheFor('/governance/');
			const status = await getLiveEntry('status', 'status');
			assert.ok(status.error);
			cachePage(cache, [status]);
			assert.equal(isCacheActive(cache), false);
			assert.equal(headersFor(cache, '/governance/'), null);
		} finally {
			serverUp = true;
		}
	});

	test('a not-found entry is not cached either', async () => {
		const cache = cacheFor('/proposals/NOPE-1/');
		const result = await getLiveEntry('proposals', 'NOPE-1');
		assert.equal(result.error?.name, 'LiveEntryNotFoundError');
		cachePage(cache, [result]);
		assert.equal(isCacheActive(cache), false);
	});
});
