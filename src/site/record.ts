/**
 * Wording for one proposal's page: who decides, the result, what the
 * proposal changed, and a one-line summary of the votes.
 */
import type { Body, Proposal } from '../loaders/governance.ts';
import { formatToken } from '../governance/describe.ts';
import { addressOf } from '../governance/links.ts';
import { formatDecimal, type VoteRow } from '../governance/proposal.ts';
import { SITE_BODIES, siteBodyOf } from './bodies.ts';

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

/** `It passed with 3 approvals. It needed 3.`, in two parts, for a multisig's result. */
export function approvalsResult({ approvals, needed }: { approvals: number; needed?: number }, passed: boolean): { result: string; rule: string } {
	const given = `${approvals} ${approvals === 1 ? 'approval' : 'approvals'}`;
	return {
		result: passed ? `It passed with ${given}.` : `It didn't pass. It had ${given}.`,
		rule: needed === undefined ? '' : `It needed ${needed}.`,
	};
}

/** One thing a proposal changed, as a sentence around the accounts it names: `Added` … `as a signer of the General Circle.` */
export interface Change {
	before: string;
	accounts: readonly string[];
	after: string;
}

const addressList = (value: unknown): string[] => (Array.isArray(value) ? value : [value]).filter((v): v is string => typeof v === 'string');

/**
 * What a proposal's calls changed, in words, for the calls this site knows:
 * signers added and removed, a governing body set up, and an admin added.
 * `others` counts the calls that are left, which the page lists in full.
 */
export function changesOf(actions: NonNullable<Proposal['actions']>, bodies: readonly Body[]): { changes: Change[]; others: number } {
	const changes: Change[] = [];
	const admin = SITE_BODIES.find((b) => b.key === 'admin')?.address;
	const nameOf = (id: string) => {
		const name = siteBodyOf(id, bodies)?.name;
		return name === 'General Circle' ? 'the General Circle' : name;
	};
	for (const { function: call, to, args = {} } of actions) {
		const body = nameOf(to);
		if (call === 'addAddresses' && body) changes.push({ before: 'Added', accounts: addressList(args._members), after: `as a signer of ${body}.` });
		else if (call === 'removeAddresses' && body) changes.push({ before: 'Removed', accounts: addressList(args._members), after: `as a signer of ${body}.` });
		else if (call === 'applyInstallation') {
			const plugin = (args._params as { plugin?: unknown } | undefined)?.plugin;
			const installed = typeof plugin === 'string' ? nameOf(plugin) : undefined;
			if (installed) changes.push({ before: `Set up the contract for ${installed}.`, accounts: [], after: '' });
		} else if (call === 'grant' && typeof args._where === 'string' && addressOf(args._where).toLowerCase() === admin) {
			changes.push({ before: 'Made', accounts: addressList(args._who), after: 'an admin.' });
		}
	}
	return { changes, others: actions.length - changes.length };
}

/** The Snapshot space of a legacy vote's link, e.g. `superbenefit.eth`. */
export function snapshotSpace(link: string | undefined): string | undefined {
	return link?.match(/#\/([^/?#]+)/)?.[1];
}

/** `0x51cf…774a` */
export function shortHash(hash: string): string {
	return hash.length > 12 ? `${hash.slice(0, 6)}…${hash.slice(-4)}` : hash;
}
