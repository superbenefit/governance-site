// The loader is typed by the generated API types (types/governance-api.d.ts,
// `npm run api:types`): renaming a field there must make the type check fail
// in src/loaders/governance.ts where the loader uses that field.
//
// Each case copies the loader and the types into a scratch project under
// node_modules/.cache (so `astro` resolves), renames one field in the copy of
// the generated types, and runs the TypeScript compiler with the project's
// strict Astro settings. The unchanged copy must pass first.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { root } from './helpers.mjs';

const scratch = join(root, 'node_modules', '.cache', 'governance-types-test');
const generated = join(scratch, 'types', 'governance-api.d.ts');
const original = readFileSync(join(root, 'types', 'governance-api.d.ts'), 'utf8');

before(() => {
	rmSync(scratch, { recursive: true, force: true });
	mkdirSync(join(scratch, 'src', 'loaders'), { recursive: true });
	cpSync(join(root, 'src', 'loaders', 'governance.ts'), join(scratch, 'src', 'loaders', 'governance.ts'));
	cpSync(join(root, 'types'), join(scratch, 'types'), { recursive: true });
	writeFileSync(
		join(scratch, 'tsconfig.json'),
		JSON.stringify({ extends: 'astro/tsconfigs/strict', include: ['src/**/*', 'types/**/*'] }),
	);
});

after(() => rmSync(scratch, { recursive: true, force: true }));

function typecheck() {
	const tsc = join(root, 'node_modules', 'typescript', 'bin', 'tsc');
	const r = spawnSync(process.execPath, [tsc, '--noEmit', '-p', scratch], { encoding: 'utf8' });
	return { ok: r.status === 0, output: `${r.stdout}${r.stderr}` };
}

/** The generated types with `field` of components.schemas[schema] renamed. */
function rename(schema, field) {
	const start = original.indexOf(`\n        ${schema}: {\n`);
	assert.ok(start !== -1, `schema ${schema}`);
	const end = original.indexOf('\n        };\n', start);
	const block = original.slice(start, end);
	const property = new RegExp(`\\n {12}("?)${field.replace(/[-/]/g, '\\$&')}\\1(\\??):`);
	assert.match(block, property, `${schema}.${field}`);
	const changed = block.replace(property, `\n            $1${field}_renamed$1$2:`);
	return original.slice(0, start) + changed + original.slice(end);
}

test('the loader type-checks against the generated types', () => {
	writeFileSync(generated, original);
	const { ok, output } = typecheck();
	assert.ok(ok, output);
});

for (const [schema, field] of [
	['Proposal', 'slug'],
	['Proposal', 'proposal-type'],
	['Status', 'synced_at'],
	['AsOf', 'time'],
	['Body', 'kind'],
	['Member', 'memberships'],
	['Activity', 'kind'],
	['ProposalDetail', 'asOf'],
	['Proposals', 'proposals'],
]) {
	test(`renaming ${schema}.${field} fails the type check in the loader`, () => {
		writeFileSync(generated, rename(schema, field));
		const { ok, output } = typecheck();
		assert.equal(ok, false, `${schema}.${field} renamed, yet the loader still type-checks`);
		assert.match(output, /src\/loaders\/governance\.ts\(\d+,\d+\): error TS/);
	});
}
