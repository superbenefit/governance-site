/**
 * A stand-in for the governance server, with made-up governance data. The
 * bodies' addresses are the real ones, because the site knows the bodies by
 * address (src/site/bodies.ts).
 */
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { components } from '../types/governance-api.d.ts';

type Schemas = components['schemas'];

export const COMMUNITY = 'eip155:1:0x59e266D8d2715773ec640Dd7B1EDaC507929Efd8';
export const CIRCLE = 'eip155:1:0x05e781bDa6365D97bF80bF053E39d9490D1e6020';
export const ANA = '0x1111111111111111111111111111111111111111';
export const BEN = '0x2222222222222222222222222222222222222222';
const evidence = { tx: `0x${'ab'.repeat(32)}`, logIndex: 7 };

const now = Math.floor(Date.now() / 1000);
const DAY = 86_400;

export const bodies: Schemas['Body'][] = [
	{
		id: COMMUNITY, name: 'Community Governance', description: '', kind: 'tokenVoting', build: '1.5', slug: 'SBP', supported: true, installedBlock: 1, helpers: [],
		settings: { votingMode: '2', supportThreshold: '500000', minParticipation: '100000', minDuration: '1209600', minProposerVotingPower: '0' },
		permissions: [],
	},
	{
		id: CIRCLE, name: 'General Circle', description: '', kind: 'multisig', build: '1.3', slug: 'GCP', supported: true, installedBlock: 1, helpers: [],
		settings: { minApprovals: '2', onlyListed: true },
		permissions: [{ permission: 'EXECUTE_PROPOSAL_PERMISSION', permissionId: '0x01', where: CIRCLE, who: 'ANY_ADDR', evidence }],
	},
];

const chain = { type: 'proposal' as const, source: 'aragon' as const, calls: [], evidence: { created: evidence }, links: { aragon: 'https://app.aragon.org/x' } };
const legacy = { type: 'proposal' as const, source: 'snapshot' as const, calls: [], links: { snapshot: 'https://snapshot.org/#/superbenefit.eth/proposal/x' }, status: 'closed' };

export const proposals: Schemas['Proposal'][] = [
	{ ...chain, id: 'a', slug: 'SBP-1', name: 'Still open', body: COMMUNITY, status: 'OPEN', startDate: now - DAY, endDate: now + DAY },
	{ ...chain, id: 'b', slug: 'GCP-1', name: 'Past its end', body: CIRCLE, status: 'OPEN', startDate: now - 9 * DAY, endDate: now - DAY },
	{ ...chain, id: 'c', slug: 'GCP-2', name: 'Add a signer', body: CIRCLE, status: 'EXECUTED', startDate: now - 9 * DAY, endDate: now - 2 * DAY, tally: { approvals: '2', minApprovals: '2' } },
	{ ...legacy, id: 'd', slug: '1-L', name: 'An old vote', startDate: 1_650_000_000, endDate: 1_650_100_000, tally: { For: '3', Against: '1' } },
];

const holder = (address: string, weight: string): Schemas['Member'] => ({
	id: `eip155:1:${address}`, address, memberships: [{ body: COMMUNITY, role: 'holder', weight, balance: weight, evidence }],
});
/** A Safe that three people share. */
export const SHARED = '0x7777777777777777777777777777777777777777';
export const members: Schemas['Member'][] = [
	holder(ANA, '3000000000000000000'),
	holder(BEN, '1000000000000000000'),
	{ ...holder(SHARED, '5000000000000000000'), safe: { owners: 3, threshold: 2 } },
];

const account = (address: string) => ({ id: `eip155:1:${address}`, address });
/** The account of a cell that signs but has no file. */
export const UNNAMED = '0x3333333333333333333333333333333333333333';
const alpha = { slug: 'alpha', name: 'Alpha', daoURI: 'https://governance.superbenefit.org/api/v1/cells/alpha' };
const unnamed = { slug: UNNAMED, name: '0x3333…3333', daoURI: `https://governance.superbenefit.org/api/v1/cells/${UNNAMED}` };
const dao = { type: 'DAO' as const, name: 'Test DAO', daoURI: 'https://governance.superbenefit.org/api/v1/dao' };

/** A cell read from Ethereum, one whose last read failed, one whose account is no Safe, one never read and one that is not set up. */
export const cells: Schemas['Cell'][] = [
	{ ...account('0x4444444444444444444444444444444444444444'), ...alpha, state: 'linked', source: 'safe', threshold: 1, readAt: now, block: 9, members: [{ ...account(ANA), source: 'safe' }, { ...account(BEN), source: 'safe', ensName: 'ben.eth' }], memberOf: [dao] },
	{ ...account('0x5555555555555555555555555555555555555555'), slug: 'beta', name: 'Beta', daoURI: 'https://beta.example/dao.json', state: 'set-up', source: 'safe', threshold: 1, readAt: now - DAY, error: 'every provider failed', members: [{ ...account('0x4444444444444444444444444444444444444444'), source: 'safe', cell: alpha }, { ...account(UNNAMED), source: 'safe', cell: unnamed }], memberOf: [] },
	{ ...account('0x6666666666666666666666666666666666666666'), slug: 'gamma', name: 'Gamma', daoURI: 'https://governance.superbenefit.org/api/v1/cells/gamma', state: 'set-up', readAt: now, error: 'the account is not a Safe', members: [], memberOf: [] },
	{ ...account('0x8888888888888888888888888888888888888888'), slug: 'delta', name: 'Delta', daoURI: 'https://governance.superbenefit.org/api/v1/cells/delta', state: 'set-up', error: 'The account has not been read from Ethereum yet, so its members on chain are not known.', members: [], memberOf: [] },
	{ ...account(UNNAMED), ...unnamed, state: 'detected', error: 'The account has not been read from Ethereum yet, so its members on chain are not known.', members: [], memberOf: [dao] },
];

/** A governing body's contract, and one the site doesn't know. */
const contracts: Schemas['Contract'][] = [
	{ id: CIRCLE, name: 'General Circle', description: 'Multisig.' },
	{ id: `eip155:1:0x${'c'.repeat(40)}`, name: 'Helper', description: 'Helper.' },
];

const doc = (path: string, title: string, body: string, frontmatter: Record<string, unknown> = {}) => ({ path, title, frontmatter: { title, ...frontmatter }, body });
const documents = [
	doc('index.md', 'Home', ''),
	doc('CODE_OF_CONDUCT.md', 'Code of conduct', 'Be kind.'),
	doc('CONTRIBUTING.md', 'Contributing', 'Help.'),
	doc(
		'agreements/dao/operating-agreement.md',
		'Operating agreement',
		'[policy](../../policies/metagovernance/Decision-Making-Policy.md#delegation) [folder](../../policies/) [conduct](../../CODE_OF_CONDUCT.md) [unpublished](../notes.md) [web](https://example.org/a.md) [proposals](../../proposals/)',
		{ status: 'in effect', filed: '2025-09-17' },
	),
	doc('agreements/dao/legal.md', 'Legal', 'The company.', {
		company: [{ label: 'Legal name', value: 'Test LLC' }],
		documents: [{ label: 'Operating Agreement', path: 'agreements/dao/operating-agreement.md' }, { label: 'Certificate', value: 'Not published yet' }],
	}),
	doc('policies/index.md', 'Policies', ''),
	doc('policies/metagovernance/decision-making-policy.md', 'Decision-making policy', 'Vote.', { status: 'draft' }),
	doc('policies/operations/cell-policy.md', 'Cell policy', 'Cells.'),
];

/** What the server answers: its data, documents without entries, or errors only. */
export type Mode = 'ok' | 'empty' | 'down';

export async function startServer() {
	const state: { mode: Mode; html: string } = { mode: 'ok', html: '' };
	const context = { '@context': 'https://www.daostar.org/schemas' };
	const list = <T>(items: T[]) => (state.mode === 'empty' ? [] : items);
	const answer = (path: string): unknown => {
		switch (path) {
			case '/api/v1/documents': return { ...context, repository: 'https://github.com/superbenefit/governance', documents };
			case '/api/v1/bodies': return { ...context, bodies: list(bodies) };
			case '/api/v1/proposals': return { ...context, type: 'DAO', proposals: list(proposals) };
			case '/api/v1/members': return { ...context, type: 'DAO', members: list(members) };
			case '/api/v1/activity': return { ...context, type: 'DAO', activities: [] };
			case '/api/v1/cells': return { ...context, cells: list(cells) };
			case '/api/v1/contracts': return { ...context, contracts: list(contracts) };
		}
		const proposal = proposals.find(({ slug }) => path === `/api/v1/proposals/${slug}`);
		if (!proposal) return undefined;
		return { ...context, ...proposal, actions: [], ...(proposal.source === 'snapshot' ? { markdown: '# Old heading\n\n![chart](ipfs://bafychart)' } : { description: state.html }) };
	};
	const server = createServer((request, response) => {
		const body = state.mode === 'down' ? undefined : answer(request.url ?? '');
		response.statusCode = state.mode === 'down' ? 500 : body ? 200 : 404;
		response.setHeader('content-type', 'application/json');
		response.end(JSON.stringify(body ?? {}));
	});
	await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
	return { state, origin: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, close: () => server.close() };
}
