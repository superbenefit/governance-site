/** The order, labels and types of proposals, wherever they are shown. */
import type { Proposal } from '../loaders/governance.ts';

/** How a legacy Snapshot proposal is labelled. */
export const LEGACY_LABEL = 'Legacy (Snapshot)';

/** DAOIP-4's proposal types, which the Proposal Policy adopts. */
export const PROPOSAL_TYPES: readonly string[] = [
	'treasury/grant',
	'treasury/budget',
	'treasury/investment',
	'treasury/other',
	'protocol/small-change',
	'protocol/major-change',
	'protocol/other',
	'metagov/small-change',
	'metagov/major-change',
	'metagov/delegate-governance',
	'metagov/spinout',
	'metagov/merger',
	'metagov/other',
];

/**
 * Newest first, by the date a proposal's card shows: when its vote ended, or
 * when it started if it has no end date; proposals with neither last. Ties go
 * by slug, highest number first.
 */
export function sortProposals<T extends Pick<Proposal, 'slug' | 'startDate' | 'endDate'>>(proposals: readonly T[]): T[] {
	const day = (p: T) => p.endDate ?? p.startDate ?? -Infinity;
	return [...proposals].sort(
		(a, b) => day(b) - day(a) || b.slug.localeCompare(a.slug, 'en', { numeric: true, sensitivity: 'base' }),
	);
}

/** The proposal's title, or a note while its metadata is pending. */
export function titleOf(proposal: Pick<Proposal, 'name'>): string {
	return proposal.name ?? 'Title pending (metadata not read yet)';
}
