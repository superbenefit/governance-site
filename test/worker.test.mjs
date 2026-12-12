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
/** The server's daoURI, which /metagovernance/ links to. */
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

/** The page's main content as text, without tags (no space before punctuation that followed a tag). */
function text(/** @type {string} */ html) {
	const main = html.slice(html.indexOf('<main'), html.indexOf('</main>'));
	return main.replace(/<[^>]*>/g, ' ').replace(/&#39;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ').replace(/ ([,.;:])/g, '$1');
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

/** Every explorer link in a fragment of HTML, as [explorer, tx]. */
function explorerLinks(/** @type {string} */ html) {
	return [...html.matchAll(/href="https:\/\/(etherscan\.io|eth\.blockscout\.com)\/tx\/(0x[0-9a-f]{64})(?:#eventlog|\?tab=logs)"[^>]*>\s*(?:Etherscan|Blockscout)/g)].map((m) => [m[1], m[2]]);
}

/** The rows of a table with the given class, as [attributes, inner HTML]. */
function tableRows(/** @type {string} */ html, /** @type {string} */ cls) {
	const body = html.match(new RegExp(`<table class="${cls}"[^>]*>[\\s\\S]*?<tbody[^>]*>([\\s\\S]*?)<\\/tbody>`))?.[1] ?? '';
	return [...body.matchAll(/<tr\b([^>]*)>([\s\S]*?)<\/tr>/g)].map((m) => [m[1], m[2]]);
}

/** No script is loaded inside the page's content: it works without JavaScript. */
function noScriptsInMain(/** @type {string} */ html) {
	return !/<script\b(?![^>]*type="application\/ld\+json")[^>]*src=/.test(html.slice(html.indexOf('<main'), html.indexOf('</main>')));
}

/** The site's page for each body in the fixture, by its server slug (the DAO's body has none). */
const BODY_PAGE = /** @type {Record<string, string>} */ ({ SBP: '/community/', GCP: '/administration/', ADMIN: '/metagovernance/' });
const pageOf = (/** @type {any} */ b) => BODY_PAGE[b.slug] ?? '/dao/';
/** The site key of each body, as the Metagovernance page marks its permission lists. */
const KEY_OF = /** @type {Record<string, string>} */ ({ SBP: 'community', GCP: 'administration', ADMIN: 'admin' });
const keyOf = (/** @type {any} */ b) => KEY_OF[b.slug] ?? 'dao';

// ---------------------------------------------------------------------------
// The governing bodies' pages

test('the three body pages render on request, each with its name and the six sidebar groups', async () => {
	for (const [path, name] of [
		['/community/', 'SuperBenefit Community'],
		['/dao/', 'SuperBenefit DAO'],
		['/administration/', 'General Circle'],
	]) {
		const before = serverRequests;
		const res = await fetch(`${origin}${path}`);
		assert.equal(res.status, 200, path);
		const html = await res.text();
		assert.match(html, new RegExp(`<h1[^>]*>${name}</h1>`), path);
		assert.deepEqual(topLevelSidebarLabels(html), SIDEBAR, path);
		assert.ok(noScriptsInMain(html), path);
		assert.ok(serverRequests > before, `${path} is rendered from the server's data`);
		assert.equal(res.headers.get('Cloudflare-CDN-Cache-Control'), 'public, max-age=43200', path);
		const tags = res.headers.get('Cache-Tag')?.split(',');
		assert.ok(tags?.includes('bodies') && tags.includes('members') && tags.includes('proposals'), `${path}: ${tags}`);
	}
});

test('the General Circle page shows its six signers and that any 3 can approve', async () => {
	const html = await (await fetch(`${origin}/administration/`)).text();
	const page = text(html);
	assert.ok(page.includes('6 signers; any 3 can approve'), page);
	const gcp = BODIES.find((/** @type {any} */ b) => b.slug === 'GCP').id.toLowerCase();
	const signers = MEMBERS.filter((/** @type {any} */ m) => m.memberships.some((/** @type {any} */ ms) => ms.body.toLowerCase() === gcp));
	const rows = tableRows(html, 'tbl body-signers');
	assert.equal(rows.length, 6);
	assert.deepEqual(
		rows.map(([, cells]) => cells.match(/href="(\/members\/[^"]+\/)"/)?.[1]).sort(),
		signers.map((/** @type {any} */ m) => `/members/${m.address}/`).sort(),
	);
	// Its proposals link to the filtered list.
	assert.ok(html.includes('href="/proposals/?body=administration"'));
});

test('the SuperBenefit DAO page shows its two signers, who must both approve', async () => {
	const html = await (await fetch(`${origin}/dao/`)).text();
	assert.ok(text(html).includes('2 signers; both must approve'), text(html));
	assert.equal(tableRows(html, 'tbl body-signers').length, 2);
});

test('the SuperBenefit Community page shows its 57 token holders and links to its members', async () => {
	const html = await (await fetch(`${origin}/community/`)).text();
	const page = text(html);
	assert.ok(page.includes('Token holders 57'), page);
	assert.ok(page.includes('Voted on by SPRB token holders'), page);
	assert.ok(html.includes('href="/members/?body=community"'));
});

test('with the server down, the body pages show "data unavailable" and are not cached', async () => {
	serverUp = false;
	try {
		for (const path of ['/community/', '/dao/', '/administration/', '/metagovernance/', '/']) {
			const res = await fetch(`${origin}${path}`);
			assert.equal(res.status, 200, path);
			const html = await res.text();
			assert.ok(html.includes('Data unavailable'), path);
			assert.equal(res.headers.get('Cloudflare-CDN-Cache-Control'), 'no-store', path);
			assert.equal(res.headers.get('Cache-Tag'), null, path);
		}
	} finally {
		serverUp = true;
	}
});

// ---------------------------------------------------------------------------
// Metagovernance

test('/metagovernance/ links to the server daoURI and covers changes, setup, the repository, standards and the API', async () => {
	const res = await fetch(`${origin}/metagovernance/`);
	assert.equal(res.status, 200);
	const html = await res.text();
	assert.match(html, /<h1[^>]*>How governance changes<\/h1>/);
	assert.match(DAO_URI, /^https:\/\/[^/]+\/api\/v1\/dao$/);
	assert.ok(html.includes(`href="${DAO_URI}"`), 'links to /api/v1/dao');
	for (const id of ['changes', 'setup', 'admin', 'repository', 'standards', 'api']) assert.ok(html.includes(`id="${id}"`), id);
	assert.equal(res.headers.get('Cloudflare-CDN-Cache-Control'), 'public, max-age=43200');
});

test('every permission on /metagovernance/ has one Etherscan and one Blockscout link built from its evidence', async () => {
	const html = await (await fetch(`${origin}/metagovernance/`)).text();
	for (const body of BODIES) {
		const key = keyOf(body);
		const list = html.match(new RegExp(`<ul class="permissions" data-body="${key}"[^>]*>([\\s\\S]*?)<\\/ul>`))?.[1] ?? '';
		const items = list.split(/<li\b/).slice(1);
		assert.equal(items.length, body.permissions.length, key);
		const evidence = new Set(body.permissions.map((/** @type {any} */ p) => p.evidence.tx));
		for (const item of items) {
			const links = explorerLinks(item);
			assert.deepEqual(links.map((l) => l[0]), ['etherscan.io', 'eth.blockscout.com'], key);
			assert.equal(links[0][1], links[1][1], key);
			assert.ok(evidence.has(links[0][1]), `${key}: the link is a permission's evidence`);
		}
	}
	const page = text(html);
	assert.ok(page.includes('Its condition currently allows only setMetadata on the DAO.'), 'the community body can only set metadata');
	assert.ok(page.includes('An admin can act alone, without a vote.'));
});

// ---------------------------------------------------------------------------
// Proposals

/**
 * The proposal cards on a page: slug, source, links and the card's text.
 * @param {string} html
 */
function proposalCards(html) {
	const main = html.slice(html.indexOf('<main'), html.indexOf('</main>'));
	return main
		.split(/<div class="prow"/)
		.slice(1)
		.map((card) => {
			const head = card.slice(0, card.indexOf('>'));
			return {
				slug: head.match(/data-slug="([^"]+)"/)?.[1] ?? '',
				source: head.match(/data-source="([^"]+)"/)?.[1] ?? '',
				links: [...card.matchAll(/href="([^"]+)"/g)].map((l) => l[1]),
				status: card.match(/<span class="status [^"]*"><i><\/i>([^<]+)<\/span>/)?.[1] ?? '',
				text: text(`<main>${card}</main>`).trim(),
			};
		});
}

test('/proposals/?all=1 lists every proposal as a card linking to its page', async () => {
	const res = await fetch(`${origin}/proposals/?all=1`);
	assert.equal(res.status, 200);
	const html = await res.text();
	assert.match(html, /<h1[^>]*>Proposals<\/h1>/);
	assert.ok(noScriptsInMain(html));
	const cards = proposalCards(html);
	assert.deepEqual(cards.map((c) => c.slug).sort(), PROPOSALS.map((/** @type {any} */ p) => p.slug).sort());
	for (const card of cards) {
		assert.deepEqual(card.links, [`/proposals/${card.slug}/`], card.slug);
		assert.ok(card.status, `${card.slug} has a status`);
		assert.ok(!/\b(null|undefined)\b/.test(card.text), card.text);
	}
	assert.ok(cards.find((c) => c.slug === 'GCP-2')?.text.includes('General Circle'));
	assert.ok(cards.find((c) => c.slug === 'SBP-1')?.text.includes('SuperBenefit Community'));
	const tags = res.headers.get('Cache-Tag')?.split(',');
	assert.ok(tags?.includes('proposals') && tags.includes('proposal:GCP-1') && tags.includes('bodies'), String(tags));
	assert.equal(res.headers.get('Cloudflare-CDN-Cache-Control'), 'public, max-age=43200');
});

test('/proposals shows four of the 16 legacy votes, with a link to show the rest', async () => {
	const html = await (await fetch(`${origin}/proposals/`)).text();
	const cards = proposalCards(html);
	assert.equal(cards.filter((c) => c.source === 'snapshot').length, 4);
	assert.equal(cards.filter((c) => c.source !== 'snapshot').length, PROPOSALS.filter((/** @type {any} */ p) => p.source !== 'snapshot').length);
	assert.ok(html.includes('href="/proposals/?all=1#legacy"') && text(html).includes('Show 12 more legacy votes'));
});

test('the legacy filter lists the 16 legacy votes, each labelled Legacy; the old off-chain key still works', async () => {
	for (const body of ['legacy', 'off-chain']) {
		const cards = proposalCards(await (await fetch(`${origin}/proposals/?body=${body}`)).text());
		assert.equal(cards.length, 16, body);
		for (const card of cards) {
			assert.equal(card.source, 'snapshot');
			assert.match(card.slug, /^\d+-L$/);
			assert.ok(card.text.includes('Legacy'), card.text);
		}
	}
});

test('without JavaScript, the body and status chips are links that filter the list', async () => {
	const html = await (await fetch(`${origin}/proposals/`)).text();
	for (const href of ['/proposals/?body=community', '/proposals/?body=dao', '/proposals/?body=administration', '/proposals/?body=legacy', '/proposals/?status=open', '/proposals/?status=passed']) {
		assert.ok(html.includes(`href="${href}"`), href);
	}
	for (const url of ['/proposals/?body=administration&status=passed', '/proposals/?body=gcp&status=passed']) {
		const filtered = await (await fetch(`${origin}${url}`)).text();
		const cards = proposalCards(filtered);
		assert.deepEqual(cards.map((c) => c.slug).sort(), ['GCP-2', 'GCP-3'], url);
		for (const card of cards) assert.equal(card.status, 'Carried out', url);
		assert.match(filtered, /<a class="chip" href="[^"]*" aria-current="true">\s*General Circle/, `${url}: the chip shows the filter`);
	}
});

test('the open filter lists only proposals whose voting is still open', async () => {
	const cards = proposalCards(await (await fetch(`${origin}/proposals/?status=open`)).text());
	const now = Math.floor(Date.now() / 1000);
	const expected = PROPOSALS.filter((/** @type {any} */ p) => p.status === 'OPEN' && (p.endDate ?? Infinity) > now).map((/** @type {any} */ p) => p.slug);
	assert.ok(expected.includes('GCP-5'));
	assert.deepEqual(cards.map((c) => c.slug).sort(), expected.sort());
	assert.ok(cards.every((c) => c.status === 'Open'));
});

test('the search box finds proposals by title; no match says so', async () => {
	const cards = proposalCards(await (await fetch(`${origin}/proposals/?q=signer`)).text());
	assert.ok(cards.length > 0 && cards.every((c) => /signer/i.test(c.text)));
	const none = await (await fetch(`${origin}/proposals/?body=legacy&status=open`)).text();
	assert.equal(proposalCards(none).length, 0);
	assert.ok(text(none).includes('No proposals match these filters.'));
});

test('with the server down, /proposals shows "data unavailable" and is not cached', async () => {
	serverUp = false;
	try {
		const res = await fetch(`${origin}/proposals/?body=administration`);
		assert.equal(res.status, 200);
		const html = await res.text();
		assert.ok(html.includes('Data unavailable'));
		assert.equal(proposalCards(html).length, 0);
		assert.equal(res.headers.get('Cloudflare-CDN-Cache-Control'), 'no-store');
	} finally {
		serverUp = true;
	}
});

/** A proposal page, its text and its view (open, archived or legacy). */
async function proposalPage(/** @type {string} */ slug) {
	const res = await fetch(`${origin}/proposals/${slug}/`);
	const html = await res.text();
	return { res, html, page: text(html), view: html.match(/class="dhead governance-proposal"[^>]*data-view="([^"]+)"/)?.[1] };
}

test('an open proposal shows who decides, who proposed it, its creation record, and no votes (no JavaScript)', async () => {
	const { res, html, page, view } = await proposalPage('GCP-1');
	assert.equal(res.status, 200);
	assert.equal(view, 'open');
	assert.ok(noScriptsInMain(html), 'no scripts in the content');
	assert.match(html, /<h1[^>]*>Switch rather(&#39;|')s GC signer addresses<\/h1>/);
	assert.ok(page.includes('Decided by General Circle, 3 of its 6 signers must approve'), page);
	assert.ok(page.includes('Proposed by 0x0427…A0f7'), page);
	assert.ok(page.includes(GCP1_DETAIL.summary), 'summary');
	assert.ok(page.includes('Where it stands'));
	const record = html.slice(html.indexOf('id="record"'));
	assert.deepEqual(explorerLinks(record.slice(0, record.indexOf('</dl>'))), [
		['etherscan.io', GCP1_DETAIL.evidence.created.tx],
		['eth.blockscout.com', GCP1_DETAIL.evidence.created.tx],
	]);
	for (const absent of ['id="votes"', 'id="actions"', 'class="tbl proposal-votes', 'class="tally"']) assert.ok(!html.includes(absent), absent);
	assert.equal(res.headers.get('Cloudflare-CDN-Cache-Control'), 'public, max-age=43200');
});

test('the Aragon button says Vote while voting is open, and Open once it has ended', async () => {
	for (const [slug, label, status] of [
		['GCP-5', 'Vote in Aragon', 'Open'],
		['GCP-6', 'Open in Aragon', 'Voting ended, result pending'],
	]) {
		const { html, view } = await proposalPage(slug);
		assert.equal(view, 'open', slug);
		assert.ok(html.includes(`<i></i>${status}</span>`), `${slug}: ${status}`);
		const links = [...html.matchAll(/<a class="btn btn--ink open-in-aragon" href="([^"]+)"[^>]*>\s*([^<]+?)\s*</g)].map((m) => [m[1], m[2]]);
		assert.deepEqual(links, [[JSON.parse(DOCUMENTS[`/api/v1/proposals/${slug}`]).links.aragon, label]], slug);
	}
});

test('an archived proposal shows its result, approvals, actions and the description as markup', async () => {
	const { res, html, page, view } = await proposalPage('GCP-2');
	assert.equal(res.status, 200);
	assert.equal(view, 'archived');
	assert.ok(page.includes('Carried out with 3 approvals of the 3 required'), page);
	assert.equal([...html.matchAll(/<tr data-counts="true"[^>]*>[\s\S]*?Approved/g)].length, 2);
	assert.ok(page.includes('multisig.addAddresses') && page.includes('multisig.removeAddresses'), 'actions');
	assert.ok(page.includes('0x3fad8bcd2aea732d02a203c156b19205253f2a06'), 'action arguments');
	assert.ok(html.includes(GCP1_DETAIL.actions[0].data), 'raw calldata');
	// The sanitized description is rendered as HTML, not escaped.
	assert.ok(html.includes(GCP1_DETAIL.description), 'description markup');
	assert.ok(!html.includes('&lt;p&gt;'), 'not escaped');
	assert.ok(page.includes('Carried out in Transaction'), 'the execution record');
	const links = [...html.matchAll(/<a class="btn btn--ink open-in-aragon" href="([^"]+)"/g)].map((m) => m[1]);
	assert.deepEqual(links, ['https://app.aragon.org/dao/ethereum-mainnet/sb.dao.eth/proposals/GCP-2']);
	assert.equal(res.headers.get('Cloudflare-CDN-Cache-Control'), 'public, max-age=2592000');
	const tags = res.headers.get('Cache-Tag')?.split(',');
	assert.ok(tags?.includes('proposals') && tags.includes('proposal:GCP-2') && tags.includes('bodies'), String(tags));
});

test('every on-chain record on a proposal page has one Etherscan and one Blockscout link', async () => {
	for (const slug of ['GCP-1', 'GCP-2', 'SBP-2']) {
		const doc = JSON.parse(DOCUMENTS[`/api/v1/proposals/${slug}`]);
		const { html, view } = await proposalPage(slug);
		const main = html.slice(html.indexOf('<main'), html.indexOf('</main>'));
		const entries = main.split(/<span class="evidence"/).slice(1).map((s) => s.slice(0, s.indexOf('</span>')));
		const expected = [
			doc.evidence.created,
			...(doc.evidence.executed ? [doc.evidence.executed] : []),
			...(view === 'open' ? [] : (doc.activities ?? []).filter((/** @type {any} */ a) => a.kind === 'vote' || a.kind === 'approval')),
		].map((/** @type {any} */ e) => e.tx);
		assert.equal(entries.length, expected.length, slug);
		for (const entry of entries) {
			const links = explorerLinks(entry);
			assert.deepEqual(links.map((l) => l[0]), ['etherscan.io', 'eth.blockscout.com'], slug);
			assert.equal(links[0][1], links[1][1], slug);
		}
		assert.deepEqual(entries.map((e) => explorerLinks(e)[0][1]).sort(), expected.sort(), slug);
	}
});

test('an accepted token-voting proposal shows its tally; a replaced vote is struck through and does not count', async () => {
	const { res, html, page, view } = await proposalPage('SBP-2');
	assert.equal(view, 'archived');
	assert.ok(page.includes('Decided by SuperBenefit Community, a vote of SPRB token holders'), page);
	assert.ok(page.includes('12,000'), 'token tally');
	const rows = tableRows(html, 'tbl proposal-votes');
	assert.deepEqual(
		rows.map(([attrs]) => attrs.match(/data-counts="(true|false)"/)?.[1]),
		['false', 'true'],
	);
	assert.ok(rows[0][1].includes('<s>No</s>'), rows[0][1]);
	assert.ok(text(`<main>${rows[1][1]}</main>`).includes('0x4F17…dAE2 Yes 12,000'), rows[1][1]);
	assert.equal(res.headers.get('Cloudflare-CDN-Cache-Control'), 'public, max-age=2592000');
});

test('a legacy vote links to Snapshot, not Aragon, shows its tally and is cached for 30 days', async () => {
	const { res, html, page, view } = await proposalPage('1-L');
	assert.equal(res.status, 200);
	assert.equal(view, 'legacy');
	assert.ok(page.includes('Legacy votes'), 'the crumbs name the legacy votes');
	assert.ok(html.includes(`<a class="btn btn--ink open-in-snapshot" href="${LEGACY_DETAIL.links.snapshot}"`));
	assert.ok(!html.includes('app.aragon.org'));
	assert.ok(page.includes('100,000') && page.includes('25,000'), 'tally');
	assert.ok(html.includes(LEGACY_DETAIL.description), 'description markup');
	assert.equal([...html.matchAll(/<tr data-counts="true"/g)].length, LEGACY_DETAIL.activities.length);
	assert.equal(res.headers.get('Cloudflare-CDN-Cache-Control'), 'public, max-age=2592000');
});

test('voters and proposers link to a member page only when they are current members, otherwise to Etherscan', async () => {
	const members = new Set(MEMBERS.map((/** @type {any} */ m) => m.address.toLowerCase()));
	const former = FORMER_MEMBER.split(':').pop() ?? '';
	assert.ok(!members.has(former.toLowerCase()));
	for (const slug of ['GCP-1', 'GCP-2', 'GCP-3', 'SBP-2', '1-L', '4-L']) {
		const res = await fetch(`${origin}/proposals/${slug}/`);
		assert.equal(res.status, 200, slug);
		const html = await res.text();
		const main = html.slice(html.indexOf('<main'), html.indexOf('</main>'));
		// Every link whose text is a short address.
		const links = [...main.matchAll(/<a class="mono" href="([^"]+)"[^>]*>\s*0x[0-9a-fA-F]{4}…[0-9a-fA-F]{4}\s*<\/a>/g)].map((m) => m[1]);
		assert.ok(links.length > 0, slug);
		for (const href of links) {
			const member = href.match(/^\/members\/([^/]+)\/$/)?.[1];
			if (member) assert.ok(members.has(member.toLowerCase()), `${slug}: ${href} is not a member page that exists`);
			else assert.match(href, /^https:\/\/etherscan\.io\/address\/0x[0-9a-fA-F]{40}$/, slug);
		}
		for (const href of new Set(links.filter((h) => h.startsWith('/members/')))) {
			assert.equal((await fetch(`${origin}${href}`)).status, 200, `${slug}: ${href}`);
		}
		if (slug === '4-L' || slug === 'GCP-3') {
			assert.ok(links.includes(`https://etherscan.io/address/${former}`), slug);
			assert.ok(!main.includes(`/members/${former}/`), slug);
		}
	}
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
		assert.ok((await res.text()).includes('Data unavailable'));
		assert.equal(res.headers.get('Cloudflare-CDN-Cache-Control'), 'no-store');
	} finally {
		serverUp = true;
	}
});

// ---------------------------------------------------------------------------
// Members

test('/members/?all=1 lists every member with ENS names or addresses (no JavaScript)', async () => {
	const res = await fetch(`${origin}/members/?all=1`);
	assert.equal(res.status, 200);
	const html = await res.text();
	assert.ok(noScriptsInMain(html), 'no scripts in the content');
	assert.match(html, /<h1[^>]*>Members<\/h1>/);
	const rows = tableRows(html, 'tbl governance-member-list');
	assert.equal(rows.length, MEMBERS.length);
	assert.deepEqual(new Set(rows.map(([attrs]) => attrs.match(/data-address="([^"]+)"/)?.[1])), new Set(MEMBERS.map((/** @type {any} */ m) => m.address)));
	// The named member shows its name, not its address, and the bodies it takes part in.
	const named = rows.find(([attrs]) => attrs.includes(MEMBER));
	assert.ok(named && named[1].includes(`href="/members/${MEMBER}/"`) && named[1].includes(MEMBER_ENS));
	assert.ok(named && text(`<main>${named[1]}</main>`).includes('Admin, General Circle, SuperBenefit Community'), named?.[1]);
	const tags = res.headers.get('Cache-Tag')?.split(',');
	assert.ok(tags?.includes('members') && tags.includes(`member:${MEMBER.toLowerCase()}`) && tags.includes('bodies'), String(tags));
	assert.equal(res.headers.get('Cloudflare-CDN-Cache-Control'), 'public, max-age=43200');
});

test('/members shows the first ten members, and its body chips filter the list', async () => {
	const html = await (await fetch(`${origin}/members/`)).text();
	assert.equal(tableRows(html, 'tbl governance-member-list').length, 10);
	assert.ok(text(html).includes(`Show ${MEMBERS.length - 10} more`), text(html));
	assert.ok(html.includes('href="/members/?body=administration"'));
	for (const body of ['administration', 'gcp']) {
		const rows = tableRows(await (await fetch(`${origin}/members/?body=${body}`)).text(), 'tbl governance-member-list');
		assert.equal(rows.length, 6, body);
	}
});

test("a member's page shows the ENS name and each membership with one Etherscan and one Blockscout link", async () => {
	const res = await fetch(`${origin}/members/${MEMBER}/`);
	assert.equal(res.status, 200);
	const html = await res.text();
	assert.match(html, new RegExp(`<h1[^>]*>${MEMBER_ENS}</h1>`));
	assert.ok(html.includes(MEMBER), 'the address is shown too');
	const member = MEMBERS.find((/** @type {any} */ m) => m.address === MEMBER);
	const rows = tableRows(html, 'tbl governance-memberships');
	assert.equal(rows.length, member.memberships.length);
	assert.ok(rows.length >= 2, 'a member of several bodies');
	rows.forEach(([, cells], i) => {
		const { tx } = member.memberships[i].evidence;
		assert.deepEqual(explorerLinks(cells), [
			['etherscan.io', tx],
			['eth.blockscout.com', tx],
		]);
	});
	assert.deepEqual(
		rows.map(([, cells]) => text(`<main>${cells}</main>`).trim().split(' Etherscan')[0]),
		['Admin Admin', 'General Circle Signer', 'SuperBenefit Community Token holder 0 21,529.07 0x4F17…dAE2'],
	);
	const tags = res.headers.get('Cache-Tag')?.split(',');
	assert.ok(tags?.includes(`member:${MEMBER.toLowerCase()}`) && tags.includes('activities'), String(tags));
});

test("a token holder's page shows voting power, balance and delegate together", async () => {
	const holder = MEMBERS.find((/** @type {any} */ m) => m.address !== MEMBER && m.memberships.length === 1 && m.memberships[0].role === 'holder');
	const html = await (await fetch(`${origin}/members/${holder.address}/`)).text();
	assert.match(html, /<th scope="col" class="num">Voting power<\/th>\s*<th scope="col" class="num">Balance<\/th>\s*<th scope="col">Delegate<\/th>/);
	const [[, cells]] = tableRows(html, 'tbl governance-memberships');
	const cellText = [...cells.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((c) => text(`<main>${c[1]}</main>`).trim());
	const ms = holder.memberships[0];
	const tokens = (/** @type {string} */ v) => (Number(BigInt(v) / 10n ** 14n) / 1e4).toLocaleString('en-US', { maximumFractionDigits: 4 });
	assert.deepEqual(cellText.slice(1, 5), ['Token holder', tokens(ms.weight), tokens(ms.balance), 'Themselves']);
});

test("a member's page lists exactly its vote and approval activities, each linking to its proposal", async () => {
	for (const member of MEMBERS) {
		const expected = ACTIVITIES.filter(
			(/** @type {any} */ a) => (a.kind === 'vote' || a.kind === 'approval') && a.member.id.split(':')[2].toLowerCase() === member.address.toLowerCase(),
		);
		const html = await (await fetch(`${origin}/members/${member.address}/`)).text();
		const rows = tableRows(html, 'tbl member-votes');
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
	const rows = tableRows(await (await fetch(`${origin}/members/${MEMBER}/`)).text(), 'tbl member-votes');
	assert.equal(rows.length, 6);
	const approval = rows.find(([attrs]) => attrs.includes('data-slug="GCP-2"'));
	assert.ok(approval && text(`<main>${approval[1]}</main>`).includes('Approved'));
	assert.equal(explorerLinks(approval[1]).length, 2, 'the approval has evidence');
	assert.equal(rows.filter(([, cells]) => /<td>\s*Snapshot\s*<\/td>/.test(cells)).length, 5, 'legacy votes have no on-chain record');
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
		assert.ok(text(await res.text()).includes('is not a member of any governing body'), address);
		assert.equal(res.headers.get('Cloudflare-CDN-Cache-Control'), 'no-store', address);
	}
});

test('with the server down, the member pages show "data unavailable" and are not cached', async () => {
	serverUp = false;
	try {
		for (const path of ['/members/', `/members/${MEMBER}/`]) {
			const res = await fetch(`${origin}${path}`);
			assert.equal(res.status, 200, path);
			assert.ok((await res.text()).includes('Data unavailable'), path);
			assert.equal(res.headers.get('Cloudflare-CDN-Cache-Control'), 'no-store', path);
		}
	} finally {
		serverUp = true;
	}
});

// ---------------------------------------------------------------------------
// The home page, search, documents and redirects

test('the home page links to each governing body and lists recent proposals', async () => {
	const res = await fetch(`${origin}/`);
	assert.equal(res.status, 200);
	const html = await res.text();
	for (const path of ['/community/', '/dao/', '/administration/', '/metagovernance/', '/proposals/', '/policies/']) assert.ok(html.includes(`href="${path}"`), path);
	assert.ok(proposalCards(html).length > 0, 'recent proposals');
	assert.equal(res.headers.get('Cloudflare-CDN-Cache-Control'), 'public, max-age=43200');
});

test('/search/ finds proposals, members and documents', async () => {
	const proposals = await fetch(`${origin}/search/?q=signer`);
	assert.equal(proposals.status, 200);
	assert.ok((await proposals.text()).includes('href="/proposals/GCP-1/"'));
	assert.ok((await (await fetch(`${origin}/search/?q=${MEMBER_ENS}`)).text()).includes(`href="/members/${MEMBER}/"`));
	assert.ok((await (await fetch(`${origin}/search/?q=operating%20agreement`)).text()).includes('href="/agreements/dao/operating-agreement/"'));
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
	for (const path of ['/', '/community/', '/administration/', '/metagovernance/', '/proposals/', '/proposals/GCP-1/', '/members/', `/members/${MEMBER}/`]) {
		const html = await (await fetch(`${origin}${path}`)).text();
		assert.ok(!html.includes('Data as of block') && !html.includes('Data may be out of date'), path);
	}
});

test("the old site's 16 proposal URLs and the old body pages redirect permanently to their new pages", async () => {
	const { legacyRedirects } = await import('../src/legacy-redirects.mjs');
	const entries = Object.entries(legacyRedirects);
	assert.equal(entries.filter(([, to]) => /^\/proposals\/\d+-L$/.test(to)).length, 16);
	for (const [from, to] of entries) {
		for (const path of [from, `${from}/`]) {
			const res = await fetch(`${origin}${path}`, { redirect: 'manual' });
			assert.equal(res.status, 301, path);
			const location = new URL(res.headers.get('Location') ?? '', origin);
			assert.equal(location.pathname + location.hash, to, path);
		}
	}
	assert.equal(legacyRedirects['/governance/gcp'], '/administration/');
	assert.equal((await fetch(`${origin}/proposals/1-L/`)).status, 200);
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

test("CONTRIBUTING's links to the agreements and policies folders lead to pages that exist", async () => {
	const html = await (await fetch(`${origin}/contributing/`)).text();
	const main = html.slice(html.indexOf('<main'), html.indexOf('</main>'));
	for (const path of ['/agreements/', '/policies/']) {
		assert.ok(main.includes(`href="${path}"`), path);
		assert.equal((await fetch(`${origin}${path}`)).status, 200, path);
	}
	assert.ok(!main.includes('href="/contributing/agreements/"') && !main.includes('href="/contributing/policies/"'));
});
