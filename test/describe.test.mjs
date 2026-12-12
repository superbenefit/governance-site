// The body page's plain language and evidence links (docs/PLAN.md §7 Body
// page, R1, R4): src/governance/describe.ts and src/governance/links.ts,
// run against the server's documents in test/fixtures/governance/.
// Pure functions: no network.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { root } from './helpers.mjs';

const {
	conditionText,
	directoryFor,
	formatDuration,
	formatRatio,
	formatToken,
	isNotFound,
	membershipsIn,
	partyOf,
	permissionLines,
	settingRows,
	summary,
} = await import('../src/governance/describe.ts');
const { evidenceLinks, shortAddress } = await import('../src/governance/links.ts');

const fixture = (name) => JSON.parse(readFileSync(join(root, 'test', 'fixtures', 'governance', `${name}.json`), 'utf8'));
const { bodies } = fixture('bodies');
const { members } = fixture('members');
const body = (slug) => bodies.find((b) => b.slug === slug);
const CELL = bodies.find((b) => !b.slug);

function page(b) {
	const own = membershipsIn(b, members);
	const directory = directoryFor(b, members);
	return { own, directory, settings: settingRows(b, own.length, directory), permissions: permissionLines(directory) };
}

describe('permissions in plain language', () => {
	test('a body whose execute permission is granted to ANY_ADDR says "anyone can"', () => {
		for (const b of [body('GCP'), body('SBP'), CELL]) {
			const grant = b.permissions.find((p) => p.permission === 'EXECUTE_PROPOSAL_PERMISSION');
			assert.equal(grant.who, 'ANY_ADDR', `${b.name}: the fixture grants execute to ANY_ADDR`);
			const line = page(b).permissions.find((l) => l.permission === grant);
			assert.equal(line.anyone, true);
			assert.match(line.sentence, /^Anyone can execute a proposal in .+ once it has passed\.$/);
			assert.match(line.sentence.toLowerCase(), /anyone can/);
		}
	});

	test('grants to anyone come first, and every grant to a named account names it', () => {
		const lines = page(body('GCP')).permissions;
		assert.deepEqual(
			lines.map((l) => l.anyone),
			[true, true, false, false, false, false],
		);
		assert.ok(lines.filter((l) => !l.anyone).every((l) => !/anyone/i.test(l.sentence)));
		assert.equal(lines.find((l) => l.permission.permission === 'EXECUTE_PERMISSION').sentence, 'General Circle can make the DAO execute actions.');
		assert.equal(lines.find((l) => l.permission.permission === 'SET_METADATA_PERMISSION').sentence, 'The DAO can change the metadata of General Circle.');
	});

	test("SBP's execute condition currently allows only setMetadata", () => {
		const sbp = body('SBP');
		const line = page(sbp).permissions.find((l) => l.permission.permission === 'EXECUTE_PERMISSION');
		assert.equal(line.condition, 'Its condition currently allows only setMetadata on the DAO.');
	});

	test('the condition text follows the condition state', () => {
		const sbp = structuredClone(body('SBP'));
		const directory = directoryFor(sbp);
		const grant = sbp.permissions.find((p) => p.permission === 'EXECUTE_PERMISSION');
		const dao = grant.where;
		grant.condition.state.selectors.push({ where: dao, selector: '0x12345678' });
		grant.condition.state.nativeTransfers.push(dao);
		assert.equal(
			conditionText(grant, directory),
			'Its condition currently allows only setMetadata on the DAO, 0x12345678 on the DAO and sending ETH to the DAO.',
		);
		grant.condition.state = { selectors: [], nativeTransfers: [] };
		assert.equal(conditionText(grant, directory), 'Its condition currently allows nothing.');
	});

	test("a plugin's own create-proposal condition is described from its settings", () => {
		const gcp = page(body('GCP')).permissions.find((l) => l.permission.permission === 'CREATE_PROPOSAL_PERMISSION');
		assert.equal(gcp.sentence, 'Anyone can create proposals in General Circle.');
		assert.equal(gcp.condition, 'Its condition currently allows only the listed signers of General Circle.');
		const sbp = page(body('SBP')).permissions.find((l) => l.permission.permission === 'CREATE_PROPOSAL_PERMISSION');
		assert.equal(sbp.condition, 'Its condition currently allows only addresses with at least 10,000 tokens of voting power.');
	});

	test('admins are named and can create and execute alone', () => {
		const lines = page(body('ADMIN')).permissions.filter((l) => l.permission.permission === 'EXECUTE_PROPOSAL_PERMISSION');
		assert.equal(lines.length, 2);
		for (const line of lines) {
			assert.match(line.sentence, /^0x[0-9a-fA-F]{4}…[0-9a-fA-F]{4} can create and execute proposals through ADMIN on their own/);
			assert.match(line.who.href, /^\/members\/0x[0-9a-fA-F]{40}\/$/);
		}
	});

	test('an unknown account or permission is still described', () => {
		const gcp = body('GCP');
		const directory = directoryFor(gcp);
		const stranger = 'eip155:1:0x1111111111111111111111111111111111111111';
		assert.deepEqual(partyOf(stranger, directory), {
			label: '0x1111…1111',
			href: 'https://etherscan.io/address/0x1111111111111111111111111111111111111111',
		});
		const odd = { ...gcp.permissions[0], permission: undefined, who: stranger };
		const [line] = permissionLines({ ...directory, body: { ...gcp, permissions: [odd] } });
		assert.equal(line.sentence, `0x1111…1111 can use the permission ${odd.permissionId.slice(0, 10)}… permission on General Circle.`);
	});
});

describe('evidence links', () => {
	test('every permission has one Etherscan and one Blockscout link built from its evidence', () => {
		for (const b of bodies) {
			for (const line of page(b).permissions) {
				const { tx, logIndex } = line.permission.evidence;
				assert.deepEqual(line.evidence, [
					{ explorer: 'Etherscan', href: `https://etherscan.io/tx/${tx}#eventlog`, text: `Etherscan (log ${logIndex})` },
					{ explorer: 'Blockscout', href: `https://eth.blockscout.com/tx/${tx}?tab=logs`, text: `Blockscout (log ${logIndex})` },
				]);
			}
		}
	});

	test('a transaction without a log index links to the transaction alone', () => {
		assert.deepEqual(
			evidenceLinks({ tx: '0xabc' }).map((l) => l.text),
			['Etherscan', 'Blockscout'],
		);
	});

	test('addresses are shortened only when they are addresses', () => {
		assert.equal(shortAddress('eip155:1:0x05e781bDa6365D97bF80bF053E39d9490D1e6020'), '0x05e7…6020');
		assert.equal(shortAddress('ANY_ADDR'), 'ANY_ADDR');
	});
});

describe('settings and members', () => {
	test('the GCP page shows 3 of 6 and lists six members', () => {
		const { own, settings } = page(body('GCP'));
		assert.equal(own.length, 6);
		assert.ok(own.every(({ membership }) => membership.role === 'signer'));
		assert.deepEqual(settings, [
			{ label: 'Approvals needed', value: '3 of 6 signers' },
			{ label: 'Who can create proposals', value: 'Listed signers only' },
			{ label: 'Proposals execute on', value: 'the DAO' },
		]);
	});

	test('the SBP settings are in plain language and its 57 holders are sorted by voting power', () => {
		const { own, settings } = page(body('SBP'));
		assert.equal(own.length, 57);
		const weights = own.map(({ membership }) => BigInt(membership.weight));
		assert.deepEqual([...weights].sort((a, b) => (a < b ? 1 : a > b ? -1 : 0)), weights);
		assert.deepEqual(settings, [
			{ label: 'Voting mode', value: 'Vote replacement: voters can change their vote until voting ends' },
			{ label: 'Support needed', value: 'More than 50% of the Yes and No votes' },
			{ label: 'Minimum participation', value: '10% of the voting power' },
			{ label: 'Minimum voting period', value: '14 days' },
			{ label: 'Who can create proposals', value: 'Holders of at least 10,000 tokens of voting power' },
			{ label: 'Token', value: '0x55f4a38deB10823eBcd01433df4ed037733C2268' },
			{ label: 'Token holders', value: '57' },
			{ label: 'Proposals execute on', value: 'the DAO' },
		]);
	});

	test('without the members document the approvals are still shown', () => {
		assert.equal(settingRows(body('GCP'))[0].value, '3 signer approvals');
		assert.equal(settingRows(CELL, 2)[0].value, '2 of 2 signers');
	});

	test('summaries, numbers and durations', () => {
		assert.deepEqual(
			bodies.map(summary),
			[
				'Each admin executes proposals alone.',
				'3 signer approvals pass a proposal.',
				'2 signer approvals pass a proposal.',
				'Token holders vote: more than 50% support with 10% participation passes a proposal.',
			],
		);
		assert.equal(formatToken('258140000000000000000'), '258.14');
		assert.equal(formatToken('10000000000000000000000'), '10,000');
		assert.equal(formatRatio('500000'), '50%');
		assert.equal(formatRatio('123456'), '12.3456%');
		assert.equal(formatDuration('1209600'), '14 days');
		assert.equal(formatDuration('93600'), '1 day 2 hours');
	});

	test('isNotFound tells a missing entry from an unavailable server', () => {
		const missing = Object.assign(new Error('x'), { name: 'LiveEntryNotFoundError' });
		const down = Object.assign(new Error('x'), { name: 'GovernanceError' });
		assert.equal(isNotFound(missing), true);
		assert.equal(isNotFound(down), false);
		assert.equal(isNotFound(undefined), false);
	});
});
