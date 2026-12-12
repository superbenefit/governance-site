// Runs the built Worker from the Build Output locally in Miniflare (workerd,
// no account, no deploy) and fetches pages as a browser without JavaScript
// would. Run `npm run build` first.
//
// The governance server is a local Node HTTP server answering from
// test/fixtures/governance/, reached through the Worker's GOVERNANCE service
// binding; a test can take it down. Local workerd does not emulate the Workers
// Cache in front of the Worker, so these tests check the cache headers the
// Worker sends, not hits.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createServer as createHttpServer } from 'node:http';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { Miniflare } from 'miniflare';
import { SIDEBAR, assertBuilt, builtDocuments, client, root, server, topLevelSidebarLabels, workerConfigPath } from './helpers.mjs';

/** @type {Miniflare | undefined} */
let worker;
let origin = '';

const fixture = (/** @type {string} */ name) => readFileSync(join(root, 'test', 'fixtures', 'governance', `${name}.json`), 'utf8');
/** Unix seconds now, and a week. */
const NOW = Math.floor(Date.now() / 1000);
const WEEK = 7 * 24 * 3600;
/**
 * The real proposals document plus GCP-1 copied into proposals that differ in
 * status, type, body or end date, since the real data has no archived GCP
 * proposal and no treasury/grant proposal yet: GCP-5 is open with its end
 * date a week ahead, GCP-6 open with its end date a week past.
 */
function proposalsWithVariants() {
	const doc = JSON.parse(fixture('proposals'));
	const sbp = JSON.parse(fixture('bodies')).bodies.find((/** @type {any} */ b) => b.slug === 'SBP');
	const gcp1 = doc.proposals.find((/** @type {any} */ p) => p.slug === 'GCP-1');
	const variant = (/** @type {string} */ slug, /** @type {object} */ fields) => ({ ...structuredClone(gcp1), slug, ...fields });
	doc.proposals.push(
		variant('GCP-2', { status: 'EXECUTED', 'proposal-type': 'treasury/grant', tally: { approvals: '3', minApprovals: '3' } }),
		variant('GCP-3', { status: 'EXECUTED', 'proposal-type': undefined, tally: { approvals: '3', minApprovals: '3' } }),
		variant('GCP-4', { status: 'EXPIRED', 'proposal-type': 'treasury/grant', tally: { approvals: '1', minApprovals: '3' } }),
		variant('GCP-5', { endDate: NOW + WEEK }),
		variant('GCP-6', { endDate: NOW - WEEK }),
		variant('SBP-1', { body: sbp.id, status: 'EXECUTED', 'proposal-type': 'treasury/grant', tally: { abstain: '0', yes: '1', no: '0' } }),
	);
	return JSON.stringify(doc);
}
const GCP1_DETAIL = JSON.parse(fixture('proposals_GCP-1'));
const LEGACY_DETAIL = JSON.parse(fixture('proposals_1-L'));
const EXECUTED_TX = `0x${'cd'.repeat(32)}`;
const REPLACED_TX = `0x${'ab'.repeat(32)}`;
/**
 * GCP-1's real creation and approvals, for the archived variants (the real
 * GCP-1 is still open, so the server serves no activities for it).
 * @param {string} slug
 */
function gcp1Activities(slug) {
	const activity = (/** @type {string} */ kind, /** @type {string} */ member, /** @type {number} */ block, /** @type {number} */ time, /** @type {string} */ tx, /** @type {number} */ logIndex, current = kind === 'approval') => ({
		id: `eip155:1:${tx}:${logIndex}`,
		type: 'activity',
		proposal: { type: 'proposal', id: GCP1_DETAIL.id, slug },
		member: { id: `eip155:1:${member}` },
		kind,
		...(current ? { current } : {}),
		block,
		time,
		tx,
		logIndex,
	});
	const { tx, logIndex } = GCP1_DETAIL.evidence.created;
	return [
		activity('created', GCP1_DETAIL.proposer, 26530481, 1796070443, tx, logIndex),
		activity('approval', GCP1_DETAIL.proposer, 26530502, 1796070695, '0xd0d7553c097bdccf8dde33c606e7a2790ca73e54290600f6897d25d14e818dd5', 236),
		activity('approval', '0x6C7c3806B3CaE601b1D99c017E4592753ba8D41e', 26538157, 1796162975, '0xc33f7d50892d18e53ed89a5e1bc9f367061583355977c0b22bec57a8013875d9', 1255),
	];
}
/**
 * Proposal detail documents the real data has no example of, made from
 * GCP-1's: an executed multisig proposal (GCP-2, as in the list), an
 * accepted token-voting proposal with one replaced vote (SBP-2), an executed
 * one created by a removed signer (GCP-3), and the two open variants.
 */
function detailVariants() {
	const sbp = JSON.parse(fixture('bodies')).bodies.find((/** @type {any} */ b) => b.slug === 'SBP');
	const aragon = (/** @type {string} */ slug) => ({ aragon: `https://app.aragon.org/dao/ethereum-mainnet/sb.dao.eth/proposals/${slug}` });
	const gcp2 = {
		...structuredClone(GCP1_DETAIL),
		slug: 'GCP-2',
		status: 'EXECUTED',
		'proposal-type': 'treasury/grant',
		tally: { approvals: '3', minApprovals: '3' },
		evidence: { ...GCP1_DETAIL.evidence, executed: { tx: EXECUTED_TX, logIndex: 12 } },
		links: aragon('GCP-2'),
		activities: gcp1Activities('GCP-2'),
	};
	gcp2.activities.push({
		...structuredClone(gcp2.activities[0]),
		id: `eip155:1:${EXECUTED_TX}:12`,
		kind: 'executed',
		member: { id: GCP1_DETAIL.body },
		block: 26540000,
		time: 1796200000,
		tx: EXECUTED_TX,
		logIndex: 12,
	});
	const voter = 'eip155:1:0x4F1797977dcd92D7Fa7ef01341120225D8F7dAE2';
	const [created] = gcp1Activities('SBP-2');
	const vote = (/** @type {string} */ option, /** @type {boolean} */ current, /** @type {number} */ logIndex) => ({
		...structuredClone(created),
		id: `eip155:1:${REPLACED_TX}:${logIndex}`,
		kind: 'vote',
		member: { id: voter },
		option,
		weight: '12000000000000000000000',
		current,
		tx: REPLACED_TX,
		logIndex,
	});
	const sbp2 = {
		...structuredClone(GCP1_DETAIL),
		slug: 'SBP-2',
		body: sbp.id,
		status: 'ACCEPTED',
		tally: { abstain: '0', yes: '12000000000000000000000', no: '0' },
		links: aragon('SBP-2'),
		activities: [created, vote('3', false, 1), vote('2', true, 2)],
	};
	// GCP-3: created and approved by a signer who has since been removed (not in the members document).
	const former = FORMER_MEMBER.split(':')[2];
	const gcp3 = { ...structuredClone(GCP1_DETAIL), slug: 'GCP-3', status: 'EXECUTED', proposer: former, links: aragon('GCP-3'), activities: gcp1Activities('GCP-3') };
	gcp3.activities[0].member = { id: FORMER_MEMBER };
	gcp3.activities[1].member = { id: FORMER_MEMBER };
	// 4-L: the legacy proposal as served, with its real votes, one by a non-member.
	const legacy4 = {
		...structuredClone(LEGACY_DETAIL),
		slug: '4-L',
		activities: JSON.parse(fixture('activity')).activities.filter((/** @type {any} */ a) => a.proposal.slug === '4-L'),
	};
	return {
		'/api/v1/proposals/GCP-2': JSON.stringify(gcp2),
		'/api/v1/proposals/SBP-2': JSON.stringify(sbp2),
		'/api/v1/proposals/GCP-3': JSON.stringify(gcp3),
		'/api/v1/proposals/GCP-5': JSON.stringify({ ...structuredClone(GCP1_DETAIL), slug: 'GCP-5', endDate: NOW + WEEK, links: aragon('GCP-5') }),
		'/api/v1/proposals/GCP-6': JSON.stringify({ ...structuredClone(GCP1_DETAIL), slug: 'GCP-6', endDate: NOW - WEEK, links: aragon('GCP-6') }),
		'/api/v1/proposals/4-L': JSON.stringify(legacy4),
	};
}
/** The real activity log plus the archived GCP-2's activities. */
function activityWithVariants() {
	const doc = JSON.parse(fixture('activity'));
	doc.activities.push(...JSON.parse(detailVariants()['/api/v1/proposals/GCP-2']).activities);
	return JSON.stringify(doc);
}
/** A legacy voter on 4-L and 8-L in the activity fixture who is not in the members document. */
const FORMER_MEMBER = 'eip155:1:0x94EF4078c207e60560cC8583aDB62884a125555b';
const MEMBER = '0x6C7c3806B3CaE601b1D99c017E4592753ba8D41e';
const MEMBER_ENS = 'example-member.eth';
const MEMBER_DELEGATE = '0x4F1797977dcd92D7Fa7ef01341120225D8F7dAE2';
/**
 * The real members document with an ENS name and a delegation to someone
 * else added to MEMBER (admin, GCP signer and SBP token holder), since the
 * real data has neither yet.
 */
function membersWithVariants() {
	const doc = JSON.parse(fixture('members'));
	const member = doc.members.find((/** @type {any} */ m) => m.address === MEMBER);
	member.ensName = MEMBER_ENS;
	const holding = member.memberships.find((/** @type {any} */ ms) => ms.role === 'holder');
	holding.delegate = MEMBER_DELEGATE;
	holding.weight = '0';
	return JSON.stringify(doc);
}
/** The server's documents, by path. */
const DOCUMENTS = /** @type {Record<string, string>} */ ({
	'/api/v1/bodies': fixture('bodies'),
	'/api/v1/members': membersWithVariants(),
	'/api/v1/activity': activityWithVariants(),
	'/api/v1/proposals': proposalsWithVariants(),
	'/api/v1/proposals/GCP-1': fixture('proposals_GCP-1'),
	'/api/v1/proposals/1-L': fixture('proposals_1-L'),
	...detailVariants(),
});
/** The server's daoURI, which /governance links to. */
const DAO_URI = 'https://governance.superbenefit.org/api/v1/dao';
const BODIES = JSON.parse(DOCUMENTS['/api/v1/bodies']).bodies;
const PROPOSALS = JSON.parse(DOCUMENTS['/api/v1/proposals']).proposals;
const MEMBERS = JSON.parse(DOCUMENTS['/api/v1/members']).members;
const ACTIVITIES = JSON.parse(DOCUMENTS['/api/v1/activity']).activities;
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

/**
 * The built Worker's modules, read from the bundle directory: the Build
 * Output's manifest is partial and lists only the entry module and the Wasm.
 */
function bundleModules() {
	/** @type {Record<string, { type: 'esm' | 'wasm', contents: string | Uint8Array }>} */
	const modules = {};
	for (const name of readdirSync(server, { recursive: true, encoding: 'utf8' })) {
		const path = join(server, name);
		if (name.endsWith('.mjs')) modules[name] = { type: 'esm', contents: readFileSync(path, 'utf8') };
		else if (name.endsWith('.wasm')) modules[name] = { type: 'wasm', contents: new Uint8Array(readFileSync(path)) };
	}
	return modules;
}

before(async () => {
	assertBuilt();
	await new Promise((r) => governance.listen(0, '127.0.0.1', () => r(undefined)));
	const { port: governancePort } = /** @type {import('node:net').AddressInfo} */ (governance.address());
	const { manifest, env, domains: _domains, ...config } = JSON.parse(readFileSync(workerConfigPath, 'utf8'));
	worker = new Miniflare({
		workers: [
			{
				config: {
					...config,
					manifest: { mainModule: manifest.mainModule, modulesRoot: server, modules: bundleModules() },
					// Static assets first, then the Worker, as on Cloudflare.
					assets: { directory: client, hasUserWorker: true },
					env: {
						...env,
						// The service binding, answered by the local server: same path and query.
						GOVERNANCE: {
							type: 'fetcher',
							handler: (/** @type {Request} */ request) => {
								const url = new URL(request.url);
								return fetch(`http://127.0.0.1:${governancePort}${url.pathname}${url.search}`, { headers: request.headers });
							},
						},
					},
				},
			},
		],
	});
	origin = (await worker.ready).origin;
});

after(async () => {
	await worker?.dispose();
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
	// Rendered per request from the server (bodies), not served from a static file.
	assert.equal(serverRequests, before + 1);
	await (await fetch(`${origin}/governance/`)).text();
	assert.equal(serverRequests, before + 2);
});

test('/governance lists every body and links to the server daoURI', async () => {
	const html = await (await fetch(`${origin}/governance/`)).text();
	const links = [...html.matchAll(/<li><a href="(\/governance\/[^"]+\/)">([^<]+)<\/a>/g)].map((m) => [m[1], m[2]]);
	assert.deepEqual(
		links,
		BODIES.map((/** @type {any} */ b) => [`/governance/${(b.slug ?? b.id.split(':')[2]).toLowerCase()}/`, b.name]),
	);
	assert.match(DAO_URI, /^https:\/\/[^/]+\/api\/v1\/dao$/);
	assert.ok(html.includes(`<a href="${DAO_URI}" class="dao-uri">${DAO_URI}</a>`), 'links to /api/v1/dao');
});

test('/governance is cached for 12 hours with the loader cacheHints', async () => {
	const res = await fetch(`${origin}/governance/`);
	assert.equal(res.status, 200);
	assert.equal(res.headers.get('Cloudflare-CDN-Cache-Control'), 'public, max-age=43200');
	const tags = res.headers.get('Cache-Tag')?.split(',');
	assert.ok(tags?.includes('bodies') && tags.includes('body:gcp'), String(tags));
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
	assert.deepEqual(rows.find((r) => r.slug === 'GCP-1')?.cells.slice(2), ['General Circle', 'Open', 'metagov/small-change']);
	const tags = res.headers.get('Cache-Tag')?.split(',');
	assert.ok(tags?.includes('proposals') && tags.includes('proposal:GCP-1') && tags.includes('bodies'), String(tags));
	assert.equal(res.headers.get('Cloudflare-CDN-Cache-Control'), 'public, max-age=43200');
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

test('the status filter offers open and the outcomes; open lists only proposals with status OPEN', async () => {
	const html = await (await fetch(`${origin}/proposals/`)).text();
	const select = html.match(/<select name="status"[^>]*>([\s\S]*?)<\/select>/)?.[1] ?? '';
	assert.deepEqual([...select.matchAll(/<option value="([^"]*)"/g)].map((m) => m[1]), ['', 'OPEN', 'EXECUTED', 'EXPIRED', 'ACCEPTED', 'REJECTED']);
	const rows = proposalRows(await (await fetch(submitFilterForm(html, { status: 'OPEN' }))).text());
	assert.deepEqual(
		rows.map((r) => r.slug).sort(),
		PROPOSALS.filter((/** @type {any} */ p) => p.status === 'OPEN').map((/** @type {any} */ p) => p.slug).sort(),
	);
	assert.ok(rows.length > 0 && rows.every((r) => r.cells[3] === 'Open'));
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

/** Every explorer link in a fragment of HTML, as [explorer, tx, log index]. */
function explorerLinks(/** @type {string} */ html) {
	return [...html.matchAll(/href="https:\/\/(etherscan\.io|eth\.blockscout\.com)\/tx\/(0x[0-9a-f]{64})(?:#eventlog|\?tab=logs)"[^>]*>\s*(?:Etherscan|Blockscout)(?: \(log (\d+)\))?/g)].map((m) => [m[1], m[2], m[3]]);
}

/** The <dl> of a proposal page as "label value" pairs, and its view. */
async function proposalPage(/** @type {string} */ slug) {
	const res = await fetch(`${origin}/proposals/${slug}/`);
	const html = await res.text();
	return { res, html, page: text(html), view: html.match(/<dl class="governance-proposal"[^>]*data-view="([^"]+)"/)?.[1] };
}

test('an open proposal shows its basic information, who can vote and its creation evidence, and no tally or votes (no JavaScript)', async () => {
	const { res, html, page, view } = await proposalPage('GCP-1');
	assert.equal(res.status, 200);
	assert.equal(view, 'open');
	assert.ok(!/<script\b(?![^>]*type="application\/ld\+json")[^>]*src=/.test(html.slice(html.indexOf('<main'), html.indexOf('</main>'))), 'no scripts in the content');
	assert.match(html, /<h1[^>]*>GCP-1: Switch rather(&#39;|')s GC signer addresses<\/h1>/);
	assert.ok(page.includes('Body General Circle'), page);
	assert.ok(page.includes('Proposal type metagov/small-change (derived from its actions)'));
	assert.ok(page.includes('Voting 2026-11-30 20:27 UTC to 2026-12-09 20:26 UTC'), 'start and end dates');
	assert.ok(page.includes('Proposer 0x0427…A0f7'), 'proposer');
	assert.ok(page.includes(GCP1_DETAIL.summary), 'summary');
	// Who can vote: General Circle's six signers, each linking to their member page.
	assert.ok(page.includes('6 signers of General Circle can approve this proposal.'), page);
	const voters = html.match(/<ul class="proposal-voters"[^>]*>([\s\S]*?)<\/ul>/)?.[1] ?? '';
	const gcp = BODIES.find((/** @type {any} */ b) => b.slug === 'GCP').id;
	const signers = MEMBERS.filter((/** @type {any} */ m) => m.memberships.some((/** @type {any} */ ms) => ms.body === gcp)).map((/** @type {any} */ m) => `/members/${m.address}/`);
	assert.deepEqual([...voters.matchAll(/href="([^"]+)"/g)].map((m) => m[1]).sort(), signers.sort());
	// Its creation evidence, by its proposer.
	const evidence = html.match(/<ul class="proposal-evidence"[\s\S]*?<\/ul>/)?.[0] ?? '';
	assert.deepEqual(explorerLinks(evidence), [
		['etherscan.io', GCP1_DETAIL.evidence.created.tx, String(GCP1_DETAIL.evidence.created.logIndex)],
		['eth.blockscout.com', GCP1_DETAIL.evidence.created.tx, String(GCP1_DETAIL.evidence.created.logIndex)],
	]);
	assert.ok(text(`<main>${evidence}</main>`).includes('Created by 0x0427…A0f7'));
	// No tally, votes, actions or description: those come with the final record.
	for (const absent of ['id="tally"', 'id="votes"', 'id="actions"', 'class="proposal-tally', 'class="proposal-votes', 'class="proposal-actions', 'class="proposal-description']) {
		assert.ok(!html.includes(absent), absent);
	}
	assert.ok(!page.includes('Legacy (off-chain)'));
	// An open page keeps the route's 12 hours.
	assert.equal(res.headers.get('Cloudflare-CDN-Cache-Control'), 'public, max-age=43200');
});

test('"Open in Aragon" links to the proposal\'s Aragon URL: to view or vote while open, to view once voting has ended', async () => {
	for (const [slug, status, purpose] of [
		['GCP-5', 'Open', 'to view it or vote.'],
		['GCP-6', 'Voting ended, final record pending', 'to view it.'],
	]) {
		const { html, page, view } = await proposalPage(slug);
		assert.equal(view, 'open', slug);
		assert.ok(page.includes(`Status ${status} `), `${slug}: ${page}`);
		const links = [...html.matchAll(/<a href="([^"]+)" class="open-in-aragon"[^>]*>\s*Open in Aragon\s*<\/a>/g)].map((m) => m[1]);
		assert.deepEqual(links, [JSON.parse(DOCUMENTS[`/api/v1/proposals/${slug}`]).links.aragon], slug);
		assert.ok(page.includes(`Open in Aragon ${purpose}`), slug);
		assert.ok(!html.includes('id="tally"') && !html.includes('proposal-votes'), slug);
	}
	assert.ok(!(await proposalPage('GCP-5')).page.includes('Voting ended'));
});

test('an archived proposal shows its outcome, final tally, approvals, actions and the description as markup', async () => {
	const { res, html, page, view } = await proposalPage('GCP-2');
	assert.equal(res.status, 200);
	assert.equal(view, 'archived');
	assert.ok(page.includes('Body General Circle'));
	assert.ok(page.includes('Outcome Executed'), page);
	assert.ok(page.includes('Proposal type treasury/grant'));
	assert.ok(page.includes('Proposer 0x0427…A0f7'));
	assert.ok(page.includes('Approvals 3 of 3 needed'), 'tally');
	assert.ok(page.includes('2 votes count'), 'approvals');
	assert.equal([...html.matchAll(/<tr data-counts="true"[^>]*>[\s\S]*?Approved/g)].length, 2);
	assert.ok(page.includes('multisig.addAddresses') && page.includes('multisig.removeAddresses'), 'actions');
	assert.ok(page.includes('0x3fad8bcd2aea732d02a203c156b19205253f2a06'), 'action arguments');
	assert.ok(html.includes(GCP1_DETAIL.actions[0].data), 'raw calldata');
	// The sanitized description is rendered as HTML, not escaped.
	assert.ok(html.includes(GCP1_DETAIL.description), 'description markup');
	assert.ok(!html.includes('&lt;p&gt;'), 'not escaped');
	assert.ok(page.includes('Executed 2026-12-02 08:26 UTC') && page.includes('Etherscan (log 12)'));
	const links = [...html.matchAll(/<a href="([^"]+)" class="open-in-aragon"[^>]*>\s*Open in Aragon\s*<\/a>/g)].map((m) => m[1]);
	assert.deepEqual(links, ['https://app.aragon.org/dao/ethereum-mainnet/sb.dao.eth/proposals/GCP-2']);
	assert.ok(!page.includes('to view it'), 'no open-proposal wording');
	assert.ok(!html.includes('proposal-voters'));
});

test('every evidence entry on a proposal page has one Etherscan and one Blockscout link', async () => {
	for (const slug of ['GCP-1', 'GCP-2', 'SBP-2']) {
		const doc = JSON.parse(DOCUMENTS[`/api/v1/proposals/${slug}`]);
		const html = await (await fetch(`${origin}/proposals/${slug}/`)).text();
		const main = html.slice(html.indexOf('<main'), html.indexOf('</main>'));
		const entries = main.split(/<span class="evidence"/).slice(1).map((s) => s.slice(0, s.indexOf('</span>')));
		const expected = [
			doc.evidence.created,
			...(doc.evidence.executed ? [doc.evidence.executed] : []),
			...(doc.activities ?? []).filter((/** @type {any} */ a) => a.kind === 'vote' || a.kind === 'approval'),
		].map((/** @type {any} */ e) => `${e.tx}:${e.logIndex}`);
		assert.equal(entries.length, expected.length, slug);
		for (const entry of entries) {
			const links = explorerLinks(entry);
			assert.deepEqual(links.map((l) => l[0]), ['etherscan.io', 'eth.blockscout.com'], slug);
			assert.deepEqual(links[0].slice(1), links[1].slice(1), slug);
		}
		assert.deepEqual(entries.map((e) => explorerLinks(e)[0].slice(1).join(':')).sort(), expected.sort(), slug);
	}
});

test('an ACCEPTED token-voting proposal shows its tally; only current votes count', async () => {
	const { res, html, page, view } = await proposalPage('SBP-2');
	assert.equal(view, 'archived');
	assert.ok(page.includes('Outcome Accepted '), page);
	assert.ok(page.includes('Body Community Governance'));
	assert.ok(page.includes('Yes 12,000 voting power'), 'token tally');
	const rows = [...html.matchAll(/<tr data-counts="(true|false)"[^>]*>([\s\S]*?)<\/tr>/g)].map((m) => [m[1], text(`<main>${m[2]}</main>`).trim()]);
	assert.equal(rows.length, 2);
	assert.equal(rows[0][0], 'false');
	assert.match(rows[0][1], /^0x4F17…dAE2 No 12,000 Replaced by a later vote/);
	assert.equal(rows[1][0], 'true');
	assert.match(rows[1][1], /^0x4F17…dAE2 Yes 12,000 Counts/);
	assert.ok(page.includes('1 vote counts'));
	// An archived proposal never changes: 30 days.
	assert.equal(res.headers.get('Cloudflare-CDN-Cache-Control'), 'public, max-age=2592000');
});

test('an archived proposal is cached for 30 days, with its tags', async () => {
	const res = await fetch(`${origin}/proposals/GCP-2/`);
	assert.equal(res.status, 200);
	assert.equal(res.headers.get('Cloudflare-CDN-Cache-Control'), 'public, max-age=2592000');
	const tags = res.headers.get('Cache-Tag')?.split(',');
	assert.ok(tags?.includes('proposals') && tags.includes('proposal:GCP-2') && tags.includes('bodies'), String(tags));
});

test('a legacy proposal is labelled "Legacy (off-chain)", links to Snapshot, not Aragon, and is cached for 30 days', async () => {
	const { res, html, page, view } = await proposalPage('1-L');
	assert.equal(res.status, 200);
	assert.equal(view, 'legacy');
	assert.ok(page.includes('Body Legacy (off-chain)'));
	assert.ok(page.includes('Status Closed'));
	assert.ok(html.includes(`<a href="${LEGACY_DETAIL.links.snapshot}" class="open-in-snapshot"`));
	assert.ok(!html.includes('Open in Aragon') && !html.includes('app.aragon.org'));
	assert.ok(page.includes('For 100,000') && page.includes('Abstain 25,000'), 'tally');
	assert.ok(html.includes(LEGACY_DETAIL.description), 'description markup');
	assert.equal([...html.matchAll(/<tr data-counts="true"/g)].length, LEGACY_DETAIL.activities.length);
	assert.equal(res.headers.get('Cloudflare-CDN-Cache-Control'), 'public, max-age=2592000');
});

test('voters and creators link to a member page only when they are current members, otherwise to Etherscan', async () => {
	const members = new Set(JSON.parse(DOCUMENTS['/api/v1/members']).members.map((/** @type {any} */ m) => m.address.toLowerCase()));
	const former = FORMER_MEMBER.split(':').pop() ?? '';
	assert.ok(!members.has(former.toLowerCase()));
	for (const slug of ['GCP-1', 'GCP-2', 'GCP-3', 'SBP-2', '1-L', '4-L']) {
		const res = await fetch(`${origin}/proposals/${slug}/`);
		assert.equal(res.status, 200, slug);
		const html = await res.text();
		const main = html.slice(html.indexOf('<main'), html.indexOf('</main>'));
		// Every link whose text is an address: voters and the creator.
		const links = [...main.matchAll(/<a href="([^"]+)"[^>]*>\s*<code[^>]*>0x[0-9a-fA-F]{4}…[0-9a-fA-F]{4}<\/code>/g)].map((m) => m[1]);
		assert.ok(links.length > 0, slug);
		for (const href of links) {
			const member = href.match(/^\/members\/([^/]+)\/$/)?.[1];
			if (member) assert.ok(members.has(member.toLowerCase()), `${slug}: ${href} is not a member page that exists`);
			else assert.match(href, /^https:\/\/etherscan\.io\/address\/0x[0-9a-fA-F]{40}$/, slug);
		}
		// Every member page linked from the proposal answers 200.
		for (const href of new Set(links.filter((h) => h.startsWith('/members/')))) {
			assert.equal((await fetch(`${origin}${href}`)).status, 200, `${slug}: ${href}`);
		}
		if (slug === '4-L' || slug === 'GCP-3') {
			assert.ok(links.includes(`https://etherscan.io/address/${former}`), slug);
			assert.ok(!main.includes(`/members/${former}/`), slug);
		}
	}
	// GCP-3's creator (a removed signer) links to Etherscan, in the evidence list.
	const evidence = (await (await fetch(`${origin}/proposals/GCP-3/`)).text()).match(/<ul class="proposal-evidence"[\s\S]*?<\/ul>/)?.[0] ?? '';
	assert.ok(evidence.includes(`href="https://etherscan.io/address/${former}"`), evidence);
});

test('/proposals/NOPE-999 returns 404 and is not cached', async () => {
	const res = await fetch(`${origin}/proposals/NOPE-999/`);
	assert.equal(res.status, 404);
	assert.ok(text(await res.text()).includes('There is no proposal NOPE-999'));
	assert.equal(res.headers.get('Cloudflare-CDN-Cache-Control'), 'no-store');
});

test('with the server down, a proposal page shows "data unavailable" and is not cached', async () => {
	serverUp = false;
	try {
		const res = await fetch(`${origin}/proposals/GCP-1/`);
		assert.equal(res.status, 200);
		assert.ok(text(await res.text()).includes('Governance data is unavailable right now'));
		assert.equal(res.headers.get('Cloudflare-CDN-Cache-Control'), 'no-store');
	} finally {
		serverUp = true;
	}
});


/** The rows of a table with the given class, as [attributes, inner HTML]. */
function tableRows(/** @type {string} */ html, /** @type {string} */ cls) {
	const body = html.match(new RegExp(`<table class="${cls}"[^>]*>[\\s\\S]*?<tbody[^>]*>([\\s\\S]*?)<\\/tbody>`))?.[1] ?? '';
	return [...body.matchAll(/<tr\b([^>]*)>([\s\S]*?)<\/tr>/g)].map((m) => [m[1], m[2]]);
}

test('/members lists every member, including 57 token holders, with ENS names or addresses (no JavaScript)', async () => {
	const res = await fetch(`${origin}/members/`);
	assert.equal(res.status, 200);
	const html = await res.text();
	assert.ok(!/<script\b(?![^>]*type="application\/ld\+json")[^>]*src=/.test(html.slice(html.indexOf('<main'), html.indexOf('</main>'))), 'no scripts in the content');
	assert.match(html, /<h1[^>]*>Members<\/h1>/);
	const rows = tableRows(html, 'governance-member-list');
	assert.equal(rows.length, MEMBERS.length);
	assert.deepEqual(new Set(rows.map(([attrs]) => attrs.match(/data-address="([^"]+)"/)?.[1])), new Set(MEMBERS.map((/** @type {any} */ m) => m.address)));
	const page = text(html);
	assert.ok(page.includes('61 members: 2 admins, 8 signers, 57 token holders.'), page);
	// ENS names first: the named member is the first row and shows its name, not its address.
	assert.ok(rows[0][0].includes(MEMBER));
	assert.ok(rows[0][1].includes(`href="/members/${MEMBER}/"`) && rows[0][1].includes(MEMBER_ENS));
	assert.ok(!text(`<main>${rows[0][1]}</main>`).includes(MEMBER));
	for (const [attrs, cells] of rows.slice(1)) {
		const address = attrs.match(/data-address="([^"]+)"/)?.[1];
		assert.ok(cells.includes(`<code>${address}</code>`), `${address} shows its address`);
	}
	const holders = rows.filter(([, cells]) => cells.includes('(token holder)'));
	assert.equal(holders.length, 57);
	assert.ok(rows[0][1].includes('href="/governance/gcp/"') && rows[0][1].includes('General Circle'));
	const tags = res.headers.get('Cache-Tag')?.split(',');
	assert.ok(tags?.includes('members') && tags.includes(`member:${MEMBER.toLowerCase()}`) && tags.includes('bodies'), String(tags));
	assert.equal(res.headers.get('Cloudflare-CDN-Cache-Control'), 'public, max-age=43200');
});

test("a member's page shows the ENS name and each membership with one Etherscan and one Blockscout link", async () => {
	const res = await fetch(`${origin}/members/${MEMBER}/`);
	assert.equal(res.status, 200);
	const html = await res.text();
	assert.match(html, new RegExp(`<h1[^>]*>${MEMBER_ENS}</h1>`));
	assert.ok(text(html).includes(MEMBER), 'the address is shown too');
	const member = MEMBERS.find((/** @type {any} */ m) => m.address === MEMBER);
	const rows = tableRows(html, 'governance-memberships');
	assert.equal(rows.length, member.memberships.length);
	assert.ok(rows.length >= 2, 'a member of several bodies');
	rows.forEach(([, cells], i) => {
		const { tx, logIndex } = member.memberships[i].evidence;
		const links = explorerLinks(cells);
		assert.deepEqual(links, [
			['etherscan.io', tx, String(logIndex)],
			['eth.blockscout.com', tx, String(logIndex)],
		]);
	});
	assert.deepEqual(
		rows.map(([, cells]) => text(`<main>${cells}</main>`).trim().split(' Evidence')[0]),
		['ADMIN Admin', 'General Circle Signer', `Community Governance Token holder 0 21,529.07 ${MEMBER_DELEGATE}`],
	);
	const tags = res.headers.get('Cache-Tag')?.split(',');
	assert.ok(tags?.includes(`member:${MEMBER.toLowerCase()}`) && tags.includes('activities'), String(tags));
});

test("a token holder's page shows voting power, balance and delegate together", async () => {
	const holder = MEMBERS.find((/** @type {any} */ m) => m.address !== MEMBER && m.memberships.length === 1 && m.memberships[0].role === 'holder');
	const html = await (await fetch(`${origin}/members/${holder.address}/`)).text();
	assert.match(html, /<th scope="col">Voting power<\/th>\s*<th scope="col">Balance<\/th>\s*<th scope="col">Delegate<\/th>/);
	const [[, cells]] = tableRows(html, 'governance-memberships');
	const cellText = [...cells.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((c) => text(`<main>${c[1]}</main>`).trim());
	const ms = holder.memberships[0];
	const tokens = (/** @type {string} */ v) => (Number(BigInt(v) / 10n ** 14n) / 1e4).toLocaleString('en-US', { maximumFractionDigits: 4 });
	assert.deepEqual(cellText.slice(1, 5), ['Token holder', tokens(ms.weight), tokens(ms.balance), 'Self']);
});

test("a member's page lists exactly its vote and approval activities, each linking to its proposal", async () => {
	for (const member of MEMBERS) {
		const expected = ACTIVITIES.filter(
			(/** @type {any} */ a) => (a.kind === 'vote' || a.kind === 'approval') && a.member.id.split(':')[2].toLowerCase() === member.address.toLowerCase(),
		);
		const html = await (await fetch(`${origin}/members/${member.address}/`)).text();
		const rows = tableRows(html, 'member-votes');
		assert.deepEqual(
			rows.map(([attrs]) => attrs.match(/data-activity="([^"]+)"/)?.[1]?.replace(/&amp;/g, '&')).sort(),
			expected.map((/** @type {any} */ a) => a.id).sort(),
			member.address,
		);
		for (const [attrs, cells] of rows) {
			const slug = attrs.match(/data-slug="([^"]+)"/)?.[1] ?? '';
			assert.ok(cells.includes(`<a href="/proposals/${encodeURIComponent(slug)}/">${slug}</a>`), `${member.address} ${slug}`);
		}
		if (expected.length === 0) assert.ok(text(html).includes('has not voted on or approved any proposal'));
	}
	const html = await (await fetch(`${origin}/members/${MEMBER}/`)).text();
	const rows = tableRows(html, 'member-votes');
	assert.equal(rows.length, 6);
	const approval = rows.find(([attrs]) => attrs.includes('data-slug="GCP-2"'));
	assert.ok(approval && text(`<main>${approval[1]}</main>`).includes('Approved'));
	assert.equal(explorerLinks(approval[1]).length, 2, 'the approval has evidence');
	assert.equal(rows.filter(([, cells]) => cells.includes('Off-chain (Snapshot)')).length, 5, 'legacy votes have no evidence');
});

test('a lowercase address resolves to the same member', async () => {
	const res = await fetch(`${origin}/members/${MEMBER.toLowerCase()}/`);
	assert.equal(res.status, 200);
	assert.match(await res.text(), new RegExp(`<h1[^>]*>${MEMBER_ENS}</h1>`));
});

test('an unknown address returns 404 and is not cached', async () => {
	for (const address of ['0x0000000000000000000000000000000000000001', 'not-an-address']) {
		const res = await fetch(`${origin}/members/${address}/`);
		assert.equal(res.status, 404, address);
		assert.ok(text(await res.text()).includes('is not a member of any governance body'), address);
		assert.equal(res.headers.get('Cloudflare-CDN-Cache-Control'), 'no-store', address);
	}
});

test('with the server down, the member pages show "data unavailable" and are not cached', async () => {
	serverUp = false;
	try {
		for (const path of ['/members/', `/members/${MEMBER}/`]) {
			const res = await fetch(`${origin}${path}`);
			assert.equal(res.status, 200, path);
			assert.ok(text(await res.text()).includes('Governance data is unavailable right now'), path);
			assert.equal(res.headers.get('Cloudflare-CDN-Cache-Control'), 'no-store', path);
		}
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

test('no governance page shows a data age or a stale-sync warning', async () => {
	for (const path of ['/governance/', '/governance/gcp/', '/proposals/', '/proposals/GCP-1/', '/members/', `/members/${MEMBER}/`]) {
		const html = await (await fetch(`${origin}${path}`)).text();
		assert.ok(!html.includes('Data as of block') && !html.includes('Data may be out of date'), path);
	}
});

test("each of the old site's 16 proposal URLs redirects permanently to its legacy proposal page", async () => {
	const { legacyRedirects } = await import('../src/legacy-redirects.mjs');
	const entries = Object.entries(legacyRedirects);
	assert.equal(entries.length, 16);
	for (const [from, to] of entries) {
		for (const path of [from, `${from}/`]) {
			const res = await fetch(`${origin}${path}`, { redirect: 'manual' });
			assert.equal(res.status, 301, path);
			assert.equal(new URL(res.headers.get('Location') ?? '', origin).pathname, to, path);
		}
	}
	const page = await fetch(`${origin}/proposals/1-L/`);
	assert.equal(page.status, 200);
});

test('/code-of-conduct and /contributing render the governance repository files', async () => {
	const documents = await builtDocuments();
	for (const [path, file] of [
		['/code-of-conduct/', 'CODE_OF_CONDUCT.md'],
		['/contributing/', 'CONTRIBUTING.md'],
	]) {
		const res = await fetch(`${origin}${path}`);
		assert.equal(res.status, 200, path);
		const title = documents.find((doc) => doc.path === file)?.title;
		assert.ok(title && text(await res.text()).includes(title), `${path} shows ${title}`);
	}
});
