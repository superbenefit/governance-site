/**
 * Links to block explorers for on-chain evidence: every
 * on-chain record links to its transaction and log on Etherscan and
 * Blockscout.
 *
 * Neither explorer has a stable URL for a single log, so a log-level link is
 * the transaction's log tab, and the log index is shown in the link text:
 * - Etherscan:  https://etherscan.io/tx/<tx>#eventlog
 * - Blockscout: https://eth.blockscout.com/tx/<tx>?tab=logs
 */

export const ETHERSCAN = 'https://etherscan.io';
export const BLOCKSCOUT = 'https://eth.blockscout.com';

/**
 * The public IPFS gateway run by the IPFS Foundation, which Snapshot's own docs
 * use to show a proposal's IPFS record. A legacy Snapshot proposal or vote is
 * a message signed by the author's or voter's wallet, stored on IPFS; its
 * link here opens that signed message.
 */
export const IPFS_GATEWAY = 'https://ipfs.io';

/** SuperBenefit DAO in the Aragon app, where proposals are made and voted on. */
export const ARAGON_APP = 'https://app.aragon.org/dao/ethereum-mainnet/sb.dao.eth';

/** The governance repository's forms for a new proposal. */
export const PROPOSAL_FORMS = 'https://github.com/superbenefit/governance/issues/new/choose';

/** SuperBenefit's Discord server. */
export const DISCORD = 'https://discord.gg/DMezXT7UAt';

/** A transaction and, for a log, its index in the block. */
export interface Evidence {
	tx: string;
	logIndex?: number;
}

export interface ExplorerLink {
	/** `Etherscan` or `Blockscout`. */
	explorer: string;
	href: string;
	/** The link text, e.g. `Etherscan (log 248)`. */
	text: string;
}

/** One Etherscan and one Blockscout link to a transaction's logs. */
export function evidenceLinks(evidence: Evidence): ExplorerLink[] {
	const tx = encodeURIComponent(evidence.tx);
	const suffix = evidence.logIndex === undefined ? '' : ` (log ${evidence.logIndex})`;
	return [
		{ explorer: 'Etherscan', href: `${ETHERSCAN}/tx/${tx}#eventlog`, text: `Etherscan${suffix}` },
		{ explorer: 'Blockscout', href: `${BLOCKSCOUT}/tx/${tx}?tab=logs`, text: `Blockscout${suffix}` },
	];
}

/** The plain address of a CAIP-10 id (`eip155:1:0x…`), or the value itself. */
export function addressOf(id: string): string {
	return id.slice(id.lastIndexOf(':') + 1);
}

/**
 * A body's key, its entry id: its slug (the proposals' slug prefix, e.g.
 * `gcp`), lowercased, or its lowercase address while its metadata is pending.
 */
export function bodyKey(body: { id: string; slug?: string }): string {
	return (body.slug ?? addressOf(body.id)).toLowerCase();
}

/** `0x2333…c6d2`. */
export function shortAddress(address: string): string {
	const a = addressOf(address);
	return /^0x[0-9a-fA-F]{40}$/.test(a) ? `${a.slice(0, 6)}…${a.slice(-4)}` : a;
}

/** A CID (or `ipfs://<CID>`) on the IPFS gateway. */
export function ipfsUrl(cid: string): string {
	return `${IPFS_GATEWAY}/ipfs/${encodeURIComponent(cid.replace(/^ipfs:\/\//, ''))}`;
}

/** The CID of an `ipfs://<CID>` URI, or `undefined` for any other URI. */
export function ipfsCid(uri: string | undefined): string | undefined {
	return uri?.startsWith('ipfs://') ? uri.slice('ipfs://'.length) || undefined : undefined;
}

/** `QmPj8M…r6VQyf`. */
export function shortCid(cid: string): string {
	return cid.length > 16 ? `${cid.slice(0, 6)}…${cid.slice(-6)}` : cid;
}

/** A block's page on Etherscan. */
export function etherscanBlock(block: number): string {
	return `${ETHERSCAN}/block/${block}`;
}

/** An address's page on Etherscan. */
export function etherscanAddress(id: string): string {
	return `${ETHERSCAN}/address/${encodeURIComponent(addressOf(id))}`;
}

/** An address's page on Blockscout. */
export function blockscoutAddress(id: string): string {
	return `${BLOCKSCOUT}/address/${encodeURIComponent(addressOf(id))}`;
}

/** The site's page of a member (`/members/directory/[address]`). */
export function memberPath(id: string): string {
	return `/members/directory/${encodeURIComponent(addressOf(id))}/`;
}

/**
 * The lowercase addresses of current members, from the members collection's
 * addresses, or `undefined` when that collection could not be read.
 */
export function memberAddressSet(addresses: Iterable<string> | undefined): ReadonlySet<string> | undefined {
	if (!addresses) return undefined;
	return new Set([...addresses].map((a) => addressOf(a).toLowerCase()));
}

/** Where an account's address links to, and whether that is another site. */
export interface AccountLink {
	href: string;
	external: boolean;
}

/**
 * The link for an account named in a proposal (a voter or a proposal's
 * creator): its member page when it is a current member, otherwise its
 * Etherscan page. Only current members have a member page; anyone else, such
 * as a removed signer, a former token holder or a legacy Snapshot voter,
 * would get a 404 there. With no member list (`undefined`, the collection
 * could not be read), every account links to Etherscan.
 */
export function accountLink(id: string, members: ReadonlySet<string> | undefined): AccountLink {
	return members?.has(addressOf(id).toLowerCase())
		? { href: memberPath(id), external: false }
		: { href: etherscanAddress(id), external: true };
}

/**
 * The site's page of a body, by its server key (its slug lowercased, or its
 * address while it has none) or its plugin address. The site's names and pages for each body are in
 * src/site/bodies.ts; this short copy keeps this module free of imports.
 */
const BODY_PAGES: Record<string, string> = {
	sbp: '/community/',
	'0x59e266d8d2715773ec640dd7b1edac507929efd8': '/community/',
	'0xebfe24114b17c662181447ae7176063c09148bf7': '/dao/',
	gcp: '/general-circle/',
	'0x05e781bda6365d97bf80bf053e39d9490d1e6020': '/general-circle/',
	admin: '/members/#admin',
	'0x2333d0ffd18b4672418b2649753cf04c11e7c6d2': '/members/#admin',
};
export function bodyPath(key: string): string {
	return BODY_PAGES[key.toLowerCase()] ?? '/';
}

/** The site's page of a proposal (`/proposals/[slug]`), by its slug (`GCP-1`, `1-L`). */
export function proposalPath(slug: string): string {
	return `/proposals/${encodeURIComponent(slug)}/`;
}
