/**
 * What search finds on the pages that render on request. They have no HTML
 * file in the build for Pagefind to read, so astro.config.mjs adds one record
 * for each section below to the search index. A record says what the section
 * is about and links to it; it holds no live values, because the index only
 * changes with a build.
 */
import { SITE_BODIES, siteBodyByKey } from './bodies.ts';
import { ROLES } from './roles.ts';

export interface SearchRecord {
	url: string;
	/** The page's title. */
	page: string;
	/** The section's heading, for a part of a page. */
	section?: string;
	/** The words search matches. The part that matches shows under the result. */
	text: string;
}

const body = (key: string) => siteBodyByKey(key) ?? SITE_BODIES[0];
const page = (path: string, title: string, sections: readonly (readonly [id: string, section: string, text: string])[]): SearchRecord[] =>
	sections.map(([id, section, text]) => ({ url: id ? `${path}#${id}` : path, page: title, section: section || undefined, text }));

export const SEARCH_RECORDS: readonly SearchRecord[] = [
	...page(body('community').path, body('community').name, [
		['', '', `${body('community').purpose} Everyone who takes part in SuperBenefit belongs to the community. In Aragon this body is called Community Governance.`],
		['decides', 'What it decides', "Culture, shared values, the community agreements, the DAO's metadata, and signal proposals, which show what people think of an idea and don't approve anything."],
		['vote', 'How a vote works', 'Who can make a proposal, how long voting lasts, the support and turnout a vote needs to pass, and how to vote or delegate SPRB in Aragon.'],
		['people', 'Delegates', 'Who has the most voting power, and how delegation works. A delegate votes with the SPRB delegated to them.'],
		['tech', 'Contract and permissions', 'The Community Governance contract and the SPRB token on Ethereum, and who can do what.'],
	]),
	...page(body('dao').path, body('dao').name, [
		['', '', `${body('dao').purpose} In Aragon this body is called Operational Governance.`],
		['decides', 'What it decides', "SuperBenefit DAO's members are its cells. Together they can make any decision for the DAO. Normally the General Circle votes for them."],
		['vote', 'How a vote works', 'Every member approves, each with its own multisig.'],
		['people', 'Members', "The accounts in the Operational Governance contract, which are the cells' multisigs."],
		['tech', 'Contract and permissions', 'The Operational Governance contract on Ethereum, and who can do what.'],
	]),
	...page(body('general-circle').path, body('general-circle').name, [
		['', '', body('general-circle').purpose ?? ''],
		['decides', 'What it does', 'Votes for the cells, coordinates across them, settles disputes, answers messages sent to SuperBenefit, looks after the governance repository and the online venues, and takes on work that nobody else has been given. Its workstreams include governance and knowledge stewardship.'],
		['vote', 'How a vote works', 'How many delegates approve a proposal, and where smaller decisions are made.'],
		['people', 'Delegates', 'The delegates in the General Circle.'],
		['tech', 'Contract and permissions', 'The General Circle contract on Ethereum, and who can do what.'],
	]),
	...page('/members/', 'Members', [
		['', '', 'The roles that people, teams and governing bodies hold in SuperBenefit, and who holds them.'],
		...ROLES.map((role) => [role.id, role.title, `${role.who} ${role.can} Starts: ${role.starts} Takes on: ${role.takesOn} Ends: ${role.ends}`] as const),
		['cell-roles', 'Roles inside a cell', 'A cell can define roles of its own, and lists them in its cell state. Workstreams such as knowledge stewardship and governance are not roles.'],
	]),
	...page('/members/directory/', 'Member directory', [['', '', 'Everyone in the governing bodies, with their voting power and how they voted.']]),
	...page('/members/cells/', 'Cells', [
		['', '', "The teams that are members of SuperBenefit DAO, with each one's people, account, website and governance."],
		['joining', 'Joining', 'A team becomes a cell by proposal. The vote adds its multisig to the Operational Governance contract.'],
		['set-up', 'Set up a cell', "One form adds a cell's name, description and people to the Cells page."],
	]),
	...page('/proposals/', 'Proposals', [
		['', '', "Every proposal made by SuperBenefit's governing bodies, in Aragon and on Snapshot, and what came of it."],
		['legacy', 'Snapshot votes', 'The votes SuperBenefit held on Snapshot in 2022 and 2023, before it moved to Aragon.'],
	]),
	...page('/legal/', 'Legal', [
		['company', 'The company', 'SuperBenefit DAO LLC, a non-profit DAO limited liability company in the Republic of the Marshall Islands, and its Representative Agent.'],
		['documents', 'Documents', 'The Operating Agreement filed with the Registrar, and the Certificate of Formation.'],
		['contracts', 'Contracts', "SuperBenefit DAO's contracts on Ethereum, sb.dao.eth, and what each one is for: the DAO, the governing bodies and the SPRB token."],
		['money', 'Money', "The treasury accounts, the running costs, the address for cells' share of the costs, and series."],
		['record', 'Official record', 'The daoURI, the one web address where people and software can start, and everything it links to.'],
	]),
];
