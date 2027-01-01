/**
 * SuperBenefit's roles, as GOVERNANCE.md in the governance repository
 * describes them (the server doesn't publish that file, so the words are
 * here too). Who holds each role is read live on the Members page.
 */
export interface Role {
	/** The heading's id on the Members page. */
	id: string;
	title: string;
	who: string;
	can: string;
	starts: string;
	takesOn: string;
	ends: string;
	/** Repository paths of the documents that set the role out. */
	documents: readonly string[];
}

export const ROLES: readonly Role[] = [
	{
		id: 'member',
		title: 'Community member',
		who: "Anyone who takes part in SuperBenefit's spaces.",
		can: 'Take part in discussions and events, and vote in Community Governance with delegated SPRB.',
		starts: 'When they join in.',
		takesOn: 'The Community Agreements, which include the Code of Conduct.',
		ends: 'When they stop taking part.',
		documents: ['agreements/community/index.md'],
	},
	{
		id: 'contributor',
		title: 'Contributor',
		who: 'A person who takes part in SuperBenefit DAO through a cell.',
		can: "Work in the cell and take part in its decisions, which is how contributors take part in the DAO's votes.",
		starts: 'When a cell accepts them and they meet the Contributor Eligibility Policy. It asks them to hold as much SPRB as it takes to make a proposal.',
		takesOn: "The Operating Agreement and the DAO's policies. They answer to their cell for their work.",
		ends: 'When they leave the cell or no longer meet the requirements in the Contributor Eligibility Policy.',
		documents: ['policies/operations/contributor-eligibility.md'],
	},
	{
		id: 'cell',
		title: 'Cell',
		who: 'A team with its own multisig wallet, and a member of SuperBenefit DAO.',
		can: 'Run its own work, choose its contributors and vote in SuperBenefit DAO. The cells in consensus can make any decision for the DAO.',
		starts: 'When the General Circle, or the cells in consensus, adds its multisig to the Operational Governance contract.',
		takesOn: "The Operating Agreement, the Community Agreements and the DAO's policies, for its own work and its contributors.",
		ends: 'When its multisig is removed from that contract, because it leaves or is removed as the Cell Policy describes.',
		documents: ['policies/operations/cell-policy.md'],
	},
	{
		id: 'general-circle',
		title: 'General Circle',
		who: 'Delegates from the cells and from SuperBenefit, who hold this role together.',
		can: 'Vote for the cells, and make any decision for SuperBenefit DAO with the approvals its contract sets.',
		starts: 'For each delegate, when the General Circle or the cells in consensus vote them in.',
		takesOn: 'Coordinating across the cells, settling disputes, answering messages sent to SuperBenefit, and any work that nobody else has been given. It reports on its work at least once a year.',
		ends: 'For each delegate, when they step down or are voted out.',
		documents: ['policies/metagovernance/general-circle-policy.md'],
	},
	{
		id: 'admin',
		title: 'Admin',
		who: 'Volunteers from the General Circle. This role is temporary.',
		can: "Act alone through the contracts, to help people use them, to correct errors and, as a last resort, when a governing body isn't working.",
		starts: 'It was set up with the governance contracts.',
		takesOn: 'Using that access for nothing else, and explaining each use in public.',
		ends: 'Once the governing bodies are running themselves with the contracts.',
		documents: [],
	},
];
