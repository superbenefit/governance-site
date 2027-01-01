/**
 * The real site, run by Astro's dev server against a stand-in governance
 * server: what the pages say when the server fails, has nothing, or has data.
 */
import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { dev } from 'astro';
import { ANA, SHARED, UNNAMED, startServer } from './server.ts';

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

const LIVE_PAGES = ['/community/', '/proposals/', '/proposals/GCP-2/', '/members/directory/', `/members/directory/${ANA}/`, '/members/cells/', '/legal/'];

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
	assert.match((await read('/proposals/')).text, /There are no proposals yet/);
	assert.match((await read('/members/directory/')).text, /No members match/);
});

test('the Cells page tells a cell without known members from one that was not read, and shows the last good members after a failed read', async () => {
	const { html } = await read('/members/cells/');
	const plain = (part?: string) => part?.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
	const section = (slug: string) => html.split(/(?=<section)/).find((part) => part.includes(`id="${slug}"`)) ?? '';
	/** A row of one cell's record, as text. */
	const row = (slug: string, label: string) => plain(new RegExp(`${label}</dt>(.*?)</dd>`, 's').exec(section(slug))?.[1]);
	const people = (slug: string) => plain(/People<\/h3>(.*?)<\/(?:ul|p)>/s.exec(section(slug))?.[1]);
	assert.equal(people('alpha'), '0x1111…1111 ben.eth');
	assert.match(row('alpha', 'Account') ?? '', /1 of its 2 owners must sign/);
	assert.equal(row('alpha', 'Problem'), undefined);
	assert.equal(people('beta'), 'Alpha (a cell) 0x3333…3333 (a cell)');
	assert.match(row('beta', 'Problem') ?? '', /every provider failed/);
	assert.match(people('gamma') ?? '', /Not known, because the account isn.+t a Safe/);
	assert.equal(people('delta'), 'Not read yet.');
});

test("the Cells page leaves out a cell that is not set up, and links a member to their page here, a member cell to its own entry, and a cell that is left out to its account", async () => {
	const { html } = await read('/members/cells/');
	assert.match(html, new RegExp(`<a[^>]*href="/members/directory/${ANA}/"`));
	assert.match(html, /<a[^>]*href="#alpha"[^>]*>\s*Alpha/);
	assert.doesNotMatch(html, new RegExp(`id="${UNNAMED}"|href="#${UNNAMED}"`));
	assert.match(html, new RegExp(`<a[^>]*href="https://etherscan\\.io/address/${UNNAMED}"`));
});

test('a member that is a shared account is labeled, and a person is not', async () => {
	const shared = await read(`/members/directory/${SHARED}/`);
	assert.match(shared.text, /Shared account\. 2 of its 3 owners must sign\./);
	assert.doesNotMatch((await read(`/members/directory/${ANA}/`)).text, /Shared account/);
	for (const path of ['/members/directory/', '/community/']) {
		const { text } = await read(path);
		assert.match(text, /0x7777…7777 Shared account/, path);
		assert.equal(text.match(/Shared account/g)?.length, 1, path);
	}
});

test('with no cells yet, the Cells page works and does not say that the data is unavailable', async () => {
	server.state.mode = 'empty';
	const { status, text } = await read('/members/cells/');
	assert.equal(status, 200);
	assert.match(text, /Set up a cell/);
	assert.doesNotMatch(text, /Data unavailable/);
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
	assert.match(done.text, /Carried out.*It passed with 2 approvals\. It needed 2\./);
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
			policy: '/policies/metagovernance/decision-making-policy/#delegation',
			folder: '/policies/',
			conduct: '/code-of-conduct/',
			unpublished: 'https://github.com/superbenefit/governance/blob/main/agreements/notes.md',
			web: 'https://example.org/a.md',
			proposals: '/proposals/',
		},
	);
});

test('a document says whether it is a draft or in effect, and says nothing when its status is not known', async () => {
	assert.match((await read('/agreements/dao/operating-agreement/')).text, /Status In effect .*Filed on September 17, 2025/);
	assert.match((await read('/policies/metagovernance/decision-making-policy/')).text, /Status Draft for Revolution 3/);
	assert.doesNotMatch((await read('/policies/operations/cell-policy/')).text, /Status|Draft|In effect/);
	const { text } = await read('/policies/');
	assert.match(text, /Operating agreement In effect Filed on September 17, 2025/);
	assert.match(text, /Decision-making policy Draft/);
	assert.doesNotMatch(text, /Cell policy (Draft|In effect)/);
});

test('the Legal page shows the facts from the governance repository, and the contracts it does not know by the name the server gives', async () => {
	const { text } = await read('/legal/');
	assert.match(text, /Legal name Test LLC/);
	assert.match(text, /Operating agreement In effect Filed with the Registrar on September 17, 2025/);
	assert.match(text, /Certificate Not published yet/);
	assert.match(text, /General Circle 0x05e7\S+ Where the General Circle decides/);
	assert.match(text, /1 supporting contract .*Helper 0xcccc/);
});

test('old addresses still lead to their new pages', async () => {
	const target = async (path: string) => {
		const response = await request(path);
		return [response.status, response.headers.get('location')?.replace(/^http:\/\/[^/]+/, '')];
	};
	assert.deepEqual(await target('/governance/gcp'), [301, '/general-circle/']);
	assert.deepEqual(await target('/administration/'), [301, '/general-circle/']);
	assert.deepEqual(await target('/agreements/dao/'), [301, '/policies/#agreements']);
	assert.deepEqual(await target('/agreements/dao/legal/'), [301, '/legal/']);
	assert.deepEqual(await target('/proposals/QmPj8MMEtqyKmPTZMJAMhfJGDRKmPHtdDybuBKhfr6VQyf'), [301, '/proposals/1-L']);
	assert.deepEqual(await target(`/members/${ANA}/`), [301, `/members/directory/${ANA}/`]);
	assert.deepEqual(await target('/policies/platforms/hats/role-advice-policy/'), [301, '/policies/operations/authority-delegation/']);
	assert.deepEqual(await target('/policies/metagovernance/voting-policy/'), [301, '/policies/metagovernance/decision-making-policy/']);
	assert.deepEqual(await target('/policies/platforms/hats/'), [301, '/policies/#records']);
});
