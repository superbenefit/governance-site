/**
 * What a governing body's page shows: how a vote works, and its delegates
 * (token voting). Voting rules are read from the body's contract, so the page
 * never states a number of its own.
 */
import type { Body, Member } from '../loaders/governance.ts';
import { formatDuration, formatRatio, formatToken, membershipsIn } from '../governance/describe.ts';
import { VOTING_TOKEN } from './bodies.ts';

const setting = (body: Body, key: string): string | undefined => {
	const value = body.settings?.[key];
	return typeof value === 'string' || typeof value === 'number' ? String(value) : undefined;
};

/** A token vote's steps, from the contract's settings. A rule the contract doesn't give is left out. */
export function voteSteps(body: Body): { title: string; text: string }[] {
	const minimum = proposerMinimum(body);
	const duration = setting(body, 'minDuration');
	const mode = setting(body, 'votingMode');
	const support = setting(body, 'supportThreshold');
	const participation = setting(body, 'minParticipation');
	return [
		{
			title: 'Propose',
			text: minimum ? `Anyone with at least ${minimum} of voting power can make a proposal.` : 'Anyone can make a proposal.',
		},
		{
			title: 'Vote',
			text: [
				duration === undefined ? '' : `Voting lasts at least ${formatDuration(duration)}.`,
				mode === '2' ? 'You can change your vote until it closes.' : mode === undefined ? '' : "You can't change your vote.",
			]
				.filter(Boolean)
				.join(' '),
		},
		{
			title: 'Pass',
			text: [
				support === undefined ? '' : `More than ${formatRatio(support)} of the Yes and No votes are Yes`,
				participation === undefined ? '' : `at least ${formatRatio(participation)} of all voting power takes part`,
			]
				.filter(Boolean)
				.join(', and ')
				.concat('.'),
		},
		{ title: 'Carry out', text: 'Anyone can carry out a proposal that has passed.' },
	].filter((step) => step.text.length > 1);
}

/** The voting power a token vote asks for before someone can make a proposal, `10,000 SPRB`; undefined when it asks for none. */
export function proposerMinimum(body: Body): string | undefined {
	const minimum = setting(body, 'minProposerVotingPower');
	return minimum === undefined || BigInt(minimum) === 0n ? undefined : `${formatToken(minimum)} ${VOTING_TOKEN}`;
}

/** How many approvals a multisig asks for. */
export function approvalsNeeded(body: Pick<Body, 'settings'>): number | undefined {
	const min = Number(body.settings?.minApprovals);
	return Number.isFinite(min) && min > 0 ? min : undefined;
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
