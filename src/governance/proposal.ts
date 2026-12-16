/**
 * The proposal page (docs/PLAN.md §7 Proposal page, R3, R4, R5): which view
 * a proposal gets, its status line, who can vote, its tally, votes, decoded
 * actions and evidence, as pure functions of the server's proposal detail
 * document (a `proposals` entry). The page only lays them out.
 *
 * An open proposal has no tally and no votes: the server archives a proposal
 * once it is finished, and only then records them. Until then the page uses
 * only its end date to say that voting has ended.
 *
 * Votes: every vote and approval the server returns is listed, in the
 * server's order, and only the one marked `current` (each voter's latest)
 * counts. Earlier votes of a voter who voted again (vote replacement) are
 * shown as replaced, so the record stays complete.
 *
 * Plain erasable TypeScript, so Node's type stripping can load it in tests.
 */
import type { Activity, Body, Proposal } from '../loaders/governance.ts';
import { formatToken, memberNoun } from './describe.ts';
import type { Evidence } from './links.ts';

type Action = NonNullable<Proposal['actions']>[number];

/**
 * Which of the three proposal pages (§7) a proposal gets:
 * - `legacy`: a Snapshot proposal, served as is;
 * - `open`: an Aragon proposal with status `OPEN` (not archived yet);
 * - `archived`: an Aragon proposal with its final outcome, which never changes.
 */
export type ProposalView = 'open' | 'archived' | 'legacy';

export function proposalView(proposal: Pick<Proposal, 'source' | 'status'>): ProposalView {
	if (proposal.source === 'snapshot') return 'legacy';
	return (proposal.status ?? 'OPEN').toUpperCase() === 'OPEN' ? 'open' : 'archived';
}

/** What an open proposal whose end date has passed reads, until it is archived. */
export const VOTING_ENDED = 'Voting ended, final record pending';

/** Whether an open proposal's end date has passed at `now` (Unix seconds). */
export function votingEnded(proposal: Pick<Proposal, 'endDate'>, now: number): boolean {
	return proposal.endDate !== undefined && proposal.endDate < now;
}

/** An open proposal's status line at `now`: `Open`, or `Voting ended, final record pending`. */
export function openStatusText(proposal: Pick<Proposal, 'endDate'>, now: number): string {
	return votingEnded(proposal, now) ? VOTING_ENDED : 'Open';
}

/** Who can vote on an open proposal: `6 signers of General Circle can approve this proposal.` */
export function votersLine(body: Pick<Body, 'kind' | 'name'>, count: number): string {
	const noun = count === 1 ? memberNoun(body).replace(/s$/, '') : memberNoun(body);
	const verb = body.kind === 'multisig' ? 'approve' : 'vote on';
	return `${count} ${noun} of ${body.name} can ${verb} this proposal.`;
}

/** One line of a table of labels and values. */
export interface Row {
	label: string;
	value: string;
}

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
	/** The vote's log; none for a legacy Snapshot vote, which was a signed message, not a transaction. */
	evidence?: Evidence;
	/** A legacy Snapshot vote's IPFS CID: the signed vote message. */
	ipfs?: string;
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
			ipfs: a.ipfs,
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

/**
 * The proposal's own on-chain records: its creation, by its proposer, and,
 * once archived as executed, its execution. Times come from the activities,
 * which only an archived proposal has.
 */
export function recordRows(proposal: Pick<Proposal, 'evidence' | 'activities' | 'proposer'>): { label: string; evidence: Evidence; time?: number; member?: string }[] {
	const rows: { label: string; evidence: Evidence; time?: number; member?: string }[] = [];
	const find = (kind: string, e: Evidence) =>
		(proposal.activities ?? []).find((a) => a.kind === kind && a.tx === e.tx && (e.logIndex === undefined || a.logIndex === e.logIndex));
	const { created, executed } = proposal.evidence ?? {};
	if (created) {
		const a = find('created', created);
		rows.push({ label: 'Created', evidence: created, time: a?.time, member: proposal.proposer ?? a?.member.id });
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
