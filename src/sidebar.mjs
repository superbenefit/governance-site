// @ts-check
/**
 * The site's fixed navigation. The top level is exactly these five entries,
 * in this order. Agreements and policies list their pages from the
 * governance documents (src/content.config.ts); the governance, proposal and
 * member routes are rendered on request.
 *
 * @type {import('@astrojs/starlight/types').StarlightUserConfig['sidebar']}
 */
export const sidebar = [
	{ label: 'Governance', link: '/governance/' },
	{ label: 'Proposals', link: '/proposals/' },
	{ label: 'Members', link: '/members/' },
	{ label: 'Agreements', collapsed: true, items: [{ autogenerate: { directory: 'agreements' } }] },
	{ label: 'Policies', collapsed: true, items: [{ autogenerate: { directory: 'policies' } }] },
];
