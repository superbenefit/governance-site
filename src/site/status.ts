/**
 * How the site words a proposal's state: a status pill (its tone), a label and the filter group it falls in.
 *
 * - An open Aragon proposal is "Open" until its end date, then "Voting ended,
 *   result pending" until the server archives it with its outcome.
 * - An archived Aragon proposal: EXECUTED is "Carried out", ACCEPTED is
 *   "Passed", REJECTED and EXPIRED are "Not passed".
 * - A legacy Snapshot proposal (status `closed`) is "Passed" when its final
 *   tally has more For (or Approve, or Yes) than Against (or Reject, or No),
 *   "Not passed" when it has fewer, and "Closed" when the tally can't tell.
 */
import type { Proposal } from '../loaders/governance.ts';
import { votingEnded } from '../governance/proposal.ts';

/** The status filter's groups, in the order the filter lists them. */
export const STATUS_GROUPS = [
	{ key: 'open', label: 'Open' },
	{ key: 'ended', label: 'Voting ended' },
	{ key: 'passed', label: 'Carried out or passed' },
	{ key: 'failed', label: 'Not passed' },
] as const;

export type StatusGroup = (typeof STATUS_GROUPS)[number]['key'] | 'closed';

export interface StatusView {
	label: string;
	/** The status pill's tone: active, pending, passed, failed or legacy. */
	tone: 'active' | 'pending' | 'passed' | 'failed' | 'legacy';
	group: StatusGroup;
}

const YES = ['for', 'approve', 'yes'];
const NO = ['against', 'reject', 'no'];

function sumOf(tally: Record<string, unknown>, names: readonly string[]): number | undefined {
	let found = false;
	let sum = 0;
	for (const [label, value] of Object.entries(tally)) {
		if (!names.includes(label.trim().toLowerCase())) continue;
		const n = Number(value);
		if (!Number.isFinite(n)) return undefined;
		found = true;
		sum += n;
	}
	return found ? sum : undefined;
}

/** A legacy proposal's result from its final Snapshot tally: passed, not passed, or unknown. */
export function legacyResult(tally: Proposal['tally']): 'passed' | 'failed' | undefined {
	const yes = sumOf(tally ?? {}, YES);
	const no = sumOf(tally ?? {}, NO);
	if (yes === undefined || no === undefined || yes === no) return undefined;
	return yes > no ? 'passed' : 'failed';
}

export function statusOf(proposal: Pick<Proposal, 'source' | 'status' | 'endDate' | 'tally'>, now: number): StatusView {
	if (proposal.source === 'snapshot') {
		const result = legacyResult(proposal.tally);
		if (result === 'passed') return { label: 'Passed', tone: 'passed', group: 'passed' };
		if (result === 'failed') return { label: 'Not passed', tone: 'failed', group: 'failed' };
		return { label: 'Closed', tone: 'legacy', group: 'closed' };
	}
	const status = (proposal.status ?? 'OPEN').toUpperCase();
	switch (status) {
		case 'OPEN':
			return votingEnded(proposal, now)
				? { label: 'Voting ended, result pending', tone: 'pending', group: 'ended' }
				: { label: 'Open', tone: 'active', group: 'open' };
		case 'EXECUTED':
			return { label: 'Carried out', tone: 'passed', group: 'passed' };
		case 'ACCEPTED':
			return { label: 'Passed', tone: 'passed', group: 'passed' };
		case 'REJECTED':
		case 'EXPIRED':
			return { label: 'Not passed', tone: 'failed', group: 'failed' };
		default:
			return { label: status.charAt(0) + status.slice(1).toLowerCase(), tone: 'legacy', group: 'closed' };
	}
}

const DATE = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
const DAY = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });

/** Unix seconds as `Dec 9, 2026` (UTC). */
export function formatDate(seconds: number): string {
	return DATE.format(new Date(seconds * 1000));
}

/** Two dates as `Jul 5 to 8, 2023`, `Nov 30 to Dec 9, 2026` or `Dec 30, 2022 to Jan 2, 2023`. */
export function formatRange(start: number, end: number): string {
	const a = new Date(start * 1000);
	const b = new Date(end * 1000);
	if (a.getUTCFullYear() !== b.getUTCFullYear()) return `${formatDate(start)} to ${formatDate(end)}`;
	if (a.getUTCMonth() === b.getUTCMonth()) {
		if (a.getUTCDate() === b.getUTCDate()) return formatDate(start);
		return `${DAY.format(a)} to ${b.getUTCDate()}, ${b.getUTCFullYear()}`;
	}
	return `${DAY.format(a)} to ${formatDate(end)}`;
}

/**
 * The date a proposal card shows: for an open proposal, when voting ends or
 * ended (`Ended Dec 9, 2026`); for a finished one, when it opened, because a
 * multisig can carry a proposal out before its end date; for a Snapshot vote,
 * the day voting closed.
 */
export function cardDate(proposal: Pick<Proposal, 'source' | 'status' | 'startDate' | 'endDate'>, now: number): string {
	const open = proposal.source !== 'snapshot' && (proposal.status ?? 'OPEN').toUpperCase() === 'OPEN';
	const day = proposal.endDate ?? proposal.startDate;
	if (day === undefined) return '';
	if (open && proposal.endDate !== undefined) return `${proposal.endDate < now ? 'Ended' : 'Ends'} ${formatDate(proposal.endDate)}`;
	return proposal.source === 'snapshot' || proposal.startDate === undefined ? formatDate(day) : `Opened ${formatDate(proposal.startDate)}`;
}
