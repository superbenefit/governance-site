// Data age (docs/PLAN.md §7 Data age, R6): the line and the warning from
// src/governance/age.ts, with the time passed in. No network, no clock.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { join } from 'node:path';
import { test } from 'node:test';
import { root } from './helpers.mjs';
import { resolve } from './support/hooks.mjs';

registerHooks({ resolve });

const { STALE_AFTER, dataAge, formatAge } = await import('../src/governance/age.ts');

const STATUS = JSON.parse(readFileSync(join(root, 'test', 'fixtures', 'governance', 'status.json'), 'utf8')).status;
const SYNCED = STATUS.synced_at;
const MINUTE = 60;
const HOUR = 3600;

test('the line reads "as of block N, time" from the fixture status', () => {
	const age = dataAge(STATUS, SYNCED + 5 * MINUTE);
	assert.equal(age.line, `Data as of block ${STATUS.cursor_block}, 2025-12-06 05:46 UTC.`);
	assert.match(age.line, /as of block 26580818/);
	assert.equal(age.block, 26580818);
	assert.equal(age.time, SYNCED);
	assert.deepEqual(age.warnings, []);
});

test('the warning shows when synced_at is 2 h 1 min old, not at 1 h 59 min or exactly 2 h', () => {
	assert.equal(STALE_AFTER, 2 * HOUR);
	assert.deepEqual(dataAge(STATUS, SYNCED + HOUR + 59 * MINUTE).warnings, []);
	assert.deepEqual(dataAge(STATUS, SYNCED + 2 * HOUR).warnings, []);
	assert.deepEqual(dataAge(STATUS, SYNCED + 2 * HOUR + MINUTE).warnings, [
		'The last successful sync was 2 hours 1 minute ago, so this data may be out of date.',
	]);
});

test('with last_error set the warning shows whatever the age', () => {
	const lastError = 'checks failed: addresslistLength() on 0x05e7…6020 returned 5, derived 6';
	for (const age of [0, HOUR + 59 * MINUTE]) {
		assert.deepEqual(dataAge({ ...STATUS, last_error: lastError }, SYNCED + age).warnings, [`The last sync reported a problem: ${lastError}`]);
	}
	assert.deepEqual(dataAge({ ...STATUS, last_error: lastError }, SYNCED + 3 * HOUR).warnings, [
		'The last successful sync was 3 hours ago, so this data may be out of date.',
		`The last sync reported a problem: ${lastError}`,
	]);
});

test('before the first sync the line says so and the warning shows', () => {
	const age = dataAge({}, SYNCED);
	assert.equal(age.line, 'Data not synced yet.');
	assert.equal(age.warnings.length, 1);
	assert.match(age.warnings[0], /has not completed a sync yet/);
});

test('when the status cannot be read the age is unknown and no warning shows', () => {
	const age = dataAge(undefined, SYNCED);
	assert.equal(age.line, 'Data age unknown: the sync status is unavailable right now.');
	assert.deepEqual(age.warnings, []);
	assert.equal(age.block, undefined);
});

test('ages are whole minutes', () => {
	assert.equal(formatAge(30), 'less than a minute');
	assert.equal(formatAge(2 * HOUR + MINUTE + 59), '2 hours 1 minute');
	assert.equal(formatAge(26 * HOUR), '1 day 2 hours');
});
