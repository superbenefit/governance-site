/**
 * Governance documents as links: title, description, page and section, for
 * the body pages, the Metagovernance page and the Policies index.
 *
 * Plain erasable TypeScript, so Node's type stripping can load it in tests.
 */
import { DOCUMENTS_DIR, ROOT_DOCUMENTS } from '../loaders/governance.ts';
import { docSection } from './nav.ts';

export interface DocEntry {
	id: string;
	filePath?: string;
	data: { title: string; description?: string };
}

export interface DocLink {
	title: string;
	description?: string;
	href: string;
	/** The document's path in the governance repository. */
	path: string;
	/** Its section's header label, or undefined for the repository's index pages and the rules for every body. */
	section?: string;
	/** The kind of document, from its folder: Agreement, Policy, Template or Guide. */
	kind: string;
}

/** The repository path of a document entry, from the file path the loader gave it. */
export function docPath(entry: Pick<DocEntry, 'filePath' | 'id'>): string {
	return entry.filePath?.startsWith(DOCUMENTS_DIR) ? entry.filePath.slice(DOCUMENTS_DIR.length) : `${entry.id}.md`;
}

/** The page of a document entry: `/agreements/dao/operating-agreement/`, `/code-of-conduct/`. */
export function docHref(entry: Pick<DocEntry, 'id'>, root = false): string {
	if (root) return `/${entry.id}/`;
	return entry.id === 'index' || entry.id === '' ? '/' : `/${entry.id}/`;
}

export function docKind(path: string): string {
	if (path.startsWith('agreements/')) return 'Agreement';
	if (path.startsWith('proposals/templates/')) return 'Template';
	if (path.startsWith('policies/')) return 'Policy';
	return 'Guide';
}

/** Every document as a link, in repository path order, without the site's home (index.md). */
export function docLinks(docs: readonly DocEntry[], rootDocs: readonly DocEntry[] = []): DocLink[] {
	const links = [
		...docs.map((e) => ({ entry: e, root: false })),
		...rootDocs.map((e) => ({ entry: e, root: true })),
	]
		.map(({ entry, root }) => {
			const path = root ? (Object.keys(ROOT_DOCUMENTS).find((p) => ROOT_DOCUMENTS[p] === entry.id) ?? docPath(entry)) : docPath(entry);
			return { title: entry.data.title, description: entry.data.description, href: docHref(entry, root), path, section: docSection(path), kind: docKind(path) };
		})
		.filter((d) => d.path !== 'index.md');
	return links.sort((a, b) => a.path.localeCompare(b.path));
}

/** Whether a document is a folder's index page (`agreements/dao/index.md`). */
export function isIndex(link: Pick<DocLink, 'path'>): boolean {
	return /(^|\/)index\.md$/.test(link.path);
}

/**
 * Whether a document is only a listing of its folder, and so left out of
 * lists that already show the folder's documents. A folder index under
 * `agreements/` is an agreement in its own right (the Community Agreements,
 * the DAO agreements), so it is never just a listing.
 */
export function isFolderListing(link: Pick<DocLink, 'path'>): boolean {
	return isIndex(link) && !link.path.startsWith('agreements/');
}

/** The proposal and dispute policies: rules every body follows. */
export const SHARED_RULES = ['policies/metagovernance/proposal-policy.md', 'policies/metagovernance/dispute-policy.md'] as const;

/** The Voting Policy: almost all of it is the SuperBenefit Community's token voting rules, so it sits with the Community. */
export const VOTING_POLICY = 'policies/metagovernance/voting-policy.md';
