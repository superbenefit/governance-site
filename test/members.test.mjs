// The member list and member pages (docs/PLAN.md §7 Member page, R2, R4):
// the pure functions in src/governance/members.ts, run against the server's
// documents in test/fixtures/governance/ through the real loader over a fake
// service binding. No network.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { root } from './helpers.mjs';
import { resolve } from './support/hooks.mjs';

registerHooks({ resolve });

const { countLine, isTokenHolding, memberLabel, membershipViews, memberVotes, roleCounts, roleLabel, sortMembers } = await import(
	'../src/governance/members.ts'
);
const { accountLink, evidenceLinks, memberAddressSet, memberPath } = await import('../src/governance/links.ts');
const { isNotFound } = await import('../src/governance/describe.ts');
const { env } = await import('./support/cloudflare-workers.mjs');
const { collections } = await import('../src/live.config.ts');
const { createGetLiveCollection, createGetLiveEntry } = await import('astro/content/runtime');

const fixture = (name) => JSON.parse(readFileSync(join(root, 'test', 'fixtures', 'governance', `${name}.json`), 'utf8'));
const { bodies } = fixture('bodies');
const ACTIVITIES = fixture('activity').activities;
const ADMIN = bodies.find((b) => b.slug === 'ADMIN');
const GCP = bodies.find((b) => b.slug === 'GCP');
const SBP = bodies.find((b) => b.slug === 'SBP');
/** Admin, GCP signer and SBP token holder; one approval and five legacy votes. */
const THREE_BODIES = '0x6C7c3806B3CaE601b1D99c017E4592753ba8D41e';
const ENS_NAME = 'example-member.eth';
const DELEGATE = '0x4F1797977dcd92D7Fa7ef01341120225D8F7dAE2';

/**
 * The real members document, with an ENS name and a delegation to someone
 * else added in test code: the real data has neither yet.
 */
function membersWithVariants() {
	const doc = fixture('members');
	const named = doc.members.find((m) => m.address === THREE_BODIES);
	named.ensName = ENS_NAME;
	const holding = named.memberships.find((ms) => ms.role === 'holder');
	holding.delegate = DELEGATE;
	holding.weight = '0';
	return doc;
}

const DOCUMENTS = { '/api/v1/members': membersWithVariants(), '/api/v1/activity': fixture('activity'), '/api/v1/bodies': fixture('bodies') };
env.GOVERNANCE = {
	async fetch(request) {
		const doc = DOCUMENTS[new URL(request.url).pathname];
		return new Response(JSON.stringify(doc ?? fixture('error-404')), { status: doc ? 200 : 404 });
	},
};
const getLiveCollection = createGetLiveCollection({ liveCollections: collections });
const getLiveEntry = createGetLiveEntry({ liveCollections: collections });

async function allMembers() {
	const result = await getLiveCollection('members');
	assert.equal(result.error, undefined);
	return result.entries.map((e) => e.data);
}

describe('the member list', () => {
	test('lists every entry of the members collection, including 57 token holders', async () => {
		const members = await allMembers();
		const rows = sortMembers(members);
		assert.equal(rows.length, fixture('members').members.length);
		assert.equal(rows.length, 61);
		assert.deepEqual(new Set(rows.map((m) => m.address)), new Set(members.map((m) => m.address)));
		assert.deepEqual(roleCounts(rows), [
			{ role: 'admin', count: 2 },
			{ role: 'signer', count: 8 },
			{ role: 'holder', count: 57 },
		]);
		assert.equal(countLine(rows), '61 members: 2 admins, 8 signers, 57 token holders.');
	});

	test('a member with an ENS name shows it; one without shows the address', async () => {
		const members = await allMembers();
		const named = members.find((m) => m.address === THREE_BODIES);
		const plain = members.find((m) => !m.ensName);
		assert.equal(memberLabel(named), ENS_NAME);
		assert.equal(memberLabel(plain), plain.address);
		assert.match(memberLabel(plain), /^0x[0-9a-fA-F]{40}$/);
	});

	test('members with an ENS name come first, by name, then the rest by address', () => {
		const members = [
			{ address: '0xBB00000000000000000000000000000000000000' },
			{ address: '0xaa00000000000000000000000000000000000000' },
			{ address: '0xCC00000000000000000000000000000000000000', ensName: 'zed.eth' },
			{ address: '0xDD00000000000000000000000000000000000000', ensName: 'Alice.eth' },
		];
		assert.deepEqual(
			sortMembers(members).map((m) => m.address.slice(0, 4)),
			['0xDD', '0xCC', '0xaa', '0xBB'],
		);
	});

	test('each member links to /members/<checksummed address>/', async () => {
		for (const m of await allMembers()) assert.equal(memberPath(m.id), `/members/${m.address}/`);
	});

	test('a voter or creator links to a member page only when a current member, otherwise to Etherscan', async () => {
		const members = memberAddressSet((await allMembers()).map((m) => m.address));
		// A legacy voter on 4-L and 8-L who is not in the members document.
		const former = 'eip155:1:0x94EF4078c207e60560cC8583aDB62884a125555b';
		assert.ok(ACTIVITIES.some((a) => a.member.id === former && a.proposal.slug === '4-L'));
		assert.deepEqual(accountLink(former, members), {
			href: 'https://etherscan.io/address/0x94EF4078c207e60560cC8583aDB62884a125555b',
			external: true,
		});
		assert.deepEqual(accountLink(`eip155:1:${THREE_BODIES.toLowerCase()}`, members), { href: `/members/${THREE_BODIES.toLowerCase()}/`, external: false });
		assert.deepEqual(accountLink(`eip155:1:${THREE_BODIES}`, members), { href: `/members/${THREE_BODIES}/`, external: false });
		// Every voter or creator in the activity log that gets a member page is in the members document.
		for (const a of ACTIVITIES) {
			const link = accountLink(a.member.id, members);
			assert.equal(link.external, !members.has(a.member.id.split(':').pop().toLowerCase()), a.member.id);
		}
		// Without a member list, nobody links to a member page.
		assert.equal(accountLink(`eip155:1:${THREE_BODIES}`, undefined).external, true);
	});
});

describe('memberships', () => {
	test('a member of several bodies shows each membership with one Etherscan and one Blockscout link from its evidence', async () => {
		const { entry } = await getLiveEntry('members', THREE_BODIES);
		const views = membershipViews(entry.data, bodies);
		assert.deepEqual(
			views.map((v) => [v.bodyName, v.roleLabel, v.bodyHref]),
			[
				[ADMIN.name, 'Admin', '/governance/admin/'],
				[GCP.name, 'Signer', '/governance/gcp/'],
				[SBP.name, 'Token holder', '/governance/sbp/'],
			],
		);
		views.forEach((v, i) => {
			const evidence = entry.data.memberships[i].evidence;
			assert.deepEqual(v.evidence, evidence);
			const links = evidenceLinks(v.evidence);
			assert.deepEqual(links.map((l) => l.explorer), ['Etherscan', 'Blockscout']);
			assert.ok(links.every((l) => l.href.includes(evidence.tx) && l.text.endsWith(`(log ${evidence.logIndex})`)));
		});
	});

	test('a token holder shows weight, balance and delegate together', async () => {
		const { entry } = await getLiveEntry('members', THREE_BODIES.toLowerCase());
		const holding = membershipViews(entry.data, bodies).find((v) => v.role === 'holder');
		assert.equal(holding.weight, '0');
		assert.equal(holding.balance, '21,529.07');
		assert.deepEqual(holding.delegate, { address: DELEGATE, self: false });
		assert.ok(entry.data.memberships.some(isTokenHolding));

		const self = (await allMembers()).find((m) => m.address !== THREE_BODIES && m.memberships.some((ms) => ms.role === 'holder'));
		const own = membershipViews(self, bodies).find((v) => v.role === 'holder');
		assert.ok(own.weight && own.balance);
		assert.equal(own.delegate.self, true);
	});

	test('without the bodies document a membership still links to its body by address', () => {
		const views = membershipViews({ address: THREE_BODIES, memberships: [{ body: GCP.id, role: 'signer', evidence: { tx: '0x1', logIndex: 1 } }] });
		assert.equal(views[0].bodyName, '0x05e7…6020');
		assert.equal(views[0].bodyHref, `/governance/${GCP.id.split(':')[2].toLowerCase()}/`);
	});

	test('role labels', () => {
		assert.equal(roleLabel('holder'), 'Token holder');
		assert.equal(roleLabel('signer'), 'Signer');
		assert.equal(roleLabel('admin'), 'Admin');
		assert.equal(roleLabel('observer'), 'observer');
	});
});

describe("a member's votes", () => {
	test('exactly the fixture vote and approval activities of that member, each linking to its proposal', async () => {
		for (const { address } of await allMembers()) {
			const result = await getLiveCollection('activities', { member: address });
			assert.equal(result.error, undefined);
			const rows = memberVotes(
				result.entries.map((e) => e.data),
				address,
			);
			const expected = ACTIVITIES.filter(
				(a) => (a.kind === 'vote' || a.kind === 'approval') && a.member.id.split(':')[2].toLowerCase() === address.toLowerCase(),
			);
			assert.deepEqual(rows.map((r) => r.id).sort(), expected.map((a) => a.id).sort(), address);
			for (const r of rows) assert.equal(r.proposalHref, `/proposals/${encodeURIComponent(r.slug)}/`);
		}
	});

	test('choices, weights and evidence: an on-chain approval and legacy votes, newest first', () => {
		// The member's real approval of GCP-1, as the server will serve it once
		// the proposal is archived (here as GCP-2; the real GCP-1 is still open).
		const tx = '0xc33f7d50892d18e53ed89a5e1bc9f367061583355977c0b22bec57a8013875d9';
		const archived = {
			id: `eip155:1:${tx}:1255`,
			type: 'activity',
			proposal: { type: 'proposal', id: 'eip155:1:0x05e781bDa6365D97bF80bF053E39d9490D1e6020?proposalId=2', slug: 'GCP-2' },
			member: { id: `eip155:1:${THREE_BODIES}` },
			kind: 'approval',
			current: true,
			block: 26538157,
			time: 1796162975,
			tx,
			logIndex: 1255,
		};
		const activities = [...ACTIVITIES, archived];
		const rows = memberVotes(activities, `eip155:1:${THREE_BODIES}`);
		assert.equal(rows.length, 6);
		assert.deepEqual(
			rows.map((r) => r.time),
			[...rows.map((r) => r.time)].sort((a, b) => b - a),
		);
		const approval = rows.find((r) => r.kind === 'approval');
		assert.equal(approval.slug, 'GCP-2');
		assert.equal(approval.choice, 'Approved');
		assert.equal(approval.weight, '');
		assert.equal(approval.legacy, false);
		assert.deepEqual(approval.evidence, { tx, logIndex: 1255 });
		const legacy = rows.filter((r) => r.legacy);
		assert.equal(legacy.length, 5);
		assert.ok(legacy.every((r) => r.slug.endsWith('-L') && r.evidence === undefined && r.choice !== ''));
	});

	test('on-chain options map to Yes, No and Abstain; a replaced vote does not count', () => {
		const vote = (id, option, current, time) => ({
			id,
			type: 'activity',
			proposal: { type: 'proposal', id: 'p', slug: 'SBP-2' },
			member: { id: `eip155:1:${DELEGATE}` },
			kind: 'vote',
			option,
			weight: '12000000000000000000000',
			current,
			time,
			block: 1,
			tx: `0x${'ab'.repeat(32)}`,
			logIndex: Number(id),
		});
		const rows = memberVotes([vote('1', '3', false, 100), vote('2', '2', true, 200), vote('3', '1', true, 150)], DELEGATE.toLowerCase());
		assert.deepEqual(
			rows.map((r) => [r.choice, r.weight, r.counts]),
			[
				['Yes', '12,000', true],
				['Abstain', '12,000', true],
				['No', '12,000', false],
			],
		);
	});
});

describe('unknown addresses', () => {
	test('an address that is not a member is not found (the page returns 404)', async () => {
		for (const param of ['0x0000000000000000000000000000000000000001', 'not-an-address', 'vitalik.eth']) {
			const result = await getLiveEntry('members', param);
			assert.ok(isNotFound(result.error), param);
		}
	});
});
