// @ts-check
import { defineConfig, envField, fontProviders } from 'astro/config';
import cloudflare from '@astrojs/cloudflare';
import { cacheCloudflare } from '@astrojs/cloudflare/cache';
import { legacyRedirects } from './src/legacy-redirects.mjs';
import { satteri } from '@astrojs/markdown-satteri';
import { governanceLinks } from './src/plugins/governance-links.mjs';
import { snapshotProposals } from './src/plugins/snapshot-proposals.mjs';

// Static output (Astro's default): agreements, policies, the Policies index
// and the 404 page are prerendered, and routes that set
// `export const prerender = false` render on request in the Worker built by
// the Cloudflare adapter. The site is plain Astro: the layouts, header,
// sidebar and styles follow the relaunch mockup kit (src/layouts,
// src/components, src/styles).
export default defineConfig({
	site: 'https://governance.superbenefit.org',
	// The site has no images to transform, so no Cloudflare Images binding.
	adapter: cloudflare({ imageService: 'passthrough' }),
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
	// Route caching in Workers Cache (docs/PLAN.md §7 Caching). The Cloudflare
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
		'/administration': { maxAge: 43200 },
		'/metagovernance': { maxAge: 43200 },
		'/proposals': { maxAge: 43200 },
		'/proposals/[slug]': { maxAge: 43200 },
		'/members': { maxAge: 43200 },
		'/members/directory': { maxAge: 43200 },
		'/members/directory/[address]': { maxAge: 43200 },
	},
	// The old site's proposal URLs, and the governing bodies' old pages
	// (src/legacy-redirects.mjs).
	redirects: legacyRedirects,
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
