/**
 * The sidebar with its documents: each group in SIDEBAR (src/site/nav.ts)
 * lists its section's own pages, then the documents from the `docs`
 * collection that belong to its section (DOC_OWNERS). A folder's index page
 * holds the documents in its folder, so Operational Policies holds the
 * operational policies and Platform Administration Policies holds Hats
 * Protocol Governance, which holds the Role Advice Policy. Labels are the
 * documents' own titles.
 */
import { isIndex, type DocLink } from './docs.ts';
import { SIDEBAR, type SideGroup, type SideItem } from './nav.ts';

/** The folder a document's page sits in, as a child: for an index page, its folder's parent. */
function placedIn(path: string): string {
	const folder = path.slice(0, path.lastIndexOf('/') + 1);
	if (!isIndex({ path })) return folder;
	const parent = folder.slice(0, -1);
	return parent.slice(0, parent.lastIndexOf('/') + 1);
}

/** The documents as entries, each folder's index holding the documents in and below its folder. */
function docTree(docs: readonly DocLink[]): SideItem[] {
	const indexes = docs.filter(isIndex).map((d) => ({ doc: d, folder: d.path.slice(0, d.path.lastIndexOf('/') + 1) }));
	const parentOf = (doc: DocLink) =>
		indexes
			.filter((i) => i.doc !== doc && placedIn(doc.path).startsWith(i.folder))
			.sort((a, b) => b.folder.length - a.folder.length)[0]?.doc;
	const build = (parent: DocLink | undefined): SideItem[] =>
		docs
			.filter((d) => parentOf(d) === parent)
			.map((d) => {
				const children = build(d);
				return { label: d.title, href: d.href, ...(children.length > 0 && { children }) };
			});
	return build(undefined);
}

/** SIDEBAR with each group's documents after its pages. */
export function sidebar(docs: readonly DocLink[]): SideGroup[] {
	return SIDEBAR.map((group) => ({
		...group,
		items: [...group.items, ...docTree(docs.filter((d) => d.section === group.label))],
	}));
}
