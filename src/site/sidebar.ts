/**
 * The sidebar with its documents: the groups and pages in SIDEBAR
 * (src/site/nav.ts), with the agreements and policies from the `docs`
 * collection nested under the entries that name them. A folder's index page
 * holds the documents in its folder, so Operational Policies holds the
 * operational policies and Platform Administration Policies holds Hats
 * Protocol Governance, which holds the Role Advice Policy. Labels are the
 * documents' own titles.
 */
import { isIndex, type DocLink } from './docs.ts';
import { SIDEBAR, type DocSource, type SideGroup, type SideItem } from './nav.ts';

function picks(source: DocSource, doc: DocLink): boolean {
	if ('section' in source) return doc.section === source.section;
	if ('paths' in source) return source.paths.includes(doc.path);
	return doc.path.startsWith(source.folder);
}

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

function fill(item: SideItem, docs: readonly DocLink[]): SideItem {
	const children = [...(item.children ?? []).map((child) => fill(child, docs)), ...(item.docs ? docTree(docs.filter((d) => picks(item.docs!, d))) : [])];
	return { ...item, ...(children.length > 0 && { children }) };
}

/** SIDEBAR with each entry's documents nested under it. */
export function sidebar(docs: readonly DocLink[]): SideGroup[] {
	return SIDEBAR.map((group) => ({
		...group,
		items: [...(group.docs ? docTree(docs.filter((d) => picks(group.docs!, d))) : []), ...group.items.map((item) => fill(item, docs))],
	}));
}
