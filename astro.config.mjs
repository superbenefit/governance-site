// @ts-check
import { defineConfig } from 'astro/config';
import starlight from '@astrojs/starlight';
import cloudflare from '@astrojs/cloudflare';
import { cacheCloudflare } from '@astrojs/cloudflare/cache';
import { sidebar } from './src/sidebar.mjs';

// Static output (Astro's default): agreements and policies are prerendered,
// and routes that set `export const prerender = false` render on request in
// the Worker built by the Cloudflare adapter.
export default defineConfig({
	site: 'https://governance.superbenefit.dev',
	// The site has no images to transform, so no Cloudflare Images binding.
	adapter: cloudflare({ imageService: 'passthrough' }),
	// No sessions: the adapter then provisions no KV namespace.
	session: false,
	// Route caching in Workers Cache (docs/PLAN.md §7 Caching). The Cloudflare
	// provider also turns on `"cache": { "enabled": true }` in the generated
	// dist/server/wrangler.json. It is still experimental, so astro and
	// @astrojs/cloudflare are pinned to exact versions; .docs/ARCHITECTURE.md
	// describes the manual fallback.
	cache: { provider: cacheCloudflare() },
	// Every governance route: 5 minutes fresh, then 10 minutes
	// stale-while-revalidate. Pages pass the loader's cacheHint through
	// cachePage() in src/cache.ts, which gives settled proposals a day.
	routeRules: {
		'/governance': { maxAge: 300, swr: 600 },
		'/governance/[body]': { maxAge: 300, swr: 600 },
		'/proposals': { maxAge: 300, swr: 600 },
		'/proposals/[slug]': { maxAge: 300, swr: 600 },
		'/members': { maxAge: 300, swr: 600 },
		'/members/[address]': { maxAge: 300, swr: 600 },
	},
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
			customCss: ['./src/styles/design-tokens.css', './src/styles/custom.css'],
		}),
	],
});
