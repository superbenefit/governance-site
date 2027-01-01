/**
 * The governance loaders: the only code in the site that knows the governance
 * server.
 *
 * Live loader: every request goes to the
 * server's read-only API. In production it goes through the
 * `GOVERNANCE` service binding with `fetch`, never RPC methods, because
 * Workers Cache only covers `fetch`. `astro dev` sends it to
 * `GOVERNANCE_URL`, or else the server's public origin, with the global
 * `fetch`.
 *
 * - `loadCollection` fetches the whole document (DAOIP-2 has no paging) and
 *   filters it here.
 * - `loadEntry` fetches `/api/v1/proposals/{slug}` for a proposal and picks a
 *   body, member, activity, cell or contract from its document.
 * - Every entry carries a `cacheHint` with tags such as `proposals` and
 *   `proposal:GCP-1`.
 * - Nothing here throws. A server that is down, answers 5xx or sends an
 *   unexpected body comes back as `{ error: GovernanceError }`; an unknown
 *   entry comes back as `undefined`, which Astro turns into a
 *   `LiveEntryNotFoundError`.
 *
 * Build-time loaders: at build time, `documentsLoader` reads
 * `/api/v1/documents` once over HTTPS, from `GOVERNANCE_URL` or else the
 * server's public origin, and fills the `docs`
 * collection (src/content.config.ts). `snapshotProposalsLoader` reads the 16
 * legacy Snapshot proposals the same way and fills `snapshotProposals` with
 * their Markdown text. `proposalListLoader` reads the proposal list the same
 * way and fills `proposalList` with each proposal's title and body, for the
 * link preview images. `cellTextsLoader` fills `cellTexts` with the longer
 * description in each cell's file. A build that cannot read them fails, so it never
 * replaces the live site with an empty one.
 *
 * Types come from the server's OpenAPI document (`npm run api:types`), so the
 * site has no second schema of the API.
 */
import { GOVERNANCE_URL } from 'astro:env/server';
import type { LiveDataCollection, LiveDataEntry } from 'astro';
import type { LiveLoader, Loader } from 'astro/loaders';
import type { components } from '../../types/governance-api';
import { addressOf, bodyKey } from '../governance/links.ts';
import { documentId } from '../site/docs.ts';

type Schemas = components['schemas'];

export type Body = Schemas['Body'];
export type Member = Schemas['Member'];
export type Activity = Schemas['Activity'];
export type Cell = Schemas['Cell'];
export type Contract = Schemas['Contract'];
export type ProposalSummary = Schemas['Proposal'];
export type ProposalDetail = Schemas['ProposalDetail'];
/**
 * A proposal entry: the list item from `getLiveCollection`, plus the decoded
 * actions and activities from `getLiveEntry`. `getLiveEntry` also gives an
 * on-chain proposal's description, sanitized HTML from the server, as the
 * entry's rendered content, for `render()`. A legacy proposal's text is in the
 * `snapshotProposals` collection.
 */
export type Proposal = ProposalSummary & Partial<Pick<ProposalDetail, 'actions' | 'activities'>>;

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

/** `getLiveCollection('cells')` and `getLiveCollection('contracts')` take no filter. */
export type NoFilter = Record<string, never>;

/** Data and collection filter of each governance collection. */
export interface GovernanceCollections {
	bodies: { data: Body; filter: BodyFilter };
	proposals: { data: Proposal; filter: ProposalFilter };
	members: { data: Member; filter: MemberFilter };
	activities: { data: Activity; filter: ActivityFilter };
	cells: { data: Cell; filter: NoFilter };
	contracts: { data: Contract; filter: NoFilter };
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
 * server's public origin (its `PUBLIC_URL`) and `/api/v1/dao`. The Legal page
 * links to it. A link, not a request: the site reads the server through the binding.
 */
export const DAO_URI = 'https://governance.superbenefit.org/api/v1/dao';

/**
 * The server's API reference: a page that lists every endpoint with what it
 * returns, drawn from its OpenAPI document. The home and Metagovernance pages
 * link to it.
 */
export const API_REFERENCE = 'https://governance.superbenefit.org/api/v1/';

/** Where a cell's DAOIP-2 document is served, for other tools: this and the cell's slug. */
export const CELL_DOCUMENTS = 'https://governance.superbenefit.org/api/v1/cells/';

/**
 * Host of requests through the service binding. A service binding ignores
 * the host and hands the request to the bound Worker; only the path matters.
 */
const SERVICE_ORIGIN = 'https://governance-server';

/**
 * GET a path of the API. `astro dev` reads `GOVERNANCE_URL`, or else the
 * server's public origin, with the global `fetch`; the deployed Worker uses
 * the `GOVERNANCE` service binding. `cloudflare:workers` is imported on first
 * use, not at the top of the module, because `astro sync` (run by `astro
 * check` and `astro build`) loads src/live.config.ts in Node, where that
 * module does not exist.
 */
async function request(path: string): Promise<Response> {
	const headers = { Accept: 'application/json' };
	if (import.meta.env.DEV) return fetch(new Request(new URL(path, GOVERNANCE_URL ?? DOCUMENTS_ORIGIN), { headers }));
	const { env } = await import('cloudflare:workers');
	return env.GOVERNANCE.fetch(new Request(new URL(path, SERVICE_ORIGIN), { headers }));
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

/** Whether a CAIP-10 id names `wanted` (a CAIP-10 id or an address), case-insensitive. */
function sameAccount(id: string, wanted: string): boolean {
	return lower(id) === lower(wanted) || lower(addressOf(id)) === lower(addressOf(wanted));
}

/** The prefix of a proposal slug: `GCP` for `GCP-1`. */
function slugPrefix(slug: string): string {
	return slug.slice(0, Math.max(0, slug.lastIndexOf('-')));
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
type CellsDocument = Schemas['Cells'];
type ContractsDocument = Schemas['Contracts'];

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

function cellEntry(cell: Cell): LiveDataEntry<Cell> {
	return { id: cell.slug, data: cell, cacheHint: { tags: ['cells', `cell:${cell.slug}`] } };
}

function contractEntry(contract: Contract): LiveDataEntry<Contract> {
	return { id: lower(addressOf(contract.id)), data: contract, cacheHint: { tags: ['contracts'] } };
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
				const { '@context': _context, description, markdown: _markdown, authors: _authors, ...proposal } = doc;
				const entry = proposalEntry(proposal);
				return proposal.source === 'aragon' && description ? { ...entry, rendered: { html: description } } : entry;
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
	cells: {
		async loadCollection() {
			try {
				const doc = await document<CellsDocument>('/api/v1/cells');
				return collectionOf('cells', list(doc.cells, 'cells').map(cellEntry));
			} catch (cause) {
				return failure(cause);
			}
		},
		async loadEntry({ filter }) {
			try {
				const doc = await document<CellsDocument>('/api/v1/cells');
				const cell = list(doc.cells, 'cells').find((c) => c.slug === filter.id);
				return cell && cellEntry(cell);
			} catch (cause) {
				return failure(cause);
			}
		},
	},
	contracts: {
		async loadCollection() {
			try {
				const doc = await document<ContractsDocument>('/api/v1/contracts');
				return collectionOf('contracts', list(doc.contracts, 'contracts').map(contractEntry));
			} catch (cause) {
				return failure(cause);
			}
		},
		async loadEntry({ filter }) {
			try {
				const doc = await document<ContractsDocument>('/api/v1/contracts');
				const contract = list(doc.contracts, 'contracts').find((c) => sameAccount(c.id, filter.id));
				return contract && contractEntry(contract);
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
// templates and guides, read once per build.

type DocumentSet = Schemas['Documents'];

/** The server's public origin, read when `GOVERNANCE_URL` is not set. */
export const DOCUMENTS_ORIGIN = 'https://governance.superbenefit.org';

/** A JSON document of the API at build time, from `GOVERNANCE_URL` or else the server's public origin. */
async function buildRead<T>(path: string): Promise<T> {
	if (path.startsWith('/api/v1/documents')) return (await import('./preview-documents.json')).default as T;
	const url = new URL(path, GOVERNANCE_URL ?? DOCUMENTS_ORIGIN);
	let response: Response;
	try {
		response = await fetch(url, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(30_000) });
	} catch (cause) {
		throw new GovernanceError(`The governance server could not be read at ${url.href}.`, undefined, { cause });
	}
	if (!response.ok) throw new GovernanceError(`${url.href} answered ${response.status}.`, response.status);
	try {
		return (await response.json()) as T;
	} catch (cause) {
		throw new GovernanceError(`${url.href} sent a body that is not JSON.`, response.status, { cause });
	}
}

async function fetchDocuments(): Promise<DocumentSet> {
	const set = await buildRead<DocumentSet>('/api/v1/documents');
	if (!Array.isArray(set?.documents) || set.documents.length === 0) {
		throw new GovernanceError('The governance server has no documents: it has not loaded the governance repository yet.');
	}
	return set;
}

/**
 * The content loader of the `docs` collection: every published document,
 * with its repository path in `path`. Each entry is parsed with the
 * collection's schema and rendered with the site's Markdown processor.
 *
 * The Markdown is rendered with its front matter plus a `governance` key that
 * holds the document's path and every published path: the links plugin
 * (src/plugins/governance-links.mjs) reads them there to point links between
 * documents at their pages.
 */
export function documentsLoader(): Loader {
	return {
		name: 'governance-documents',
		async load({ store, parseData, renderMarkdown, generateDigest }) {
			const set = await fetchDocuments();
			const published = set.documents.map((doc) => doc.path);
			const ids = new Map<string, string>();
			for (const doc of set.documents) {
				const id = documentId(doc.path);
				const clash = ids.get(id);
				if (clash) throw new GovernanceError(`The governance documents ${clash} and ${doc.path} would both be published as ${id}.`);
				ids.set(id, doc.path);
				// A document is rendered again when it or the set of published
				// paths changes, because its links depend on both.
				const digest = generateDigest(JSON.stringify({ doc, published }));
				if (store.get(id)?.digest === digest) continue;
				const data = await parseData({ id, data: { ...doc.frontmatter, path: doc.path } });
				const body = doc.body.trim();
				const frontmatter = { ...doc.frontmatter, governance: { path: doc.path, published } };
				// JSON is YAML, so this is ordinary front matter to the processor.
				const rendered = await renderMarkdown(`---\n${JSON.stringify(frontmatter)}\n---\n${body}`);
				store.set({ id, data, body, digest, rendered });
			}
			for (const id of store.keys()) if (!ids.has(id)) store.delete(id);
		},
	};
}

/**
 * The content loader of the `snapshotProposals` collection: SuperBenefit's
 * legacy Snapshot proposals, with their slug as the entry id (`14-L`). The
 * text is Markdown, exactly as each proposal was signed, rendered with the
 * site's Markdown processor. `authors` lists the authors the text names,
 * when it names them.
 *
 * The Markdown is rendered with `source: snapshot` in its front matter, which
 * src/plugins/snapshot-proposals.mjs reads to adjust these texts for the
 * proposal page.
 */
export function snapshotProposalsLoader(): Loader {
	return {
		name: 'governance-snapshot-proposals',
		async load({ store, parseData, renderMarkdown, generateDigest }) {
			const doc = await buildRead<ProposalsDocument>('/api/v1/proposals');
			const slugs = list(doc.proposals, 'proposals')
				.filter((p) => p.source === 'snapshot')
				.map((p) => p.slug);
			for (const slug of slugs) {
				const detail = await buildRead<ProposalDetail>(proposalPath(slug));
				if (typeof detail.markdown !== 'string') {
					const url = new URL(proposalPath(slug), GOVERNANCE_URL ?? DOCUMENTS_ORIGIN);
					throw new GovernanceError(
						`${url.href} has no \`markdown\` field, so this governance server is older than the site and can't give the text of legacy proposal ${slug}.`,
					);
				}
				const digest = generateDigest({ markdown: detail.markdown, authors: detail.authors ?? null });
				if (store.get(slug)?.digest === digest) continue;
				const data = await parseData({ id: slug, data: detail.authors ? { authors: detail.authors } : {} });
				const rendered = await renderMarkdown(`---\n${JSON.stringify({ source: 'snapshot' })}\n---\n${detail.markdown}`);
				store.set({ id: slug, data, body: detail.markdown, digest, rendered });
			}
			for (const id of store.keys()) if (!slugs.includes(id)) store.delete(id);
		},
	};
}

/**
 * The content loader of the `cellTexts` collection: the longer description
 * in each cell's file, by the cell's slug. It is Markdown, rendered with the
 * site's Markdown processor, so it is read once per build; the rest of a cell
 * comes from the live `cells` collection. A cell without one has no entry.
 */
export function cellTextsLoader(): Loader {
	return {
		name: 'governance-cell-texts',
		async load({ store, parseData, renderMarkdown, generateDigest }) {
			const doc = await buildRead<CellsDocument>('/api/v1/cells');
			const texts = list(doc.cells, 'cells').flatMap(({ slug, about }) => (about?.trim() ? [{ slug, about }] : []));
			for (const { slug, about } of texts) {
				const digest = generateDigest(about);
				if (store.get(slug)?.digest === digest) continue;
				const data = await parseData({ id: slug, data: {} });
				store.set({ id: slug, data, body: about, digest, rendered: await renderMarkdown(about) });
			}
			for (const id of store.keys()) if (!texts.some(({ slug }) => slug === id)) store.delete(id);
		},
	};
}

/**
 * The content loader of the `proposalList` collection: every proposal's
 * title, body and source as of the build, by slug (`GCP-1`, `14-L`), read
 * once from `/api/v1/proposals`. The link preview images
 * (src/pages/og/[...slug].ts) are drawn from it at build time; the proposal
 * pages themselves read the live `proposals` collection.
 */
export function proposalListLoader(): Loader {
	return {
		name: 'governance-proposal-list',
		async load({ store, parseData, generateDigest }) {
			const doc = await buildRead<ProposalsDocument>('/api/v1/proposals');
			const proposals = list(doc.proposals, 'proposals');
			const slugs = proposals.map((p) => p.slug);
			for (const p of proposals) {
				const fields = { name: p.name, body: p.body, source: p.source };
				const digest = generateDigest(fields);
				if (store.get(p.slug)?.digest === digest) continue;
				const data = await parseData({ id: p.slug, data: fields });
				store.set({ id: p.slug, data, digest });
			}
			for (const id of store.keys()) if (!slugs.includes(id)) store.delete(id);
		},
	};
}
