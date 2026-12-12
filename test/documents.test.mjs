// The documents loader (src/loaders/governance.ts, documentsLoader) and the
// link plugin (src/plugins/governance-links.mjs), against
// test/fixtures/governance/documents.json: /api/v1/documents as the
// governance server served it after loading superbenefit/governance at
// commit dc90870. No network: `fetch` is replaced.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, test } from 'node:test';
import { root } from './helpers.mjs';

const { documentsLoader, documentId, readDocuments, forgetDocuments, DOCUMENT_PATHS, GovernanceError } = await import('../src/loaders/governance.ts');
const { rewriteGovernanceLink, urlForGovernanceFile } = await import('../src/plugins/governance-links.mjs');

const DOCUMENTS = JSON.parse(readFileSync(join(root, 'test', 'fixtures', 'governance', 'documents.json'), 'utf8'));
const ORIGIN = 'http://127.0.0.1:8787';

const originalFetch = globalThis.fetch;
/** @type {string[]} */
let urls = [];
let served = DOCUMENTS;
let status = 200;
// readDocuments reuses a read for a minute; `fresh()` forgets it.
const fresh = () => {
	forgetDocuments();
	return Date.now();
};

beforeEach(() => {
	urls = [];
	served = DOCUMENTS;
	status = 200;
	process.env.GOVERNANCE_URL = ORIGIN;
	delete globalThis[DOCUMENT_PATHS];
	globalThis.fetch = async (input) => {
		urls.push(String(input));
		return new Response(JSON.stringify(served), { status, headers: { 'Content-Type': 'application/json' } });
	};
});

afterEach(() => {
	globalThis.fetch = originalFetch;
	delete process.env.GOVERNANCE_URL;
});

/** A content loader context: a Map store, an identity schema and a stub renderer. */
function context(store = new Map()) {
	const rendered = [];
	return {
		rendered,
		store,
		ctx: {
			config: { root: new URL('file:///site/') },
			store: {
				get: (id) => store.get(id),
				set: (entry) => store.set(entry.id, entry),
				delete: (id) => store.delete(id),
				keys: () => [...store.keys()],
			},
			parseData: async ({ data }) => data,
			generateDigest: (value) => String(value.length) + ':' + value.slice(0, 40),
			renderMarkdown: async (content, options) => {
				rendered.push({ content, fileURL: options.fileURL.href });
				return { html: '<p></p>', metadata: { headings: [] } };
			},
		},
	};
}

describe('documentsLoader', () => {
	test('docs holds every document but the root documents, with glob() ids and paths under src/content/docs', async () => {
		fresh();
		const { ctx, store, rendered } = context();
		await documentsLoader('docs').load(ctx);
		assert.deepEqual(urls, [`${ORIGIN}/api/v1/documents`]);
		assert.equal(store.size, DOCUMENTS.documents.length - 2);
		assert.equal(store.get('index').filePath, 'src/content/docs/index.md');
		assert.equal(store.get('agreements').filePath, 'src/content/docs/agreements/index.md');
		assert.equal(store.get('policies/metagovernance/voting-policy').data.title, 'Voting Policy');
		assert.ok(store.has('proposals/templates/treasury'));
		assert.ok(!store.has('code_of_conduct') && !store.has('code-of-conduct'));
		const voting = rendered.find((r) => r.fileURL.endsWith('/voting-policy.md'));
		assert.equal(voting.fileURL, 'file:///site/src/content/docs/policies/metagovernance/voting-policy.md');
		assert.match(voting.content, /^---\n\{"title":"Voting Policy"/);
	});

	test('rootDocs holds the code of conduct and the contributing guide', async () => {
		fresh();
		const { ctx, store } = context();
		await documentsLoader('rootDocs').load(ctx);
		assert.deepEqual([...store.keys()].sort(), ['code-of-conduct', 'contributing']);
		assert.equal(store.get('code-of-conduct').filePath, 'src/content/docs/CODE_OF_CONDUCT.md');
	});

	test('the two collections of one build read the documents once', async () => {
		const now = fresh();
		await Promise.all([readDocuments(now), readDocuments(now + 1000)]);
		assert.equal(urls.length, 1);
	});

	test('leaves the published paths for the link plugin', async () => {
		await readDocuments(fresh());
		assert.deepEqual(globalThis[DOCUMENT_PATHS], DOCUMENTS.documents.map((doc) => doc.path));
	});

	test('an unchanged document is not rendered again, and a removed one is deleted', async () => {
		fresh();
		const { ctx, store, rendered } = context();
		await documentsLoader('docs').load(ctx);
		const count = rendered.length;
		store.set('agreements/old', { id: 'agreements/old', filePath: 'src/content/docs/agreements/old.md' });
		fresh();
		await documentsLoader('docs').load(ctx);
		assert.equal(rendered.length, count);
		assert.ok(!store.has('agreements/old'));
	});

	test('a build fails when the server has no documents, answers an error or cannot be reached', async () => {
		fresh();
		served = { ...DOCUMENTS, documents: [] };
		await assert.rejects(documentsLoader('docs').load(context().ctx), GovernanceError);
		fresh();
		served = DOCUMENTS;
		status = 503;
		await assert.rejects(documentsLoader('docs').load(context().ctx), /answered 503/);
		fresh();
		globalThis.fetch = async () => {
			throw new TypeError('fetch failed');
		};
		await assert.rejects(documentsLoader('docs').load(context().ctx), /could not be read/);
	});

	test('a failed read is not reused', async () => {
		const now = fresh();
		status = 503;
		await assert.rejects(readDocuments(now));
		status = 200;
		await readDocuments(now + 1000);
		assert.equal(urls.length, 2);
	});
});

describe('documentId', () => {
	test('matches the ids of the glob() loader', () => {
		assert.equal(documentId('index.md'), 'index');
		assert.equal(documentId('agreements/index.md'), 'agreements');
		assert.equal(documentId('policies/metagovernance/voting-policy.md'), 'policies/metagovernance/voting-policy');
		assert.equal(documentId('policies/Some File.md'), 'policies/some-file');
	});

	test('the link plugin gives every document the URL of its id', () => {
		for (const { path } of DOCUMENTS.documents) {
			if (path === 'CODE_OF_CONDUCT.md' || path === 'CONTRIBUTING.md') continue;
			const id = documentId(path);
			assert.equal(urlForGovernanceFile(path), id === 'index' ? '/' : `/${id}/`);
		}
	});
});

describe('rewriteGovernanceLink', () => {
	beforeEach(() => {
		globalThis[DOCUMENT_PATHS] = DOCUMENTS.documents.map((doc) => doc.path);
	});

	test('a link to a published document points at its page, keeping the fragment', () => {
		assert.equal(rewriteGovernanceLink('policies/metagovernance/proposal-policy.md', 'voting-policy.md#quorum'), '/policies/metagovernance/voting-policy/#quorum');
		assert.equal(rewriteGovernanceLink('policies/metagovernance/index.md', '../../agreements/dao/operating-agreement.md'), '/agreements/dao/operating-agreement/');
		assert.equal(rewriteGovernanceLink('index.md', 'CODE_OF_CONDUCT.md'), '/code-of-conduct/');
	});

	test('letter case is ignored, as on GitHub', () => {
		assert.equal(rewriteGovernanceLink('index.md', 'Policies/Index.md'), '/policies/');
	});

	test('a document the server does not publish links to GitHub', () => {
		assert.equal(rewriteGovernanceLink('index.md', 'GOVERNANCE.md'), 'https://github.com/superbenefit/governance/blob/main/GOVERNANCE.md');
		assert.equal(rewriteGovernanceLink('policies/index.md', 'readme.md#x'), 'https://github.com/superbenefit/governance/blob/main/policies/readme.md#x');
	});

	test('absolute, external and out-of-repository links are left as they are', () => {
		assert.equal(rewriteGovernanceLink('index.md', '/agreements/'), undefined);
		assert.equal(rewriteGovernanceLink('index.md', 'https://example.org/a.md'), undefined);
		assert.equal(rewriteGovernanceLink('index.md', '../other.md'), undefined);
	});

	test('a link to a folder goes to the site page for that folder', () => {
		assert.equal(rewriteGovernanceLink('CONTRIBUTING.md', 'agreements/'), '/agreements/');
		assert.equal(rewriteGovernanceLink('CONTRIBUTING.md', 'policies/'), '/policies/');
		assert.equal(rewriteGovernanceLink('index.md', 'agreements/'), '/agreements/');
	});
});
