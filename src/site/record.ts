/**
 * Wording for one proposal's page, as the kit's Proposal and Record screens
 * show it: who decides, the result as bars, and a one-line summary of the
 * votes.
 *
 * Plain erasable TypeScript, so Node's type stripping can load it in tests.
 */
import type { Body, Proposal } from '../loaders/governance.ts';
import { formatToken } from '../governance/describe.ts';
import { formatDecimal, type VoteRow } from '../governance/proposal.ts';
import { VOTING_TOKEN } from './bodies.ts';

/** `3 of its 6 signers must approve`, `a vote of SPRB token holders`, `each admin can act alone`. */
export function decidedByLine(body: Pick<Body, 'kind' | 'settings'>, memberCount?: number): string {
	if (body.kind === 'tokenVoting') return `a vote of ${VOTING_TOKEN} token holders`;
	if (body.kind === 'admin') return 'each admin can act alone';
	const min = Number(body.settings?.minApprovals);
	if (body.kind === 'multisig' && Number.isFinite(min) && min > 0) {
		return memberCount === undefined ? `${min} signers must approve` : `${min} of its ${memberCount} signers must approve`;
	}
	return '';
}

export interface Bar {
	label: string;
	value: string;
	/** Share of the counted total, 0 to 100. */
	percent: number;
}

const num = (v: unknown) => (typeof v === 'string' || typeof v === 'number' ? Number(v) : Number.NaN);

/**
 * The result as bars: each Snapshot choice of a legacy vote, or Yes, No and
 * Abstain of a token vote. A multisig tally (approvals) has no bars.
 */
export function tallyBars(proposal: Pick<Proposal, 'tally' | 'source'>): Bar[] {
	const tally = proposal.tally ?? {};
	let rows: { label: string; raw: number; value: string }[];
	if (proposal.source === 'snapshot') {
		rows = Object.entries(tally).flatMap(([label, v]) =>
			Number.isFinite(num(v)) ? [{ label, raw: num(v), value: formatDecimal(String(v)) }] : [],
		);
	} else if (['yes', 'no', 'abstain'].some((k) => tally[k] !== undefined)) {
		rows = (['yes', 'no', 'abstain'] as const).flatMap((k) => {
			const v = tally[k];
			if (typeof v !== 'string' && typeof v !== 'number') return [];
			const value = formatToken(String(v));
			return [{ label: k.charAt(0).toUpperCase() + k.slice(1), raw: Number(value.replace(/,/g, '')), value }];
		});
	} else {
		rows = [];
	}
	const total = rows.reduce((sum, r) => sum + r.raw, 0);
	return rows.map((r) => ({ label: r.label, value: r.value, percent: total > 0 ? Math.round((r.raw / total) * 1000) / 10 : 0 }));
}

/** A multisig's approvals, `{approvals, minApprovals}`, when the tally has them. */
export function approvalsOf(proposal: Pick<Proposal, 'tally'>): { approvals: number; needed?: number } | undefined {
	const tally = proposal.tally ?? {};
	const approvals = num(tally.approvals);
	if (!Number.isFinite(approvals)) return undefined;
	const needed = num(tally.minApprovals);
	return { approvals, needed: Number.isFinite(needed) ? needed : undefined };
}

/** `8 members voted, and all of them voted For.` / `2 signers approved.` */
export function votesLine(votes: readonly VoteRow[]): string {
	const counting = votes.filter((v) => v.counts);
	if (!counting.length) return 'No votes are recorded for this proposal.';
	if (counting.every((v) => v.choice === 'Approved')) {
		return `${counting.length} ${counting.length === 1 ? 'signer' : 'signers'} approved.`;
	}
	const voters = `${counting.length} ${counting.length === 1 ? 'member voted' : 'members voted'}`;
	const choices = new Set(counting.map((v) => v.choice));
	if (choices.size === 1 && counting.length > 1) return `${voters}, and all of them voted ${counting[0].choice}.`;
	return `${voters}.`;
}

/** `Passed. Every vote was For.` for a legacy record's Result line. */
export function resultLine(status: string, votes: readonly VoteRow[]): string {
	const counting = votes.filter((v) => v.counts);
	const choices = new Set(counting.map((v) => v.choice));
	return choices.size === 1 && counting.length > 1 ? `${status}. Every vote was ${counting[0].choice}.` : `${status}.`;
}

/** The Snapshot space of a legacy vote's link, e.g. `superbenefit.eth`. */
export function snapshotSpace(link: string | undefined): string | undefined {
	return link?.match(/#\/([^/?#]+)/)?.[1];
}

/** `0x51cf…774a` */
export function shortHash(hash: string): string {
	return hash.length > 12 ? `${hash.slice(0, 6)}…${hash.slice(-4)}` : hash;
}
