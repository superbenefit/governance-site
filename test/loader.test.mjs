// The governance live loader (src/loaders/governance.ts) through Astro's own
// getLiveCollection / getLiveEntry, built from src/live.config.ts.
//
// No network: the `GOVERNANCE` service binding is a fake that serves the
// documents in test/fixtures/governance/. Those were captured from the
// governance server's own handlers: its test setup (test/compliance.test.ts in
// superbenefit/governance-server) rebuilds D1 from the real chain history and
// IPFS fixtures, and the responses of /api/v1/bodies, /api/v1/proposals, /api/v1/members,
// /api/v1/activity, /api/v1/proposals/GCP-1, /api/v1/proposals/1-L and an unknown slug
// (error-404.json) were saved as served. The four Admin proposals are archived
// (EXECUTED, with their activities); GCP-1 is OPEN, so it has no tally and no
// activities.
import assert from 'node:assert/strict';
import { lstatSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { join, relative, sep } from 'node:path';
import { beforeEach, describe, test } from 'node:test';
import { root } from './helpers.mjs';
import { resolve } from './support/hooks.mjs';

registerHooks({ resolve });

const { env } = await import('./support/cloudflare-workers.mjs');
const { collections } = await import('../src/live.config.ts');
const { GovernanceError } = await import('../src/loaders/governance.ts');
const { createGetLiveCollection, createGetLiveEntry, LiveEntryNotFoundError } = await import('astro/content/runtime');

const getLiveCollection = createGetLiveCollection({ liveCollections: collections });
const getLiveEntry = createGetLiveEntry({ liveCollections: collections });

const fixture = (name) => JSON.parse(readFileSync(join(root, 'test', 'fixtures', 'governance', `${name}.json`), 'utf8'));
const DOCUMENTS = {
	'/api/v1/bodies': fixture('bodies'),
	'/api/v1/proposals': fixture('proposals'),
	'/api/v1/members': fixture('members'),
	'/api/v1/activity': fixture('activity'),
	'/api/v1/proposals/GCP-1': fixture('proposals_GCP-1'),
	'/api/v1/proposals/1-L': fixture('proposals_1-L'),
};
const NOT_FOUND = fixture('error-404');
const GCP_ID = DOCUMENTS['/api/v1/bodies'].bodies.find((b) => b.slug === 'GCP').id;
const SBP_ID = DOCUMENTS['/api/v1/bodies'].bodies.find((b) => b.slug === 'SBP').id;

/** @type {Request[]} */
let requests = [];

const json = (body, status = 200) =>
	new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

/** A fake service binding: answers like the server, from `documents`. */
function binding(documents = DOCUMENTS) {
	return {
		async fetch(request) {
			assert.ok(request instanceof Request, 'the binding is called with fetch(Request), not an RPC method');
			requests.push(request);
			const doc = documents[new URL(request.url).pathname];
			return doc ? json(doc) : json(NOT_FOUND, 404);
		},
	};
}

const paths = () => requests.map((r) => new URL(r.url).pathname);

beforeEach(() => {
	requests = [];
	for (const key of Object.keys(env)) delete env[key];
	env.GOVERNANCE = binding();
});

/** The real proposals document with GCP-1 copied into proposals that differ in one field each. */
function variants() {
	const doc = structuredClone(DOCUMENTS['/api/v1/proposals']);
	const gcp1 = doc.proposals.find((p) => p.slug === 'GCP-1');
	const variant = (slug, fields) => ({ ...structuredClone(gcp1), slug, ...fields });
	doc.proposals.push(
		variant('GCP-2', { status: 'OPEN', 'proposal-type': 'treasury/grant' }),
		variant('GCP-3', { status: 'EXECUTED', 'proposal-type': 'treasury/grant' }),
		variant('GCP-4', { status: 'OPEN', 'proposal-type': 'metagov/small-change' }),
		variant('GCP-5', { status: 'OPEN', 'proposal-type': undefined }),
		variant('GCP-6', { status: 'open', 'proposal-type': 'treasury/grant' }),
		variant('SBP-1', { body: SBP_ID, status: 'OPEN', 'proposal-type': 'treasury/grant' }),
	);
	return { ...DOCUMENTS, '/api/v1/proposals': JSON.parse(JSON.stringify(doc)) };
}

describe('getLiveCollection', () => {
	test("('proposals', { body: 'gcp', status: 'OPEN', type: 'treasury/grant' }) returns only matching entries", async () => {
		env.GOVERNANCE = binding(variants());
		const all = await getLiveCollection('proposals');
		assert.equal(all.error, undefined);
		assert.equal(all.entries.length, DOCUMENTS['/api/v1/proposals'].proposals.length + 6);

		const result = await getLiveCollection('proposals', { body: 'gcp', status: 'OPEN', type: 'treasury/grant' });
		assert.equal(result.error, undefined);
		assert.deepEqual(result.entries.map((e) => e.id), ['GCP-2', 'GCP-6']);
		for (const entry of result.entries) {
			assert.equal(entry.data.body, GCP_ID);
			assert.equal(entry.data.status.toUpperCase(), 'OPEN');
			assert.equal(entry.data['proposal-type'], 'treasury/grant');
		}
		// The whole document is fetched once per call and filtered in the loader.
		assert.deepEqual(paths(), ['/api/v1/proposals', '/api/v1/proposals']);
	});

	test('filters the real proposals document by body, status and source', async () => {
		const ids = async (filter) => (await getLiveCollection('proposals', filter)).entries.map((e) => e.id);
		assert.deepEqual(await ids({ body: 'gcp' }), ['GCP-1']);
		assert.deepEqual(await ids({ body: GCP_ID }), ['GCP-1']);
		assert.deepEqual(await ids({ body: GCP_ID.split(':')[2].toLowerCase() }), ['GCP-1']);
		assert.deepEqual(await ids({ body: 'admin' }), ['ADMIN-1', 'ADMIN-2', 'ADMIN-3', 'ADMIN-4']);
		assert.deepEqual(await ids({ status: 'OPEN' }), ['GCP-1']);
		assert.deepEqual(await ids({ status: 'executed' }), ['ADMIN-1', 'ADMIN-2', 'ADMIN-3', 'ADMIN-4']);
		assert.deepEqual(await ids({ body: 'gcp', status: 'EXECUTED' }), []);
		assert.equal((await ids({ source: 'snapshot' })).length, 16);
		// A legacy slug's number is not a body.
		assert.deepEqual(await ids({ body: '1' }), []);
	});

	test('gives each collection a cacheHint with its tag', async () => {
		for (const collection of ['bodies', 'proposals', 'members', 'activities']) {
			const result = await getLiveCollection(collection);
			assert.equal(result.error, undefined, collection);
			assert.ok(result.entries.length > 0, collection);
			assert.ok(result.cacheHint.tags.includes(collection), collection);
		}
	});

	test('the activity log holds only archived and legacy proposals', async () => {
		const slugs = new Set((await getLiveCollection('activities')).entries.map((e) => e.data.proposal.slug));
		assert.ok(slugs.has('ADMIN-1') && slugs.has('1-L'));
		assert.equal(slugs.has('GCP-1'), false);
	});

	test('filters members by body and activities by proposal, member and kind', async () => {
		const gcpMembers = (await getLiveCollection('members', { body: GCP_ID })).entries;
		assert.ok(gcpMembers.length > 0);
		for (const m of gcpMembers) assert.ok(m.data.memberships.some((ms) => ms.body === GCP_ID));
		assert.ok(gcpMembers.length < (await getLiveCollection('members')).entries.length);

		const votes = (await getLiveCollection('activities', { proposal: '1-L', kind: 'vote' })).entries;
		assert.ok(votes.length > 0);
		for (const a of votes) assert.equal(a.data.proposal.slug, '1-L');
		const voter = votes[0].data.member.id;
		const byMember = (await getLiveCollection('activities', { member: voter.split(':')[2].toLowerCase() })).entries;
		assert.ok(byMember.length > 0);
		for (const a of byMember) assert.equal(a.data.member.id, voter);
	});

	test('returns an error, and does not throw, when the server answers 500', async () => {
		env.GOVERNANCE = { fetch: async () => json({ error: { status: 500, code: 'internal', message: 'x' } }, 500) };
		for (const collection of Object.keys(collections)) {
			const result = await getLiveCollection(collection);
			assert.ok(GovernanceError.is(result.error), collection);
			assert.equal(result.error.status, 500);
			assert.equal(result.entries, undefined);
		}
	});

	test('returns an error, and does not throw, when the server is unreachable', async () => {
		env.GOVERNANCE = {
			fetch: async () => {
				throw new TypeError('Network connection lost.');
			},
		};
		const result = await getLiveCollection('proposals', { body: 'gcp' });
		assert.ok(GovernanceError.is(result.error));
		assert.equal(result.error.status, undefined);
		assert.match(result.error.message, /could not be reached/);
	});

	test('returns an error when nothing is configured or the body is not the expected JSON', async () => {
		delete env.GOVERNANCE;
		assert.match((await getLiveCollection('members')).error.message, /not configured/);

		env.GOVERNANCE = { fetch: async () => new Response('<html>', { status: 200 }) };
		assert.ok(GovernanceError.is((await getLiveCollection('members')).error));

		env.GOVERNANCE = { fetch: async () => json({ unexpected: true }) };
		assert.ok(GovernanceError.is((await getLiveCollection('members')).error));
	});
});

describe('getLiveEntry', () => {
	test("('proposals', 'GCP-1') requests /api/v1/proposals/GCP-1", async () => {
		const result = await getLiveEntry('proposals', 'GCP-1');
		assert.equal(result.error, undefined);
		assert.deepEqual(paths(), ['/api/v1/proposals/GCP-1']);
		assert.equal(requests[0].method, 'GET');
		assert.equal(result.entry.id, 'GCP-1');
		const detail = DOCUMENTS['/api/v1/proposals/GCP-1'];
		assert.equal(result.entry.data.description, detail.description);
		assert.deepEqual(result.entry.data.actions, detail.actions);
		assert.equal(result.entry.data.status, 'OPEN');
		assert.equal(result.entry.data.proposer, detail.proposer);
		assert.equal(result.entry.data.activities, undefined, 'an open proposal has no activities');
		assert.equal(result.entry.data.tally, undefined, 'an open proposal has no tally');
		assert.equal(result.entry.data['@context'], undefined);
	});

	test("the entry's cacheHint has the proposals and proposal:GCP-1 tags", async () => {
		const { entry, cacheHint } = await getLiveEntry('proposals', 'GCP-1');
		for (const hint of [entry.cacheHint, cacheHint]) assert.deepEqual(hint, { tags: ['proposals', 'proposal:GCP-1'] });
	});

	test('a legacy proposal is read from its own detail route', async () => {
		const { entry } = await getLiveEntry('proposals', '1-L');
		assert.equal(entry.data.source, 'snapshot');
		assert.deepEqual(paths(), ['/api/v1/proposals/1-L']);
	});

	test('an unknown slug returns an error distinguishable as not found', async () => {
		const result = await getLiveEntry('proposals', 'GCP-999');
		assert.deepEqual(paths(), ['/api/v1/proposals/GCP-999']);
		assert.ok(LiveEntryNotFoundError.is(result.error));
		assert.equal(result.error.name, 'LiveEntryNotFoundError');
		assert.equal(GovernanceError.is(result.error), false);
		assert.equal(result.entry, undefined);
	});

	test('a server error is not reported as not found', async () => {
		env.GOVERNANCE = { fetch: async () => json({ error: { status: 500, code: 'internal', message: 'x' } }, 500) };
		const result = await getLiveEntry('proposals', 'GCP-1');
		assert.ok(GovernanceError.is(result.error));
		assert.equal(LiveEntryNotFoundError.is(result.error), false);
		env.GOVERNANCE = { fetch: async () => Promise.reject(new TypeError('fetch failed')) };
		const down = await getLiveEntry('members', '0x0000000000000000000000000000000000000001');
		assert.ok(GovernanceError.is(down.error));
	});

	test('picks a body, member or activity from its document', async () => {
		const body = await getLiveEntry('bodies', 'gcp');
		assert.equal(body.entry.data.id, GCP_ID);
		assert.equal(body.entry.id, 'gcp');
		assert.ok(body.cacheHint.tags.includes('body:gcp'));
		assert.equal((await getLiveEntry('bodies', GCP_ID)).entry.id, 'gcp');
		assert.deepEqual(paths(), ['/api/v1/bodies', '/api/v1/bodies']);

		const first = DOCUMENTS['/api/v1/members'].members[0];
		const member = await getLiveEntry('members', first.address.toLowerCase());
		assert.equal(member.entry.id, first.address);
		assert.deepEqual(member.entry.data, first);
		assert.ok(member.cacheHint.tags.includes('members'));
		assert.ok(LiveEntryNotFoundError.is((await getLiveEntry('members', '0x0000000000000000000000000000000000000001')).error));
		assert.ok(LiveEntryNotFoundError.is((await getLiveEntry('bodies', 'nobody')).error));

		const activity = DOCUMENTS['/api/v1/activity'].activities[0];
		assert.deepEqual((await getLiveEntry('activities', activity.id)).entry.data, activity);
	});

	test('there is no status collection', () => {
		assert.deepEqual(Object.keys(collections), ['bodies', 'proposals', 'members', 'activities']);
	});
});

describe('server access', () => {
	test('GOVERNANCE_URL, for local dev, takes precedence over the binding', async () => {
		const original = globalThis.fetch;
		/** @type {string[]} */
		const urls = [];
		globalThis.fetch = async (input) => {
			urls.push(input instanceof Request ? input.url : String(input));
			return json(DOCUMENTS['/api/v1/bodies']);
		};
		try {
			env.GOVERNANCE_URL = 'http://127.0.0.1:8787';
			const result = await getLiveEntry('bodies', 'gcp');
			assert.equal(result.error, undefined);
			assert.deepEqual(urls, ['http://127.0.0.1:8787/api/v1/bodies']);
			assert.deepEqual(requests, [], 'the binding is not used');
		} finally {
			globalThis.fetch = original;
		}
	});

	test('src/ names GOVERNANCE, GOVERNANCE_URL and /api/v1/ only in src/loaders/governance.ts', () => {
		const src = join(root, 'src');
		// The governance submodule (and its docs symlink) is content, not site code.
		const content = [join(src, 'content', 'governance'), join(src, 'content', 'docs')];
		/** @param {string} dir */
		function files(dir) {
			const out = [];
			for (const name of readdirSync(dir)) {
				const path = join(dir, name);
				if (content.includes(path)) continue;
				if (lstatSync(path).isSymbolicLink()) continue;
				if (statSync(path).isDirectory()) out.push(...files(path));
				else out.push(path);
			}
			return out;
		}
		const hits = files(src)
			.filter((f) => /GOVERNANCE|\/api\/v1\//.test(readFileSync(f, 'utf8')))
			.map((f) => relative(root, f).split(sep).join('/'));
		assert.deepEqual(hits, ['src/loaders/governance.ts']);
		const loader = readFileSync(join(src, 'loaders', 'governance.ts'), 'utf8');
		for (const needle of ['GOVERNANCE', 'GOVERNANCE_URL', '/api/v1/']) assert.ok(loader.includes(needle), needle);
	});
});
