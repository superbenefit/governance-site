/**
 * The site's navigation: four groups that follow how SuperBenefit is
 * organized. The header menu, the sidebar and the phone bar all show them.
 *
 * - Bodies: who decides.
 * - People: the members, the cells and the directory.
 * - Record: what was decided and agreed.
 * - Process: how governance itself works.
 */

/** A governing body's colour, used for its title block and to mark its page in the sidebar. */
export type BodyColor = 'community' | 'dao' | 'circle';

export interface NavLink {
	label: string;
	href: string;
}

export interface NavItem extends NavLink {
	color?: BodyColor;
	/** Other addresses that belong to this page, such as the documents under Policies. */
	also?: readonly string[];
}

export interface NavGroup {
	label: string;
	items: readonly NavItem[];
}

/** The page that lists every governance document, which the sidebar shows under it. */
export const POLICIES_PATH = '/policies/';

export const NAV: readonly NavGroup[] = [
	{
		label: 'Bodies',
		items: [
			{ label: 'Community', href: '/community/', color: 'community' },
			{ label: 'DAO', href: '/dao/', color: 'dao' },
			{ label: 'General Circle', href: '/general-circle/', color: 'circle' },
		],
	},
	{
		label: 'People',
		items: [
			{ label: 'Members', href: '/members/' },
			{ label: 'Cells', href: '/members/cells/' },
			{ label: 'Directory', href: '/members/directory/' },
		],
	},
	{
		label: 'Record',
		items: [
			{ label: 'Proposals', href: '/proposals/' },
			{ label: 'Policies', href: POLICIES_PATH, also: ['/agreements/', '/code-of-conduct/', '/contributing/', '/proposals/templates/'] },
			{ label: 'Legal', href: '/legal/' },
		],
	},
	{
		label: 'Process',
		items: [
			{ label: 'Participate', href: '/participate/' },
			{ label: 'Metagovernance', href: '/metagovernance/' },
		],
	},
];

/** A page's address with a slash at the end, as the site's links write it. */
export function pagePath(url: URL): string {
	return url.pathname.endsWith('/') ? url.pathname : `${url.pathname}/`;
}

/** The entry a page belongs to: the one with the longest address that starts the page's own. */
export function currentItem(url: URL): NavItem | undefined {
	const path = pagePath(url);
	const length = (item: NavItem) => Math.max(0, ...[item.href, ...(item.also ?? [])].filter((href) => path.startsWith(href)).map((href) => href.length));
	return NAV.flatMap((group) => group.items)
		.filter((item) => length(item) > 0)
		.sort((a, b) => length(b) - length(a))[0];
}

/** The group that holds an entry. */
export function groupOf(item: NavItem | undefined): NavGroup | undefined {
	return NAV.find((group) => item && group.items.includes(item));
}
