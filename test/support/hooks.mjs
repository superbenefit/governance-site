// Module hooks for the loader tests (test/loader.test.mjs), installed with
// node:module registerHooks(). They let Node load src/live.config.ts and
// src/loaders/governance.ts as Astro and workerd would:
// - `cloudflare:workers` resolves to a stub whose `env` the test sets;
// - `astro:content` resolves to Astro's own module for live config files.
// The .ts files themselves run through Node's built-in type stripping.
const WORKERS_STUB = new URL('./cloudflare-workers.mjs', import.meta.url).href;

/** @type {import('node:module').ResolveHookSync} */
export function resolve(specifier, context, nextResolve) {
	if (specifier === 'cloudflare:workers') return { url: WORKERS_STUB, shortCircuit: true };
	if (specifier === 'astro:content') return nextResolve('astro/virtual-modules/live-config.js', context);
	return nextResolve(specifier, context);
}
