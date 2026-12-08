/**
 * Route caching for the governance pages (docs/PLAN.md §7 Caching).
 *
 * Pages are cached in Workers Cache by Astro route caching with the
 * Cloudflare provider (`cache` in astro.config.mjs). Every governance route
 * gets `ROUTE_RULE` from `routeRules` in astro.config.mjs; a page then calls `cachePage()` with
 * the results of its live collection calls, which passes the loader's
 * `cacheHint` (tags and `lastModified`) on. Every page uses the same rule, so
 * the data-age line and warning are never more than a few minutes old.
 *
 * There is no purge on sync: pages expire within 5 minutes and the server
 * syncs every 15.
 *
 * This module is plain erasable TypeScript so Node's type stripping can load
 * it in tests.
 */
import type { CacheHint, CacheOptions } from 'astro';

/** Every governance route: fresh for 5 minutes, then stale-while-revalidate for 10. */
export const ROUTE_RULE = { maxAge: 300, swr: 600 } as const;

/** The part of `Astro.cache` this module uses. */
export interface CacheSetter {
	set(input: CacheOptions | CacheHint | false): void;
}

/** What `getLiveEntry()` and `getLiveCollection()` return, as far as caching goes. */
export interface LiveResult {
	cacheHint?: CacheHint;
	error?: unknown;
}

/**
 * Applies a governance page's caching to `Astro.cache`.
 *
 * - `results`: every live collection result the page rendered from. Their
 *   `cacheHint`s are passed to `cache.set()`. If any result has an error
 *   (server unreachable, not found), the page is not cached at all, so a
 *   "data unavailable" page or a 404 never stays in the cache.
 */
export function cachePage(cache: CacheSetter, results: readonly LiveResult[]): void {
	if (results.some((result) => result.error)) {
		cache.set(false);
		return;
	}
	for (const { cacheHint } of results) {
		if (cacheHint) cache.set(cacheHint);
	}
}
