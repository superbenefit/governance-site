/** What the pages make of the server's data: results, votes, voting power, permissions, filters and caching. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Body, Proposal } from '../src/loaders/governance.ts';
import { cachePage } from '../src/cache.ts';
import { directoryFor, formatToken, permissionLines } from '../src/governance/describe.ts';
import { accountLink } from '../src/governance/links.ts';
import { voteRows } from '../src/governance/proposal.ts';
import { delegateRows } from '../src/site/body-page.ts';
import { parseListQuery, selectProposals } from '../src/site/proposals.ts';
import { tallyBars, votesLine } from '../src/site/record.ts';
import { statusOf } from '../src/site/status.ts';
import { ANA, BEN, CIRCLE, bodies, members, proposals } from './server.ts';

const now = Math.floor(Date.now() / 1000);
const [community, circle] = bodies as [Body, Body];
const label = (proposal: Partial<Proposal>) => statusOf({ source: 'aragon', ...proposal } as Proposal, now).label;

test('each status has its own words', () => {
	assert.equal(label({ status: 'OPEN', endDate: now + 1 }), 'Open');
	assert.equal(label({ status: 'OPEN', endDate: now - 1 }), 'Voting ended, result pending');
	assert.equal(label({ status: 'EXECUTED' }), 'Carried out');
	assert.equal(label({ status: 'ACCEPTED' }), 'Passed');
	assert.equal(label({ status: 'REJECTED' }), 'Not passed');
	assert.equal(label({ status: 'EXPIRED' }), 'Not passed');
});

test("a legacy vote's result comes from its tally, and is not guessed when the tally can't tell", () => {
	const legacy = (tally: Proposal['tally']) => label({ source: 'snapshot', status: 'closed', tally });
	assert.equal(legacy({ Approve: '3', Reject: '1' }), 'Passed');
	assert.equal(legacy({ For: '1', Against: '3', Abstain: '9' }), 'Not passed');
	assert.equal(legacy({ For: '2', Against: '2' }), 'Closed');
	assert.equal(legacy({ Red: '3', Blue: '1' }), 'Closed');
	assert.equal(legacy(undefined), 'Closed');
});

test('a replaced vote is listed but not counted', () => {
	const vote = (address: string, option: string, current: boolean) =>
		({ kind: 'vote', member: { id: `eip155:1:${address}` }, option, weight: '1500000000000000000', current, time: 1, tx: '0x1', logIndex: 1 }) as NonNullable<Proposal['activities']>[number];
	const rows = voteRows({ source: 'aragon', activities: [vote(ANA, '2', false), vote(BEN, '3', true), vote(ANA, '3', true)] });
	assert.deepEqual(rows.map(({ choice, weight, counts }) => [choice, weight, counts]), [['Yes', '1.5', false], ['No', '1.5', true], ['No', '1.5', true]]);
	assert.equal(votesLine(rows), '2 members voted, and all of them voted No.');
});

test('token amounts and shares are worked out from base units', () => {
	assert.equal(formatToken('1234567000000000000000'), '1,234.567');
	assert.equal(formatToken('1'), '0');
	const bars = tallyBars({ source: 'aragon', tally: { yes: '3000000000000000000', no: '1000000000000000000', abstain: '0' } });
	assert.deepEqual(bars.map(({ label, percent }) => [label, percent]), [['Yes', 75], ['No', 25], ['Abstain', 0]]);
});

test('a delegate gets the share of the voting power they hold, and who gave it to them', () => {
	const [ana, ben] = structuredClone(members);
	ana.memberships[0].weight = '4000000000000000000';
	ana.memberships[0].delegate = ANA;
	ben.memberships[0].weight = '0';
	ben.memberships[0].delegate = ANA;
	assert.deepEqual(delegateRows(community, [ben, ana]).map(({ power, share, delegatedBy }) => [power, share, delegatedBy]), [['4', '100%', 'Themselves and 1 other']]);
});

test('a permission given to anyone says so, with the limit its condition sets', () => {
	const target = { ...circle, permissions: [{ ...circle.permissions[0], condition: { id: `eip155:1:${BEN}`, state: { selectors: [], nativeTransfers: [] } } }] };
	const [line] = permissionLines(directoryFor(target));
	assert.equal(line.sentence, 'Anyone can execute a proposal in General Circle once it has passed.');
	assert.equal(line.condition, 'Its condition currently allows nothing.');
	assert.match(permissionLines(directoryFor({ ...target, permissions: [{ ...target.permissions[0], permission: undefined, permissionId: '0x1234567890abcdef' }] }))[0].sentence, /permission 0x12345678/);
});

test('the proposal filters find a body by its new and old keys, and ignore values they do not know', () => {
	const slugs = (query: string) => {
		const { onChain, legacy } = selectProposals(proposals, bodies, parseListQuery(new URLSearchParams(query)), now);
		return [...onChain, ...legacy].map(({ slug }) => slug);
	};
	assert.deepEqual(slugs('body=general-circle'), ['GCP-1', 'GCP-2']);
	assert.deepEqual(slugs('body=administration&status=passed'), ['GCP-2']);
	assert.deepEqual(slugs('body=off-chain'), ['1-L']);
	assert.deepEqual(slugs('q=add+SIGNER'), ['GCP-2']);
	assert.equal(slugs('body=nope&status=nope').length, proposals.length);
});

test('a page with an error in it is never cached, archived or not', () => {
	const calls: unknown[] = [];
	const cache = { set: (value: unknown) => void calls.push(value) };
	cachePage(cache, [{ cacheHint: { tags: ['bodies'] } }, { error: new Error('down') }], true);
	assert.deepEqual(calls, [false]);
});

test('an account that is not a member links to Etherscan, not to a page that does not exist', () => {
	const current = new Set([ANA.toLowerCase()]);
	assert.deepEqual(accountLink(`eip155:1:${ANA}`, current), { href: `/members/directory/${ANA}/`, external: false });
	assert.equal(accountLink(CIRCLE, current).external, true);
	assert.equal(accountLink(ANA, undefined).external, true);
});

test('a page is not kept past the end of a vote it shows as open', () => {
	const maxAge = (...endDates: number[]) => {
		let age: number | undefined;
		const entries = endDates.map((endDate) => ({ data: { status: 'OPEN', endDate } }));
		cachePage({ set: (input) => { if (input && 'maxAge' in input) age = input.maxAge; } }, [{ entries }], false, now);
		return age;
	};
	assert.equal(maxAge(now + 600, now + 9000), 601);
	assert.equal(maxAge(now - 600), undefined);
	assert.equal(maxAge(now + 86_400), undefined);
});
