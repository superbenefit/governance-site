// Checks on the repository itself.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { SIDEBAR as SITE_SIDEBAR } from '../src/site/nav.ts';
import { SIDEBAR, root } from './helpers.mjs';

const tracked = execFileSync('git', ['ls-files'], { cwd: root, encoding: 'utf8' }).split('\n');

test('LICENSE is the MIT licence', () => {
	const text = readFileSync(join(root, 'LICENSE'), 'utf8');
	assert.match(text, /^MIT License\n\nCopyright \(c\) \d{4} .+\n/);
	assert.ok(text.includes('Permission is hereby granted, free of charge, to any person obtaining a copy'));
	assert.ok(text.includes('THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR'));
});

test('the proof of concept is gone', () => {
	for (const path of [
		'src/loaders/snapshot-loader.ts',
		'src/components/starlight/Sidebar.astro',
		'src/components/starlight/PageFrame.astro',
		'src/pages/debug-collections.astro',
		'src/pages/nav-test.astro',
		'src/sidebar.mjs',
		'src/components/Head.astro',
		'src/pages/governance/index.astro',
	]) {
		assert.ok(!tracked.includes(path), `${path} is still tracked`);
	}
});

test('the sidebar config has the six fixed groups', () => {
	assert.deepEqual(
		SITE_SIDEBAR.map((group) => group.label),
		SIDEBAR,
	);
});

test('the site is plain Astro: Starlight is not a dependency', () => {
	const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
	assert.ok(!('@astrojs/starlight' in { ...pkg.dependencies, ...pkg.devDependencies }));
	const lock = JSON.parse(readFileSync(join(root, 'package-lock.json'), 'utf8'));
	assert.ok(!Object.keys(lock.packages).some((path) => path.endsWith('node_modules/@astrojs/starlight')));
});

test('the site has no governance submodule: the documents come from the server', () => {
	for (const path of ['.gitmodules', 'src/content/governance', 'src/content/docs', '.github/workflows/update-submodule.yml']) {
		assert.ok(!tracked.some((file) => file === path || file.startsWith(`${path}/`)), `${path} is still tracked`);
	}
	assert.doesNotMatch(readFileSync(join(root, '.github', 'workflows', 'ci.yml'), 'utf8'), /submodules/);
});

test('CI runs on every push and pull request and fails on a check, build or test error', () => {
	const ci = readFileSync(join(root, '.github', 'workflows', 'ci.yml'), 'utf8');
	// Every branch (including main and throwaway branches) and every pull request.
	assert.match(ci, /^on:\n(?:\s+\S.*\n)*?\s+push:\s*\n/m, 'CI triggers on push');
	assert.match(ci, /^\s+pull_request:\s*$/m, 'CI triggers on pull requests');
	assert.doesNotMatch(ci, /^\s+(branches|branches-ignore|paths|paths-ignore):/m, 'CI is not limited to some branches or paths');
	// The gates, in order, and none of them allowed to fail.
	const runs = [...ci.matchAll(/^\s+run:\s*(.+)$/gm)].map((m) => m[1].trim());
	assert.deepEqual(runs, [
		`npm install -g "$(node -p "require('./package.json').packageManager")"`,
		'npm ci',
		'npm run check',
		'npm run build',
		'npm test',
	]);
	assert.doesNotMatch(ci, /continue-on-error|\|\|\s*true|if:\s*always\(\)/, 'no step is allowed to fail');
	// The scripts the gates call are the real ones.
	const { scripts } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
	assert.equal(scripts.check, 'astro check');
	assert.match(scripts.build, /^astro build\b/);
});
