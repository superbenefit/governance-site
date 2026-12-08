/**
 * The proposal list (docs/PLAN.md §7 Proposal list, R3, R9): its filter
 * form, the loader filter it maps to, the row order and the labels.
 *
 * The filters are a plain GET form, so they work without JavaScript:
 * `/proposals/?body=gcp&status=EXECUTED&type=treasury/grant`. Every parameter
 * is optional and an empty value means "any".
 * - `body`: a body's entry id (`gcp`, `sbp`, `admin`, or the lowercase address
 *   while its metadata is pending), or `off-chain` for the legacy Snapshot
 *   proposals, which have no body. Body keys are letters and digits or an
 *   address, so `off-chain` can never be one.
 * - `status`: a status as the server sends it (`EXECUTED`, `closed`, …),
 *   matched case-insensitively by the loader.
 * - `type`: a DAOIP-4 proposal type, matched exactly.
 *
 * Plain erasable TypeScript, so Node's type stripping can load it in tests.
 */
import type { Body, Proposal, ProposalFilter } from '../loaders/governance.ts';
import { bodyKey } from '../loaders/governance.ts';
import { shortAddress } from './links.ts';

/** The `body` value that selects the legacy Snapshot proposals. */
export const LEGACY_BODY = 'off-chain';

/** How a legacy Snapshot proposal is labelled. */
export const LEGACY_LABEL = 'Legacy (off-chain)';

/** The query parameters of the filter form, in form order. */
export const QUERY_PARAMS = ['body', 'status', 'type'] as const;

/** On-chain statuses (§4 Proposal status), then Snapshot's final state. */
export const PROPOSAL_STATUSES: readonly string[] = [
	'PENDING',
	'ACTIVE',
	'EXECUTABLE',
	'ACCEPTED',
	'EXECUTED',
	'EXPIRED',
	'REJECTED',
	'closed',
];

/** DAOIP-4's proposal types, which the Proposal Policy adopts (§4 Proposal type). */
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

/** The submitted filter values; an empty string means "any". */
export interface ProposalQuery {
	body: string;
	status: string;
	type: string;
}

/** One `<option>` of a filter control. */
export interface FilterOption {
	value: string;
	label: string;
}

/** The filter values in a request's query string. */
export function parseProposalQuery(params: URLSearchParams): ProposalQuery {
	const value = (name: string) => (params.get(name) ?? '').trim();
	return { body: value('body'), status: value('status'), type: value('type') };
}

/** Whether any filter is set. */
export function isFiltered(query: ProposalQuery): boolean {
	return QUERY_PARAMS.some((name) => query[name] !== '');
}

/** The loader filter for `getLiveCollection('proposals', filter)`. */
export function proposalFilter(query: ProposalQuery): ProposalFilter {
	const filter: ProposalFilter = {};
	if (query.body === LEGACY_BODY) filter.source = 'snapshot';
	else if (query.body) filter.body = query.body;
	if (query.status) filter.status = query.status;
	if (query.type) filter.type = query.type;
	return filter;
}

/** Newest first by start date; proposals without one last; then by slug, highest number first. */
export function sortProposals<T extends Pick<Proposal, 'slug' | 'startDate'>>(proposals: readonly T[]): T[] {
	return [...proposals].sort(
		(a, b) =>
			(b.startDate ?? -Infinity) - (a.startDate ?? -Infinity) ||
			b.slug.localeCompare(a.slug, 'en', { numeric: true, sensitivity: 'base' }),
	);
}

/** `Executed`, `Closed`, … ; an empty string while the status has not been read. */
export function statusLabel(proposal: Pick<Proposal, 'status' | 'executable'>): string {
	const status = proposal.status ?? '';
	if (!status) return '';
	const label = status.charAt(0).toUpperCase() + status.slice(1).toLowerCase();
	return status.toUpperCase() === 'ACCEPTED' && proposal.executable === false ? `${label}, cannot be executed` : label;
}

/** The proposal's title, or a note while its metadata is pending. */
export function titleOf(proposal: Pick<Proposal, 'name'>): string {
	return proposal.name ?? 'Title pending (metadata not read yet)';
}

/** The proposal's DAOIP-4 type, or an empty string when it has none. */
export function typeOf(proposal: Pick<Proposal, 'proposal-type'>): string {
	return proposal['proposal-type'] ?? '';
}

/** Body names by lowercase CAIP-10 id. */
export function bodyNames(bodies: readonly Body[]): Map<string, string> {
	return new Map(bodies.map((b) => [b.id.toLowerCase(), b.name]));
}

/** `General Circle`, `Legacy (off-chain)`, or a short address for a body not in the bodies document. */
export function bodyLabel(proposal: Pick<Proposal, 'source' | 'body'>, names: ReadonlyMap<string, string>): string {
	if (proposal.source === 'snapshot' || !proposal.body) return LEGACY_LABEL;
	return names.get(proposal.body.toLowerCase()) ?? shortAddress(proposal.body);
}

/** Options with the submitted value added when it is not one of them, so the form shows it. */
function withCurrent(options: FilterOption[], current: string, exact = false): FilterOption[] {
	if (!current || options.some((o) => isSelected(o, current, exact))) return options;
	return [...options, { value: current, label: current }];
}

/** The body control: every body, then the legacy proposals. */
export function bodyOptions(bodies: readonly Body[], current = ''): FilterOption[] {
	const options = bodies.map((b) => ({ value: bodyKey(b), label: b.name }));
	options.push({ value: LEGACY_BODY, label: LEGACY_LABEL });
	return withCurrent(options, current);
}

/** The status control. */
export function statusOptions(current = ''): FilterOption[] {
	const options = PROPOSAL_STATUSES.map((value) => ({
		value,
		label: value === 'closed' ? 'Closed (legacy)' : statusLabel({ status: value }),
	}));
	return withCurrent(options, current);
}

/** The proposal type control. */
export function typeOptions(current = ''): FilterOption[] {
	return withCurrent(
		PROPOSAL_TYPES.map((value) => ({ value, label: value })),
		current,
		true,
	);
}

/**
 * Whether an option is the submitted value. Bodies and statuses compare
 * case-insensitively, as the loader matches them; types exactly (`exact`).
 */
export function isSelected(option: FilterOption, current: string, exact = false): boolean {
	if (current === '') return false;
	return exact ? option.value === current : option.value.toLowerCase() === current.toLowerCase();
}
