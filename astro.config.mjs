// @ts-check
import { defineConfig, fontProviders } from 'astro/config';
import starlight from '@astrojs/starlight';
import cloudflare from '@astrojs/cloudflare';
import { cacheCloudflare } from '@astrojs/cloudflare/cache';
import { sidebar } from './src/sidebar.mjs';
import { legacyRedirects } from './src/legacy-redirects.mjs';
import { satteri } from '@astrojs/markdown-satteri';
import { governanceLinks } from './src/plugins/governance-links.mjs';

// Static output (Astro's default): agreements and policies are prerendered,
// and routes that set `export const prerender = false` render on request in
// the Worker built by the Cloudflare adapter.
export default defineConfig({
	site: 'https://governance.superbenefit.org',
	// The site has no images to transform, so no Cloudflare Images binding.
	adapter: cloudflare({ imageService: 'passthrough' }),
	// No sessions: the adapter then provisions no KV namespace.
	session: false,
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
		'/governance': { maxAge: 43200 },
		'/governance/[body]': { maxAge: 43200 },
		'/proposals': { maxAge: 43200 },
		'/proposals/[slug]': { maxAge: 43200 },
		'/members': { maxAge: 43200 },
		'/members/[address]': { maxAge: 43200 },
	},
	// The old site's proposal URLs (src/legacy-redirects.mjs).
	redirects: legacyRedirects,
	// Links between governance documents point at site pages
	// (src/plugins/governance-links.mjs). Sätteri is Astro's default Markdown
	// processor; Starlight adds its own plugins to it.
	markdown: { processor: satteri({ mdastPlugins: [governanceLinks] }) },
	integrations: [
		starlight({
			title: 'SuperBenefit Governance',
			description:
				'Governance documentation for SuperBenefit DAO: agreements, policies, proposals and members.',
			social: [
				{
					icon: 'github',
					label: 'GitHub',
					href: 'https://github.com/superbenefit/governance',
				},
			],
			tableOfContents: {
				minHeadingLevel: 2,
				maxHeadingLevel: 4,
			},
			sidebar,
			customCss: ['./src/styles/tokens.css', './src/styles/custom.css'],
			components: {
				Head: './src/components/Head.astro',
			},
		}),
	],
	// The relaunch's fonts, as in sb-website's astro.config.mjs. tokens.css reads
	// --font-playfair (headings) and --font-inter (body text).
	fonts: [
		{ provider: fontProviders.google(), name: 'Playfair Display', cssVariable: '--font-playfair', weights: ['400 900'], styles: ['normal', 'italic'], display: 'swap', fallbacks: ['Georgia', 'Times New Roman', 'serif'] },
		{ provider: fontProviders.google(), name: 'Inter', cssVariable: '--font-inter', weights: ['100 900'], styles: ['normal'], display: 'swap', fallbacks: ['-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'sans-serif'] },
	],
});
