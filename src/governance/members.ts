/**
 * The member list and member pages (docs/PLAN.md §7 Member page, R2, R4): who
 * belongs to each body, each membership with its evidence, a token holder's
 * voting power beside its balance and delegate, and the member's votes from
 * the `activities` collection, as pure functions of the server's documents.
 *
 * - `/members/directory/[address]` is the member's checksummed address (`memberPath()`
 *   in links.ts); the loader also matches any letter case and the CAIP-10 id.
 * - The list shows members with an ENS name first, by name, then the rest by
 *   address.
 * - A member's votes are newest first. Every vote and approval is listed,
 *   and one the member replaced later is marked as not counting, as on the
 *   proposal page.
 *
 * Plain erasable TypeScript, so Node's type stripping can load it in tests.
 */
import type { Activity, Body, Member } from '../loaders/governance.ts';
import { bodyKey } from '../loaders/governance.ts';
import { formatToken } from './describe.ts';
import { addressOf, bodyPath, proposalPath, shortAddress } from './links.ts';
import { siteBody } from '../site/bodies.ts';
import type { Evidence } from './links.ts';
import { evidenceOf, voteChoice, voteWeight } from './proposal.ts';

type Membership = Member['memberships'][number];

/** The roles the server reports, in the order the list counts them. */
export const ROLES: readonly string[] = ['admin', 'signer', 'holder'];

const ROLE_LABELS: Record<string, [one: string, many: string]> = {
	admin: ['Admin', 'admins'],
	signer: ['Signer', 'signers'],
	holder: ['Token holder', 'token holders'],
};

/** `Admin`, `Signer`, `Token holder`; another role as the server gives it. */
export function roleLabel(role: string): string {
	return ROLE_LABELS[role]?.[0] ?? role;
}

/** `admins`, `signers`, `token holders`. */
export function roleNoun(role: string): string {
	return ROLE_LABELS[role]?.[1] ?? `${role}s`;
}

/** The member's ENS name, or else its checksummed address. */
export function memberLabel(member: Pick<Member, 'address' | 'ensName'>): string {
	return member.ensName || member.address;
}

/** Members with an ENS name first, by name, then the others by address. */
export function sortMembers<T extends Pick<Member, 'address' | 'ensName'>>(members: readonly T[]): T[] {
	const key = (m: T) => (m.ensName ? `0:${m.ensName.toLowerCase()}` : `1:${m.address.toLowerCase()}`);
	return [...members].sort((a, b) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0));
}

/** How many members hold each role, in ROLES order, then any other role; a member of two bodies counts in each. */
export function roleCounts(members: readonly Pick<Member, 'memberships'>[]): { role: string; count: number }[] {
	const counts = new Map<string, Set<number>>();
	members.forEach((m, i) => {
		for (const ms of m.memberships) {
			if (!counts.has(ms.role)) counts.set(ms.role, new Set());
			counts.get(ms.role)?.add(i);
		}
	});
	const order = [...ROLES, ...[...counts.keys()].filter((r) => !ROLES.includes(r))];
	return order.flatMap((role) => (counts.has(role) ? [{ role, count: counts.get(role)?.size ?? 0 }] : []));
}

/** `61 members: 2 admins, 8 signers, 57 token holders.` */
export function countLine(members: readonly Pick<Member, 'memberships'>[]): string {
	const parts = roleCounts(members).map(({ role, count }) => `${count} ${count === 1 ? roleLabel(role).toLowerCase() : roleNoun(role)}`);
	const total = `${members.length} ${members.length === 1 ? 'member' : 'members'}`;
	return parts.length ? `${total}: ${parts.join(', ')}.` : `${total}.`;
}

/** A token holder's delegate. */
export interface DelegateView {
	/** The delegate's checksummed address. */
	address: string;
	/** The holder delegated to itself. */
	self: boolean;
}

/** One membership as the pages show it. */
export interface MembershipView {
	/** The body's CAIP-10 id. */
	body: string;
	/** The body's name, or a short address when the bodies document does not have it. */
	bodyName: string;
	/** The body's page on this site (`/community/`, `/dao/`, `/administration/`). */
	bodyHref: string;
	role: string;
	roleLabel: string;
	/** Token holders only: voting power, balance (formatted tokens) and delegate; undefined when not reported. */
	weight?: string;
	balance?: string;
	/** Token holders only: undefined when the holder never delegated. */
	delegate?: DelegateView;
	evidence: Evidence;
}

/** Whether the membership carries token-holder fields. */
export function isTokenHolding(membership: Pick<Membership, 'role' | 'weight' | 'balance'>): boolean {
	return membership.role === 'holder' || membership.weight !== undefined || membership.balance !== undefined;
}

/** The member's memberships, in the server's order (body order), with body names from the bodies document when it loaded. */
export function membershipViews(member: Pick<Member, 'address' | 'memberships'>, bodies: readonly Body[] = []): MembershipView[] {
	const byId = new Map(bodies.map((b) => [b.id.toLowerCase(), b]));
	return member.memberships.map((ms) => {
		const body = byId.get(ms.body.toLowerCase());
		return {
			body: ms.body,
			bodyName: body ? siteBody(body).name : shortAddress(ms.body),
			bodyHref: body ? siteBody(body).path : bodyPath(addressOf(ms.body).toLowerCase()),
			role: ms.role,
			roleLabel: roleLabel(ms.role),
			weight: ms.weight === undefined ? undefined : formatToken(ms.weight),
			balance: ms.balance === undefined ? undefined : formatToken(ms.balance),
			delegate:
				ms.delegate === undefined
					? undefined
					: { address: ms.delegate, self: ms.delegate.toLowerCase() === member.address.toLowerCase() },
			evidence: ms.evidence,
		};
	});
}

/** One of the member's votes or approvals. */
export interface MemberVoteRow {
	/** The activity id. */
	id: string;
	/** The proposal's slug and its page. */
	slug: string;
	proposalHref: string;
	kind: 'vote' | 'approval';
	/** `Yes`, `No`, `Abstain`, `Approved`, or a legacy vote's Snapshot choice. */
	choice: string;
	/** Voting power, formatted; empty for an approval. */
	weight: string;
	/** Whether this vote counts: the member's latest on that proposal (`current`). */
	counts: boolean;
	time: number;
	/** A legacy Snapshot vote: a signed message stored on IPFS, not a transaction. */
	legacy: boolean;
	evidence?: Evidence;
	/** A legacy vote's IPFS CID: the signed vote message. */
	ipfs?: string;
}

/** Whether the activity is a vote or an approval. */
export function isVote(activity: Pick<Activity, 'kind'>): activity is Pick<Activity, 'kind'> & { kind: 'vote' | 'approval' } {
	return activity.kind === 'vote' || activity.kind === 'approval';
}

/**
 * The votes and approvals among `activities` whose member is `member` (an
 * address or CAIP-10 id), newest first; activities at the same time keep the
 * server's order.
 */
export function memberVotes(activities: readonly Activity[], member: string): MemberVoteRow[] {
	const address = addressOf(member).toLowerCase();
	return activities
		.filter((a) => isVote(a) && addressOf(a.member.id).toLowerCase() === address)
		.map((a, i) => ({ a, i }))
		.sort((x, y) => y.a.time - x.a.time || x.i - y.i)
		.map(({ a }) => {
			// A legacy Snapshot vote is a signed message, not a transaction: it has no tx or block.
			const legacy = !a.tx;
			return {
				id: a.id,
				slug: a.proposal.slug,
				proposalHref: proposalPath(a.proposal.slug),
				kind: a.kind as 'vote' | 'approval',
				choice: voteChoice(a, legacy),
				weight: voteWeight(a, legacy),
				counts: a.current === true,
				time: a.time,
				legacy,
				evidence: evidenceOf(a),
				ipfs: a.ipfs,
			};
		});
}
