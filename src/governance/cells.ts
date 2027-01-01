/**
 * What the Cells page says about a cell, and the form that sets one up. Pure
 * functions of the server's cells (/api/v1/cells).
 */
import type { Cell } from '../loaders/governance.ts';

/** The "Add a cell" issue form in the governance repository. */
export const CELL_FORM = 'https://github.com/superbenefit/governance/issues/new?template=6-cell-setup.yml';

/**
 * Whether the cell is set up. The server also lists a signer of Operational
 * Governance that has no cell file yet, as `detected`.
 */
export function isSetUp(cell: Pick<Cell, 'state'>): boolean {
	return cell.state !== 'detected';
}

/** How a cell that is set up publishes its data, in a sentence. */
export function cellStatus(cell: Pick<Cell, 'state'>): string {
	if (cell.state === 'self-hosted') return 'Set up. The cell hosts its own data.';
	if (cell.state === 'linked') return "Set up. The cell's ENS name points to its data here.";
	return 'Set up.';
}

/** `2 of its 4 owners must sign`, when the cell's account is a Safe. */
export function signingLine(cell: Pick<Cell, 'threshold' | 'members'>): string | undefined {
	if (cell.threshold === undefined) return undefined;
	const owners = cell.members.filter((m) => m.source === 'safe').length;
	return `${cell.threshold} of its ${owners} owners must sign`;
}
