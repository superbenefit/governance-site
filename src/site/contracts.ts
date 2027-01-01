/** SuperBenefit DAO's contracts, sorted into the ones people use, with what each is for, and the ones that only support them. */
import type { Body, Contract } from '../loaders/governance.ts';
import { addressOf } from '../governance/links.ts';
import { SITE_BODIES, VOTING_TOKEN } from './bodies.ts';

export interface NamedContract {
	name: string;
	/** What the contract is for, in a few words. */
	about?: string;
	/** Its checksummed address. */
	address: string;
}

const BODY_CONTRACTS: Readonly<Record<string, string>> = {
	community: 'Where the community votes',
	dao: 'Where the cells decide together',
	'general-circle': 'Where the General Circle decides',
	admin: "The temporary admins' access",
};

const lower = (id: string) => addressOf(id).toLowerCase();

/**
 * The DAO is the contract every body's permission to execute is granted on,
 * and the voting token is the one the DAO may mint (the bodies' permissions
 * name both). A contract the site doesn't know keeps the server's name.
 */
export function sortContracts(contracts: readonly Contract[], bodies: readonly Body[]): { main: NamedContract[]; supporting: NamedContract[] } {
	const permissions = bodies.flatMap((body) => body.permissions);
	const where = (permission: string) => permissions.find((p) => p.permission === permission)?.where;
	const dao = where('EXECUTE_PERMISSION');
	const token = where('MINT_PERMISSION');
	const find = (id: string | undefined) => (id ? contracts.find((c) => lower(c.id) === lower(id)) : undefined);

	const main: { contract: Contract; name: string; about: string }[] = [];
	const add = (contract: Contract | undefined, name: string | undefined, about: string) => {
		if (contract) main.push({ contract, name: name ?? contract.name ?? 'Contract', about });
	};
	add(find(dao), 'SuperBenefit DAO', 'Holds the permissions and carries out proposals');
	for (const site of SITE_BODIES) {
		add(find(site.address), site.key === 'admin' ? site.name : undefined, BODY_CONTRACTS[site.key] ?? '');
		if (site.key === 'community') add(find(token), `${VOTING_TOKEN} token`, 'The token that community votes count');
	}
	return {
		main: main.map(({ contract, name, about }) => ({ name, about, address: addressOf(contract.id) })),
		supporting: contracts.filter((c) => !main.some((m) => m.contract === c)).map((c) => ({ name: c.name ?? 'Contract', address: addressOf(c.id) })),
	};
}
