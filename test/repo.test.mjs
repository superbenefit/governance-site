// Checks on the repository itself.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { sidebar } from '../src/sidebar.mjs';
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
	]) {
		assert.ok(!tracked.includes(path), `${path} is still tracked`);
	}
});

test('the sidebar config has the five fixed top-level entries', () => {
	assert.deepEqual(
		sidebar?.map((item) => (typeof item === 'string' ? item : item.label)),
		SIDEBAR,
	);
});

test('the docs collection reads the submodule through the src/content/docs symlink', () => {
	const mode = execFileSync('git', ['ls-files', '-s', 'src/content/docs'], { cwd: root, encoding: 'utf8' });
	assert.match(mode, /^120000 /, 'src/content/docs is a symlink');
	assert.equal(execFileSync('git', ['cat-file', '-p', mode.split(/\s+/)[1]], { cwd: root, encoding: 'utf8' }), 'governance');
});
