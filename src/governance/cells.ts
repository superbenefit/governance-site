/**
 * What the Cells page says about a cell, and the link that sets one up. Pure
 * functions of the server's cells (/api/v1/cells).
 */
import type { Cell } from '../loaders/governance.ts';

/** The "Add a cell" issue form in the governance repository. */
export const CELL_FORM = 'https://github.com/superbenefit/governance/issues/new?template=6-cell-setup.yml';

/**
 * The form with a cell's address filled in, and its ENS name as the cell's
 * name when it has one. GitHub fills a form's text fields from the query, by
 * field id.
 */
export function cellFormUrl(cell: Pick<Cell, 'address' | 'ensName'>): string {
	const url = new URL(CELL_FORM);
	if (cell.ensName) url.searchParams.set('cell-name', cell.ensName);
	url.searchParams.set('address', cell.address);
	return url.href;
}

/** Whether the cell is set up, in a sentence. */
export function cellStatus(cell: Pick<Cell, 'state' | 'source'>): string {
	if (cell.state === 'self-hosted') return 'Set up. The cell hosts its own data.';
	if (cell.state === 'linked') return "Set up. The cell's ENS name points to its data here.";
	if (cell.state === 'set-up') return 'Set up.';
	return cell.source ? 'Found on chain. Its name and description are not set up yet.' : 'Needs setting up.';
}

/** `2 of its 4 owners must sign`, when the cell's account is a Safe. */
export function signingLine(cell: Pick<Cell, 'threshold' | 'members'>): string | undefined {
	if (cell.threshold === undefined) return undefined;
	const owners = cell.members.filter((m) => m.source === 'safe').length;
	return `${cell.threshold} of its ${owners} owners must sign`;
}
