import { defineLiveCollection } from 'astro:content';
import { governanceLoader } from './loaders/governance.ts';

/**
 * Governance data, read on request from the governance server's API
 * (docs/PLAN.md §7, Live collections). The five collections mirror the
 * server's documents and share one loader, src/loaders/governance.ts.
 *
 * - bodies:     one entry per governance body; id = its key (e.g. `gcp`)
 * - proposals:  id = the slug (`GCP-1`, `1-L`); getLiveEntry adds the detail
 * - members:    id = the checksummed address
 * - activities: id = the DAOIP-2 activity id
 * - status:     one entry, id `status`: cursor block, synced_at, last_error, …
 *
 * There is no schema here: the data is typed by the loader from the server's
 * OpenAPI document, and the server validated it when it was written.
 */
export const collections = {
	bodies: defineLiveCollection({ loader: governanceLoader('bodies') }),
	proposals: defineLiveCollection({ loader: governanceLoader('proposals') }),
	members: defineLiveCollection({ loader: governanceLoader('members') }),
	activities: defineLiveCollection({ loader: governanceLoader('activities') }),
	status: defineLiveCollection({ loader: governanceLoader('status') }),
};
