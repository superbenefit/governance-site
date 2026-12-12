/**
 * Route caching for the governance pages (docs/PLAN.md §7 Caching).
 *
 * Pages are cached in Workers Cache by Astro route caching with the
 * Cloudflare provider (`cache` in astro.config.mjs).
 *
 * - Every governance route gets `ROUTE_RULE` from `routeRules` in
 *   astro.config.mjs: 12 hours, since the server collects data every 12.
 * - An archived or legacy proposal page never changes, so it gets
 *   `ARCHIVE_RULE`: 30 days.
 * - Error, not-found and "data unavailable" responses are not cached.
 *
 * A page calls `cachePage()` with the results of its live collection calls,
 * which passes the loader's `cacheHint` tags on.
 *
 * This module is plain erasable TypeScript so Node's type stripping can load
 * it in tests.
 */
import type { CacheHint, CacheOptions } from 'astro';

/** Every governance route: 12 hours. */
export const ROUTE_RULE = { maxAge: 43200 } as const;

/** An archived or legacy proposal page: 30 days. */
export const ARCHIVE_RULE = { maxAge: 2592000 } as const;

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
 * - `results`: every live collection result the page rendered from. If any
 *   has an error (server unreachable, not found), the page is not cached at
 *   all, route rule included. Otherwise their `cacheHint`s are passed on.
 * - `archived`: the page is an archived or legacy proposal, cached for
 *   `ARCHIVE_RULE` instead of the route rule.
 */
export function cachePage(cache: CacheSetter, results: readonly LiveResult[], archived = false): void {
	if (results.some((result) => result.error)) {
		cache.set(false);
		return;
	}
	for (const { cacheHint } of results) {
		if (cacheHint) cache.set(cacheHint);
	}
	if (archived) cache.set(ARCHIVE_RULE);
}
