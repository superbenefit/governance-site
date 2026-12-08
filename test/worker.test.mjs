// Runs the built Worker locally with `wrangler dev` (workerd, no account, no
// deploy) and fetches pages as a browser without JavaScript would.
// Run `npm run build` first.
//
// The governance server is a local Node HTTP server answering from
// test/fixtures/governance/, reached through GOVERNANCE_URL; a test can take
// it down. Local workerd does not emulate the Workers Cache in front of the
// Worker, so these tests check the cache headers the Worker sends, not hits.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createServer as createHttpServer } from 'node:http';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { SIDEBAR, assertBuilt, root, server, topLevelSidebarLabels } from './helpers.mjs';

/** @type {import('node:child_process').ChildProcess | undefined} */
let worker;
let origin = '';

const statusDocument = readFileSync(join(root, 'test', 'fixtures', 'governance', 'status.json'), 'utf8');
const SYNCED_AT = new Date(JSON.parse(statusDocument).status.synced_at * 1000);
let serverUp = true;
let serverRequests = 0;
const governance = createHttpServer((req, res) => {
	serverRequests++;
	if (!serverUp) return res.writeHead(503, { 'Content-Type': 'application/json' }).end('{"error":"down"}');
	if (req.url !== '/v1/status') return res.writeHead(404, { 'Content-Type': 'application/json' }).end('{}');
	res.writeHead(200, { 'Content-Type': 'application/json' }).end(statusDocument);
});

function freePort() {
	return new Promise((resolve, reject) => {
		const s = createServer().listen(0, '127.0.0.1', () => {
			const { port } = /** @type {import('node:net').AddressInfo} */ (s.address());
			s.close(() => resolve(port));
		});
		s.on('error', reject);
	});
}

before(async () => {
	assertBuilt();
	await new Promise((r) => governance.listen(0, '127.0.0.1', () => r(undefined)));
	const { port: governancePort } = /** @type {import('node:net').AddressInfo} */ (governance.address());
	const port = await freePort();
	origin = `http://127.0.0.1:${port}`;
	worker = spawn(
		join(root, 'node_modules', '.bin', 'wrangler'),
		['dev', '--config', join(server, 'wrangler.json'), '--ip', '127.0.0.1', '--port', String(port), '--log-level', 'warn', '--var', `GOVERNANCE_URL:http://127.0.0.1:${governancePort}`],
		{ cwd: root, env: { ...process.env, WRANGLER_SEND_METRICS: 'false', CI: 'true' }, stdio: ['ignore', 'pipe', 'pipe'] },
	);
	let output = '';
	worker.stdout?.on('data', (d) => (output += d));
	worker.stderr?.on('data', (d) => (output += d));
	const deadline = Date.now() + 60_000;
	for (;;) {
		if (worker.exitCode !== null) throw new Error(`wrangler dev exited:\n${output}`);
		try {
			await fetch(`${origin}/`);
			return;
		} catch {
			if (Date.now() > deadline) throw new Error(`wrangler dev did not start:\n${output}`);
			await new Promise((r) => setTimeout(r, 250));
		}
	}
});

after(() => {
	worker?.kill('SIGTERM');
	governance.close();
});

test('the on-demand route renders inside Starlight on request', async () => {
	const first = await fetch(`${origin}/governance/`);
	assert.equal(first.status, 200);
	const html = await first.text();
	assert.match(html, /<title>Governance \| SuperBenefit Governance<\/title>/);
	assert.match(html, /<h1[^>]*>Governance<\/h1>/);
	assert.ok(html.includes('This page is rendered on request.'));
	assert.deepEqual(topLevelSidebarLabels(html), SIDEBAR);
	assert.ok(html.includes('aria-current="page"'), 'Governance is marked as the current page');

	// Rendered per request, not served from a static file.
	const at = (/** @type {string} */ h) => h.match(/Rendered at <time datetime="([^"]+)"/)?.[1];
	await new Promise((r) => setTimeout(r, 5));
	const second = await (await fetch(`${origin}/governance/`)).text();
	assert.ok(at(html) && at(second) && at(html) !== at(second));
});

test('an agreement page is served with its content in the HTML', async () => {
	const res = await fetch(`${origin}/agreements/dao/operating-agreement/`);
	assert.equal(res.status, 200);
	const html = await res.text();
	assert.match(html, /<h1[^>]*>Operating Agreement<\/h1>/);
	assert.ok(html.includes('NOTICE OF RESTRICTIONS ON DUTIES AND TRANSFERS'));
	assert.deepEqual(topLevelSidebarLabels(html), SIDEBAR);
});

test('the proof route reads the server and is cached for 5 minutes with the loader cacheHint', async () => {
	const before = serverRequests;
	const res = await fetch(`${origin}/governance/`);
	assert.equal(res.status, 200);
	const html = await res.text();
	assert.equal(serverRequests, before + 1, 'one request to the server per render');
	assert.ok(html.includes(`synced <time datetime="${SYNCED_AT.toISOString()}">`), 'shows the sync time');
	assert.equal(res.headers.get('Cloudflare-CDN-Cache-Control'), 'public, max-age=300, stale-while-revalidate=600');
	assert.equal(res.headers.get('Cache-Tag'), 'status,astro-path:/governance/');
	assert.equal(res.headers.get('Last-Modified'), SYNCED_AT.toUTCString());
});

test('with the server down, the proof route shows "unavailable" and is not cached', async () => {
	serverUp = false;
	try {
		const res = await fetch(`${origin}/governance/`);
		assert.equal(res.status, 200);
		assert.ok((await res.text()).includes('Governance data is unavailable right now.'));
		assert.equal(res.headers.get('Cloudflare-CDN-Cache-Control'), 'no-store');
		assert.equal(res.headers.get('Cache-Tag'), null);
	} finally {
		serverUp = true;
	}
});
