/**
 * Route caching for the governance pages.
 *
 * Pages are cached in Workers Cache by Astro route caching with the
 * Cloudflare provider (`cache` in astro.config.mjs).
 *
 * - Every governance route gets 12 hours from `routeRules` in
 *   astro.config.mjs, since the server collects data every 12.
 * - An archived or legacy proposal page never changes, so it gets
 *   `ARCHIVE_RULE`: 30 days.
 * - A page that shows an open vote is kept only until the vote ends, so it
 *   never says that voting is open when it isn't.
 * - Error, not-found and "data unavailable" responses are not cached.
 *
 * A page calls `cachePage()` with the results of its live collection calls,
 * which passes the loader's `cacheHint` tags on.
 */
import type { CacheHint, CacheOptions } from 'astro';

/** An archived or legacy proposal page: 30 days. */
export const ARCHIVE_RULE = { maxAge: 2592000 } as const;

/** The governance routes' `maxAge` in astro.config.mjs. */
const ROUTE_MAX_AGE = 43200;

/** The part of `Astro.cache` this module uses. */
export interface CacheSetter {
	set(input: CacheOptions | CacheHint | false): void;
}

/** What `getLiveEntry()` and `getLiveCollection()` return, as far as caching goes. */
export interface LiveResult {
	cacheHint?: CacheHint;
	error?: unknown;
	entry?: { data: object };
	entries?: readonly { data: object }[];
}

/** Seconds until the first open vote among the results ends; Infinity when there is none. */
function untilVoteEnds(results: readonly LiveResult[], now: number): number {
	const left = results
		.flatMap(({ entry, entries = [] }) => (entry ? [entry, ...entries] : entries))
		.map(({ data }) => data as { status?: unknown; endDate?: unknown })
		.filter(({ status }) => status === 'OPEN')
		// The vote has ended when `endDate` is in the past, a second later.
		.map(({ endDate }) => (typeof endDate === 'number' ? endDate + 1 - now : Infinity))
		.filter((seconds) => seconds > 0);
	return Math.min(...left);
}

/**
 * Applies a governance page's caching to `Astro.cache`.
 *
 * - `results`: every live collection result the page rendered from. If any
 *   has an error (server unreachable, not found), the page is not cached at
 *   all, route rule included. Otherwise their `cacheHint`s are passed on.
 * - `archived`: the page is an archived or legacy proposal, cached for
 *   `ARCHIVE_RULE` instead of the route rule.
 */
export function cachePage(cache: CacheSetter, results: readonly LiveResult[], archived = false, now = Math.floor(Date.now() / 1000)): void {
	if (results.some((result) => result.error)) {
		cache.set(false);
		return;
	}
	for (const { cacheHint } of results) {
		if (cacheHint) cache.set(cacheHint);
	}
	if (archived) {
		cache.set(ARCHIVE_RULE);
		return;
	}
	const maxAge = untilVoteEnds(results, now);
	if (maxAge < ROUTE_MAX_AGE) cache.set({ maxAge });
}
