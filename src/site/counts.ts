/**
 * The live counts beside sidebar entries (Proposals, Member directory), from
 * the proposals and members a page already loaded.
 */
import type { Member, Proposal } from '../loaders/governance.ts';
import type { SideCounts } from './nav.ts';

export function sideCounts(proposals: readonly Proposal[] | undefined, members: readonly Member[] | undefined): SideCounts {
	const counts: SideCounts = {};
	if (proposals) counts.proposals = proposals.length;
	if (members) counts.members = members.length;
	return counts;
}
