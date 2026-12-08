// @ts-check
import { defineConfig } from 'astro/config';
import starlight from '@astrojs/starlight';
import cloudflare from '@astrojs/cloudflare';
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
