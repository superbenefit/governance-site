/**
 * The names and addresses this site gives SuperBenefit's governing bodies.
 *
 * The server names bodies from their on-chain metadata, which doesn't match
 * the names SuperBenefit uses. The site matches each body by its plugin
 * contract address and shows the name below:
 *
 * - SuperBenefit Community: the token-voting body, "Community Governance" in
 *   Aragon.
 * - SuperBenefit DAO: the cells deciding together through a multisig,
 *   "Operational Governance" in Aragon.
 * - General Circle: the multisig of the General Circle's delegates.
 * - Admin: the Aragon admin plugin, listed for reference and not featured.
 *
 * A body the server adds later that isn't listed here keeps the server's name
 * and its server key (`bodyKey()`), and links to the home page.
 */
import type { Body } from '../loaders/governance.ts';
import { addressOf, bodyKey } from '../governance/links.ts';
import type { BodyColor } from './nav.ts';

export interface SiteBody {
	/** The key in the site's filters: ?body=community. */
	key: string;
	name: string;
	/** The body's page: /community/, /dao/, /general-circle/. */
	path: string;
	/** The body's plugin contract, lowercase. */
	address: string;
	/** Shown on the home page and in the sidebar. Admin is reference only. */
	featured: boolean;
	/** Older keys that still find the body: the server's slug, and the old site keys. */
	aliases: readonly string[];
	/** Who the body is and what it decides, in a sentence or two, from the Decision-Making Policy. */
	purpose?: string;
	/** What the accounts in the body are called, in the plural. */
	people: string;
	/** The colour of the body's title block. */
	color?: BodyColor;
}

export const SITE_BODIES: readonly SiteBody[] = [
	{
		key: 'community',
		name: 'SuperBenefit Community',
		path: '/community/',
		address: '0x59e266d8d2715773ec640dd7b1edac507929efd8',
		featured: true,
		aliases: ['sbp'],
		purpose: "Decides on SuperBenefit's culture, shared values and community agreements.",
		color: 'community',
		people: 'delegates',
	},
	{
		key: 'dao',
		name: 'SuperBenefit DAO',
		path: '/dao/',
		address: '0xebfe24114b17c662181447ae7176063c09148bf7',
		featured: true,
		aliases: ['cell', '0xebfe24114b17c662181447ae7176063c09148bf7'],
		purpose: 'The cells, deciding together for SuperBenefit DAO. Every cell approves.',
		color: 'dao',
		people: 'cells',
	},
	{
		key: 'general-circle',
		name: 'General Circle',
		path: '/general-circle/',
		address: '0x05e781bda6365d97bf80bf053e39d9490d1e6020',
		featured: true,
		aliases: ['gcp', 'administration'],
		purpose: 'Delegates who decide for SuperBenefit DAO on behalf of the cells, and coordinate across them.',
		color: 'circle',
		people: 'delegates',
	},
	{
		key: 'admin',
		name: 'Admin',
		path: '/members/#admin',
		address: '0x2333d0ffd18b4672418b2649753cf04c11e7c6d2',
		featured: false,
		aliases: [],
		purpose: 'Each admin can carry out an action on its own. This is temporary, while the contracts are being set up.',
		people: 'admins',
	},
];

/** The key and name the site uses for a body the server sends. */
export function siteBody(body: Pick<Body, 'id' | 'slug' | 'name'>): SiteBody {
	const address = addressOf(body.id).toLowerCase();
	const known = SITE_BODIES.find((b) => b.address === address);
	if (known) return known;
	const key = bodyKey(body);
	return { key, name: body.name, path: '/', address, featured: false, aliases: [key], people: 'members' };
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

/** `/community/`, `/dao/`, `/general-circle/`, `/members/#admin`. */
export function siteBodyPath(body: Pick<Body, 'id' | 'slug' | 'name'>): string {
	return siteBody(body).path;
}

/** The site body for a page key or an older key (sbp, cell, gcp), without the server's list. */
export function siteBodyByKey(key: string): SiteBody | undefined {
	const wanted = key.toLowerCase();
	return SITE_BODIES.find((b) => b.key === wanted || b.aliases.includes(wanted));
}

/** The token Community votes count, named as the Decision-Making Policy names it ($SPRB). */
export const VOTING_TOKEN = 'SPRB';

/**
 * How a body decides, in a few words: `A vote of delegated SPRB`, `Every
 * member approves`, `3 of its 6 delegates approve`, `Each admin can act
 * alone`. `people` is what the body calls the accounts that approve.
 */
export function decidesLine(body: Pick<Body, 'kind' | 'settings'>, count?: number, people = 'members'): string {
	if (body.kind === 'tokenVoting') return `A vote of delegated ${VOTING_TOKEN}`;
	if (body.kind === 'admin') return 'Each admin can act alone';
	if (body.kind === 'multisig') {
		const min = Number(body.settings?.minApprovals);
		if (!Number.isFinite(min) || min <= 0) return `Its ${people} approve`;
		if (count === undefined) return `${min} of its ${people} approve`;
		return min >= count ? `Every ${people.replace(/s$/, '')} approves` : `${min} of its ${count} ${people} approve`;
	}
	return 'A plugin this site does not describe';
}
