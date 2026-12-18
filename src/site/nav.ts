/**
 * The site's navigation. The header leads with Members, which holds the
 * three governing bodies and the member directory, then the two indices that
 * gather records from all of them, then Metagovernance:
 *
 * - Members (/members/, "Membership Bodies"): the three bodies and the
 *   directory of their members:
 *   - Community: the SuperBenefit Community (community governance)
 *   - DAO: SuperBenefit DAO (operational governance)
 *   - Administration: the General Circle, and platform administration
 *   - Directory: every member (/members/directory/)
 * - Proposals and Policies: every proposal, every agreement and policy
 * - Metagovernance: how governance itself is built, maintained and changed:
 *   amendments, keeping the governance repository, document and proposal
 *   standards, the on-chain setup in Aragon, and the API
 *
 * The body sections carry day-to-day governance; what is clearly about how
 * governance is built and changed is in Metagovernance, so it doesn't clutter
 * them. The proposal, voting and dispute policies apply to every body, so
 * they sit in their own sidebar group (DOC_OWNERS).
 */

export interface NavLink {
	label: string;
	href: string;
}

export interface HeaderLink extends NavLink {
	/** The links shown under it, as indented rows in the menu. */
	children?: readonly (NavLink & { section?: string })[];
}

/**
 * The menu's links, in order, under its search box. A child's
 * `section` is the section label its pages use (a body's page, its
 * documents), so those pages mark Members as current.
 */
export const HEADER_NAV: readonly HeaderLink[] = [
	{
		label: 'Members',
		href: '/members/',
		children: [
			{ label: 'Community', href: '/community/', section: 'Community' },
			{ label: 'DAO', href: '/dao/', section: 'DAO' },
			{ label: 'Administration', href: '/administration/', section: 'Administration' },
			{ label: 'Directory', href: '/members/directory/' },
		],
	},
	{ label: 'Proposals', href: '/proposals/' },
	{ label: 'Policies', href: '/policies/' },
	{ label: 'Metagovernance', href: '/metagovernance/' },
];

/**
 * Which section each governance document belongs to, by its path in the
 * governance repository. Each comes from the document itself:
 *
 * - Community: the community agreements, which govern "participation in the
 *   SuperBenefit community", the code of conduct, for "all SuperBenefit
 *   participants", and the Voting Policy, which is almost all the Community's
 *   token voting rules (voting power, delegation, Community Governance Rules).
 * - DAO: the DAO agreements and the operational policies, which "govern
 *   SuperBenefit DAO".
 * - Administration: the General Circle Policy, and the platform
 *   administration policies (data, digital infrastructure, Hats roles).
 * - Metagovernance: what is clearly about changing or maintaining governance
 *   itself: the Amendment Policy, the record-keeping policies (keeping the
 *   governance repository), the metagovernance index and the contributing
 *   guide.
 *
 * The proposal and dispute policies and the proposal templates apply
 * to every body and fall under Policies, as do the repository's own index
 * pages (agreements/index.md, policies/index.md).
 */
export const DOC_OWNERS: readonly { prefix: string; section: string }[] = [
	{ prefix: 'agreements/community/', section: 'Community' },
	{ prefix: 'CODE_OF_CONDUCT.md', section: 'Community' },
	{ prefix: 'policies/metagovernance/voting-policy.md', section: 'Community' },
	{ prefix: 'agreements/dao/', section: 'DAO' },
	{ prefix: 'policies/operations/', section: 'DAO' },
	{ prefix: 'policies/metagovernance/general-circle-policy.md', section: 'Administration' },
	{ prefix: 'policies/platforms/', section: 'Administration' },
	{ prefix: 'policies/metagovernance/amendment-policy.md', section: 'Metagovernance' },
	{ prefix: 'policies/metagovernance/state/', section: 'Metagovernance' },
	{ prefix: 'policies/metagovernance/index.md', section: 'Metagovernance' },
	{ prefix: 'CONTRIBUTING.md', section: 'Metagovernance' },
];

/** The header link, or link under one, for a section label (a body's section is a link under Members). */
/** The proposal and dispute policies: rules every body follows. */
export const SHARED_RULES = ['policies/metagovernance/proposal-policy.md', 'policies/metagovernance/dispute-policy.md'] as const;

export function sectionLink(section: string): NavLink | undefined {
	for (const link of HEADER_NAV) {
		if (link.label === section) return link;
		const child = link.children?.find((c) => c.section === section);
		if (child) return child;
	}
	return undefined;
}

export function docSection(path: string): string | undefined {
	return DOC_OWNERS.find((o) => path.startsWith(o.prefix))?.section;
}

/** Counts the sidebar shows beside some entries, when the page has them. */
export interface SideCounts {
	proposals?: number;
	open?: number;
	legacy?: number;
	members?: number;
	community?: number;
	dao?: number;
	administration?: number;
}

/**
 * Where an entry's documents come from: the documents a section owns
 * (DOC_OWNERS), the documents at these paths, or every document in a folder.
 * src/site/sidebar.ts nests them under the entry from the `docs` collection,
 * each folder's index page holding the documents beside it.
 */
export type DocSource = { section: string } | { paths: readonly string[] } | { folder: string };

export interface SideItem extends NavLink {
	count?: keyof SideCounts;
	/** Other paths this entry is the current one for, such as /agreements/ for Policies. */
	also?: readonly string[];
	/** The entries nested under this one. */
	children?: readonly SideItem[];
	/** Documents to nest under this entry, after its children. */
	docs?: DocSource;
}

/** The colour that marks the current page in a group: its body's colour, or orange. */
export type SideColor = 'community' | 'dao' | 'administration' | 'meta';

export interface SideGroup {
	label: string;
	/** The header link this group sits under, if any. */
	header?: string;
	color?: SideColor;
	/** Documents listed first in the group, before its items. */
	docs?: DocSource;
	items: readonly SideItem[];
}

/**
 * The sidebar's groups and the pages that aren't documents. The agreements
 * and policies are added from the `docs` collection by `sidebar()` in
 * src/site/sidebar.ts, so the sidebar follows the governance repository.
 */
export const SIDEBAR: readonly SideGroup[] = [
	{
		label: 'Members',
		header: '/members/',
		items: [
			{ label: 'Membership bodies', href: '/members/' },
			{ label: 'Member directory', href: '/members/directory/', count: 'members' },
		],
	},
	{
		label: 'Community',
		header: '/members/',
		color: 'community',
		items: [
			{
				label: 'SuperBenefit Community',
				href: '/community/',
				children: [{ label: 'Proposals', href: '/proposals/?body=community', count: 'community' }],
				docs: { section: 'Community' },
			},
		],
	},
	{
		label: 'DAO',
		header: '/members/',
		color: 'dao',
		items: [
			{
				label: 'SuperBenefit DAO',
				href: '/dao/',
				children: [{ label: 'Proposals', href: '/proposals/?body=dao', count: 'dao' }],
				docs: { section: 'DAO' },
			},
		],
	},
	{
		label: 'Administration',
		header: '/members/',
		color: 'administration',
		items: [
			{
				label: 'General Circle',
				href: '/administration/',
				children: [{ label: 'Proposals', href: '/proposals/?body=administration', count: 'administration' }],
				docs: { section: 'Administration' },
			},
		],
	},
	{
		label: 'Rules for every body',
		header: '/policies/',
		docs: { paths: SHARED_RULES },
		items: [{ label: 'Proposal templates', href: '/policies/#templates', also: ['/proposals/templates/'], docs: { folder: 'proposals/templates/' } }],
	},
	{
		label: 'Records',
		items: [
			{
				label: 'All proposals',
				href: '/proposals/',
				count: 'proposals',
				children: [
					{ label: 'Open now', href: '/proposals/?status=open', count: 'open' },
					{ label: 'Legacy votes', href: '/proposals/?body=legacy', count: 'legacy' },
				],
			},
			{ label: 'All agreements and policies', href: '/policies/', also: ['/agreements/'] },
		],
	},
	{
		label: 'Metagovernance',
		header: '/metagovernance/',
		color: 'meta',
		items: [{ label: 'How governance changes', href: '/metagovernance/', docs: { section: 'Metagovernance' } }],
	},
];

/** Every entry in the groups, nested ones included, parents before their children. */
export function sideItems(groups: readonly SideGroup[]): SideItem[] {
	const walk = (items: readonly SideItem[]): SideItem[] => items.flatMap((item) => [item, ...walk(item.children ?? [])]);
	return groups.flatMap((g) => walk(g.items));
}

/** Whether `item` is `target` or holds it somewhere below. */
export function holds(item: SideItem, target: SideItem | undefined): boolean {
	return !!target && (item === target || (item.children ?? []).some((child) => holds(child, target)));
}

const withSlash = (path: string) => (path.endsWith('/') ? path : `${path}/`);

/**
 * The sidebar entry for a page: the one whose link is the page itself (path
 * and query), else the one whose path (or `also` path) is the longest start
 * of the page's path. `/policies/operations/resource-allocation/` falls under
 * Operational policies.
 */
export function currentItem(url: URL, groups: readonly SideGroup[] = SIDEBAR): SideItem | undefined {
	const path = withSlash(url.pathname);
	const here = path + url.search;
	const items = sideItems(groups);
	const exact = items.find((item) => item.href === here);
	if (exact) return exact;
	let best: SideItem | undefined;
	let bestLength = 0;
	for (const item of items) {
		if (item.href.includes('?')) continue;
		for (const prefix of [...(item.href.includes('#') ? [] : [item.href]), ...(item.also ?? [])]) {
			if (path.startsWith(prefix) && prefix.length > bestLength) {
				best = item;
				bestLength = prefix.length;
			}
		}
	}
	return best;
}

/** The sidebar group a page belongs to, for the phone section menu. */
export function currentGroup(item: SideItem | undefined, fallback: string, groups: readonly SideGroup[] = SIDEBAR): SideGroup {
	const header = HEADER_NAV.find((l) => l.label === fallback || l.children?.some((c) => c.section === fallback));
	return (
		groups.find((g) => g.items.some((i) => holds(i, item))) ??
		groups.find((g) => g.label === fallback) ??
		groups.find((g) => header && g.header === header.href) ??
		groups.find((g) => g.label === 'Records') ??
		groups[0]
	);
}

/** The sidebar entry with this exact link, for a page that knows where it belongs (a proposal's body). */
export function itemByHref(href: string, groups: readonly SideGroup[] = SIDEBAR): SideItem | undefined {
	return sideItems(groups).find((item) => item.href === href);
}

/**
 * The header link for a page. A body's page, and the agreements and policies
 * that belong to it, fall under that body; other agreements and policies
 * under Policies; and any other page under the link whose path starts it.
 */
export function currentHeader(url: URL, section?: string): HeaderLink | undefined {
	if (section) {
		const link = HEADER_NAV.find((l) => l.label === section || l.children?.some((c) => c.section === section));
		if (link) return link;
	}
	const item = currentItem(url);
	const group = SIDEBAR.find((g) => g.items.some((i) => holds(i, item)));
	if (group?.header && !url.search) return HEADER_NAV.find((l) => l.href === group.header);
	const path = withSlash(url.pathname);
	if (path.startsWith('/agreements/')) return HEADER_NAV.find((l) => l.href === '/policies/');
	if (path.startsWith('/proposals/templates/')) return HEADER_NAV.find((l) => l.href === '/policies/');
	return HEADER_NAV.find((link) => path.startsWith(link.href));
}
