/**
 * The governance loaders: the only code in the site that knows the governance
 * server.
 *
 * Live loader (docs/PLAN.md §7, Live collections): every request goes to the
 * server's read-only API (§6). In production it goes through the
 * `GOVERNANCE` service binding with `fetch`, never RPC methods, because
 * Workers Cache only covers `fetch` (§2). In local dev, `GOVERNANCE_URL` (set
 * in `.dev.vars`) takes precedence and the request goes to that origin with
 * the global `fetch`.
 *
 * - `loadCollection` fetches the whole document (DAOIP-2 has no paging) and
 *   filters it here.
 * - `loadEntry` fetches `/api/v1/proposals/{slug}` for a proposal and picks a
 *   body, member or activity from its document.
 * - Every entry carries a `cacheHint` with tags such as `proposals` and
 *   `proposal:GCP-1`.
 * - Nothing here throws. A server that is down, answers 5xx or sends an
 *   unexpected body comes back as `{ error: GovernanceError }`; an unknown
 *   entry comes back as `undefined`, which Astro turns into a
 *   `LiveEntryNotFoundError`.
 *
 * Documents loader (§7, Documents): at build time, `documentsLoader` reads
 * `/api/v1/documents` once over HTTPS, from `GOVERNANCE_URL` in the build's
 * environment or else the server's public origin, and fills the
 * `docs` collection and the `rootDocs` collection (src/content.config.ts).
 * A build that cannot read the documents fails, so it never replaces the live
 * site with an empty one.
 *
 * Types come from the server's OpenAPI document (`npm run api:types`), so the
 * site has no second schema of the API.
 */
import type { LiveDataCollection, LiveDataEntry } from 'astro';
import type { LiveLoader, Loader } from 'astro/loaders';
import { slug as githubSlug } from 'github-slugger';
import type { components } from '../../types/governance-api';

type Schemas = components['schemas'];

export type Body = Schemas['Body'];
export type Member = Schemas['Member'];
export type Activity = Schemas['Activity'];
export type ProposalSummary = Schemas['Proposal'];
export type ProposalDetail = Schemas['ProposalDetail'];
/**
 * A proposal entry: the list item from `getLiveCollection`, plus the
 * description, decoded actions and activities from `getLiveEntry`.
 */
export type Proposal = ProposalSummary & Partial<Pick<ProposalDetail, 'description' | 'actions' | 'activities'>>;

/** `getLiveCollection('bodies', filter)`. */
export interface BodyFilter {
	/** admin, multisig, tokenVoting or unknown. */
	kind?: string;
}

/** `getLiveCollection('proposals', filter)`; every given field must match. */
export interface ProposalFilter {
	/**
	 * The body: its key (the proposal slug prefix, e.g. `gcp`), its CAIP-10 id
	 * or its address, case-insensitive. Legacy Snapshot proposals have no body.
	 */
	body?: string;
	/** The status: `OPEN` or an archived outcome such as `EXECUTED`, case-insensitive. */
	status?: string;
	/** The DAOIP-4 proposal type, e.g. `treasury/grant`. */
	type?: string;
	/** `aragon` (on chain) or `snapshot` (legacy). */
	source?: ProposalSummary['source'];
}

/** `getLiveCollection('members', filter)`. */
export interface MemberFilter {
	/** Only members of this body: its CAIP-10 id or address, case-insensitive. */
	body?: string;
}

/** `getLiveCollection('activities', filter)`; every given field must match. */
export interface ActivityFilter {
	/** The proposal's slug, e.g. `GCP-1`. */
	proposal?: string;
	/** Who acted: CAIP-10 id or address, case-insensitive. */
	member?: string;
	kind?: Activity['kind'];
}

/** Data and collection filter of each governance collection. */
export interface GovernanceCollections {
	bodies: { data: Body; filter: BodyFilter };
	proposals: { data: Proposal; filter: ProposalFilter };
	members: { data: Member; filter: MemberFilter };
	activities: { data: Activity; filter: ActivityFilter };
}

export type GovernanceCollection = keyof GovernanceCollections;

/** `getLiveEntry(collection, id)`: Astro passes a string id as `{ id }`. */
export interface EntryFilter {
	id: string;
}

export type GovernanceLoader<C extends GovernanceCollection> = LiveLoader<
	GovernanceCollections[C]['data'],
	EntryFilter,
	GovernanceCollections[C]['filter'],
	GovernanceError
>;

/** The server could not be reached or did not answer with its data. */
export class GovernanceError extends Error {
	/** The server's HTTP status; undefined when there was no response. */
	readonly status: number | undefined;

	constructor(message: string, status?: number, options?: { cause?: unknown }) {
		super(message, options);
		this.name = 'GovernanceError';
		this.status = status;
	}

	static is(error: unknown): error is GovernanceError {
		return error instanceof Error && error.name === 'GovernanceError';
	}
}

/**
 * The server's daoURI, its DAOIP-2 entry document, for other tools: the
 * server's public origin (its `PUBLIC_URL`) and `/api/v1/dao`. /governance links
 * to it. A link, not a request: the site reads the server through the binding.
 */
export const DAO_URI = 'https://governance.superbenefit.org/api/v1/dao';

/**
 * The public API, as the Metagovernance page lists it for people and other
 * tools. `docs` is the OpenAPI document, the API's own description: the
 * server has no separate documentation page. Each description follows the
 * server's own (types/governance-api.d.ts).
 */
const API_BASE = 'https://governance.superbenefit.org/api';
export const API_LINKS = {
	docs: `${API_BASE}/v1/openapi.json`,
	endpoints: [
		{ path: '/api/v1/dao', href: `${API_BASE}/v1/dao`, text: "SuperBenefit DAO's daoURI document (DAOIP-2), which links to the documents below" },
		{ path: '/api/v1/bodies', href: `${API_BASE}/v1/bodies`, text: 'Each governing body with its settings and permissions' },
		{ path: '/api/v1/members', href: `${API_BASE}/v1/members`, text: 'Every member of every body, with their roles, voting power and delegations' },
		{ path: '/api/v1/proposals', href: `${API_BASE}/v1/proposals`, text: 'Every proposal, on-chain and legacy Snapshot votes, with summaries' },
		{ path: '/api/v1/proposals/{slug}', href: `${API_BASE}/v1/proposals/GCP-1`, text: "One proposal with its description, its actions and, once it's closed, its votes" },
		{ path: '/api/v1/activity', href: `${API_BASE}/v1/activity`, text: 'Every creation, vote, approval and execution of closed and legacy proposals' },
		{ path: '/api/v1/governance.md', href: `${API_BASE}/v1/governance.md`, text: "SuperBenefit's governance document (GOVERNANCE.md), followed by what each body can do, in plain language, as one Markdown document" },
		{ path: '/api/v1/documents', href: `${API_BASE}/v1/documents`, text: 'The agreements, policies, proposal templates and guides, as Markdown' },
		{ path: '/api/v1/contracts', href: `${API_BASE}/v1/contracts`, text: "The DAO's contracts (DAOIP-2)" },
		{ path: '/api/v1/status', href: `${API_BASE}/v1/status`, text: "The data sync's health and any gaps in the data" },
		{ path: '/api/v1/openapi.json', href: `${API_BASE}/v1/openapi.json`, text: 'The OpenAPI specification for this API' },
	],
} as const;

/**
 * Host of requests through the service binding. A service binding ignores
 * the host and hands the request to the bound Worker; only the path matters.
 */
const SERVICE_ORIGIN = 'https://governance-server';

interface Fetcher {
	fetch(request: Request): Promise<Response>;
}

function isFetcher(value: unknown): value is Fetcher {
	return typeof value === 'object' && value !== null && typeof (value as { fetch?: unknown }).fetch === 'function';
}

/**
 * The Worker's bindings and vars. Imported on first use, not at the top of
 * the module: `astro sync` and `astro check` load the live config in Node,
 * where `cloudflare:workers` does not exist.
 */
async function workerEnv(): Promise<Readonly<Record<string, unknown>>> {
	const { env } = await import('cloudflare:workers');
	return env;
}

/** GET a path of the API, through GOVERNANCE_URL in local dev, else the binding. */
async function request(path: string): Promise<Response> {
	const headers = { Accept: 'application/json' };
	const env = await workerEnv();
	const base = env.GOVERNANCE_URL;
	if (typeof base === 'string' && base.trim() !== '') {
		return fetch(new Request(new URL(path, base), { headers }));
	}
	const binding = env.GOVERNANCE;
	if (isFetcher(binding)) return binding.fetch(new Request(new URL(path, SERVICE_ORIGIN), { headers }));
	throw new GovernanceError('The governance server is not configured: no GOVERNANCE binding or GOVERNANCE_URL.');
}

/** The JSON document at `path`, or null when the server answers 404. */
async function read<T>(path: string): Promise<T | null> {
	let response: Response;
	try {
		response = await request(path);
	} catch (cause) {
		if (GovernanceError.is(cause)) throw cause;
		throw new GovernanceError('The governance server could not be reached.', undefined, { cause });
	}
	if (response.status === 404) return null;
	if (!response.ok) throw new GovernanceError(`The governance server answered ${response.status}.`, response.status);
	try {
		return (await response.json()) as T;
	} catch (cause) {
		throw new GovernanceError('The governance server sent a body that is not JSON.', response.status, { cause });
	}
}

/** A document that must exist; a 404 is an error, not a missing entry. */
async function document<T>(path: string): Promise<T> {
	const doc = await read<T>(path);
	if (doc === null) throw new GovernanceError(`The governance server has no ${path}.`, 404);
	return doc;
}

function failure(cause: unknown): { error: GovernanceError } {
	return {
		error: GovernanceError.is(cause) ? cause : new GovernanceError('The governance data could not be read.', undefined, { cause }),
	};
}

function list<T>(value: T[] | undefined, what: string): T[] {
	if (!Array.isArray(value)) throw new GovernanceError(`The governance server's ${what} document has no ${what} list.`);
	return value;
}


const lower = (value: string) => value.toLowerCase();

/** The plain address of a CAIP-10 id (`eip155:1:0x…`), or the value itself. */
function addressOf(id: string): string {
	return id.slice(id.lastIndexOf(':') + 1);
}

/** Whether a CAIP-10 id names `wanted` (a CAIP-10 id or an address), case-insensitive. */
function sameAccount(id: string, wanted: string): boolean {
	return lower(id) === lower(wanted) || lower(addressOf(id)) === lower(addressOf(wanted));
}

/** The prefix of a proposal slug: `GCP` for `GCP-1`. */
function slugPrefix(slug: string): string {
	return slug.slice(0, Math.max(0, slug.lastIndexOf('-')));
}

/**
 * A body's key, its entry id: its slug (the proposals' slug prefix, e.g.
 * `gcp`), lowercased, or its lowercase address while its metadata is pending.
 */
export function bodyKey(body: Pick<Body, 'id' | 'slug'>): string {
	return lower(body.slug ?? addressOf(body.id));
}

function matchesBody(body: Body, wanted: string): boolean {
	return bodyKey(body) === lower(wanted) || sameAccount(body.id, wanted);
}

function matchesProposal(p: ProposalSummary, f: ProposalFilter): boolean {
	if (f.body && !(p.body && (sameAccount(p.body, f.body) || lower(slugPrefix(p.slug)) === lower(f.body)))) return false;
	if (f.status && lower(p.status ?? '') !== lower(f.status)) return false;
	if (f.type && p['proposal-type'] !== f.type) return false;
	if (f.source && p.source !== f.source) return false;
	return true;
}

function matchesMember(m: Member, f: MemberFilter): boolean {
	const body = f.body;
	return !body || m.memberships.some((ms) => sameAccount(ms.body, body));
}

function matchesActivity(a: Activity, f: ActivityFilter): boolean {
	if (f.proposal && a.proposal.slug !== f.proposal) return false;
	if (f.member && !sameAccount(a.member.id, f.member)) return false;
	if (f.kind && a.kind !== f.kind) return false;
	return true;
}

type BodiesDocument = Schemas['Bodies'];
type ProposalsDocument = Schemas['Proposals'];
type MembersDocument = Schemas['Members'];
type ActivityDocument = Schemas['ActivityLog'];

function bodyEntry(body: Body): LiveDataEntry<Body> {
	const id = bodyKey(body);
	return { id, data: body, cacheHint: { tags: ['bodies', `body:${id}`] } };
}

function proposalEntry(proposal: Proposal): LiveDataEntry<Proposal> {
	return { id: proposal.slug, data: proposal, cacheHint: { tags: ['proposals', `proposal:${proposal.slug}`] } };
}

function memberEntry(member: Member): LiveDataEntry<Member> {
	return { id: member.address, data: member, cacheHint: { tags: ['members', `member:${lower(member.address)}`] } };
}

function activityEntry(activity: Activity): LiveDataEntry<Activity> {
	return { id: activity.id, data: activity, cacheHint: { tags: ['activities', `proposal:${activity.proposal.slug}`] } };
}

function collectionOf<T extends Record<string, unknown>>(tag: GovernanceCollection, entries: LiveDataEntry<T>[]): LiveDataCollection<T> {
	return { entries, cacheHint: { tags: [tag] } };
}

/** The API path of a proposal's detail document. */
function proposalPath(slug: string): string {
	return `/api/v1/proposals/${encodeURIComponent(slug)}`;
}

const loaders: { [C in GovernanceCollection]: Omit<GovernanceLoader<C>, 'name'> } = {
	bodies: {
		async loadCollection({ filter }) {
			try {
				const doc = await document<BodiesDocument>('/api/v1/bodies');
				const bodies = list(doc.bodies, 'bodies').filter((b) => !filter?.kind || b.kind === filter.kind);
				return collectionOf('bodies', bodies.map(bodyEntry));
			} catch (cause) {
				return failure(cause);
			}
		},
		async loadEntry({ filter }) {
			try {
				const doc = await document<BodiesDocument>('/api/v1/bodies');
				const body = list(doc.bodies, 'bodies').find((b) => matchesBody(b, filter.id));
				return body && bodyEntry(body);
			} catch (cause) {
				return failure(cause);
			}
		},
	},
	proposals: {
		async loadCollection({ filter }) {
			try {
				const doc = await document<ProposalsDocument>('/api/v1/proposals');
				const proposals = list(doc.proposals, 'proposals').filter((p) => !filter || matchesProposal(p, filter));
				return collectionOf('proposals', proposals.map(proposalEntry));
			} catch (cause) {
				return failure(cause);
			}
		},
		async loadEntry({ filter }) {
			try {
				const doc = await read<ProposalDetail>(proposalPath(filter.id));
				if (doc === null) return undefined;
				const { '@context': _context, ...proposal } = doc;
				return proposalEntry(proposal);
			} catch (cause) {
				return failure(cause);
			}
		},
	},
	members: {
		async loadCollection({ filter }) {
			try {
				const doc = await document<MembersDocument>('/api/v1/members');
				const members = list(doc.members, 'members').filter((m) => !filter || matchesMember(m, filter));
				return collectionOf('members', members.map(memberEntry));
			} catch (cause) {
				return failure(cause);
			}
		},
		async loadEntry({ filter }) {
			try {
				const doc = await document<MembersDocument>('/api/v1/members');
				const member = list(doc.members, 'members').find((m) => sameAccount(m.id, filter.id));
				return member && memberEntry(member);
			} catch (cause) {
				return failure(cause);
			}
		},
	},
	activities: {
		async loadCollection({ filter }) {
			try {
				const doc = await document<ActivityDocument>('/api/v1/activity');
				const activities = list(doc.activities, 'activities').filter((a) => !filter || matchesActivity(a, filter));
				return collectionOf('activities', activities.map(activityEntry));
			} catch (cause) {
				return failure(cause);
			}
		},
		async loadEntry({ filter }) {
			try {
				const doc = await document<ActivityDocument>('/api/v1/activity');
				const activity = list(doc.activities, 'activities').find((a) => a.id === filter.id);
				return activity && activityEntry(activity);
			} catch (cause) {
				return failure(cause);
			}
		},
	},
};

/** The live loader of one governance collection. */
export function governanceLoader<C extends GovernanceCollection>(collection: C): GovernanceLoader<C> {
	return { name: `governance:${collection}`, ...loaders[collection] } as GovernanceLoader<C>;
}

// Documents: the governance repository's agreements, policies, proposal
// templates and guides, read once per build (§7, Documents).

export type GovernanceDocument = Schemas['Document'];
type DocumentSet = Schemas['Documents'];

/** Origin the build reads the documents from when `GOVERNANCE_URL` is not set. */
export const DOCUMENTS_ORIGIN = 'https://governance.superbenefit.org';

/**
 * Where the entries sit, relative to the project root: each document keeps
 * its repository path under it in `filePath`, which src/site/docs.ts reads
 * back. The files themselves don't exist.
 */
export const DOCUMENTS_DIR = 'src/content/docs/';

/**
 * The documents the site renders at their own routes (src/pages), with their
 * ids in the `rootDocs` collection. Every other document is in `docs`.
 */
export const ROOT_DOCUMENTS: Readonly<Record<string, string>> = {
	'CODE_OF_CONDUCT.md': 'code-of-conduct',
	'CONTRIBUTING.md': 'contributing',
};

/**
 * Where the published paths are left for src/plugins/governance-links.mjs,
 * which runs inside Astro's Markdown processor and has no other way to know
 * them.
 */
export const DOCUMENT_PATHS = Symbol.for('superbenefit.governance.documentPaths');

/**
 * The entry id of a document, as Astro's glob() loader would give the same
 * file: each path segment slugged with github-slugger, without `.md`, and
 * without a trailing `/index` (the root `index.md` is `index`, which the
 * site does not publish: the home page takes its place).
 */
export function documentId(path: string): string {
	return path
		.replace(/\.md$/, '')
		.split('/')
		.map((segment) => githubSlug(segment))
		.join('/')
		.replace(/\/index$/, '');
}

function buildEnv(name: string): string | undefined {
	const value = typeof process === 'undefined' ? undefined : process.env[name];
	return value?.trim() || undefined;
}

async function fetchDocuments(): Promise<DocumentSet> {
	const url = new URL('/api/v1/documents', buildEnv('GOVERNANCE_URL') ?? DOCUMENTS_ORIGIN);
	let response: Response;
	try {
		response = await fetch(url, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(30_000) });
	} catch (cause) {
		throw new GovernanceError(`The governance documents could not be read from ${url.href}.`, undefined, { cause });
	}
	if (!response.ok) throw new GovernanceError(`${url.href} answered ${response.status}.`, response.status);
	let set: DocumentSet;
	try {
		set = (await response.json()) as DocumentSet;
	} catch (cause) {
		throw new GovernanceError(`${url.href} sent a body that is not JSON.`, response.status, { cause });
	}
	if (!Array.isArray(set?.documents) || set.documents.length === 0) {
		throw new GovernanceError(`${url.href} has no documents: the server has not loaded the governance repository yet.`);
	}
	(globalThis as Record<symbol, unknown>)[DOCUMENT_PATHS] = set.documents.map((doc) => doc.path);
	return set;
}

/** Shared by both collections of one content sync, so a build reads the documents once. */
let pending: { at: number; set: Promise<DocumentSet> } | undefined;
const REUSE_MS = 60_000;

/** Forgets the last read, so the next one goes to the server (tests). */
export function forgetDocuments(): void {
	pending = undefined;
}

/** The documents, read at most once a minute; a failed read is not reused. */
export function readDocuments(now = Date.now()): Promise<DocumentSet> {
	if (!pending || now - pending.at > REUSE_MS) {
		const set = fetchDocuments();
		pending = { at: now, set };
		set.catch(() => {
			if (pending?.set === set) pending = undefined;
		});
	}
	return pending.set;
}

/**
 * A content loader for the `docs` collection (every document but the root
 * documents) or the `rootDocs` collection (the root documents). Entries are
 * parsed with the collection's schema and rendered with the site's Markdown
 * processor, as the glob() loader would render the same files.
 */
export function documentsLoader(collection: 'docs' | 'rootDocs'): Loader {
	return {
		name: `governance-${collection}`,
		async load({ store, parseData, renderMarkdown, generateDigest, config }) {
			const set = await readDocuments();
			const paths = set.documents.map((doc) => doc.path);
			const wanted = set.documents.filter((doc) => (collection === 'rootDocs') === Object.hasOwn(ROOT_DOCUMENTS, doc.path));
			const ids = new Map<string, string>();
			for (const doc of wanted) {
				const id = collection === 'rootDocs' ? ROOT_DOCUMENTS[doc.path] : documentId(doc.path);
				const clash = ids.get(id);
				if (clash) throw new GovernanceError(`The governance documents ${clash} and ${doc.path} would both be published as ${id}.`);
				ids.set(id, doc.path);
				const filePath = DOCUMENTS_DIR + doc.path;
				// A document is rendered again when it or the set of published
				// paths changes, because its links depend on both.
				const digest = generateDigest(JSON.stringify({ doc, paths }));
				const existing = store.get(id);
				if (existing && existing.digest === digest && existing.filePath === filePath) continue;
				const fileURL = new URL(filePath, config.root);
				const data = await parseData({ id, data: doc.frontmatter, filePath: decodeURIComponent(fileURL.pathname) });
				const body = doc.body.trim();
				// JSON is YAML, so the processor gets the front matter as glob() would pass it.
				const rendered = await renderMarkdown(`---\n${JSON.stringify(doc.frontmatter)}\n---\n${body}`, { fileURL });
				store.set({ id, data, body, filePath, digest, rendered });
			}
			for (const id of store.keys()) if (!ids.has(id)) store.delete(id);
		},
	};
}
