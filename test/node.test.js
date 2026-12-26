// The node's execute() with a mocked n8n context: which request each operation
// sends, and how answers and refusals come back.
const test = require('node:test');
const assert = require('node:assert/strict');
const { NodeApiError } = require('n8n-workflow');

const { OxyPages } = require('../dist/nodes/OxyPages/OxyPages.node');

const PROJECT = '3f2b1c9e-8a4d-4c1e-9f7a-2b6d5e8c1a40';

function getPath(obj, path) {
	return path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj);
}

/**
 * params: node parameters; items: input items; binaries: per item {field: {fileName, mimeType, data: Buffer}};
 * responses: what httpRequestWithAuthentication answers, in order ({statusCode, body, headers}).
 */
function context({ params, items = [{ json: {} }], binaries = [], responses = [], continueOnFail = false }) {
	const calls = [];
	const ctx = {
		calls,
		getInputData: () => items,
		getNodeParameter(name, i, fallback, options) {
			let value = getPath(params, name);
			if (value === undefined) return fallback;
			if (options && options.extractValue && value && typeof value === 'object' && 'value' in value) value = value.value;
			return value;
		},
		getNode: () => ({
			id: 'node-1',
			name: 'OxyPages',
			type: 'n8n-nodes-oxypages.oxyPages',
			typeVersion: 1,
			position: [0, 0],
			parameters: {},
		}),
		continueOnFail: () => continueOnFail,
		helpers: {
			async httpRequestWithAuthentication(credentialType, options) {
				calls.push({ credentialType, options });
				const next = responses.shift() ?? { statusCode: 200, body: {} };
				return { headers: {}, ...next };
			},
			assertBinaryData(i, field) {
				const b = binaries[i] && binaries[i][field];
				if (!b) throw new Error(`no binary ${field}`);
				return { fileName: b.fileName, mimeType: b.mimeType, data: '' };
			},
			async getBinaryDataBuffer(i, field) {
				return binaries[i][field].data;
			},
			async prepareBinaryData(buffer, fileName, mimeType) {
				return { data: buffer.toString('base64'), fileName, mimeType };
			},
		},
	};
	return ctx;
}

async function run(ctx) {
	const node = new OxyPages();
	return (await node.execute.call(ctx))[0];
}

async function formOf(call) {
	return new Response(call.options.body, { headers: { 'content-type': call.options.headers['Content-Type'] } }).formData();
}

test('description: three credentials, each shown for one Authentication value only', () => {
	const { description } = new OxyPages();
	assert.deepEqual(
		description.credentials.map((c) => [c.name, c.displayOptions.show.authentication]),
		[
			['oxyPagesApi', ['apiKey']],
			['oxyPagesDatabaseApi', ['databaseAccessKey']],
			['oxyPagesFileStorageApi', ['fileStorageAccessKey']],
		],
	);
	assert.equal(description.usableAsTool, true);
});

test('Project > Get Many: GET /v1/sites with the API key, limited', async () => {
	const ctx = context({
		params: { resource: 'project', operation: 'getAll', returnAll: false, limit: 1 },
		responses: [{ statusCode: 200, body: { ok: true, sites: [{ id: 'a' }, { id: 'b' }] } }],
	});
	const out = await run(ctx);
	assert.equal(ctx.calls[0].credentialType, 'oxyPagesApi');
	assert.equal(ctx.calls[0].options.baseURL, 'https://api.oxypages.com');
	assert.equal(ctx.calls[0].options.url, '/v1/sites');
	assert.equal(ctx.calls[0].options.method, 'GET');
	assert.equal(ctx.calls[0].options.ignoreHttpStatusErrors, true);
	assert.deepEqual(out, [{ json: { id: 'a' }, pairedItem: { item: 0 } }]);
});

test('Project > Create: POST /v1/sites {name}', async () => {
	const ctx = context({
		params: { resource: 'project', operation: 'create', name: 'Spring Launch' },
		responses: [{ statusCode: 201, body: { ok: true, site: { id: PROJECT, subdomain: 'spring-launch' } } }],
	});
	const out = await run(ctx);
	assert.deepEqual(ctx.calls[0].options.body, { name: 'Spring Launch' });
	assert.equal(out[0].json.subdomain, 'spring-launch');
});

test('Project > Deploy HTML (replace): full deploy of index.html', async () => {
	const ctx = context({
		params: {
			resource: 'project',
			operation: 'deployHtml',
			projectId: { mode: 'list', value: PROJECT },
			html: '<h1>Hello</h1>',
			publishMode: 'replace',
		},
		responses: [{ statusCode: 201, body: { ok: true, url: 'https://x.myoxypages.com', deployment_number: 4 } }],
	});
	const out = await run(ctx);
	assert.equal(ctx.calls[0].options.method, 'POST');
	assert.equal(ctx.calls[0].options.url, `/v1/sites/${PROJECT}/deployments`);
	assert.deepEqual(ctx.calls[0].options.body, { files: [{ path: 'index.html', content: '<h1>Hello</h1>' }] });
	assert.deepEqual(out[0].json, { projectId: PROJECT, url: 'https://x.myoxypages.com', deployment_number: 4 });
});

test('Project > Deploy HTML (one page): POST /files keeps the other files', async () => {
	const ctx = context({
		params: {
			resource: 'project',
			operation: 'deployHtml',
			projectId: { mode: 'id', value: PROJECT },
			html: '<p>Post</p>',
			publishMode: 'page',
			pagePath: '/blog/post.html',
		},
		responses: [{ statusCode: 200, body: { ok: true, updated: true } }],
	});
	await run(ctx);
	assert.equal(ctx.calls[0].options.url, `/v1/sites/${PROJECT}/files`);
	assert.deepEqual(ctx.calls[0].options.body, { files: [{ path: 'blog/post.html', content: '<p>Post</p>' }] });
});

test('Project > Deploy File: a PDF goes up with a viewer page as multipart paths/files', async () => {
	const pdf = Buffer.from('%PDF-1.7 test');
	const ctx = context({
		params: {
			resource: 'project',
			operation: 'deployFile',
			projectId: { mode: 'id', value: PROJECT },
			binaryPropertyName: 'data',
			deployOptions: { pageTitle: 'Menu' },
		},
		binaries: [{ data: { fileName: 'menu.pdf', mimeType: 'application/pdf', data: pdf } }],
		responses: [{ statusCode: 201, body: { ok: true, url: 'https://x.myoxypages.com', warnings: [] } }],
	});
	const out = await run(ctx);
	const call = ctx.calls[0];
	assert.equal(call.options.url, `/v1/sites/${PROJECT}/deployments`);
	assert.equal(call.options.json, false);
	const form = await formOf(call);
	assert.equal(form.get('source'), 'files');
	assert.deepEqual(form.getAll('paths'), ['index.html', 'menu.pdf']);
	const [page, file] = form.getAll('files');
	assert.match(await page.text(), /<title>Menu<\/title>/);
	assert.equal(Buffer.from(await file.arrayBuffer()).toString(), '%PDF-1.7 test');
	assert.match(out[0].json.warnings[0], /viewer page/);
});

test('Project > Deploy File: a ZIP is sent as the zip field', async () => {
	const zip = Buffer.from('PK\u0003\u0004fake');
	const ctx = context({
		params: { resource: 'project', operation: 'deployFile', projectId: PROJECT, binaryPropertyName: 'site' },
		binaries: [{ site: { fileName: 'site.zip', mimeType: 'application/zip', data: zip } }],
		responses: [{ statusCode: 201, body: { ok: true, url: 'https://x.myoxypages.com' } }],
	});
	await run(ctx);
	const form = await formOf(ctx.calls[0]);
	assert.equal(form.get('paths'), null);
	assert.equal(Buffer.from(await form.get('zip').arrayBuffer()).toString(), zip.toString());
});

test('Project > Deploy File: several binary fields deploy together', async () => {
	const ctx = context({
		params: { resource: 'project', operation: 'deployFile', projectId: PROJECT, binaryPropertyName: 'page, css' },
		binaries: [
			{
				page: { fileName: 'home.html', mimeType: 'text/html', data: Buffer.from('<h1>x</h1>') },
				css: { fileName: 'style.css', mimeType: 'text/css', data: Buffer.from('h1{}') },
			},
		],
		responses: [{ statusCode: 201, body: { ok: true } }],
	});
	await run(ctx);
	const form = await formOf(ctx.calls[0]);
	assert.deepEqual(form.getAll('paths'), ['index.html', 'style.css']);
});

test('Project: a plan limit refusal becomes a NodeApiError with the server message and upgrade link', async () => {
	const ctx = context({
		params: { resource: 'project', operation: 'deployHtml', projectId: PROJECT, html: '<p>x</p>' },
		responses: [
			{
				statusCode: 429,
				body: {
					ok: false,
					error: "You've used all your publishes on the Free plan this month. The allowance resets on the 1st - upgrade for more.",
					upgradeHref: '/billing?tab=plan',
				},
			},
		],
	});
	await assert.rejects(run(ctx), (error) => {
		assert.ok(error instanceof NodeApiError);
		assert.match(error.message, /used all your publishes/);
		assert.match(error.description, /https:\/\/app\.oxypages\.com\/billing\?tab=plan/);
		assert.equal(error.httpCode, '429');
		return true;
	});
});

test('Project: the API rate limit refusal keeps its own message', async () => {
	const ctx = context({
		params: { resource: 'project', operation: 'get', projectId: PROJECT },
		responses: [{ statusCode: 429, body: { ok: false, error: 'Rate limit exceeded - 300 reads per hour.', code: 'rate_limited' } }],
	});
	await assert.rejects(run(ctx), /Rate limit exceeded - 300 reads per hour\./);
});

test('Continue On Fail: the refusal becomes an error item', async () => {
	const ctx = context({
		params: { resource: 'project', operation: 'get', projectId: PROJECT },
		responses: [{ statusCode: 404, body: { ok: false, error: 'Site not found.' } }],
		continueOnFail: true,
	});
	const out = await run(ctx);
	assert.deepEqual(out, [{ json: { error: 'Site not found.' }, pairedItem: { item: 0 } }]);
});

test('Database > Execute Query: POST db /v1/query with params, rows as items', async () => {
	const ctx = context({
		params: {
			resource: 'database',
			operation: 'executeQuery',
			query: 'SELECT * FROM signups WHERE email = ?',
			queryParameters: '["ada@example.com"]',
		},
		responses: [{ statusCode: 200, body: { results: [{ id: 1 }, { id: 2 }], meta: { rows_read: 2 } } }],
	});
	const out = await run(ctx);
	assert.equal(ctx.calls[0].credentialType, 'oxyPagesDatabaseApi');
	assert.equal(ctx.calls[0].options.baseURL, 'https://db.myoxypages.com');
	assert.equal(ctx.calls[0].options.url, '/v1/query');
	assert.deepEqual(ctx.calls[0].options.body, { sql: 'SELECT * FROM signups WHERE email = ?', params: ['ada@example.com'] });
	assert.deepEqual(out.map((o) => o.json.id), [1, 2]);
});

test('Database > Execute Query: a write with no rows reports what it did', async () => {
	const ctx = context({
		params: { resource: 'database', operation: 'executeQuery', query: 'DELETE FROM t', queryParameters: '[]' },
		responses: [{ statusCode: 200, body: { results: [], meta: { changes: 3, rows_written: 3 } } }],
	});
	const out = await run(ctx);
	assert.deepEqual(out[0].json, { success: true, changes: 3, rows_written: 3 });
});

test('Database > Insert: one statement per item, auto-mapped, returning the row', async () => {
	const ctx = context({
		params: { resource: 'database', operation: 'insert', table: 'signups', dataMode: 'autoMapInputData', insertOptions: { skipColumns: 'headers' } },
		items: [{ json: { email: 'a@b.c', name: 'Ada', headers: { x: 1 } } }, { json: { email: 'c@d.e', name: 'Cy' } }],
		responses: [
			{ statusCode: 200, body: { results: [{ id: 1, email: 'a@b.c', name: 'Ada' }], meta: {} } },
			{ statusCode: 200, body: { results: [{ id: 2, email: 'c@d.e', name: 'Cy' }], meta: {} } },
		],
	});
	const out = await run(ctx);
	assert.equal(ctx.calls.length, 2);
	assert.deepEqual(ctx.calls[0].options.body, {
		sql: 'INSERT INTO "signups" ("email", "name") VALUES (?, ?) RETURNING *',
		params: ['a@b.c', 'Ada'],
	});
	assert.deepEqual(out.map((o) => [o.json.id, o.pairedItem.item]), [
		[1, 0],
		[2, 1],
	]);
});

test('Database > Insert: columns defined by hand', async () => {
	const ctx = context({
		params: {
			resource: 'database',
			operation: 'insert',
			table: 'notes',
			dataMode: 'defineBelow',
			columns: { column: [{ name: 'body', value: 'Hi' }, { name: '', value: 'skipped' }] },
			insertOptions: { returnRow: false },
		},
		responses: [{ statusCode: 200, body: { results: [], meta: { changes: 1, last_row_id: 9 } } }],
	});
	const out = await run(ctx);
	assert.deepEqual(ctx.calls[0].options.body, { sql: 'INSERT INTO "notes" ("body") VALUES (?)', params: ['Hi'] });
	assert.deepEqual(out[0].json, { success: true, changes: 1, last_row_id: 9 });
});

test('Database: a read-only key refusal from the gateway is relayed', async () => {
	const ctx = context({
		params: { resource: 'database', operation: 'insert', table: 't', dataMode: 'autoMapInputData' },
		items: [{ json: { a: 1 } }],
		responses: [
			{
				statusCode: 403,
				body: { error: 'read_only_key', message: 'This is a read-only key: only single SELECT or EXPLAIN statements are allowed.' },
			},
		],
	});
	await assert.rejects(run(ctx), (error) => {
		assert.match(error.message, /read-only key/);
		assert.match(error.description, /Code: read_only_key/);
		return true;
	});
});

test('Database > Get Tables: reads sqlite_master', async () => {
	const ctx = context({
		params: { resource: 'database', operation: 'getTables' },
		responses: [{ statusCode: 200, body: { results: [{ name: 'notes', sql: 'CREATE TABLE notes (id)' }], meta: {} } }],
	});
	const out = await run(ctx);
	assert.match(ctx.calls[0].options.body.sql, /FROM sqlite_master WHERE type = 'table'/);
	assert.deepEqual(ctx.calls[0].options.body.params, []);
	assert.equal(out[0].json.name, 'notes');
});

test('File Storage > Upload: PUT /v1/files/<encoded key> with the bytes and type', async () => {
	const data = Buffer.from('hello');
	const ctx = context({
		params: { resource: 'fileStorage', operation: 'upload', binaryPropertyName: 'data', key: 'backups/2026 12/a.txt' },
		binaries: [{ data: { fileName: 'a.txt', mimeType: 'text/plain', data } }],
		responses: [{ statusCode: 201, body: '{"key":"backups/2026 12/a.txt","size":5,"etag":"e"}' }],
	});
	const out = await run(ctx);
	const call = ctx.calls[0];
	assert.equal(call.credentialType, 'oxyPagesFileStorageApi');
	assert.equal(call.options.baseURL, 'https://files.myoxypages.com');
	assert.equal(call.options.method, 'PUT');
	assert.equal(call.options.url, '/v1/files/backups/2026%2012/a.txt');
	assert.equal(call.options.body, data);
	assert.equal(call.options.headers['Content-Type'], 'text/plain');
	assert.equal(call.options.headers['Content-Length'], '5');
	assert.deepEqual(out[0].json, { key: 'backups/2026 12/a.txt', size: 5, etag: 'e', contentType: 'text/plain' });
});

test('File Storage > Upload: too large is relayed', async () => {
	const ctx = context({
		params: { resource: 'fileStorage', operation: 'upload', binaryPropertyName: 'data', key: 'big.bin' },
		binaries: [{ data: { fileName: 'big.bin', mimeType: 'application/octet-stream', data: Buffer.from('x') } }],
		responses: [{ statusCode: 413, body: '{"error":"too_large","message":"Too big to upload through the API."}' }],
	});
	await assert.rejects(run(ctx), /Too big to upload through the API\./);
});

test('File Storage > Get Many: follows the cursor when returning all', async () => {
	const ctx = context({
		params: { resource: 'fileStorage', operation: 'getAll', prefix: '/reports/', returnAll: true, listOptions: { includeFolders: false } },
		responses: [
			{ statusCode: 200, body: { files: [{ key: 'reports/a.pdf', size: 1 }], folders: ['reports/old/'], cursor: 'c1' } },
			{ statusCode: 200, body: { files: [{ key: 'reports/b.pdf', size: 2 }], folders: [], cursor: null } },
		],
	});
	const out = await run(ctx);
	assert.deepEqual(ctx.calls.map((c) => c.options.qs), [
		{ limit: 1000, prefix: 'reports/' },
		{ limit: 1000, prefix: 'reports/', cursor: 'c1' },
	]);
	assert.deepEqual(out.map((o) => o.json.key), ['reports/a.pdf', 'reports/b.pdf']);
});

test('File Storage > Get Many: a limit stops early and folders come first', async () => {
	const ctx = context({
		params: { resource: 'fileStorage', operation: 'getAll', returnAll: false, limit: 2 },
		responses: [{ statusCode: 200, body: { files: [{ key: 'a' }, { key: 'b' }], folders: ['f/'], cursor: 'next' } }],
	});
	const out = await run(ctx);
	assert.equal(ctx.calls.length, 1);
	assert.deepEqual(out.map((o) => [o.json.type, o.json.key]), [
		['folder', 'f/'],
		['file', 'a'],
	]);
});

test('File Storage > Download: binary output named after the key', async () => {
	const ctx = context({
		params: { resource: 'fileStorage', operation: 'download', key: 'reports/2026.pdf', binaryPropertyName: 'file' },
		responses: [{ statusCode: 200, body: Buffer.from('%PDF'), headers: { 'content-type': 'application/pdf', etag: '"e"' } }],
	});
	const out = await run(ctx);
	assert.equal(ctx.calls[0].options.encoding, 'arraybuffer');
	assert.equal(out[0].binary.file.fileName, '2026.pdf');
	assert.equal(out[0].binary.file.mimeType, 'application/pdf');
	assert.equal(out[0].json.size, 4);
});

test('File Storage > Download: a JSON refusal behind a binary request is still readable', async () => {
	const ctx = context({
		params: { resource: 'fileStorage', operation: 'download', key: 'held.exe' },
		responses: [{ statusCode: 403, body: Buffer.from('{"error":"file_held","message":"Only the owner can download it, from the dashboard."}') }],
	});
	await assert.rejects(run(ctx), /Only the owner can download it/);
});

test('File Storage > Get and Delete', async () => {
	const ctx = context({
		params: { resource: 'fileStorage', operation: 'get', key: 'a.txt' },
		responses: [{ statusCode: 200, body: '', headers: { 'content-length': '12', 'content-type': 'text/plain' } }],
	});
	const out = await run(ctx);
	assert.equal(ctx.calls[0].options.method, 'HEAD');
	assert.equal(out[0].json.size, 12);

	const del = context({
		params: { resource: 'fileStorage', operation: 'delete', key: 'a.txt' },
		responses: [{ statusCode: 200, body: { key: 'a.txt', deleted: true } }],
	});
	const outDel = await run(del);
	assert.equal(del.calls[0].options.method, 'DELETE');
	assert.deepEqual(outDel[0].json, { key: 'a.txt', deleted: true });
});

test('File Storage: an unsafe key is refused before any request', async () => {
	const ctx = context({ params: { resource: 'fileStorage', operation: 'delete', key: '../x' } });
	await assert.rejects(run(ctx), /cannot contain \. or \.\./);
	assert.equal(ctx.calls.length, 0);
});

test('Project list search filters by name or subdomain', async () => {
	const node = new OxyPages();
	const ctx = context({
		params: {},
		responses: [
			{
				statusCode: 200,
				body: { ok: true, sites: [{ id: '1', name: 'Shop', subdomain: 'shop', url: 'https://shop.myoxypages.com' }, { id: '2', name: 'Blog', subdomain: 'blog' }] },
			},
		],
	});
	const result = await node.methods.listSearch.searchProjects.call(ctx, 'sho');
	assert.deepEqual(result.results, [{ name: 'Shop (shop)', value: '1', url: 'https://shop.myoxypages.com' }]);
});

test('Database: a short burst limit is waited out and retried', async () => {
	const ctx = context({
		params: { resource: 'database', operation: 'getTables' },
		responses: [
			{ statusCode: 429, body: { error: 'rate_limited', message: 'Too many requests with this access key.' }, headers: { 'retry-after': '1' } },
			{ statusCode: 200, body: { results: [{ name: 'notes' }], meta: {} } },
		],
	});
	const started = Date.now();
	const out = await run(ctx);
	assert.equal(ctx.calls.length, 2);
	assert.ok(Date.now() - started >= 900, 'waited for Retry-After');
	assert.equal(out[0].json.name, 'notes');
});

test('Database: a monthly limit is reported at once, with no retry', async () => {
	const ctx = context({
		params: { resource: 'database', operation: 'getTables' },
		responses: [{ statusCode: 429, body: { error: 'monthly_limit_reached', message: 'This resource has reached its monthly limit.' }, headers: { 'retry-after': '1' } }],
	});
	await assert.rejects(run(ctx), /reached its monthly limit/);
	assert.equal(ctx.calls.length, 1);
});
