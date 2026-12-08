/**
 * Route caching for the governance pages (docs/PLAN.md §7 Caching).
 *
 * Pages are cached in Workers Cache by Astro route caching with the
 * Cloudflare provider (`cache` in astro.config.mjs). Every governance route
 * gets `ROUTE_RULE` from `routeRules` in astro.config.mjs; a page then calls `cachePage()` with
 * the results of its live collection calls, which passes the loader's
 * `cacheHint` (tags and `lastModified`) on and gives settled proposals a day.
 *
 * There is no purge on sync: pages expire within 5 minutes and the server
 * syncs every 15.
 *
 * This module is plain erasable TypeScript so Node's type stripping can load
 * it in tests.
 */
import type { CacheHint, CacheOptions } from 'astro';
import type { Proposal } from './loaders/governance.ts';

/** Every governance route: fresh for 5 minutes, then stale-while-revalidate for 10. */
export const ROUTE_RULE = { maxAge: 300, swr: 600 } as const;

/** Settled proposals never change, so their pages are cached for a day. */
export const SETTLED_MAX_AGE = 86400;

/** On-chain statuses that never change again (§4 Proposal status). */
export const SETTLED_STATUSES: readonly string[] = ['EXECUTED', 'EXPIRED', 'REJECTED'];

/** The part of `Astro.cache` this module uses. */
export interface CacheSetter {
	set(input: CacheOptions | CacheHint | false): void;
}

/** What `getLiveEntry()` and `getLiveCollection()` return, as far as caching goes. */
export interface LiveResult {
	cacheHint?: CacheHint;
	error?: unknown;
}

/** The proposal fields that decide whether it is settled. */
export type SettledFields = Pick<Proposal, 'status' | 'source' | 'name'>;

/**
 * Whether a proposal can no longer change: an on-chain proposal that is
 * `EXECUTED`, `EXPIRED` or `REJECTED` and whose metadata has been read, or
 * any legacy Snapshot proposal (static data bundled with the server).
 *
 * A settled proposal whose metadata is still pending (no `name`) is not
 * treated as settled: the server retries the metadata every sync.
 */
export function isSettled(proposal: SettledFields): boolean {
	if (proposal.source === 'snapshot') return true;
	if (proposal.name === undefined) return false;
	return SETTLED_STATUSES.includes((proposal.status ?? '').toUpperCase());
}

/**
 * Applies a governance page's caching to `Astro.cache`.
 *
 * - `results`: every live collection result the page rendered from. Their
 *   `cacheHint`s are passed to `cache.set()`. If any result has an error
 *   (server unreachable, not found), the page is not cached at all, so a
 *   "data unavailable" page or a 404 never stays in the cache.
 * - `proposal`: on a proposal page, the proposal; when it is settled, the
 *   page's max-age becomes `SETTLED_MAX_AGE`. Otherwise the route rule's
 *   max-age (300 s) stays.
 */
export function cachePage(cache: CacheSetter, results: readonly LiveResult[], proposal?: SettledFields): void {
	if (results.some((result) => result.error)) {
		cache.set(false);
		return;
	}
	for (const { cacheHint } of results) {
		if (cacheHint) cache.set(cacheHint);
	}
	if (proposal && isSettled(proposal)) cache.set({ maxAge: SETTLED_MAX_AGE });
}
