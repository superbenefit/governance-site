/**
 * Links to block explorers for on-chain evidence (docs/PLAN.md R4): every
 * on-chain record links to its transaction and log on Etherscan and
 * Blockscout.
 *
 * Neither explorer has a stable URL for a single log, so a log-level link is
 * the transaction's log tab, and the log index is shown in the link text:
 * - Etherscan:  https://etherscan.io/tx/<tx>#eventlog
 * - Blockscout: https://eth.blockscout.com/tx/<tx>?tab=logs
 *
 * Plain erasable TypeScript, so Node's type stripping can load it in tests.
 */

export const ETHERSCAN = 'https://etherscan.io';
export const BLOCKSCOUT = 'https://eth.blockscout.com';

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

/** `0x2333…c6d2`. */
export function shortAddress(address: string): string {
	const a = addressOf(address);
	return /^0x[0-9a-fA-F]{40}$/.test(a) ? `${a.slice(0, 6)}…${a.slice(-4)}` : a;
}

/** An address's page on Etherscan. */
export function etherscanAddress(id: string): string {
	return `${ETHERSCAN}/address/${encodeURIComponent(addressOf(id))}`;
}

/** An address's page on Blockscout. */
export function blockscoutAddress(id: string): string {
	return `${BLOCKSCOUT}/address/${encodeURIComponent(addressOf(id))}`;
}

/** The site's page of a member (`/members/[address]`). */
export function memberPath(id: string): string {
	return `/members/${encodeURIComponent(addressOf(id))}/`;
}

/** The site's page of a body (`/governance/[body]`), by its entry id. */
export function bodyPath(key: string): string {
	return `/governance/${encodeURIComponent(key)}/`;
}

/** The site's page of a proposal (`/proposals/[slug]`), by its slug (`GCP-1`, `1-L`). */
export function proposalPath(slug: string): string {
	return `/proposals/${encodeURIComponent(slug)}/`;
}
