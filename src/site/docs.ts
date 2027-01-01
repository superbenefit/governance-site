/**
 * Governance documents: the entry id and page of each repository path, the
 * topics the site lists them under, and the documents as links (title,
 * description and page).
 *
 * The documents loader (src/loaders/governance.ts) and the links plugin
 * (src/plugins/governance-links.mjs) both use documentId() and
 * documentHref(), so a document's page and the links to it always agree.
 */
import { slug } from 'github-slugger';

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
 * Repository files whose place one of the site's own pages takes: the folder
 * pages, which only list the documents in their folder, and the legal facts,
 * which the Legal page shows. They have no page here, and a link to one
 * leads to the page that takes its place.
 */
export const SITE_PAGES: Readonly<Record<string, string>> = {
	'index.md': '/',
	'policies/index.md': '/policies/',
	'agreements/dao/legal.md': '/legal/',
	'agreements/index.md': '/policies/#agreements',
	'agreements/dao/index.md': '/policies/#agreements',
	'policies/metagovernance/index.md': '/policies/#decisions',
	'policies/metagovernance/state/index.md': '/policies/#records',
	'policies/operations/index.md': '/policies/#roles',
	'policies/platforms/index.md': '/policies/#records',
};

/**
 * The site page of a repository path: `/agreements/dao/operating-agreement/`
 * or `/code-of-conduct/`, or the site's own page that takes its place.
 */
export function documentHref(path: string): string {
	return SITE_PAGES[path] ?? `/${documentId(path)}/`;
}

/** Whether a repository path is a root document with a page of its own. */
export function isRootDocument(path: string): boolean {
	return Object.hasOwn(ROOT_DOCUMENTS, path);
}

/** A subject the Policies page and the sidebar group documents under. */
export interface Topic {
	/** The heading's id on the Policies page. */
	id: string;
	title: string;
	/**
	 * Repository paths and folders, in the order the site lists them. A
	 * document belongs to the topic with the longest entry that starts its
	 * path, so a new policy lands in its folder's topic without a change here.
	 */
	documents: readonly string[];
}

export const TOPICS: readonly Topic[] = [
	{
		id: 'agreements',
		title: 'Agreements',
		documents: ['agreements/community/', 'agreements/dao/operating-agreement.md', 'CODE_OF_CONDUCT.md', 'agreements/'],
	},
	{
		id: 'decisions',
		title: 'Making decisions',
		documents: [
			'policies/metagovernance/decision-making-policy.md',
			'policies/metagovernance/proposal-policy.md',
			'policies/metagovernance/dispute-policy.md',
			'policies/metagovernance/',
		],
	},
	{
		id: 'roles',
		title: 'Members and roles',
		documents: [
			'policies/operations/cell-policy.md',
			'policies/operations/contributor-eligibility.md',
			'policies/operations/authority-delegation.md',
			'policies/metagovernance/general-circle-policy.md',
			'policies/operations/resource-allocation.md',
			'policies/operations/',
		],
	},
	{
		id: 'records',
		title: 'Information and records',
		documents: [
			'policies/platforms/digital-infrastructure.md',
			'policies/platforms/data-management.md',
			'policies/metagovernance/state/',
			'policies/platforms/',
			'policies/',
		],
	},
	{
		id: 'templates',
		title: 'Guides and templates',
		documents: ['CONTRIBUTING.md', 'proposals/templates/treasury.md', 'proposals/templates/protocol.md', 'proposals/templates/'],
	},
];

/** Where a document sits: its topic's place in TOPICS, then its own place in the topic. */
function placeOf(path: string): readonly [topic: number, place: number] | undefined {
	const places = TOPICS.flatMap(({ documents }, topic) => documents.map((entry, place) => ({ topic, place, entry })));
	const best = places.filter(({ entry }) => path.startsWith(entry)).sort((a, b) => b.entry.length - a.entry.length)[0];
	return best && [best.topic, best.place];
}

/** The topic a document belongs to. */
export function topicOf(path: string): Topic | undefined {
	const place = placeOf(path);
	return place && TOPICS[place[0]];
}

export interface DocEntry {
	data: { title: string; description?: string; path: string; status?: string; filed?: string };
}

export interface DocLink {
	title: string;
	description?: string;
	href: string;
	/** The document's path in the governance repository. */
	path: string;
	/** `draft`, `in effect` or `not written yet`; templates and guides have none. */
	status?: string;
	/** The day an agreement was filed with the Registrar, `2025-09-17`. */
	filed?: string;
}

/** A status as the site shows it: `Draft`, `In effect`, `Not written yet`. */
export function statusLabel(status: string): string {
	return status.charAt(0).toUpperCase() + status.slice(1);
}

const LONG_DATE = new Intl.DateTimeFormat('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' });

/** `Filed on September 17, 2025`, for a document that has been filed. */
export function filedLine(filed: string | undefined): string | undefined {
	const date = filed ? new Date(filed) : undefined;
	return date && !Number.isNaN(date.getTime()) ? `Filed on ${LONG_DATE.format(date)}` : undefined;
}

/** The kind of document, from its folder: Agreement, Policy, Template or Guide. */
export function docKind(path: string): string {
	if (path.startsWith('agreements/')) return 'Agreement';
	if (path.startsWith('proposals/templates/')) return 'Template';
	if (path.startsWith('policies/')) return 'Policy';
	return 'Guide';
}

/** Every document the site lists, as links, in the order of TOPICS. Files that the site's own pages replace are left out. */
export function listedDocuments(docs: readonly DocEntry[]): DocLink[] {
	return docs
		.flatMap(({ data: { title, description, path, status, filed } }) => {
			const place = Object.hasOwn(SITE_PAGES, path) ? undefined : placeOf(path);
			return place ? [{ place, link: { title, description, href: documentHref(path), path, status, filed } }] : [];
		})
		.sort((a, b) => a.place[0] - b.place[0] || a.place[1] - b.place[1] || a.link.path.localeCompare(b.link.path))
		.map(({ link }) => link);
}

/**
 * The documents at the given repository paths, in that order. A path with no
 * published document is left out, so a page never links to a policy that
 * isn't there.
 */
export function pickDocuments(listed: readonly DocLink[], paths: readonly string[]): DocLink[] {
	return paths.flatMap((path) => listed.find((doc) => doc.path === path) ?? []);
}

/** The policies every governing body follows. */
const SHARED_POLICIES = [
	'policies/metagovernance/decision-making-policy.md',
	'policies/metagovernance/proposal-policy.md',
	'policies/metagovernance/dispute-policy.md',
] as const;

/** The agreements and policies each governing body's page lists, by the body's key (src/site/bodies.ts). */
export const BODY_DOCUMENTS = {
	community: ['agreements/community/index.md', 'CODE_OF_CONDUCT.md', ...SHARED_POLICIES],
	dao: [
		'agreements/dao/operating-agreement.md',
		'policies/operations/cell-policy.md',
		'policies/operations/contributor-eligibility.md',
		'policies/operations/resource-allocation.md',
		...SHARED_POLICIES,
	],
	'general-circle': [
		'policies/metagovernance/general-circle-policy.md',
		'policies/operations/authority-delegation.md',
		'policies/platforms/digital-infrastructure.md',
		'policies/platforms/data-management.md',
		...SHARED_POLICIES,
	],
} as const;

/** The body whose own document this is, for its preview image; none for the policies every body follows. */
export function bodyOfDocument(path: string): string | undefined {
	if ((SHARED_POLICIES as readonly string[]).includes(path)) return undefined;
	return Object.entries(BODY_DOCUMENTS).find(([, paths]) => (paths as readonly string[]).includes(path))?.[0];
}
