// The proposal page (docs/PLAN.md §7 Proposal page, R3, R4): its view,
// status, who can vote, tally, votes, actions and evidence from
// src/governance/proposal.ts, run against the server's detail documents in test/fixtures/governance/ and
// variants of them made here. No network.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { root } from './helpers.mjs';
import { resolve } from './support/hooks.mjs';

registerHooks({ resolve });

const {
	actionViews,
	argText,
	formatDecimal,
	formatTime,
	openStatusText,
	proposalView,
	recordRows,
	VOTING_ENDED,
	votersLine,
	votingEnded,
	tallyRows,
	typeSourceText,
	voteRows,
} = await import('../src/governance/proposal.ts');
const { evidenceLinks } = await import('../src/governance/links.ts');

const fixture = (name) => JSON.parse(readFileSync(join(root, 'test', 'fixtures', 'governance', `${name}.json`), 'utf8'));
const GCP1 = fixture('proposals_GCP-1');
const VOTER = 'eip155:1:0x4F1797977dcd92D7Fa7ef01341120225D8F7dAE2';
const APPROVAL_TX = '0xd0d7553c097bdccf8dde33c606e7a2790ca73e54290600f6897d25d14e818dd5';
/**
 * GCP-1 as it is archived once executed: its creation, two approvals and its
 * execution, with the multisig tally. The real GCP-1 is still open.
 */
function executedMultisigProposal() {
	const p = structuredClone(GCP1);
	const activity = (kind, member, tx, logIndex, fields = {}) => ({
		id: `eip155:1:${tx}:${logIndex}`,
		type: 'activity',
		proposal: { type: 'proposal', id: p.id, slug: p.slug },
		member: { id: member },
		kind,
		...fields,
		block: 26530481 + logIndex,
		time: p.startDate + logIndex,
		tx,
		logIndex,
	});
	const executedTx = `0x${'cd'.repeat(32)}`;
	return {
		...p,
		status: 'EXECUTED',
		tally: { approvals: '3', minApprovals: '3' },
		evidence: { ...p.evidence, executed: { tx: executedTx, logIndex: 9 } },
		activities: [
			activity('created', `eip155:1:${p.proposer}`, p.evidence.created.tx, p.evidence.created.logIndex),
			activity('approval', `eip155:1:${p.proposer}`, APPROVAL_TX, 236, { current: true }),
			activity('approval', VOTER, APPROVAL_TX, 237, { current: true }),
			activity('executed', p.body, executedTx, 9),
		],
	};
}
const EXECUTED = executedMultisigProposal();
const LEGACY = fixture('proposals_1-L');

/** An archived token-voting proposal that passed and was not executed, with one replaced vote. */
function acceptedTokenProposal() {
	const p = structuredClone(GCP1);
	const vote = (option, weight, current, logIndex) => ({
		...structuredClone(EXECUTED.activities[1]),
		id: `eip155:1:0x${'ab'.repeat(32)}:${logIndex}`,
		member: { id: VOTER },
		kind: 'vote',
		option,
		weight,
		current,
		tx: `0x${'ab'.repeat(32)}`,
		logIndex,
	});
	return {
		...p,
		slug: 'SBP-2',
		status: 'ACCEPTED',
		tally: { abstain: '0', yes: '12000000000000000000000', no: '500000000000000000000' },
		activities: [EXECUTED.activities[0], vote('3', '12000000000000000000000', false, 1), vote('2', '12000000000000000000000', true, 2)],
	};
}

describe('view and status', () => {
	test('open, archived or legacy', () => {
		assert.equal(proposalView(GCP1), 'open');
		assert.equal(proposalView({ source: 'aragon', status: 'open' }), 'open');
		for (const status of ['EXECUTED', 'EXPIRED', 'ACCEPTED', 'REJECTED']) assert.equal(proposalView({ source: 'aragon', status }), 'archived');
		assert.equal(proposalView(LEGACY), 'legacy');
	});
	test('an open proposal reads "Voting ended, final record pending" once its end date has passed', () => {
		assert.equal(votingEnded(GCP1, GCP1.endDate - 1), false);
		assert.equal(votingEnded(GCP1, GCP1.endDate), false);
		assert.equal(votingEnded(GCP1, GCP1.endDate + 1), true);
		assert.equal(votingEnded({}, GCP1.endDate + 1), false);
		assert.equal(openStatusText(GCP1, GCP1.startDate), 'Open');
		assert.equal(openStatusText(GCP1, GCP1.endDate + 1), VOTING_ENDED);
		assert.equal(VOTING_ENDED, 'Voting ended, final record pending');
	});
	test('who can vote: the deciding body\'s members', () => {
		assert.equal(votersLine({ kind: 'multisig', name: 'General Circle' }, 6), '6 signers of General Circle can approve this proposal.');
		assert.equal(votersLine({ kind: 'tokenVoting', name: 'Community Governance' }, 1), '1 token holder of Community Governance can vote on this proposal.');
	});
});

describe('proposal type', () => {
	test('the proposal type source', () => {
		assert.equal(typeSourceText(GCP1), 'derived from its actions');
		assert.equal(typeSourceText({ proposalTypeSource: 'declared' }), 'declared by the proposer');
		assert.equal(typeSourceText(LEGACY), '');
	});
});

describe('tally', () => {
	test('multisig: approvals of the minimum', () => {
		assert.deepEqual(tallyRows(EXECUTED), [{ label: 'Approvals', value: '3 of 3 needed' }]);
	});
	test('token voting: yes, no and abstain in tokens', () => {
		assert.deepEqual(tallyRows(acceptedTokenProposal()), [
			{ label: 'Yes', value: '12,000 voting power' },
			{ label: 'No', value: '500 voting power' },
			{ label: 'Abstain', value: '0 voting power' },
		]);
	});
	test('legacy: each Snapshot choice and its score, in order', () => {
		assert.deepEqual(tallyRows(LEGACY), [
			{ label: 'For', value: '100,000' },
			{ label: 'Against', value: '0' },
			{ label: 'Abstain', value: '25,000' },
		]);
		assert.equal(formatDecimal('117195.35'), '117,195.35');
		assert.equal(formatDecimal('n/a'), 'n/a');
	});
	test('no tally: an open proposal has none', () => {
		assert.deepEqual(tallyRows({ source: 'aragon' }), []);
		assert.deepEqual(tallyRows(GCP1), []);
	});
});

describe('votes', () => {
	test('only each voter\'s current vote counts; replaced votes are listed but do not count', () => {
		const rows = voteRows(acceptedTokenProposal());
		assert.deepEqual(
			rows.map((r) => [r.member, r.choice, r.weight, r.counts]),
			[
				[VOTER, 'No', '12,000', false],
				[VOTER, 'Yes', '12,000', true],
			],
		);
		assert.equal(rows.filter((r) => r.counts).length, 1);
		assert.deepEqual(rows[1].evidence, { tx: `0x${'ab'.repeat(32)}`, logIndex: 2 });
	});
	test('multisig approvals', () => {
		const rows = voteRows(EXECUTED);
		assert.equal(rows.length, 2);
		for (const row of rows) {
			assert.equal(row.choice, 'Approved');
			assert.equal(row.weight, '');
			assert.equal(row.counts, true);
			assert.ok(row.evidence?.tx && row.evidence.logIndex !== undefined);
		}
	});
	test('legacy votes: Snapshot choice, decimal power, no evidence', () => {
		const rows = voteRows(LEGACY);
		assert.equal(rows.length, LEGACY.activities.length);
		assert.deepEqual(
			{ ...rows[0], time: undefined },
			{ member: VOTER, choice: 'Abstain', weight: '25,000', counts: true, time: undefined, evidence: undefined },
		);
	});
	test('a vote without current does not count', () => {
		const p = structuredClone(EXECUTED);
		delete p.activities[1].current;
		assert.deepEqual(voteRows(p).map((r) => r.counts), [false, true]);
	});
	test('an open proposal has no votes', () => {
		assert.deepEqual(voteRows(GCP1), []);
	});
});

describe('actions and evidence', () => {
	test('decoded actions show the call and its arguments', () => {
		const views = actionViews(GCP1.actions);
		assert.deepEqual(
			views.map((v) => [v.call, v.decoded, v.value, v.args]),
			[
				['multisig.addAddresses', true, '', [{ label: '_members', value: '0x3fad8bcd2aea732d02a203c156b19205253f2a06' }]],
				['multisig.removeAddresses', true, '', [{ label: '_members', value: '0x042711077275b356e979f0a39f3be2c3adc2a0f7' }]],
			],
		);
		assert.equal(views[0].data, GCP1.actions[0].data);
	});
	test('a raw action and one sending ETH', () => {
		const [raw] = actionViews([{ to: '0x05e781bDa6365D97bF80bF053E39d9490D1e6020', value: '500000000000000000', data: '0x1234' }]);
		assert.deepEqual([raw.call, raw.decoded, raw.value, raw.args], ['Raw call', false, '0.5 ETH', []]);
		assert.deepEqual(actionViews(undefined), []);
		assert.equal(argText(['a', 'b']), 'a\nb');
		assert.equal(argText({ x: 1 }), '{"x":1}');
		assert.equal(argText(true), 'true');
	});
	test('the creation record by its proposer, and the execution once archived as executed', () => {
		assert.deepEqual(recordRows(GCP1), [{ label: 'Created', evidence: GCP1.evidence.created, time: undefined, member: GCP1.proposer }]);
		assert.deepEqual(recordRows(EXECUTED), [
			{ label: 'Created', evidence: EXECUTED.evidence.created, time: EXECUTED.activities[0].time, member: GCP1.proposer },
			{ label: 'Executed', evidence: EXECUTED.evidence.executed, time: EXECUTED.activities[3].time },
		]);
		assert.deepEqual(recordRows(LEGACY), []);
	});
	test('every record has one Etherscan and one Blockscout link', () => {
		for (const record of recordRows(GCP1)) {
			assert.deepEqual(
				evidenceLinks(record.evidence).map((l) => l.explorer),
				['Etherscan', 'Blockscout'],
			);
		}
	});
	test('times are UTC', () => {
		assert.equal(formatTime(0), '1970-01-01 00:00 UTC');
	});
});
