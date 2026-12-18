/**
 * The proposal list: body and status dropdowns, a
 * text search, and two sections, on-chain proposals and legacy Snapshot
 * votes. The list page loads every proposal once (the API has no paging) and
 * filters here, so the body options can show counts.
 *
 * Query parameters, all optional, from a GET form or a plain link:
 * - `body`: a site body key (`sbp`, `cell`, `gcp`, `admin`) or `legacy`.
 *   The old site's `off-chain` still means `legacy`, and the server's own
 *   keys still find their body.
 * - `status`: `open`, `ended`, `passed` or `failed` (STATUS_GROUPS).
 * - `q`: words to find in the slug, title and summary.
 * - `all=1`: show every legacy vote instead of the first few.
 */
import type { Body, Proposal } from '../loaders/governance.ts';
import { sortProposals, titleOf } from '../governance/proposals.ts';
import { SITE_BODIES, siteBodyOf } from './bodies.ts';
import { STATUS_GROUPS, statusOf, type StatusGroup } from './status.ts';

export const LEGACY = 'legacy';

/** Legacy votes shown before "Show more" when no filter is on. */
export const LEGACY_PREVIEW = 4;

export interface ListQuery {
	body: string;
	status: string;
	q: string;
	all: boolean;
}

const BODY_KEYS = new Set([...SITE_BODIES.flatMap((b) => [b.key, ...b.aliases]), LEGACY]);
const STATUS_KEYS = new Set<string>(STATUS_GROUPS.map((g) => g.key));

/** The query from the URL; unknown values are ignored. */
export function parseListQuery(params: URLSearchParams): ListQuery {
	let body = (params.get('body') ?? '').trim().toLowerCase();
	if (body === 'off-chain') body = LEGACY;
	const known = SITE_BODIES.find((b) => b.aliases.includes(body));
	if (known) body = known.key;
	if (!BODY_KEYS.has(body)) body = '';
	const status = (params.get('status') ?? '').trim().toLowerCase();
	return {
		body,
		status: STATUS_KEYS.has(status) ? status : '',
		q: (params.get('q') ?? '').trim().slice(0, 200),
		all: params.get('all') === '1',
	};
}

export function isFiltered(query: ListQuery): boolean {
	return query.body !== '' || query.status !== '' || query.q !== '';
}

/** A proposal's site body key, or `legacy`. */
export function bodyKeyOf(proposal: Pick<Proposal, 'source' | 'body'>, bodies: readonly Body[]): string {
	if (proposal.source === 'snapshot') return LEGACY;
	return siteBodyOf(proposal.body, bodies)?.key ?? '';
}

/** The body name a card shows: the site's name, or `Legacy`. */
export function bodyNameOf(proposal: Pick<Proposal, 'source' | 'body'>, bodies: readonly Body[]): string {
	if (proposal.source === 'snapshot') return 'Legacy';
	return siteBodyOf(proposal.body, bodies)?.name ?? 'Unknown body';
}

/** Whether the words of `q` all appear in the proposal's slug, title or summary. */
export function matchesText(proposal: Pick<Proposal, 'slug' | 'name' | 'summary'>, q: string): boolean {
	const words = q.toLowerCase().split(/\s+/).filter(Boolean);
	if (!words.length) return true;
	const text = `${proposal.slug} ${titleOf(proposal)} ${proposal.summary ?? ''}`.toLowerCase();
	return words.every((w) => text.includes(w));
}

/** Newest first, by the date each card shows. */
export const newestFirst = sortProposals;

/** One option in a filter dropdown. `value` is the query parameter's value; '' means no filter. */
export interface FilterOption {
	value: string;
	label: string;
	count?: number;
}

/** The body options, with how many proposals each would show given the other filters. */
export function bodyOptions(proposals: readonly Proposal[], bodies: readonly Body[], query: ListQuery, now: number): FilterOption[] {
	const pool = proposals.filter((p) => matchesText(p, query.q) && (!query.status || statusOf(p, now).group === query.status));
	const count = (key: string) => pool.filter((p) => bodyKeyOf(p, bodies) === key).length;
	return [
		{ value: '', label: 'All bodies', count: pool.length },
		...SITE_BODIES.filter((b) => b.featured).map((b) => ({ value: b.key, label: b.name, count: count(b.key) })),
		{ value: LEGACY, label: 'Legacy', count: count(LEGACY) },
		...SITE_BODIES.filter((b) => !b.featured).map((b) => ({ value: b.key, label: b.name, count: count(b.key) })),
	];
}

/** The status options. */
export function statusOptions(): FilterOption[] {
	return [{ value: '', label: 'Any status' }, ...STATUS_GROUPS.map((g) => ({ value: g.key, label: g.label }))];
}

/** The proposals the query selects, newest first, split into on-chain and legacy. */
export function selectProposals(proposals: readonly Proposal[], bodies: readonly Body[], query: ListQuery, now: number) {
	const picked = newestFirst(
		proposals.filter(
			(p) =>
				matchesText(p, query.q) &&
				(!query.body || bodyKeyOf(p, bodies) === query.body) &&
				(!query.status || statusOf(p, now).group === (query.status as StatusGroup)),
		),
	);
	return {
		onChain: picked.filter((p) => p.source !== 'snapshot'),
		legacy: picked.filter((p) => p.source === 'snapshot'),
	};
}

/** `/proposals/?…&all=1`: the same filters, every legacy vote shown. */
export function showAllHref(query: ListQuery): string {
	const params = new URLSearchParams();
	if (query.q) params.set('q', query.q);
	if (query.body) params.set('body', query.body);
	if (query.status) params.set('status', query.status);
	params.set('all', '1');
	return `/proposals/?${params}#legacy`;
}

/** The years of a set of proposals, `2022 to 2023` or `2023`. */
export function yearSpan(proposals: readonly Pick<Proposal, 'startDate'>[]): string {
	const years = proposals.map((p) => p.startDate).filter((d): d is number => d !== undefined).map((d) => new Date(d * 1000).getUTCFullYear());
	if (!years.length) return '';
	const lo = Math.min(...years);
	const hi = Math.max(...years);
	return lo === hi ? String(lo) : `${lo} to ${hi}`;
}

/** The month the earliest of a set of proposals opened, `November 2026`. */
export function firstMonth(proposals: readonly Pick<Proposal, 'startDate'>[]): string {
	const dates = proposals.map((p) => p.startDate).filter((d): d is number => d !== undefined);
	if (!dates.length) return '';
	return new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(Math.min(...dates) * 1000));
}
