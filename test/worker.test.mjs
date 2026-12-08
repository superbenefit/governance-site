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

const fixture = (/** @type {string} */ name) => readFileSync(join(root, 'test', 'fixtures', 'governance', `${name}.json`), 'utf8');
/**
 * The real proposals document plus GCP-1 copied into proposals that differ in
 * status, type or body, since the real data has no executed GCP proposal and
 * no treasury/grant proposal yet.
 */
function proposalsWithVariants() {
	const doc = JSON.parse(fixture('proposals'));
	const sbp = JSON.parse(fixture('bodies')).bodies.find((/** @type {any} */ b) => b.slug === 'SBP');
	const gcp1 = doc.proposals.find((/** @type {any} */ p) => p.slug === 'GCP-1');
	const variant = (/** @type {string} */ slug, /** @type {object} */ fields) => ({ ...structuredClone(gcp1), slug, ...fields });
	doc.proposals.push(
		variant('GCP-2', { status: 'EXECUTED', 'proposal-type': 'treasury/grant' }),
		variant('GCP-3', { status: 'EXECUTED', 'proposal-type': undefined }),
		variant('GCP-4', { status: 'REJECTED', 'proposal-type': 'treasury/grant' }),
		variant('SBP-1', { body: sbp.id, status: 'EXECUTED', 'proposal-type': 'treasury/grant' }),
	);
	return JSON.stringify(doc);
}
/** The server's documents, by path. */
const DOCUMENTS = /** @type {Record<string, string>} */ ({
	'/v1/bodies': fixture('bodies'),
	'/v1/members': fixture('members'),
	'/v1/status': fixture('status'),
	'/v1/proposals': proposalsWithVariants(),
});
const status = JSON.parse(DOCUMENTS['/v1/status']).status;
const SYNCED_AT = new Date(status.synced_at * 1000);
const DAO_URI = status.registration.expected;
const BODIES = JSON.parse(DOCUMENTS['/v1/bodies']).bodies;
const PROPOSALS = JSON.parse(DOCUMENTS['/v1/proposals']).proposals;
let serverUp = true;
let serverRequests = 0;
const governance = createHttpServer((req, res) => {
	serverRequests++;
	if (!serverUp) return res.writeHead(503, { 'Content-Type': 'application/json' }).end('{"error":"down"}');
	const doc = DOCUMENTS[req.url ?? ''];
	if (!doc) return res.writeHead(404, { 'Content-Type': 'application/json' }).end(fixture('error-404'));
	res.writeHead(200, { 'Content-Type': 'application/json' }).end(doc);
});

/** The page's main content as text, without tags. */
function text(/** @type {string} */ html) {
	const main = html.slice(html.indexOf('<main'), html.indexOf('</main>'));
	return main.replace(/<[^>]*>/g, ' ').replace(/&#39;/g, "'").replace(/\s+/g, ' ');
}

/**
 * The proposal table's rows: slug, source, the cells' text and every link.
 * @param {string} html
 */
function proposalRows(html) {
	const body = html.match(/<table class="governance-proposals"[^>]*>[\s\S]*?<tbody[^>]*>([\s\S]*?)<\/tbody>/)?.[1] ?? '';
	return [...body.matchAll(/<tr data-slug="([^"]+)" data-source="([^"]+)"[^>]*>([\s\S]*?)<\/tr>/g)].map((m) => ({
		slug: m[1],
		source: m[2],
		cells: [...m[3].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((c) => c[1].replace(/<[^>]*>/g, '').trim()),
		links: [...m[3].matchAll(/href="([^"]+)"/g)].map((l) => l[1]),
	}));
}

/**
 * Submits the proposal filter form as a browser without JavaScript does: a GET
 * to the form's action with each select's name and the chosen option's value.
 * @param {string} html the page holding the form
 * @param {Record<string, string>} choices option value per select name
 */
function submitFilterForm(html, choices) {
	const form = html.match(/<form\b([^>]*class="proposal-filters"[^>]*)>([\s\S]*?)<\/form>/);
	assert.ok(form, 'the page has the filter form');
	assert.match(form[1], /method="get"/);
	const action = form[1].match(/action="([^"]+)"/)?.[1] ?? '';
	assert.ok(/<button type="submit"/.test(form[2]), 'the form has a submit button');
	const params = new URLSearchParams();
	for (const [, name, options] of form[2].matchAll(/<select name="([^"]+)"[^>]*>([\s\S]*?)<\/select>/g)) {
		const values = [...options.matchAll(/<option value="([^"]*)"/g)].map((o) => o[1].replace(/&#x2F;|&#47;/g, '/'));
		const value = choices[name] ?? '';
		assert.ok(values.includes(value), `${name} offers ${value}: ${values}`);
		params.append(name, value);
	}
	return `${origin}${action}?${params}`;
}

/** The <li> items of the permissions list. */
function permissionItems(/** @type {string} */ html) {
	const list = html.match(/<ul class="governance-permissions"[^>]*>([\s\S]*?)<\/ul>/)?.[1] ?? '';
	return list.split(/<li\b/).slice(1);
}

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

test('/governance renders inside Starlight on request', async () => {
	const before = serverRequests;
	const first = await fetch(`${origin}/governance/`);
	assert.equal(first.status, 200);
	const html = await first.text();
	assert.match(html, /<title>Governance \| SuperBenefit Governance<\/title>/);
	assert.match(html, /<h1[^>]*>Governance<\/h1>/);
	assert.deepEqual(topLevelSidebarLabels(html), SIDEBAR);
	assert.ok(html.includes('aria-current="page"'), 'Governance is marked as the current page');
	// Rendered per request from the server (bodies and status), not served from a static file.
	assert.equal(serverRequests, before + 2);
	await (await fetch(`${origin}/governance/`)).text();
	assert.equal(serverRequests, before + 4);
});

test('/governance lists every body and links to the server daoURI', async () => {
	const html = await (await fetch(`${origin}/governance/`)).text();
	const links = [...html.matchAll(/<li><a href="(\/governance\/[^"]+\/)">([^<]+)<\/a>/g)].map((m) => [m[1], m[2]]);
	assert.deepEqual(
		links,
		BODIES.map((/** @type {any} */ b) => [`/governance/${(b.slug ?? b.id.split(':')[2]).toLowerCase()}/`, b.name]),
	);
	assert.match(DAO_URI, /^https:\/\/[^/]+\/v1\/dao$/);
	assert.ok(html.includes(`<a href="${DAO_URI}" class="dao-uri">${DAO_URI}</a>`), 'links to /v1/dao');
});

test('/governance is cached for 5 minutes with the loader cacheHints', async () => {
	const res = await fetch(`${origin}/governance/`);
	assert.equal(res.status, 200);
	assert.equal(res.headers.get('Cloudflare-CDN-Cache-Control'), 'public, max-age=300, stale-while-revalidate=600');
	const tags = res.headers.get('Cache-Tag')?.split(',');
	assert.ok(tags?.includes('bodies') && tags.includes('body:gcp') && tags.includes('status'), String(tags));
	assert.equal(res.headers.get('Last-Modified'), SYNCED_AT.toUTCString());
});

test('the GCP page shows 3 of 6, its six members and its permissions in the HTML (no JavaScript)', async () => {
	const res = await fetch(`${origin}/governance/gcp/`);
	assert.equal(res.status, 200);
	const html = await res.text();
	assert.match(html, /<h1[^>]*>General Circle<\/h1>/);
	const page = text(html);
	assert.ok(page.includes('Approvals needed 3 of 6 signers'), 'settings');
	assert.ok(page.includes('Anyone can execute a proposal in General Circle once it has passed.'), 'permissions');
	assert.match(page.toLowerCase(), /anyone can/);
	assert.ok(page.includes('Its condition currently allows only the listed signers of General Circle.'));
	const rows = html.match(/<table class="governance-members"[^>]*>[\s\S]*?<\/table>/)?.[0] ?? '';
	assert.equal((rows.match(/<tr\b/g) ?? []).length - 1, 6, 'six member rows');
	assert.ok(page.includes('6 signers.'));
	const tags = res.headers.get('Cache-Tag')?.split(',');
	assert.ok(tags?.includes('body:gcp') && tags.includes('members'), String(tags));
});

test('the SBP page states that its condition currently allows only setMetadata', async () => {
	const page = text(await (await fetch(`${origin}/governance/sbp/`)).text());
	assert.ok(page.includes('Community Governance can make the DAO execute actions. Its condition currently allows only setMetadata on the DAO.'));
	assert.ok(page.includes('57 token holders.'));
});

test('every permission shown has one Etherscan and one Blockscout link built from its evidence', async () => {
	for (const body of BODIES) {
		const key = (body.slug ?? body.id.split(':')[2]).toLowerCase();
		const items = permissionItems(await (await fetch(`${origin}/governance/${key}/`)).text());
		assert.equal(items.length, body.permissions.length, key);
		const evidence = new Set(body.permissions.map((/** @type {any} */ p) => `${p.evidence.tx}:${p.evidence.logIndex}`));
		for (const item of items) {
			const etherscan = [...item.matchAll(/href="https:\/\/etherscan\.io\/tx\/(0x[0-9a-f]{64})#eventlog"[^>]*>Etherscan \(log (\d+)\)/g)];
			const blockscout = [...item.matchAll(/href="https:\/\/eth\.blockscout\.com\/tx\/(0x[0-9a-f]{64})\?tab=logs"[^>]*>Blockscout \(log (\d+)\)/g)];
			assert.equal(etherscan.length, 1, `${key}: one Etherscan link`);
			assert.equal(blockscout.length, 1, `${key}: one Blockscout link`);
			assert.deepEqual(etherscan[0].slice(1), blockscout[0].slice(1));
			assert.ok(evidence.delete(`${etherscan[0][1]}:${etherscan[0][2]}`), `${key}: the link is a permission's evidence`);
		}
		assert.equal(evidence.size, 0, `${key}: every permission is linked`);
	}
});

test('an unknown body returns 404 and is not cached', async () => {
	const res = await fetch(`${origin}/governance/no-such-body/`);
	assert.equal(res.status, 404);
	const page = text(await res.text());
	assert.ok(page.includes('There is no governance body called') && page.includes('no-such-body'), page);
	assert.equal(res.headers.get('Cloudflare-CDN-Cache-Control'), 'no-store');
});

test('with the server down, the pages show "data unavailable" and are not cached', async () => {
	serverUp = false;
	try {
		for (const path of ['/governance/', '/governance/gcp/']) {
			const res = await fetch(`${origin}${path}`);
			assert.equal(res.status, 200, path);
			const page = text(await res.text());
			assert.ok(page.includes('Data unavailable'), path);
			assert.ok(page.includes('Governance data is unavailable right now'), path);
			assert.ok(!page.includes('Approvals needed'), path);
			assert.equal(res.headers.get('Cloudflare-CDN-Cache-Control'), 'no-store', path);
			assert.equal(res.headers.get('Cache-Tag'), null, path);
		}
	} finally {
		serverUp = true;
	}
});

test('/proposals lists every proposal with its slug, title, body, status and type, each linked', async () => {
	const res = await fetch(`${origin}/proposals/`);
	assert.equal(res.status, 200);
	const html = await res.text();
	assert.match(html, /<h1[^>]*>Proposals<\/h1>/);
	const rows = proposalRows(html);
	assert.deepEqual(rows.map((r) => r.slug).sort(), PROPOSALS.map((/** @type {any} */ p) => p.slug).sort());
	for (const row of rows) {
		const p = PROPOSALS.find((/** @type {any} */ q) => q.slug === row.slug);
		assert.deepEqual(row.links, [`/proposals/${row.slug}/`, `/proposals/${row.slug}/`], row.slug);
		assert.equal(row.cells[0], p.slug);
		assert.equal(row.cells[1], p.name.trim().replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;'));
		assert.equal(row.cells[4], p['proposal-type'] ?? '', row.slug);
		for (const cell of row.cells) assert.ok(!/\b(null|undefined)\b/.test(cell), `${row.slug}: ${cell}`);
	}
	assert.deepEqual(rows.find((r) => r.slug === 'GCP-1')?.cells.slice(2), ['General Circle', 'Active', 'metagov/small-change']);
	const tags = res.headers.get('Cache-Tag')?.split(',');
	assert.ok(tags?.includes('proposals') && tags.includes('proposal:GCP-1') && tags.includes('bodies'), String(tags));
	assert.equal(res.headers.get('Cloudflare-CDN-Cache-Control'), 'public, max-age=300, stale-while-revalidate=600');
});

test('all 16 legacy proposals are listed, each labelled "Legacy (off-chain)"', async () => {
	const rows = proposalRows(await (await fetch(`${origin}/proposals/`)).text());
	const legacy = rows.filter((r) => r.source === 'snapshot');
	assert.equal(legacy.length, 16);
	for (const row of legacy) {
		assert.match(row.slug, /^\d+-L$/);
		assert.equal(row.cells[2], 'Legacy (off-chain)');
	}
	assert.ok(rows.filter((r) => r.source === 'aragon').every((r) => r.cells[2] !== 'Legacy (off-chain)'));
});

test('a proposal without a type shows an empty type cell', async () => {
	const rows = proposalRows(await (await fetch(`${origin}/proposals/`)).text());
	const untyped = rows.filter((r) => !PROPOSALS.find((/** @type {any} */ p) => p.slug === r.slug)['proposal-type']);
	assert.ok(untyped.length >= 17, 'GCP-3 and the legacy proposals have no type');
	for (const row of untyped) assert.equal(row.cells[4], '', row.slug);
});

test('without JavaScript, submitting the form for body GCP and status EXECUTED lists only those', async () => {
	const url = submitFilterForm(await (await fetch(`${origin}/proposals/`)).text(), { body: 'gcp', status: 'EXECUTED' });
	assert.equal(new URL(url).search, '?body=gcp&status=EXECUTED&type=');
	const res = await fetch(url);
	assert.equal(res.status, 200);
	const html = await res.text();
	const rows = proposalRows(html);
	assert.deepEqual(rows.map((r) => r.slug).sort(), ['GCP-2', 'GCP-3']);
	for (const row of rows) assert.deepEqual(row.cells.slice(2, 4), ['General Circle', 'Executed']);
	// The form shows the filter that was applied.
	assert.match(html, /<option value="gcp" selected[^>]*>General Circle<\/option>/);
	assert.match(html, /<option value="EXECUTED" selected[^>]*>Executed<\/option>/);
	assert.ok(text(html).includes('2 proposals match these filters'));
});

test('filtering by treasury/grant lists only proposals of that type', async () => {
	const url = submitFilterForm(await (await fetch(`${origin}/proposals/`)).text(), { type: 'treasury/grant' });
	const rows = proposalRows(await (await fetch(url)).text());
	assert.deepEqual(rows.map((r) => r.slug).sort(), ['GCP-2', 'GCP-4', 'SBP-1']);
	for (const row of rows) assert.equal(row.cells[4], 'treasury/grant');
});

test('filtering by Legacy (off-chain) lists the 16 legacy proposals; no match says so', async () => {
	const legacy = proposalRows(await (await fetch(`${origin}/proposals/?body=off-chain`)).text());
	assert.equal(legacy.length, 16);
	assert.ok(legacy.every((r) => r.source === 'snapshot'));
	const none = await (await fetch(`${origin}/proposals/?body=off-chain&type=treasury%2Fgrant`)).text();
	assert.equal(proposalRows(none).length, 0);
	assert.ok(text(none).includes('No proposals match these filters.'));
});

test('with the server down, /proposals shows "data unavailable" and is not cached', async () => {
	serverUp = false;
	try {
		const res = await fetch(`${origin}/proposals/?body=gcp`);
		assert.equal(res.status, 200);
		const html = await res.text();
		assert.ok(text(html).includes('Governance data is unavailable right now'));
		assert.equal(proposalRows(html).length, 0);
		assert.equal(res.headers.get('Cloudflare-CDN-Cache-Control'), 'no-store');
	} finally {
		serverUp = true;
	}
});

test('an agreement page is served with its content in the HTML', async () => {
	const res = await fetch(`${origin}/agreements/dao/operating-agreement/`);
	assert.equal(res.status, 200);
	const html = await res.text();
	assert.match(html, /<h1[^>]*>Operating Agreement<\/h1>/);
	assert.ok(html.includes('NOTICE OF RESTRICTIONS ON DUTIES AND TRANSFERS'));
	assert.deepEqual(topLevelSidebarLabels(html), SIDEBAR);
});
