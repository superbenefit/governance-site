/**
 * The proposal page (docs/PLAN.md §7 Proposal page, R3, R4, R5): its status
 * line, tally, votes, decoded actions and evidence, as pure functions of the
 * server's proposal detail document (a `proposals` entry). The page only lays them out.
 *
 * Votes: every vote and approval the server returns is listed, in the
 * server's order, and only the one marked `current` (each voter's latest)
 * counts. Earlier votes of a voter who voted again (vote replacement) are
 * shown as replaced, so the record stays complete.
 *
 * Plain erasable TypeScript, so Node's type stripping can load it in tests.
 */
import type { Activity, Proposal } from '../loaders/governance.ts';
import { formatToken } from './describe.ts';
import type { Evidence } from './links.ts';
import { statusLabel } from './proposals.ts';

type Action = NonNullable<Proposal['actions']>[number];

/** One line of a table of labels and values. */
export interface Row {
	label: string;
	value: string;
}

/** How a passed proposal that cannot be executed is described (§4 Proposal status). */
export const CANNOT_EXECUTE = 'passed, cannot be executed';

/** TokenVoting's vote options (`option` on a vote activity). */
const VOTE_OPTIONS: Record<string, string> = { '1': 'Abstain', '2': 'Yes', '3': 'No' };

/** A decimal string with thousands separators: `117,195.35`. */
export function formatDecimal(value: string): string {
	const match = /^(-?)(\d+)(?:\.(\d+))?$/.exec(value.trim());
	if (!match) return value;
	const [, sign, whole, fraction] = match;
	return `${sign}${BigInt(whole).toLocaleString('en-US')}${fraction ? `.${fraction}` : ''}`;
}

/** Unix seconds as `2026-12-01 14:07 UTC`. */
export function formatTime(seconds: number): string {
	return `${new Date(seconds * 1000).toISOString().slice(0, 16).replace('T', ' ')} UTC`;
}

/** Whether the proposal passed but its execution would revert. */
export function cannotExecute(proposal: Pick<Proposal, 'status' | 'executable'>): boolean {
	return (proposal.status ?? '').toUpperCase() === 'ACCEPTED' && proposal.executable === false;
}

/** `Executed`, `Active`, `Closed`, or `Accepted: passed, cannot be executed`; empty before the first read. */
export function statusText(proposal: Pick<Proposal, 'status' | 'executable'>): string {
	if (cannotExecute(proposal)) return `Accepted: ${CANNOT_EXECUTE}`;
	return statusLabel({ status: proposal.status });
}

const text = (value: unknown): string | undefined =>
	typeof value === 'string' || typeof value === 'number' || typeof value === 'bigint' ? String(value) : undefined;

/**
 * The tally as rows:
 * - multisig `{approvals, minApprovals}`: `Approvals: 1 of 3 needed`;
 * - token voting `{yes, no, abstain}` in token base units: `Yes`, `No`, `Abstain`;
 * - a legacy proposal: each Snapshot choice and its final score, in the server's order.
 */
export function tallyRows(proposal: Pick<Proposal, 'tally' | 'source'>): Row[] {
	const tally = proposal.tally ?? {};
	if (proposal.source !== 'snapshot') {
		const approvals = text(tally.approvals);
		if (approvals !== undefined) {
			const min = text(tally.minApprovals);
			return [{ label: 'Approvals', value: min === undefined ? approvals : `${approvals} of ${min} needed` }];
		}
		if (['yes', 'no', 'abstain'].some((k) => text(tally[k]) !== undefined)) {
			return (['yes', 'no', 'abstain'] as const).flatMap((k) => {
				const v = text(tally[k]);
				return v === undefined ? [] : [{ label: k.charAt(0).toUpperCase() + k.slice(1), value: `${formatToken(v)} voting power` }];
			});
		}
	}
	return Object.entries(tally).flatMap(([label, v]) => {
		const value = text(v);
		return value === undefined ? [] : [{ label, value: formatDecimal(value) }];
	});
}

/** One vote or approval on the page. */
export interface VoteRow {
	/** The voter's CAIP-10 id. */
	member: string;
	/** `Yes`, `No`, `Abstain`, `Approved`, or the Snapshot choice. */
	choice: string;
	/** Voting power, formatted; empty for approvals. */
	weight: string;
	/** Whether this vote counts: the voter's latest one (`current`). */
	counts: boolean;
	time: number;
	/** The vote's log; none for a legacy (off-chain) vote. */
	evidence?: Evidence;
}

/** The proposal's votes and approvals, in the server's order; only `current` ones count. */
export function voteRows(proposal: Pick<Proposal, 'activities' | 'source'>): VoteRow[] {
	const legacy = proposal.source === 'snapshot';
	return (proposal.activities ?? [])
		.filter((a) => a.kind === 'vote' || a.kind === 'approval')
		.map((a) => ({
			member: a.member.id,
			choice: voteChoice(a, legacy),
			weight: voteWeight(a, legacy),
			counts: a.current === true,
			time: a.time,
			evidence: evidenceOf(a),
		}));
}

/** A vote's choice (`Yes`, `No`, `Abstain`, or a legacy vote's Snapshot choice), or `Approved` for an approval. */
export function voteChoice(activity: Pick<Activity, 'kind' | 'option'>, legacy: boolean): string {
	if (activity.kind === 'approval') return 'Approved';
	return legacy ? (activity.option ?? '') : (VOTE_OPTIONS[activity.option ?? ''] ?? activity.option ?? '');
}

/** A vote's voting power, formatted: tokens on-chain, Snapshot's decimal for a legacy vote; empty for an approval. */
export function voteWeight(activity: Pick<Activity, 'weight'>, legacy: boolean): string {
	if (activity.weight === undefined) return '';
	return legacy ? formatDecimal(activity.weight) : formatToken(activity.weight);
}

/** An activity's log, when it has one. */
export function evidenceOf(activity: Pick<Activity, 'tx' | 'logIndex'>): Evidence | undefined {
	return activity.tx ? { tx: activity.tx, logIndex: activity.logIndex } : undefined;
}

/** The proposal's own on-chain records: its creation and, once executed, its execution. */
export function recordRows(proposal: Pick<Proposal, 'evidence' | 'activities'>): { label: string; evidence: Evidence; time?: number; member?: string }[] {
	const rows: { label: string; evidence: Evidence; time?: number; member?: string }[] = [];
	const find = (kind: string, e: Evidence) =>
		(proposal.activities ?? []).find((a) => a.kind === kind && a.tx === e.tx && (e.logIndex === undefined || a.logIndex === e.logIndex));
	const { created, executed } = proposal.evidence ?? {};
	if (created) {
		const a = find('created', created);
		rows.push({ label: 'Created', evidence: created, time: a?.time, member: a?.member.id });
	}
	if (executed) {
		const a = find('executed', executed);
		rows.push({ label: 'Executed', evidence: executed, time: a?.time });
	}
	return rows;
}

/** An action as the page shows it. */
export interface ActionView {
	/** `multisig.addAddresses`, or `Raw call` when the server could not decode it. */
	call: string;
	decoded: boolean;
	to: string;
	/** ETH sent with the call, e.g. `0.5 ETH`; empty when none. */
	value: string;
	args: Row[];
	data: string;
}

/** An argument value as text: arrays one item per line, objects as JSON. */
export function argText(value: unknown): string {
	if (Array.isArray(value)) return value.map(argText).join('\n');
	return text(value) ?? (typeof value === 'boolean' ? String(value) : JSON.stringify(value));
}

/** The decoded actions, in execution order. */
export function actionViews(actions: readonly Action[] = []): ActionView[] {
	return actions.map((a) => {
		const decoded = a.function !== undefined;
		return {
			call: decoded ? (a.contract ? `${a.contract}.${a.function}` : String(a.function)) : 'Raw call',
			decoded,
			to: a.to,
			value: a.value && BigInt(a.value) !== 0n ? `${formatToken(a.value)} ETH` : '',
			args: Object.entries(a.args ?? {}).map(([label, value]) => ({ label, value: argText(value) })),
			data: a.data,
		};
	});
}

/** `declared by the proposer` / `derived from its actions`, for the proposal type line. */
export function typeSourceText(proposal: Pick<Proposal, 'proposalTypeSource'>): string {
	if (proposal.proposalTypeSource === 'declared') return 'declared by the proposer';
	if (proposal.proposalTypeSource === 'derived') return 'derived from its actions';
	return '';
}
