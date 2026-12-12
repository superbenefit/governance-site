/**
 * The names and addresses this site gives SuperBenefit's governing bodies.
 *
 * The server names bodies from their on-chain metadata, which doesn't match
 * the names SuperBenefit uses. The site matches each body by its plugin
 * contract address and shows the name below:
 *
 * - SuperBenefit Community: the token-voting body. The governance repository's
 *   Voting Policy calls it "Community Governance".
 * - SuperBenefit DAO: the operational body, a 2 of 2 multisig. SuperBenefit
 *   DAO LLC is the operational governance body; the Voting Policy calls it
 *   "Operational Governance". The server has no slug for it yet.
 * - General Circle: the 3 of 6 multisig.
 * - Admin: the Aragon admin plugin, listed for reference and not featured.
 *
 * A body the server adds later that isn't listed here keeps the server's name
 * and its server key (`bodyKey()`), and links to the home page.
 *
 * Plain erasable TypeScript, so Node's type stripping can load it in tests.
 */
import type { Body } from '../loaders/governance.ts';
import { bodyKey } from '../loaders/governance.ts';
import { addressOf } from '../governance/links.ts';

export interface SiteBody {
	/** The key in the site's filters: ?body=community. */
	key: string;
	name: string;
	/** The body's page: /community/, /dao/, /administration/. */
	path: string;
	/** Its one-word name in the header and the sidebar. */
	section: string;
	/** The body's plugin contract, lowercase. */
	address: string;
	/** Shown on the home page and in the sidebar. Admin is reference only. */
	featured: boolean;
	/** Older keys that still find the body: the server's slug, and the old site keys. */
	aliases: readonly string[];
	/**
	 * What the body decides, in one plain sentence. Each comes from the
	 * governance repository: CONTRIBUTING.md ("Understanding SuperBenefit's
	 * Governance Structure") for the Community and the DAO, and the General
	 * Circle Policy ("Purpose") for the General Circle.
	 */
	purpose?: string;
}

export const SITE_BODIES: readonly SiteBody[] = [
	{
		key: 'community',
		name: 'SuperBenefit Community',
		path: '/community/',
		section: 'Community',
		address: '0x59e266d8d2715773ec640dd7b1edac507929efd8',
		featured: true,
		aliases: ['sbp'],
		purpose: "Makes decisions that affect the whole community, including SuperBenefit's shared values, culture and wider ecosystem.",
	},
	{
		key: 'dao',
		name: 'SuperBenefit DAO',
		path: '/dao/',
		section: 'DAO',
		address: '0xebfe24114b17c662181447ae7176063c09148bf7',
		featured: true,
		aliases: ['cell', '0xebfe24114b17c662181447ae7176063c09148bf7'],
		purpose: 'Makes operational decisions about resources, projects and organizational structure.',
	},
	{
		key: 'administration',
		name: 'General Circle',
		path: '/administration/',
		section: 'Administration',
		address: '0x05e781bda6365d97bf80bf053e39d9490d1e6020',
		featured: true,
		aliases: ['gcp'],
		purpose: "Coordinates work across SuperBenefit's governing bodies, especially where shared resources are involved.",
	},
	{
		key: 'admin',
		name: 'Admin',
		path: '/administration/#admin',
		section: 'Administration',
		address: '0x2333d0ffd18b4672418b2649753cf04c11e7c6d2',
		featured: false,
		aliases: [],
		purpose: 'Each admin can carry out an action on its own.',
	},
];

/** The key and name the site uses for a body the server sends. */
export function siteBody(body: Pick<Body, 'id' | 'slug' | 'name'>): SiteBody {
	const address = addressOf(body.id).toLowerCase();
	const known = SITE_BODIES.find((b) => b.address === address);
	if (known) return known;
	const key = bodyKey(body);
	return { key, name: body.name, path: '/', section: '', address, featured: false, aliases: [key] };
}

/** The site body for a CAIP-10 id or address, if it is one of the server's bodies. */
export function siteBodyOf(id: string | undefined, bodies: readonly Body[]): SiteBody | undefined {
	if (!id) return undefined;
	const address = addressOf(id).toLowerCase();
	const body = bodies.find((b) => addressOf(b.id).toLowerCase() === address);
	return body ? siteBody(body) : SITE_BODIES.find((b) => b.address === address);
}

/** The server's body for a site key or one of its older keys (any letter case). */
export function findBody(key: string, bodies: readonly Body[]): Body | undefined {
	const wanted = key.toLowerCase();
	return bodies.find((b) => {
		const site = siteBody(b);
		return site.key === wanted || site.aliases.includes(wanted) || bodyKey(b) === wanted;
	});
}

/** Bodies in the order the site lists them: featured ones first, as in SITE_BODIES, then the rest. */
export function orderBodies(bodies: readonly Body[]): Body[] {
	const rank = (b: Body) => {
		const i = SITE_BODIES.findIndex((s) => s.address === addressOf(b.id).toLowerCase());
		return i === -1 ? SITE_BODIES.length : i;
	};
	return [...bodies].sort((a, b) => rank(a) - rank(b));
}

/** `/community/`, `/dao/`, `/administration/`, `/administration/#admin`. */
export function siteBodyPath(body: Pick<Body, 'id' | 'slug' | 'name'>): string {
	return siteBody(body).path;
}

/** The site body for a page key or an older key (sbp, cell, gcp), without the server's list. */
export function siteBodyByKey(key: string): SiteBody | undefined {
	const wanted = key.toLowerCase();
	return SITE_BODIES.find((b) => b.key === wanted || b.aliases.includes(wanted));
}

/** The token Community votes count, named as the Voting Policy names it ($SPRB). */
export const VOTING_TOKEN = 'SPRB';

/**
 * How a body decides, in a few words: `6 signers; any 3 can approve`,
 * `2 signers; both must approve`, `Voted on by SPRB token holders`,
 * `Each admin can act alone`.
 */
export function decidesLine(body: Pick<Body, 'kind' | 'settings'>, memberCount?: number): string {
	if (body.kind === 'tokenVoting') return `Voted on by ${VOTING_TOKEN} token holders`;
	if (body.kind === 'admin') return 'Each admin can act alone';
	if (body.kind === 'multisig') {
		const min = Number(body.settings?.minApprovals);
		if (!Number.isFinite(min) || min <= 0) return memberCount === undefined ? 'Signers approve proposals' : `${memberCount} signers`;
		if (memberCount === undefined) return `${min} signer approvals pass a proposal`;
		const signers = `${memberCount} ${memberCount === 1 ? 'signer' : 'signers'}`;
		if (min >= memberCount) return `${signers}; ${memberCount === 2 ? 'both' : 'all'} must approve`;
		return `${signers}; any ${min} can approve`;
	}
	return 'A plugin this site does not describe';
}
