/**
 * The live counts beside sidebar entries (each body's proposals, All
 * proposals, Open now, Legacy votes, All members), from the proposals,
 * members and bodies a page already loaded.
 *
 * Plain erasable TypeScript, so Node's type stripping can load it in tests.
 */
import type { Body, Member, Proposal } from '../loaders/governance.ts';
import { bodyKeyOf } from './proposals.ts';
import type { SideCounts } from './nav.ts';
import { statusOf } from './status.ts';

export function sideCounts(
	proposals: readonly Proposal[] | undefined,
	members: readonly Member[] | undefined,
	now: number,
	bodies?: readonly Body[],
): SideCounts {
	const counts: SideCounts = {};
	if (proposals) {
		counts.proposals = proposals.length;
		counts.open = proposals.filter((p) => statusOf(p, now).group === 'open').length;
		counts.legacy = proposals.filter((p) => p.source === 'snapshot').length;
		if (bodies) {
			for (const key of ['community', 'dao', 'administration'] as const) {
				counts[key] = proposals.filter((p) => bodyKeyOf(p, bodies) === key).length;
			}
		}
	}
	if (members) counts.members = members.length;
	return counts;
}
