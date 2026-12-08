/**
 * Data age (docs/PLAN.md §7 Data age, R6, §8): how current a governance
 * page's data is, from the server's `status` entry, and the warning shown
 * when the sync has stalled or failed a check.
 *
 * - The line reads "Data as of block N, time": `cursor_block`, the last
 *   finalized block the server has stored, and `synced_at`, when its last
 *   run without an error finished. Every document the page renders from has
 *   the same `asOf`, since the server reads both from its one sync row.
 * - The warning shows when `synced_at` is more than `STALE_AFTER` (2 h) old,
 *   when the server has not synced yet, or when `last_error` is set, whatever
 *   the age. A run with an error does not move `synced_at`, so a failing sync
 *   also ages the data.
 * - When the status itself cannot be read, the line says the data age is
 *   unknown and no warning is shown: nothing says the sync has stalled, and
 *   the page's own data, if any, still came from the server.
 *
 * Age is measured when the page is rendered. A cached page keeps the line and
 * warning it was rendered with (5 minutes, or a day for a settled proposal,
 * whose data no longer changes).
 *
 * Plain erasable TypeScript, so Node's type stripping can load it in tests.
 */
import type { Status } from '../loaders/governance.ts';
import { formatDuration } from './describe.ts';
import { formatTime } from './proposal.ts';

/** Data older than this many seconds gets the warning: 2 hours. */
export const STALE_AFTER = 7200;

/** What the data-age component shows. */
export interface DataAge {
	/** The line: "Data as of block N, time." */
	line: string;
	/** `cursor_block`, when known. */
	block?: number;
	/** `synced_at` in Unix seconds, when known. */
	time?: number;
	/** The warning's sentences; empty when no warning is shown. */
	warnings: string[];
}

/** Whole minutes of an age, as `2 hours 1 minute`; under a minute is `less than a minute`. */
export function formatAge(seconds: number): string {
	const minutes = Math.floor(Math.max(0, seconds) / 60);
	return minutes === 0 ? 'less than a minute' : formatDuration(String(minutes * 60));
}

/**
 * The data age for a page rendered at `now` (Unix seconds), from the status
 * entry's data, or `undefined` when the status could not be read.
 */
export function dataAge(status: Pick<Status, 'cursor_block' | 'synced_at' | 'last_error'> | undefined, now: number): DataAge {
	if (!status) return { line: 'Data age unknown: the sync status is unavailable right now.', warnings: [] };
	const { cursor_block: block, synced_at: time, last_error: lastError } = status;
	const warnings: string[] = [];
	let line: string;
	if (time === undefined) {
		line = 'Data not synced yet.';
		warnings.push('The governance server has not completed a sync yet, so this data may be incomplete.');
	} else {
		line = block === undefined ? `Data as of ${formatTime(time)}.` : `Data as of block ${block}, ${formatTime(time)}.`;
		const age = now - time;
		if (age > STALE_AFTER) warnings.push(`The last successful sync was ${formatAge(age)} ago, so this data may be out of date.`);
	}
	if (lastError) warnings.push(`The last sync reported a problem: ${lastError}`);
	return { line, block, time, warnings };
}
