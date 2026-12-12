import { bindings, defineConfig } from 'cf/config';

export default defineConfig(({ mode }) => ({
	accountId: 'c36c9a59f6251430c514f4fff55c3f4a',
	worker: {
		name: 'governance-site',
		compatibilityDate: '2026-12-01',
		compatibilityFlags: ['nodejs_compat', 'global_fetch_strictly_public'],
		entrypoint: '@astrojs/cloudflare/entrypoints/server',
		observability: {
			enabled: true,
		},
		domains: ['governance.superbenefit.dev'],
		env: {
			ASSETS: bindings.assets(),
			// The governance server's API (docs/PLAN.md §2, §7). Called with fetch,
			// never RPC methods: Workers Cache only covers fetch.
			GOVERNANCE: bindings.worker({ worker: 'governance-server' }),
			// `astro dev` only: an origin for the server's API, read from
			// `.dev.vars` or the environment. It takes precedence over the binding.
			...(mode === 'development' ? { GOVERNANCE_URL: bindings.secret() } : {}),
		},
	},
}));
