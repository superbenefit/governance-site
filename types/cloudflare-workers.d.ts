// The `cloudflare:workers` module as the site uses it: the Worker's bindings
// and vars. Kept loose on purpose; src/loaders/governance.ts narrows the
// values it reads, so no binding name appears outside that file.
declare module 'cloudflare:workers' {
	export const env: Readonly<Record<string, unknown>>;
}
