// @ts-check
import { defineConfig, envField, fontProviders } from 'astro/config';
import cloudflare from '@astrojs/cloudflare';
import { cacheCloudflare } from '@astrojs/cloudflare/cache';
import { legacyRedirects } from './src/legacy-redirects.mjs';
import { satteri } from '@astrojs/markdown-satteri';
import { governanceLinks } from './src/plugins/governance-links.mjs';
import { snapshotProposals } from './src/plugins/snapshot-proposals.mjs';
import { SEARCH_RECORDS } from './src/site/search-records.ts';
import { fileURLToPath } from 'node:url';
import * as pagefind from 'pagefind';

/**
 * Builds the search index for the prerendered pages after the build, as
 * Starlight's integrations/pagefind.ts does, with Pagefind's Node API. Pages
 * mark the text to index with `data-pagefind-body` (src/layouts/Docs.astro).
 * Pages that render on request have no file to read, so their sections are
 * added as custom records (src/site/search-records.ts).
 * The index is written to `pagefind/` in the build output and served with the
 * other static files.
 * @returns {import('astro').AstroIntegration}
 */
function pagefindIndex() {
	return {
		name: 'pagefind-index',
		hooks: {
			'astro:build:done': async ({ dir, logger }) => {
				try {
					const { index, errors } = await pagefind.createIndex();
					if (!index) throw new Error(errors.join('\n'));
					const added = await index.addDirectory({ path: fileURLToPath(dir) });
					if (added.errors.length > 0) throw new Error(added.errors.join('\n'));
					for (const { url, page, section, text } of SEARCH_RECORDS) {
						const record = await index.addCustomRecord({ url, content: `${page}. ${section ? `${section}. ` : ''}${text}`, language: 'en', meta: { title: page, ...(section && { section }) } });
						if (record.errors.length > 0) throw new Error(record.errors.join('\n'));
					}
					logger.info(`Pagefind read ${added.page_count} HTML files and ${SEARCH_RECORDS.length} records.`);
					const written = await index.writeFiles({ outputPath: fileURLToPath(new URL('./pagefind/', dir)) });
					if (written.errors.length > 0) throw new Error(written.errors.join('\n'));
				} finally {
					await pagefind.close();
				}
			},
		},
	};
}

// Static output (Astro's default): agreements, policies, the Policies index
// and the 404 page are prerendered, and routes that set
// `export const prerender = false` render on request in the Worker built by
// the Cloudflare adapter.
export default defineConfig({
	site: 'https://governance.superbenefit.org',
	// The site has no images to transform, so no Cloudflare Images binding.
	// Prerendered pages are built in Node, not workerd, because the link
	// preview images (src/pages/og/[...slug].ts) are drawn by astro-og-canvas,
	// which reads files with node:fs. On-request pages still run in workerd.
	adapter: cloudflare({ imageService: 'passthrough', prerenderEnvironment: 'node' }),
	integrations: [pagefindIndex()],
	// No sessions: the adapter then provisions no KV namespace.
	session: false,
	// GOVERNANCE_URL: a governance server origin for builds and `astro dev`,
	// such as http://localhost:8787, set in the shell. Unset, they read
	// https://governance.superbenefit.org. The deployed Worker always uses the
	// GOVERNANCE service binding (src/loaders/governance.ts).
	env: {
		schema: {
			GOVERNANCE_URL: envField.string({ context: 'server', access: 'public', optional: true, url: true }),
		},
	},
	// Route caching in Workers Cache. The Cloudflare
	// provider also turns on `"cache": { "enabled": true }` in the Worker's
	// config in the Build Output (.cloudflare/output/v1/workers/default/
	// worker.config.json). It is still experimental, so astro and
	// @astrojs/cloudflare are pinned to exact versions; .docs/ARCHITECTURE.md
	// describes the manual fallback.
	cache: { provider: cacheCloudflare() },
	// Every governance route: 12 hours, since the server collects data every
	// 12. Archived and legacy proposal pages raise it to 30 days, and errors
	// are not cached, through cachePage() in src/cache.ts.
	routeRules: {
		'/': { maxAge: 43200 },
		'/community': { maxAge: 43200 },
		'/dao': { maxAge: 43200 },
		'/general-circle': { maxAge: 43200 },
		'/legal': { maxAge: 43200 },
		'/proposals': { maxAge: 43200 },
		'/proposals/[slug]': { maxAge: 43200 },
		'/members': { maxAge: 43200 },
		'/members/directory': { maxAge: 43200 },
		'/members/directory/[address]': { maxAge: 43200 },
		'/members/cells': { maxAge: 43200 },
	},
	// The old site's proposal URLs, and the governing bodies' old pages
	// (src/legacy-redirects.mjs). /api goes to the governance server's API
	// reference: the server's Worker route is /api/*, so /api without a slash
	// comes to this site. 302, like the server's own /api/ redirect, so it can
	// point at a later version.
	redirects: { ...legacyRedirects, '/api': { status: 302, destination: '/api/v1/' } },
	// Links between governance documents point at site pages
	// (src/plugins/governance-links.mjs), and legacy proposal texts get the
	// page's heading levels and gateway links (src/plugins/snapshot-proposals.mjs).
	// Sätteri is Astro's default Markdown processor.
	markdown: { processor: satteri({ mdastPlugins: [governanceLinks, snapshotProposals] }) },
	// The relaunch's fonts, as in sb-website's astro.config.mjs. src/styles/tokens.css
	// reads --font-playfair (headings) and --font-inter (body text).
	fonts: [
		{ provider: fontProviders.google(), name: 'Playfair Display', cssVariable: '--font-playfair', weights: ['400 900'], styles: ['normal', 'italic'], display: 'swap', fallbacks: ['Georgia', 'Times New Roman', 'serif'] },
		{ provider: fontProviders.google(), name: 'Inter', cssVariable: '--font-inter', weights: ['100 900'], styles: ['normal'], display: 'swap', fallbacks: ['-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'sans-serif'] },
	],
});
