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
 *   - Cells: the DAO's cells and their members (/members/cells/)
 * - Proposals and Policies: every proposal, every agreement and policy
 * - Metagovernance: how governance itself is built, maintained and changed:
 *   amendments, keeping the governance repository, document and proposal
 *   standards, the on-chain setup in Aragon, and the API
 *
 * The body sections carry day-to-day governance; what is clearly about how
 * governance is built and changed is in Metagovernance, so it doesn't clutter
 * them. The proposal and dispute policies apply to every body, so they sit
 * under Policies (DOC_OWNERS).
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
			{ label: 'Cells', href: '/members/cells/' },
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
 * - Proposals: the proposal templates, the starting points for a proposal.
 * - Policies: the proposal and dispute policies, which apply to every body.
 *
 * The repository's own index pages (agreements/index.md, policies/index.md)
 * belong to none: the agreements and policies page (/policies/) lists
 * everything they list.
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
	{ prefix: 'proposals/templates/', section: 'Proposals' },
	{ prefix: 'policies/metagovernance/proposal-policy.md', section: 'Policies' },
	{ prefix: 'policies/metagovernance/dispute-policy.md', section: 'Policies' },
];

/** The header link, or link under one, for a section label (a body's section is a link under Members). */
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
	members?: number;
}

export interface SideItem extends NavLink {
	count?: keyof SideCounts;
	/** Other paths this entry is the current one for, such as /agreements/ for Agreements and policies. */
	also?: readonly string[];
	/** The documents nested under this one: a folder's index page holds the documents in its folder. */
	children?: readonly SideItem[];
}

/** The colour that marks the current page in a group: its body's colour, or orange. */
export type SideColor = 'community' | 'dao' | 'administration' | 'meta';

export interface SideGroup {
	/** The group's name, which is also the section its documents carry (DOC_OWNERS). */
	label: string;
	/** The header link this group sits under. */
	header: string;
	color?: SideColor;
	items: readonly SideItem[];
}

/**
 * The sidebar has one rule: one group per section of the site, in the menu's
 * order, each listing the section's own pages and then the governance
 * documents that belong to it (DOC_OWNERS), nested only where the governance
 * repository nests them. Every page is listed once. A group opens with its
 * section's own page, called Overview (All proposals for the proposal list);
 * documents go by their titles.
 *
 * This holds the groups and the pages that aren't documents; `sidebar()` in
 * src/site/sidebar.ts adds the documents from the `docs` collection.
 */
export const SIDEBAR: readonly SideGroup[] = [
	{
		label: 'Members',
		header: '/members/',
		items: [
			{ label: 'Overview', href: '/members/' },
			{ label: 'Directory', href: '/members/directory/', count: 'members' },
			{ label: 'Cells', href: '/members/cells/', children: [{ label: 'Join', href: '/members/cells/join/' }] },
		],
	},
	{ label: 'Community', header: '/members/', color: 'community', items: [{ label: 'Overview', href: '/community/' }] },
	{ label: 'DAO', header: '/members/', color: 'dao', items: [{ label: 'Overview', href: '/dao/' }] },
	{ label: 'Administration', header: '/members/', color: 'administration', items: [{ label: 'Overview', href: '/administration/' }] },
	{ label: 'Proposals', header: '/proposals/', items: [{ label: 'All proposals', href: '/proposals/', count: 'proposals' }] },
	{ label: 'Policies', header: '/policies/', items: [{ label: 'Overview', href: '/policies/', also: ['/agreements/'] }] },
	{ label: 'Metagovernance', header: '/metagovernance/', color: 'meta', items: [{ label: 'Overview', href: '/metagovernance/' }] },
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
 * The sidebar entry for a page: the one whose path (or `also` path) is the
 * longest start of the page's path. A document's page is its own entry; a
 * proposal falls under Proposals, a member under Member directory.
 */
export function currentItem(url: URL, groups: readonly SideGroup[] = SIDEBAR): SideItem | undefined {
	const path = withSlash(url.pathname);
	let best: SideItem | undefined;
	let bestLength = 0;
	for (const item of sideItems(groups)) {
		for (const prefix of [item.href, ...(item.also ?? [])]) {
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
		groups[0]
	);
}

/**
 * The header link for a page: the one for its section when the page names
 * one (a body's page and its documents fall under Members), else the one its
 * sidebar group sits under, else the one whose path starts it.
 */
export function currentHeader(url: URL, section?: string): HeaderLink | undefined {
	if (section) {
		const link = HEADER_NAV.find((l) => l.label === section || l.children?.some((c) => c.section === section));
		if (link) return link;
	}
	const item = currentItem(url);
	const group = SIDEBAR.find((g) => g.items.some((i) => holds(i, item)));
	if (group) return HEADER_NAV.find((l) => l.href === group.header);
	const path = withSlash(url.pathname);
	return HEADER_NAV.find((link) => path.startsWith(link.href));
}
