// The proposal list (docs/PLAN.md §7 Proposal list, R3): the filter form's
// parameters, the loader filter they map to, the order and the labels in
// src/governance/proposals.ts, run against the server's documents in
// test/fixtures/governance/ through the real loader over a fake service
// binding. No network.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { root } from './helpers.mjs';
import { resolve } from './support/hooks.mjs';

registerHooks({ resolve });

const {
	LEGACY_BODY,
	LEGACY_LABEL,
	PROPOSAL_TYPES,
	bodyLabel,
	bodyNames,
	bodyOptions,
	isFiltered,
	isSelected,
	parseProposalQuery,
	proposalFilter,
	sortProposals,
	statusLabel,
	statusOptions,
	titleOf,
	typeOf,
	typeOptions,
} = await import('../src/governance/proposals.ts');
const { proposalPath } = await import('../src/governance/links.ts');
const { env } = await import('./support/cloudflare-workers.mjs');
const { collections } = await import('../src/live.config.ts');
const { createGetLiveCollection } = await import('astro/content/runtime');

const fixture = (name) => JSON.parse(readFileSync(join(root, 'test', 'fixtures', 'governance', `${name}.json`), 'utf8'));
const { bodies } = fixture('bodies');
const PROPOSALS = fixture('proposals');
const GCP = bodies.find((b) => b.slug === 'GCP');
const SBP = bodies.find((b) => b.slug === 'SBP');

/** The real proposals document plus GCP-1 copied into proposals that differ in status, type or body. */
function withVariants() {
	const doc = structuredClone(PROPOSALS);
	const gcp1 = doc.proposals.find((p) => p.slug === 'GCP-1');
	const variant = (slug, fields) => JSON.parse(JSON.stringify({ ...structuredClone(gcp1), slug, ...fields }));
	doc.proposals.push(
		variant('GCP-2', { status: 'EXECUTED', 'proposal-type': 'treasury/grant', startDate: gcp1.startDate + 10 }),
		variant('GCP-3', { status: 'EXECUTED', 'proposal-type': undefined, startDate: gcp1.startDate + 20 }),
		variant('GCP-4', { status: 'REJECTED', 'proposal-type': 'treasury/grant' }),
		variant('SBP-1', { body: SBP.id, status: 'EXECUTED', 'proposal-type': 'treasury/grant' }),
	);
	return doc;
}

const DOCUMENTS = { '/api/v1/proposals': withVariants(), '/api/v1/bodies': { ...fixture('bodies') } };
env.GOVERNANCE = {
	async fetch(request) {
		const doc = DOCUMENTS[new URL(request.url).pathname];
		return new Response(JSON.stringify(doc ?? fixture('error-404')), { status: doc ? 200 : 404 });
	},
};
const getLiveCollection = createGetLiveCollection({ liveCollections: collections });

/** What /proposals renders for a query string: the rows' slugs in order. */
async function list(search) {
	const result = await getLiveCollection('proposals', proposalFilter(parseProposalQuery(new URLSearchParams(search))));
	assert.equal(result.error, undefined);
	return sortProposals(result.entries.map((e) => e.data));
}

describe('query parameters', () => {
	test('body, status and type map to the loader filter; empty values mean any', () => {
		assert.deepEqual(proposalFilter(parseProposalQuery(new URLSearchParams('body=gcp&status=EXECUTED&type=treasury%2Fgrant'))), {
			body: 'gcp',
			status: 'EXECUTED',
			type: 'treasury/grant',
		});
		const empty = parseProposalQuery(new URLSearchParams('body=&status=&type='));
		assert.deepEqual(empty, { body: '', status: '', type: '' });
		assert.equal(isFiltered(empty), false);
		assert.deepEqual(proposalFilter(empty), {});
		assert.deepEqual(proposalFilter(parseProposalQuery(new URLSearchParams(''))), {});
	});

	test(`body=${LEGACY_BODY} selects the legacy Snapshot proposals`, () => {
		assert.equal(LEGACY_BODY, 'off-chain');
		assert.deepEqual(proposalFilter(parseProposalQuery(new URLSearchParams('body=off-chain'))), { source: 'snapshot' });
	});
});

describe('filtering through the loader', () => {
	test('body GCP and status EXECUTED shows only GCP proposals that are executed', async () => {
		const rows = await list('body=gcp&status=EXECUTED&type=');
		assert.deepEqual(rows.map((p) => p.slug), ['GCP-3', 'GCP-2']);
		for (const p of rows) {
			assert.equal(p.body, GCP.id);
			assert.equal(p.status, 'EXECUTED');
		}
		// Lower case, as a hand-typed URL might send it.
		assert.deepEqual((await list('body=GCP&status=executed')).map((p) => p.slug), ['GCP-3', 'GCP-2']);
	});

	test('status OPEN shows only proposals that are not archived yet', async () => {
		const rows = await list('status=OPEN');
		assert.deepEqual(rows.map((p) => p.slug), ['GCP-1']);
		for (const p of rows) assert.equal(p.status, 'OPEN');
	});

	test('type treasury/grant shows only proposals of that type', async () => {
		const rows = await list('type=treasury%2Fgrant');
		assert.deepEqual(rows.map((p) => p.slug).sort(), ['GCP-2', 'GCP-4', 'SBP-1']);
		for (const p of rows) assert.equal(p['proposal-type'], 'treasury/grant');
	});

	test('off-chain shows all 16 legacy proposals, each labelled Legacy (off-chain)', async () => {
		const rows = await list('body=off-chain');
		assert.equal(rows.length, 16);
		const names = bodyNames(bodies);
		for (const p of rows) {
			assert.equal(p.source, 'snapshot');
			assert.equal(bodyLabel(p, names), LEGACY_LABEL);
		}
	});

	test('the unfiltered list has every proposal, newest first', async () => {
		const rows = await list('');
		assert.equal(rows.length, DOCUMENTS['/api/v1/proposals'].proposals.length);
		const day = (/** @type {any} */ p) => p.endDate ?? p.startDate ?? 0;
		for (let i = 1; i < rows.length; i++) assert.ok(day(rows[i - 1]) >= day(rows[i]));
		assert.deepEqual(rows.slice(-3).map((p) => p.slug), ['3-L', '2-L', '1-L']);
	});
});

describe('labels', () => {
	test('a proposal without a type shows an empty type, never null or undefined', () => {
		const untyped = PROPOSALS.proposals.find((p) => p['proposal-type'] === undefined);
		assert.equal(typeOf(untyped), '');
		assert.equal(typeOf({ 'proposal-type': 'treasury/grant' }), 'treasury/grant');
		assert.equal(titleOf({}), 'Title pending (metadata not read yet)');
		assert.equal(statusLabel({}), '');
	});

	test('body names come from the bodies document; unknown bodies show a short address', () => {
		const names = bodyNames(bodies);
		assert.equal(bodyLabel({ source: 'aragon', body: GCP.id }, names), 'General Circle');
		assert.equal(bodyLabel({ source: 'aragon', body: GCP.id.toLowerCase() }, names), 'General Circle');
		assert.equal(bodyLabel({ source: 'aragon', body: 'eip155:1:0x1111111111111111111111111111111111111111' }, names), '0x1111…1111');
		assert.equal(bodyLabel({ source: 'snapshot' }, names), LEGACY_LABEL);
	});

	test('statuses read as words', () => {
		assert.equal(statusLabel({ status: 'EXECUTED' }), 'Executed');
		assert.equal(statusLabel({ status: 'closed' }), 'Closed');
		assert.equal(statusLabel({ status: 'OPEN' }), 'Open');
		assert.equal(statusLabel({}), '');
	});

	test('each row links to /proposals/<slug>/', () => {
		assert.equal(proposalPath('GCP-1'), '/proposals/GCP-1/');
		assert.equal(proposalPath('1-L'), '/proposals/1-L/');
	});
});

describe('filter controls', () => {
	test('bodies are listed by their entry id, then the legacy proposals', () => {
		assert.deepEqual(bodyOptions(bodies).map((o) => o.value), ['admin', 'gcp', '0xebfe24114b17c662181447ae7176063c09148bf7', 'sbp', 'off-chain']);
		assert.equal(bodyOptions(bodies).at(-1).label, LEGACY_LABEL);
	});

	test('the types are the 13 DAOIP-4 types', () => {
		assert.equal(PROPOSAL_TYPES.length, 13);
		assert.deepEqual(typeOptions().map((o) => o.value), PROPOSAL_TYPES);
	});

	test('the status filter offers open and the outcomes, and nothing else', () => {
		assert.deepEqual(
			statusOptions().map((o) => [o.value, o.label]),
			[
				['OPEN', 'Open'],
				['EXECUTED', 'Executed'],
				['EXPIRED', 'Expired'],
				['ACCEPTED', 'Accepted'],
				['REJECTED', 'Rejected'],
			],
		);
	});

	test('the submitted value is selected, and kept as an option when it is not a known one', () => {
		assert.ok(isSelected({ value: 'EXECUTED' }, 'executed'));
		assert.ok(!isSelected({ value: 'treasury/grant' }, 'Treasury/Grant', true));
		assert.equal(statusOptions('executed').length, statusOptions().length);
		assert.deepEqual(typeOptions('treasury/foo').at(-1), { value: 'treasury/foo', label: 'treasury/foo' });
		assert.deepEqual(bodyOptions(bodies, 'nope').at(-1), { value: 'nope', label: 'nope' });
	});
});
