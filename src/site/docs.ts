/**
 * Governance documents: the entry id and page of each repository path, and
 * the documents as links (title, description, page and section) for the body
 * pages, the Metagovernance page and the Policies index.
 *
 * The documents loader (src/loaders/governance.ts) and the links plugin
 * (src/plugins/governance-links.mjs) both use documentId() and
 * documentHref(), so a document's page and the links to it always agree.
 */
import { slug } from 'github-slugger';
import { docSection } from './nav.ts';

/**
 * The repository's root documents, which the site renders at their own
 * routes (src/pages/code-of-conduct.astro and contributing.astro), with
 * their entry ids.
 */
const ROOT_DOCUMENTS: Readonly<Record<string, string>> = {
	'CODE_OF_CONDUCT.md': 'code-of-conduct',
	'CONTRIBUTING.md': 'contributing',
};

/**
 * The entry id of a repository path: each path segment slugged with
 * github-slugger, without `.md` and without a trailing `/index`, the ids
 * Astro's glob() loader gives the same files. The root `index.md` is
 * `index`. A root document has the id of its own page.
 */
export function documentId(path: string): string {
	return (
		ROOT_DOCUMENTS[path] ??
		path
			.replace(/\.md$/, '')
			.split('/')
			.map((segment) => slug(segment))
			.join('/')
			.replace(/\/index$/, '')
	);
}

/**
 * The site page of a repository path: `/agreements/dao/operating-agreement/`,
 * `/code-of-conduct/`, and `/` for the root `index.md`, whose place the home
 * page takes.
 */
export function documentHref(path: string): string {
	const id = documentId(path);
	return id === 'index' ? '/' : `/${id}/`;
}

/** Whether a repository path is a root document with a page of its own. */
export function isRootDocument(path: string): boolean {
	return Object.hasOwn(ROOT_DOCUMENTS, path);
}

export interface DocEntry {
	data: { title: string; description?: string; path: string };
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

export function docKind(path: string): string {
	if (path.startsWith('agreements/')) return 'Agreement';
	if (path.startsWith('proposals/templates/')) return 'Template';
	if (path.startsWith('policies/')) return 'Policy';
	return 'Guide';
}

/** Every document as a link, in repository path order, without the site's home (index.md). */
export function docLinks(docs: readonly DocEntry[]): DocLink[] {
	const links = docs
		.map(({ data: { title, description, path } }) => ({ title, description, href: documentHref(path), path, section: docSection(path), kind: docKind(path) }))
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
