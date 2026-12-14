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
 *
 * Plain erasable TypeScript, so Node's type stripping can load it in tests.
 */

export interface NavLink {
	label: string;
	href: string;
}

export interface HeaderLink extends NavLink {
	/** The links shown under it: a dropdown on wide screens, indented rows in the phone menu. */
	children?: readonly (NavLink & { section?: string })[];
}

/**
 * The header links, in order. Search follows them, with its icon. A child's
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

export interface SideItem extends NavLink {
	/** Indented under the entry before it. */
	sub?: boolean;
	count?: keyof SideCounts;
	/** Other paths this entry is the current one for, such as /agreements/ for Policies. */
	also?: readonly string[];
}

export interface SideGroup {
	label: string;
	/** The header link this group sits under, if any. */
	header?: string;
	items: readonly SideItem[];
}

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
		items: [
			{ label: 'SuperBenefit Community', href: '/community/' },
			{ label: 'Proposals', href: '/proposals/?body=community', count: 'community', sub: true },
			{ label: 'Community agreements', href: '/agreements/community/', sub: true },
			{ label: 'Code of conduct', href: '/code-of-conduct/', sub: true },
			{ label: 'Voting policy', href: '/policies/metagovernance/voting-policy/', sub: true },
		],
	},
	{
		label: 'DAO',
		header: '/members/',
		items: [
			{ label: 'SuperBenefit DAO', href: '/dao/' },
			{ label: 'Proposals', href: '/proposals/?body=dao', count: 'dao', sub: true },
			{ label: 'DAO agreements', href: '/agreements/dao/', sub: true },
			{ label: 'Operational policies', href: '/policies/operations/', sub: true },
		],
	},
	{
		label: 'Administration',
		header: '/members/',
		items: [
			{ label: 'General Circle', href: '/administration/' },
			{ label: 'Proposals', href: '/proposals/?body=administration', count: 'administration', sub: true },
			{ label: 'General Circle policy', href: '/policies/metagovernance/general-circle-policy/', sub: true },
			{ label: 'Platform policies', href: '/policies/platforms/', sub: true },
		],
	},
	{
		label: 'Rules for every body',
		header: '/policies/',
		items: [
			{ label: 'Proposal policy', href: '/policies/metagovernance/proposal-policy/' },
			{ label: 'Proposal templates', href: '/policies/#templates', sub: true, also: ['/proposals/templates/'] },
			{ label: 'Dispute policy', href: '/policies/metagovernance/dispute-policy/' },
		],
	},
	{
		label: 'Records',
		items: [
			{ label: 'All proposals', href: '/proposals/', count: 'proposals' },
			{ label: 'Open now', href: '/proposals/?status=open', count: 'open', sub: true },
			{ label: 'Legacy votes', href: '/proposals/?body=legacy', count: 'legacy', sub: true },
			{ label: 'All agreements and policies', href: '/policies/', also: ['/agreements/'] },
		],
	},
	{
		label: 'Metagovernance',
		header: '/metagovernance/',
		items: [
			{ label: 'How governance changes', href: '/metagovernance/' },
			{ label: 'Amendment policy', href: '/policies/metagovernance/amendment-policy/', sub: true },
			{ label: 'Record-keeping policies', href: '/policies/metagovernance/state/', sub: true },
			{ label: 'Metagovernance policies', href: '/policies/metagovernance/', sub: true },
			{ label: 'How to contribute', href: '/contributing/', sub: true },
		],
	},
];

const withSlash = (path: string) => (path.endsWith('/') ? path : `${path}/`);

/**
 * The sidebar entry for a page: the one whose link is the page itself (path
 * and query), else the one whose path (or `also` path) is the longest start
 * of the page's path. `/policies/operations/resource-allocation/` falls under
 * Operational policies.
 */
export function currentItem(url: URL): SideItem | undefined {
	const path = withSlash(url.pathname);
	const here = path + url.search;
	const items = SIDEBAR.flatMap((g) => g.items);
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
export function currentGroup(item: SideItem | undefined, fallback: string): SideGroup {
	const header = HEADER_NAV.find((l) => l.label === fallback || l.children?.some((c) => c.section === fallback));
	return (
		SIDEBAR.find((g) => item && g.items.includes(item)) ??
		SIDEBAR.find((g) => g.label === fallback) ??
		SIDEBAR.find((g) => header && g.header === header.href) ??
		SIDEBAR.find((g) => g.label === 'Records') ??
		SIDEBAR[0]
	);
}

/** The sidebar entry with this exact link, for a page that knows where it belongs (a proposal's body). */
export function itemByHref(href: string): SideItem | undefined {
	return SIDEBAR.flatMap((g) => g.items).find((item) => item.href === href);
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
	const group = SIDEBAR.find((g) => item && g.items.includes(item));
	if (group?.header && !url.search) return HEADER_NAV.find((l) => l.href === group.header);
	const path = withSlash(url.pathname);
	if (path.startsWith('/agreements/')) return HEADER_NAV.find((l) => l.href === '/policies/');
	if (path.startsWith('/proposals/templates/')) return HEADER_NAV.find((l) => l.href === '/policies/');
	return HEADER_NAV.find((link) => path.startsWith(link.href));
}
