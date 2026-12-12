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
const { ARCHIVE_RULE, cachePage, ROUTE_RULE } = await import('../src/cache.ts');
const { proposalView } = await import('../src/governance/proposal.ts');
const { collections } = await import('../src/live.config.ts');
const { createGetLiveEntry } = await import('astro/content/runtime');
// Astro's runtime cache and route matching, which `astro` does not export.
const runtime = join(root, 'node_modules', 'astro', 'dist', 'core', 'cache', 'runtime');
const { AstroCache, isCacheActive } = await import(join(runtime, 'cache.js'));
const { compileCacheRoutes, matchCacheRoute } = await import(join(runtime, 'route-matching.js'));
const { default: cloudflareProvider } = await import('@astrojs/cloudflare/cache/provider');

const ROUTES = ['/', '/community', '/dao', '/administration', '/metagovernance', '/proposals', '/proposals/[slug]', '/members', '/members/[address]'];

const fixture = (name) => JSON.parse(readFileSync(join(root, 'test', 'fixtures', 'governance', `${name}.json`), 'utf8'));
const DOCUMENTS = {
	'/api/v1/proposals': fixture('proposals'),
	'/api/v1/bodies': fixture('bodies'),
	'/api/v1/proposals/GCP-1': fixture('proposals_GCP-1'),
	'/api/v1/proposals/1-L': fixture('proposals_1-L'),
};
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

	test('routeRules give exactly the governance routes { maxAge: 43200 }, with no swr', () => {
		assert.deepEqual(ROUTE_RULE, { maxAge: 43200 });
		assert.deepEqual(config.routeRules, Object.fromEntries(ROUTES.map((r) => [r, { maxAge: 43200 }])));
		assert.deepEqual(ARCHIVE_RULE, { maxAge: 2592000 });
	});

	test('the rules match the governance pages, with or without a trailing slash, and nothing else', () => {
		for (const path of ['/', '/community/', '/dao', '/administration/', '/metagovernance/', '/proposals/', '/proposals/GCP-1', '/proposals/1-L/', '/members/', '/members/0xAbC/']) {
			assert.deepEqual(matchCacheRoute(path, compiled), { maxAge: 43200 }, path);
		}
		for (const path of ['/agreements/dao/operating-agreement/', '/policies/', '/search/', '/proposals/GCP-1/votes', '/communityX']) {
			assert.equal(matchCacheRoute(path, compiled), null, path);
		}
	});
});

describe('cachePage', () => {
	/** Caches proposal `slug`'s page as /proposals/[slug] does; returns its CDN Cache-Control. */
	async function proposalPage(slug, fields = {}) {
		const path = `/proposals/${slug}/`;
		const cache = cacheFor(path);
		const result = await getLiveEntry('proposals', slug);
		const proposal = { ...result.entry.data, ...fields };
		cachePage(cache, [result], proposalView(proposal) !== 'open');
		return { cache, header: headersFor(cache, path).get('Cloudflare-CDN-Cache-Control') };
	}

	test('an open proposal page keeps the route rule: 12 hours', async () => {
		const { cache, header } = await proposalPage('GCP-1');
		assert.equal(cache.options.maxAge, 43200);
		assert.equal(header, 'public, max-age=43200');
	});

	test('an archived proposal page (status other than OPEN) is cached for 30 days', async () => {
		for (const status of ['EXECUTED', 'EXPIRED', 'ACCEPTED', 'REJECTED']) {
			const { header } = await proposalPage('GCP-1', { status });
			assert.equal(header, 'public, max-age=2592000', status);
		}
	});

	test('a legacy proposal page is cached for 30 days', async () => {
		const { header } = await proposalPage('1-L');
		assert.equal(header, 'public, max-age=2592000');
	});

	test("passes the loader cacheHint's tags through", async () => {
		const path = '/proposals/GCP-1/';
		const { cache } = await proposalPage('GCP-1');
		assert.deepEqual(cache.tags, ['proposals', 'proposal:GCP-1']);
		assert.equal(headersFor(cache, path).get('Cache-Tag'), `proposals,proposal:GCP-1,astro-path:${path}`);
	});

	test('merges several results: tags accumulate', async () => {
		const cache = cacheFor('/administration/');
		cachePage(cache, [await getLiveEntry('bodies', 'gcp'), { cacheHint: { tags: ['members'] } }]);
		assert.deepEqual(cache.tags, ['bodies', 'body:gcp', 'members']);
		assert.equal(cache.options.maxAge, 43200);
	});

	test('a loader error turns caching off for the page, route rule included', async () => {
		serverUp = false;
		try {
			const cache = cacheFor('/administration/');
			const bodies = await getLiveEntry('bodies', 'gcp');
			assert.ok(bodies.error);
			cachePage(cache, [bodies], true);
			assert.equal(isCacheActive(cache), false);
			assert.equal(headersFor(cache, '/administration/'), null);
		} finally {
			serverUp = true;
		}
	});

	test('a not-found entry is not cached either', async () => {
		const cache = cacheFor('/proposals/NOPE-1/');
		const result = await getLiveEntry('proposals', 'NOPE-1');
		assert.equal(result.error?.name, 'LiveEntryNotFoundError');
		cachePage(cache, [result], true);
		assert.equal(isCacheActive(cache), false);
	});
});
