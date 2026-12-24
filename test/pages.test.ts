/**
 * The real site, run by Astro's dev server against a stand-in governance
 * server: what the pages say when the server fails, has nothing, or has data.
 */
import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { dev } from 'astro';
import { ANA, startServer } from './server.ts';

let server: Awaited<ReturnType<typeof startServer>>;
let site: Awaited<ReturnType<typeof dev>>;

before(async () => {
	server = await startServer();
	process.env.GOVERNANCE_URL = server.origin;
	// `force` empties the content cache, so the documents are rendered again after a change to a Markdown plugin.
	site = await dev({ force: true, logLevel: 'error', server: { host: '127.0.0.1', port: 0 } });
});
after(async () => {
	await site?.stop();
	server?.close();
});
beforeEach(() => {
	server.state.mode = 'ok';
});

const request = (path: string) => fetch(`http://127.0.0.1:${site.address.port}${path}`, { redirect: 'manual' });
/** A page's status and its text, without markup. */
async function read(path: string) {
	const response = await request(path);
	const html = await response.text();
	const main = html.slice(html.indexOf('<main'), html.indexOf('</main>'));
	return { status: response.status, html: main, text: main.replace(/<style.*?<\/style>|<[^>]+>/gs, ' ').replace(/\s+/g, ' ') };
}

const LIVE_PAGES = ['/community/', '/proposals/', '/proposals/GCP-2/', '/members/directory/', `/members/directory/${ANA}/`, '/members/cells/'];

test('every page says so when the governance server fails, and none shows a false "none" or "not found"', async () => {
	server.state.mode = 'down';
	for (const path of LIVE_PAGES) {
		const { text } = await read(path);
		assert.match(text, /Data unavailable/, path);
		assert.doesNotMatch(text, /no proposals|no members|not found|not a member/i, path);
	}
});

test('with no proposals or members yet, the pages say that there are none', async () => {
	server.state.mode = 'empty';
	assert.match((await read('/proposals/')).text, /No proposals match/);
	assert.match((await read('/members/directory/')).text, /No members match/);
});

test('an unknown proposal or member is a 404', async () => {
	assert.equal((await request('/proposals/GCP-99/')).status, 404);
	assert.equal((await request(`/members/directory/0x${'9'.repeat(40)}/`)).status, 404);
});

test('a proposal page tells an open vote, an ended one and a finished one apart', async () => {
	const open = await read('/proposals/SBP-1/');
	assert.match(open.text, /Voting is open until/);
	assert.match(open.text, /Vote in Aragon/);
	const ended = await read('/proposals/GCP-1/');
	assert.match(ended.text, /Voting ended, result pending/);
	assert.doesNotMatch(ended.text, /Vote in Aragon|Voting is open/);
	const done = await read('/proposals/GCP-2/');
	assert.match(done.text, /Carried out with 2 approvals of the 2 required/);
});

test("a legacy proposal's text loads nothing from elsewhere and keeps the page's heading order", async () => {
	const { html, text } = await read('/proposals/1-L/');
	assert.match(html, /<h3[^>]*>Old heading/);
	assert.match(html, /<a href="https:\/\/ipfs\.io\/ipfs\/bafychart"[^>]*>chart/);
	assert.doesNotMatch(html, /<img/);
	assert.match(text, /Passed/);
});

test('links between governance documents lead to the site, or to GitHub for a file the site has no page for', async () => {
	const { html } = await read('/agreements/dao/operating-agreement/');
	const href = (label: string) => new RegExp(`<a href="([^"]+)"[^>]*>${label}</a>`).exec(html)?.[1];
	assert.deepEqual(
		{ policy: href('policy'), folder: href('folder'), conduct: href('conduct'), unpublished: href('unpublished'), web: href('web'), proposals: href('proposals') },
		{
			policy: '/policies/metagovernance/voting-policy/#delegation',
			folder: '/policies/',
			conduct: '/code-of-conduct/',
			unpublished: 'https://github.com/superbenefit/governance/blob/main/agreements/notes.md',
			web: 'https://example.org/a.md',
			proposals: '/proposals/',
		},
	);
});

test('old addresses still lead to their new pages', async () => {
	const target = async (path: string) => {
		const response = await request(path);
		return [response.status, response.headers.get('location')?.replace(/^http:\/\/[^/]+/, '')];
	};
	assert.deepEqual(await target('/governance/gcp'), [301, '/administration/']);
	assert.deepEqual(await target('/proposals/QmPj8MMEtqyKmPTZMJAMhfJGDRKmPHtdDybuBKhfr6VQyf'), [301, '/proposals/1-L']);
	assert.deepEqual(await target(`/members/${ANA}/`), [301, `/members/directory/${ANA}/`]);
});
