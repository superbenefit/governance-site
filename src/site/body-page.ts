/**
 * What a governing body's page shows, in the kit's words: how a vote works,
 * its delegates (token voting) or signers (multisig).
 *
 * The voting rules come from the body's contract settings, worded as the
 * Voting Policy words them ("Community Governance Rules"); the contract
 * decides, so the page reads the contract.
 *
 * Plain erasable TypeScript, so Node's type stripping can load it in tests.
 */
import type { Body, Member } from '../loaders/governance.ts';
import { formatDuration, formatRatio, formatToken, membershipsIn } from '../governance/describe.ts';
import { VOTING_TOKEN } from './bodies.ts';

export interface LedgerRow {
	label: string;
	value: string;
}

const setting = (body: Body, key: string): string | undefined => {
	const value = body.settings?.[key];
	return typeof value === 'string' || typeof value === 'number' ? String(value) : undefined;
};

/** How a vote works in this body, from its contract settings. */
export function voteRows(body: Body, memberCount?: number): LedgerRow[] {
	const rows: LedgerRow[] = [];
	if (body.kind === 'tokenVoting') {
		const proposer = setting(body, 'minProposerVotingPower');
		if (proposer !== undefined) {
			rows.push({
				label: 'Who can propose',
				value: BigInt(proposer) === 0n ? 'Anyone' : `Anyone with at least ${formatToken(proposer)} ${VOTING_TOKEN} of voting power`,
			});
		}
		const duration = setting(body, 'minDuration');
		if (duration !== undefined) rows.push({ label: 'How long a vote runs', value: `At least ${formatDuration(duration)}` });
		rows.push({ label: 'Voting power', value: `The ${VOTING_TOKEN} delegated to you when the proposal is created` });
		const support = setting(body, 'supportThreshold');
		if (support !== undefined) rows.push({ label: 'To pass', value: `More than ${formatRatio(support)} of the Yes and No votes are Yes` });
		const participation = setting(body, 'minParticipation');
		if (participation !== undefined) rows.push({ label: 'Turnout needed', value: `At least ${formatRatio(participation)} of all voting power takes part` });
		const mode = setting(body, 'votingMode');
		if (mode !== undefined) {
			rows.push({
				label: 'Changing your vote',
				value: mode === '2' ? 'Allowed until the vote closes' : mode === '1' ? 'Not allowed; a proposal can pass early' : 'Not allowed',
			});
		}
	} else if (body.kind === 'multisig') {
		const min = setting(body, 'minApprovals');
		if (min !== undefined) {
			rows.push({
				label: 'To pass',
				value: memberCount === undefined ? `${min} signers approve` : Number(min) === memberCount ? (memberCount === 2 ? 'Both of its signers approve' : `All ${memberCount} of its signers approve`) : `${min} of its ${memberCount} signers approve`,
			});
		}
		const onlyListed = body.settings?.onlyListed;
		if (typeof onlyListed === 'boolean') rows.push({ label: 'Who can propose', value: onlyListed ? 'Its signers' : 'Anyone' });
	} else if (body.kind === 'admin') {
		rows.push({ label: 'To pass', value: 'Each admin can act alone' });
	}
	return rows;
}

/** One delegate: an account with voting power in a token-voting body. */
export interface DelegateRow {
	member: Member;
	/** Formatted voting power. */
	power: string;
	/** Share of all voting power, as a percentage with one decimal. */
	share: string;
	/** Bar width against the largest delegate, 0 to 100. */
	bar: number;
	/** Who delegated to this account: `Themselves`, `3 holders`, or `Themselves and 2 others`. */
	delegatedBy: string;
}

/** The body's delegates, by voting power, largest first. */
export function delegateRows(body: Body, members: readonly Member[]): DelegateRow[] {
	const memberships = membershipsIn(body, members);
	const weighted = memberships.filter(({ membership }) => BigInt(membership.weight ?? '0') > 0n);
	const total = weighted.reduce((sum, { membership }) => sum + BigInt(membership.weight ?? '0'), 0n);
	const top = weighted.length ? BigInt(weighted[0].membership.weight ?? '0') : 0n;
	return weighted.map(({ member, membership }) => {
		const weight = BigInt(membership.weight ?? '0');
		const address = member.address.toLowerCase();
		const from = memberships.filter(({ membership: m }) => m.delegate?.toLowerCase() === address);
		const self = from.some(({ member: m }) => m.address.toLowerCase() === address);
		const others = from.length - (self ? 1 : 0);
		const delegatedBy = self
			? others === 0
				? 'Themselves'
				: `Themselves and ${others} ${others === 1 ? 'other' : 'others'}`
			: others === 0
				? 'No one'
				: `${others} ${others === 1 ? 'holder' : 'holders'}`;
		return {
			member,
			power: formatToken(weight.toString()),
			share: total === 0n ? '0%' : `${(Number((weight * 10000n) / total) / 100).toLocaleString('en-US', { maximumFractionDigits: 1 })}%`,
			bar: top === 0n ? 0 : Math.max(1, Number((weight * 100n) / top)),
			delegatedBy,
		};
	});
}
