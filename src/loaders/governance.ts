/**
 * The governance live loader (docs/PLAN.md §7, Live collections): the only
 * code in the site that knows the governance server.
 *
 * Every request goes to the server's read-only API (§6). In production it
 * goes through the `GOVERNANCE` service binding with `fetch`, never RPC
 * methods, because Workers Cache only covers `fetch` (§2). In local dev,
 * `GOVERNANCE_URL` (set in `.dev.vars`) takes precedence and the request goes
 * to that origin with the global `fetch`.
 *
 * - `loadCollection` fetches the whole document (DAOIP-2 has no paging) and
 *   filters it here.
 * - `loadEntry` fetches `/v1/proposals/{slug}` for a proposal and picks a
 *   body, member or activity from its document.
 * - Every entry carries a `cacheHint`: tags such as `proposals` and
 *   `proposal:GCP-1`, and `lastModified`, the server's `synced_at` (the
 *   documents' `asOf.time`).
 * - Nothing here throws. A server that is down, answers 5xx or sends an
 *   unexpected body comes back as `{ error: GovernanceError }`; an unknown
 *   entry comes back as `undefined`, which Astro turns into a
 *   `LiveEntryNotFoundError`.
 *
 * Types come from the server's OpenAPI document (`npm run api:types`), so the
 * site has no second schema of the API.
 */
import type { CacheHint, LiveDataCollection, LiveDataEntry } from 'astro';
import type { LiveLoader } from 'astro/loaders';
import type { components } from '../../types/governance-api';

type Schemas = components['schemas'];

export type AsOf = Schemas['AsOf'];
export type Body = Schemas['Body'];
export type Member = Schemas['Member'];
export type Activity = Schemas['Activity'];
export type Status = Schemas['Status'];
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
	/** The status, e.g. `ACTIVE`, case-insensitive. */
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
	status: { data: Status; filter: Record<string, never> };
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

/** The id of the single `status` entry. */
export const STATUS_ID = 'status';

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

/** `synced_at` (Unix seconds) as a Date. */
function syncedAt(seconds: number | undefined): Date | undefined {
	return seconds === undefined ? undefined : new Date(seconds * 1000);
}

function cacheHint(tags: string[], seconds: number | undefined): CacheHint {
	const lastModified = syncedAt(seconds);
	return lastModified ? { tags, lastModified } : { tags };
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
type StatusDocument = Schemas['StatusDocument'];

function bodyEntry(body: Body, asOf: AsOf): LiveDataEntry<Body> {
	const id = bodyKey(body);
	return { id, data: body, cacheHint: cacheHint(['bodies', `body:${id}`], asOf.time) };
}

function proposalEntry(proposal: Proposal, asOf: AsOf): LiveDataEntry<Proposal> {
	return { id: proposal.slug, data: proposal, cacheHint: cacheHint(['proposals', `proposal:${proposal.slug}`], asOf.time) };
}

function memberEntry(member: Member, asOf: AsOf): LiveDataEntry<Member> {
	return { id: member.address, data: member, cacheHint: cacheHint(['members', `member:${lower(member.address)}`], asOf.time) };
}

function activityEntry(activity: Activity, asOf: AsOf): LiveDataEntry<Activity> {
	return {
		id: activity.id,
		data: activity,
		cacheHint: cacheHint(['activities', `proposal:${activity.proposal.slug}`], asOf.time),
	};
}

function statusEntry(doc: StatusDocument): LiveDataEntry<Status> {
	return { id: STATUS_ID, data: doc.status, cacheHint: cacheHint(['status'], doc.status.synced_at ?? doc.asOf.time) };
}

function collectionOf<T extends Record<string, unknown>>(
	tag: GovernanceCollection,
	entries: LiveDataEntry<T>[],
	asOf: AsOf,
): LiveDataCollection<T> {
	return { entries, cacheHint: cacheHint([tag], asOf.time) };
}

/** The API path of a proposal's detail document. */
function proposalPath(slug: string): string {
	return `/v1/proposals/${encodeURIComponent(slug)}`;
}

const loaders: { [C in GovernanceCollection]: Omit<GovernanceLoader<C>, 'name'> } = {
	bodies: {
		async loadCollection({ filter }) {
			try {
				const doc = await document<BodiesDocument>('/v1/bodies');
				const bodies = list(doc.bodies, 'bodies').filter((b) => !filter?.kind || b.kind === filter.kind);
				return collectionOf('bodies', bodies.map((b) => bodyEntry(b, doc.asOf)), doc.asOf);
			} catch (cause) {
				return failure(cause);
			}
		},
		async loadEntry({ filter }) {
			try {
				const doc = await document<BodiesDocument>('/v1/bodies');
				const body = list(doc.bodies, 'bodies').find((b) => matchesBody(b, filter.id));
				return body && bodyEntry(body, doc.asOf);
			} catch (cause) {
				return failure(cause);
			}
		},
	},
	proposals: {
		async loadCollection({ filter }) {
			try {
				const doc = await document<ProposalsDocument>('/v1/proposals');
				const proposals = list(doc.proposals, 'proposals').filter((p) => !filter || matchesProposal(p, filter));
				return collectionOf('proposals', proposals.map((p) => proposalEntry(p, doc.asOf)), doc.asOf);
			} catch (cause) {
				return failure(cause);
			}
		},
		async loadEntry({ filter }) {
			try {
				const doc = await read<ProposalDetail>(proposalPath(filter.id));
				if (doc === null) return undefined;
				const { '@context': _context, asOf, ...proposal } = doc;
				return proposalEntry(proposal, asOf);
			} catch (cause) {
				return failure(cause);
			}
		},
	},
	members: {
		async loadCollection({ filter }) {
			try {
				const doc = await document<MembersDocument>('/v1/members');
				const members = list(doc.members, 'members').filter((m) => !filter || matchesMember(m, filter));
				return collectionOf('members', members.map((m) => memberEntry(m, doc.asOf)), doc.asOf);
			} catch (cause) {
				return failure(cause);
			}
		},
		async loadEntry({ filter }) {
			try {
				const doc = await document<MembersDocument>('/v1/members');
				const member = list(doc.members, 'members').find((m) => sameAccount(m.id, filter.id));
				return member && memberEntry(member, doc.asOf);
			} catch (cause) {
				return failure(cause);
			}
		},
	},
	activities: {
		async loadCollection({ filter }) {
			try {
				const doc = await document<ActivityDocument>('/v1/activity');
				const activities = list(doc.activities, 'activities').filter((a) => !filter || matchesActivity(a, filter));
				return collectionOf('activities', activities.map((a) => activityEntry(a, doc.asOf)), doc.asOf);
			} catch (cause) {
				return failure(cause);
			}
		},
		async loadEntry({ filter }) {
			try {
				const doc = await document<ActivityDocument>('/v1/activity');
				const activity = list(doc.activities, 'activities').find((a) => a.id === filter.id);
				return activity && activityEntry(activity, doc.asOf);
			} catch (cause) {
				return failure(cause);
			}
		},
	},
	status: {
		async loadCollection() {
			try {
				const doc = await document<StatusDocument>('/v1/status');
				const entry = statusEntry(doc);
				return { entries: [entry], cacheHint: entry.cacheHint };
			} catch (cause) {
				return failure(cause);
			}
		},
		async loadEntry({ filter }) {
			if (filter.id !== STATUS_ID) return undefined;
			try {
				return statusEntry(await document<StatusDocument>('/v1/status'));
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
