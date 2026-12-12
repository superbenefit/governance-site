/**
 * Plain-language descriptions of a governance body (docs/PLAN.md §7 Body
 * page, R1): its settings, and who can do what, including grants to anyone
 * (`ANY_ADDR`) and what each permission's condition currently allows.
 *
 * Everything here is a pure function of the server's documents, so the pages
 * only lay the results out. Plain erasable TypeScript, so Node's type
 * stripping can load it in tests.
 */
import type { Body, Member } from '../loaders/governance.ts';
import { addressOf, bodyPath, etherscanAddress, evidenceLinks, memberPath, shortAddress } from './links.ts';
import type { ExplorerLink } from './links.ts';

type Permission = Body['permissions'][number];
type Membership = Member['memberships'][number];

/** The grantee that means "any address". */
export const ANY_ADDR = 'ANY_ADDR';

/** GovernanceERC20 tokens (the SPRB token) have 18 decimals. */
export const TOKEN_DECIMALS = 18;

/** Aragon's ratio base: 10^6 is 100% (supportThreshold, minParticipation, …). */
const RATIO_BASE = 1_000_000;

const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000';

/** Whether a live collection error means "no such entry" (a 404), not "server unavailable". */
export function isNotFound(error: unknown): boolean {
	return error instanceof Error && error.name === 'LiveEntryNotFoundError';
}

/** Someone or something named on the page, with where to read more about it. */
export interface Party {
	label: string;
	/** A page on this site or the address on Etherscan; none for "anyone". */
	href?: string;
}

/** Names for the addresses a body's page mentions. */
export interface Directory {
	/** The body whose page this is. */
	body: Body;
	/** The DAO's address, lowercased, when the body's permissions name it. */
	dao?: string;
	/** Lowercase address → name. */
	names: Map<string, Party>;
}

const lower = (value: string) => value.toLowerCase();
const addressKey = (id: string) => lower(addressOf(id));

/**
 * The DAO is the `where` of `EXECUTE_PERMISSION`, which only the DAO has; a
 * plugin's own grants all name it.
 */
function daoAddress(body: Body): string | undefined {
	const grant = body.permissions.find((p) => p.permission === 'EXECUTE_PERMISSION');
	return grant ? addressKey(grant.where) : undefined;
}

/** What a helper contract of the body is, from how its permissions use it. */
function helperRole(body: Body, helper: string): string {
	const key = addressKey(helper);
	if (body.permissions.some((p) => p.permission === 'MINT_PERMISSION' && addressKey(p.where) === key)) return 'token';
	if (body.permissions.some((p) => p.condition && addressKey(p.condition.id) === key)) return 'condition';
	return 'helper contract';
}

/** The token among the body's helpers (token voting), if any. */
export function tokenOf(body: Body): string | undefined {
	return body.helpers.find((h) => helperRole(body, h) === 'token');
}

/** Labels for the body, the DAO, the body's helpers and its members. */
export function directoryFor(body: Body, members: readonly Member[] = []): Directory {
	const names = new Map<string, Party>();
	for (const member of members) {
		names.set(lower(member.address), { label: member.ensName ?? shortAddress(member.address), href: memberPath(member.address) });
	}
	const dao = daoAddress(body);
	if (dao) names.set(dao, { label: 'the DAO', href: etherscanAddress(dao) });
	for (const helper of body.helpers) {
		names.set(addressKey(helper), { label: `the ${body.name} ${helperRole(body, helper)}`, href: etherscanAddress(helper) });
	}
	names.set(addressKey(body.id), { label: body.name, href: bodyPath(bodyKeyOf(body)) });
	return { body, dao, names };
}

/** Same as the loader's bodyKey(), kept local so this module needs no runtime import of it. */
function bodyKeyOf(body: Pick<Body, 'id' | 'slug'>): string {
	return lower(body.slug ?? addressOf(body.id));
}

/** The name of an account (CAIP-10 id, address or `ANY_ADDR`). */
export function partyOf(id: string, directory: Directory): Party {
	if (id === ANY_ADDR) return { label: 'Anyone' };
	return directory.names.get(addressKey(id)) ?? { label: shortAddress(id), href: etherscanAddress(id) };
}

/** A party's label at the start of a sentence. */
function subject(party: Party): string {
	return party.label.charAt(0).toUpperCase() + party.label.slice(1);
}

/** What a permission lets its holder do on `where`, as a verb phrase after "can". */
function action(permission: Permission, directory: Directory): string {
	const where = partyOf(permission.where, directory).label;
	const onDao = directory.dao !== undefined && addressKey(permission.where) === directory.dao;
	switch (permission.permission) {
		case 'EXECUTE_PERMISSION':
			return onDao ? 'make the DAO execute actions' : `execute actions on ${where}`;
		case 'EXECUTE_PROPOSAL_PERMISSION':
			return directory.body.kind === 'admin' && addressKey(permission.where) === addressKey(directory.body.id)
				? `create and execute proposals through ${where} on their own, in one transaction`
				: `execute a proposal in ${where} once it has passed`;
		case 'CREATE_PROPOSAL_PERMISSION':
			return `create proposals in ${where}`;
		case 'SET_METADATA_PERMISSION':
			return `change the metadata of ${where}`;
		case 'SET_TARGET_CONFIG_PERMISSION':
			return `change where the proposals of ${where} are executed`;
		case 'UPDATE_MULTISIG_SETTINGS_PERMISSION':
			return `change the approval settings of ${where}`;
		case 'UPDATE_VOTING_SETTINGS_PERMISSION':
			return `change the voting settings of ${where}`;
		case 'UPDATE_ADDRESSES_PERMISSION':
			return `add and remove the signers of ${where}`;
		case 'MINT_PERMISSION':
			return `mint new tokens of ${where}`;
		case 'UPGRADE_PLUGIN_PERMISSION':
		case 'UPGRADE_DAO_PERMISSION':
			return `upgrade ${where}`;
		case 'ROOT_PERMISSION':
			return `grant and revoke any permission on ${where}`;
		case 'MANAGE_SELECTORS_PERMISSION':
			return `change which calls ${where} allows`;
		default:
			return `use the ${permission.permission ?? `permission ${permission.permissionId.slice(0, 10)}…`} permission on ${where}`;
	}
}

/** `a`, `a and b`, `a, b and c`. */
function listOf(items: readonly string[]): string {
	if (items.length <= 1) return items.join('');
	return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

/** What a permission's condition currently allows, as a sentence; undefined without a condition. */
export function conditionText(permission: Permission, directory: Directory): string | undefined {
	const condition = permission.condition;
	if (!condition) return undefined;
	const state = condition.state;
	if (state) {
		const calls = state.selectors.map((s) => `${s.function ?? s.selector} on ${partyOf(s.where, directory).label}`);
		const transfers = state.nativeTransfers.map((t) => `sending ETH to ${partyOf(t, directory).label}`);
		const allowed = [...calls, ...transfers];
		return allowed.length === 0
			? 'Its condition currently allows nothing.'
			: `Its condition currently allows only ${listOf(allowed)}.`;
	}
	// A plugin's own helper condition: its rules are the plugin's settings.
	const body = directory.body;
	const own = body.helpers.some((h) => addressKey(h) === addressKey(condition.id));
	if (own && body.kind === 'multisig') {
		return body.settings?.onlyListed === false
			? `Its condition currently lets any address through (${body.name} is not limited to listed signers).`
			: `Its condition currently allows only the listed signers of ${body.name}.`;
	}
	if (own && body.kind === 'tokenVoting') {
		const min = stringSetting(body, 'minProposerVotingPower');
		return min === undefined || BigInt(min) === 0n
			? `Its condition currently lets any address through (${body.name} has no minimum voting power for proposals).`
			: `Its condition currently allows only addresses with at least ${formatToken(min)} tokens of voting power.`;
	}
	return `It is limited by a condition contract, ${shortAddress(condition.id)}, whose rules are not tracked here.`;
}

/** One permission in plain language, with its evidence. */
export interface PermissionLine {
	permission: Permission;
	who: Party;
	/** The grantee's label at the start of the sentence, e.g. `Anyone`, `The DAO`. */
	subject: string;
	/** True for a grant to `ANY_ADDR`. */
	anyone: boolean;
	/** The verb phrase after "can", e.g. `create proposals in General Circle`. */
	action: string;
	/** `<Who> can <action>.` */
	sentence: string;
	condition?: string;
	/** One Etherscan and one Blockscout link to the grant's log. */
	evidence: ExplorerLink[];
}

/** Every permission of the body, in plain language, grants to anyone first. */
export function permissionLines(directory: Directory): PermissionLine[] {
	const lines = directory.body.permissions.map((permission) => {
		const who = partyOf(permission.who, directory);
		const what = action(permission, directory);
		return {
			permission,
			who,
			subject: subject(who),
			anyone: permission.who === ANY_ADDR,
			action: what,
			sentence: `${subject(who)} can ${what}.`,
			condition: conditionText(permission, directory),
			evidence: evidenceLinks(permission.evidence),
		};
	});
	return lines.sort((a, b) => Number(b.anyone) - Number(a.anyone));
}

function stringSetting(body: Body, key: string): string | undefined {
	const value = body.settings?.[key];
	return typeof value === 'string' || typeof value === 'number' || typeof value === 'bigint' ? String(value) : undefined;
}

/** A token amount in base units as a decimal number of tokens, e.g. `10,000` or `258.14`. */
export function formatToken(baseUnits: string, decimals: number = TOKEN_DECIMALS): string {
	const value = BigInt(baseUnits);
	const negative = value < 0n;
	const abs = negative ? -value : value;
	const scale = 10n ** BigInt(decimals);
	const whole = (abs / scale).toLocaleString('en-US');
	const fraction = (abs % scale).toString().padStart(decimals, '0').slice(0, 4).replace(/0+$/, '');
	return `${negative ? '-' : ''}${whole}${fraction ? `.${fraction}` : ''}`;
}

/** An Aragon ratio (10^6 = 100%) as a percentage, e.g. `50%`. */
export function formatRatio(value: string): string {
	return `${(Number(value) / (RATIO_BASE / 100)).toLocaleString('en-US', { maximumFractionDigits: 4 })}%`;
}

/** A duration in seconds, e.g. `14 days`, `1 day 6 hours`, `45 minutes`. */
export function formatDuration(seconds: string): string {
	let rest = Number(seconds);
	const parts: string[] = [];
	for (const [unit, size] of [
		['day', 86400],
		['hour', 3600],
		['minute', 60],
		['second', 1],
	] as const) {
		const n = Math.floor(rest / size);
		rest -= n * size;
		if (n > 0) parts.push(`${n} ${unit}${n === 1 ? '' : 's'}`);
	}
	return parts.length ? parts.join(' ') : '0 seconds';
}

const VOTING_MODES: Record<string, string> = {
	'0': 'Standard: a vote cannot be changed, and a proposal is executed after voting ends',
	'1': 'Early execution: a proposal can be executed as soon as its outcome is certain',
	'2': 'Vote replacement: voters can change their vote until voting ends',
};

const KIND_NAMES: Record<string, string> = {
	admin: 'Admin',
	multisig: 'Multisig',
	tokenVoting: 'Token voting',
};

/** `Multisig`, `Token voting`, `Admin`, or `Unknown plugin`. */
export function kindName(body: Pick<Body, 'kind'>): string {
	return KIND_NAMES[body.kind] ?? 'Unknown plugin';
}

/** One setting in plain language. */
export interface SettingRow {
	label: string;
	value: string;
}

/** The members of `body` among `members`, with their membership in it. */
export function membershipsIn(body: Pick<Body, 'id'>, members: readonly Member[]): { member: Member; membership: Membership }[] {
	const out: { member: Member; membership: Membership }[] = [];
	for (const member of members) {
		const membership = member.memberships.find((m) => addressKey(m.body) === addressKey(body.id));
		if (membership) out.push({ member, membership });
	}
	// Token holders by voting power, largest first; others in the server's order.
	return out.sort((a, b) => {
		const wa = BigInt(a.membership.weight ?? '0');
		const wb = BigInt(b.membership.weight ?? '0');
		return wa === wb ? 0 : wa > wb ? -1 : 1;
	});
}

/** `signers`, `token holders`, `admins`. */
export function memberNoun(body: Pick<Body, 'kind'>): string {
	if (body.kind === 'multisig') return 'signers';
	if (body.kind === 'tokenVoting') return 'token holders';
	if (body.kind === 'admin') return 'admins';
	return 'members';
}

/** Where the body's proposals are executed (its target config). */
function targetText(body: Body, directory: Directory): string | undefined {
	const config = body.settings?.targetConfig;
	if (typeof config !== 'object' || config === null) return undefined;
	const { target, operation } = config as { target?: unknown; operation?: unknown };
	if (typeof target !== 'string') return undefined;
	const on = lower(target) === ZERO_ADDRESS ? 'the DAO' : partyOf(target, directory).label;
	return String(operation ?? '0') === '1' ? `${on}, by delegatecall` : on;
}

/**
 * The body's settings in plain language. `memberCount` is the number of
 * members the members document lists for it, when that document was read.
 */
export function settingRows(body: Body, memberCount?: number, directory: Directory = directoryFor(body)): SettingRow[] {
	const rows: SettingRow[] = [];
	const known = new Set(['targetConfig']);
	if (body.kind === 'multisig') {
		const min = stringSetting(body, 'minApprovals');
		known.add('minApprovals').add('onlyListed');
		if (min !== undefined) {
			rows.push({
				label: 'Approvals needed',
				value: memberCount === undefined ? `${min} signer approvals` : `${min} of ${memberCount} signers`,
			});
		}
		const onlyListed = body.settings?.onlyListed;
		if (typeof onlyListed === 'boolean') {
			rows.push({ label: 'Who can create proposals', value: onlyListed ? 'Listed signers only' : 'Any address' });
		}
	} else if (body.kind === 'tokenVoting') {
		known.add('votingMode').add('supportThreshold').add('minParticipation').add('minDuration').add('minProposerVotingPower').add('minApprovals');
		const mode = stringSetting(body, 'votingMode');
		if (mode !== undefined) rows.push({ label: 'Voting mode', value: VOTING_MODES[mode] ?? `Mode ${mode}` });
		const support = stringSetting(body, 'supportThreshold');
		if (support !== undefined) {
			rows.push({ label: 'Support needed', value: `More than ${formatRatio(support)} of the Yes and No votes` });
		}
		const participation = stringSetting(body, 'minParticipation');
		if (participation !== undefined) {
			rows.push({ label: 'Minimum participation', value: `${formatRatio(participation)} of the voting power` });
		}
		const minApprovals = stringSetting(body, 'minApprovals');
		if (minApprovals !== undefined && BigInt(minApprovals) > 0n) {
			rows.push({ label: 'Minimum approval', value: `Yes votes of at least ${formatRatio(minApprovals)} of the voting power` });
		}
		const duration = stringSetting(body, 'minDuration');
		if (duration !== undefined) rows.push({ label: 'Minimum voting period', value: formatDuration(duration) });
		const proposer = stringSetting(body, 'minProposerVotingPower');
		if (proposer !== undefined) {
			rows.push({
				label: 'Who can create proposals',
				value: BigInt(proposer) === 0n ? 'Any address' : `Holders of at least ${formatToken(proposer)} tokens of voting power`,
			});
		}
		const token = tokenOf(body);
		if (token) rows.push({ label: 'Token', value: addressOf(token) });
		if (memberCount !== undefined) rows.push({ label: 'Token holders', value: String(memberCount) });
	} else if (body.kind === 'admin') {
		rows.push({ label: 'How it decides', value: 'Each admin creates and executes a proposal alone, in one transaction' });
		if (memberCount !== undefined) rows.push({ label: 'Admins', value: String(memberCount) });
	}
	const target = targetText(body, directory);
	if (target) rows.push({ label: 'Proposals execute on', value: target });
	for (const [key, value] of Object.entries(body.settings ?? {})) {
		if (!known.has(key)) rows.push({ label: key, value: typeof value === 'string' ? value : JSON.stringify(value) });
	}
	return rows;
}

/** A one-line summary of how a body decides, for the governance overview. */
export function summary(body: Body): string {
	if (!body.supported) return `A ${body.build ? `${body.build} ` : ''}build the governance server cannot read.`;
	if (body.kind === 'multisig') {
		const min = stringSetting(body, 'minApprovals');
		return min === undefined ? 'Signers approve proposals.' : `${min} signer approvals pass a proposal.`;
	}
	if (body.kind === 'tokenVoting') {
		const support = stringSetting(body, 'supportThreshold');
		const participation = stringSetting(body, 'minParticipation');
		return support && participation
			? `Token holders vote: more than ${formatRatio(support)} support with ${formatRatio(participation)} participation passes a proposal.`
			: 'Token holders vote on proposals.';
	}
	if (body.kind === 'admin') return 'Each admin executes proposals alone.';
	return 'A plugin the governance server does not describe.';
}
