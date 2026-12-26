// 0.2.0: the operations on the account API key routes (REST twins of the MCP
// tools on api.oxypages.com), the Authentication choice for Database and File
// Storage, and their helpers. Same mocked n8n context as node.test.js.
const test = require('node:test');
const assert = require('node:assert/strict');
const { NodeApiError, NodeHelpers } = require('n8n-workflow');

const { OxyPages } = require('../dist/nodes/OxyPages/OxyPages.node');
const account = require('../dist/nodes/OxyPages/shared/account');
const files = require('../dist/nodes/OxyPages/shared/files');
const sql = require('../dist/nodes/OxyPages/shared/sql');

const PROJECT = '3f2b1c9e-8a4d-4c1e-9f7a-2b6d5e8c1a40';
const DB = '11111111-2222-4333-8444-555555555555';
const BUCKET = '99999999-8888-4777-8666-555555555555';

function getPath(obj, path) {
	return path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj);
}

function context({ params, items = [{ json: {} }], binaries = [], responses = [], continueOnFail = false }) {
	const calls = [];
	return {
		calls,
		getInputData: () => items,
		getNodeParameter(name, i, fallback, options) {
			let value = getPath(params, name);
			if (value === undefined) return fallback;
			if (options && options.extractValue && value && typeof value === 'object' && 'value' in value) value = value.value;
			return value;
		},
		getNode: () => ({ id: 'node-1', name: 'OxyPages', type: 'n8n-nodes-oxypages.oxyPages', typeVersion: 1, position: [0, 0], parameters: {} }),
		continueOnFail: () => continueOnFail,
		helpers: {
			async httpRequestWithAuthentication(credentialType, options) {
				calls.push({ credentialType, options });
				const next = responses.shift() ?? { statusCode: 200, body: { ok: true } };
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
		},
	};
}

async function run(ctx) {
	return (await new OxyPages().execute.call(ctx))[0];
}

/** Asserts the one request sent: API key credential, api.oxypages.com, method, path, body. */
function assertApiCall(call, method, url, body) {
	assert.equal(call.credentialType, 'oxyPagesApi');
	assert.equal(call.options.baseURL, 'https://api.oxypages.com');
	assert.equal(call.options.method, method);
	assert.equal(call.options.url, url);
	assert.equal(call.options.ignoreHttpStatusErrors, true);
	if (body !== undefined) assert.deepEqual(call.options.body, body);
}

// ---------------------------------------------------------------- description

/** The credential n8n asks for, from the parameters as stored (defaults filled in as n8n does). */
function activeCredentials(stored) {
	const { description } = new OxyPages();
	const parameters = NodeHelpers.getNodeParameters(description.properties, stored, true, false, { typeVersion: 1 }, description);
	const node = { id: 'n', name: 'OxyPages', type: 'n8n-nodes-oxypages.oxyPages', typeVersion: 1, position: [0, 0], parameters };
	return [...NodeHelpers.getActiveCredentialTypes(node, description)].sort();
}

test('description: exactly one credential for each resource and Authentication', () => {
	assert.deepEqual(activeCredentials({ resource: 'project' }), ['oxyPagesApi']);
	assert.deepEqual(activeCredentials({ resource: 'domain' }), ['oxyPagesApi']);
	// Saved before 0.2.0: no Authentication stored, so the access keys stay in use.
	assert.deepEqual(activeCredentials({ resource: 'database', operation: 'insert' }), ['oxyPagesDatabaseApi']);
	assert.deepEqual(activeCredentials({ resource: 'fileStorage', operation: 'upload' }), ['oxyPagesFileStorageApi']);
	assert.deepEqual(activeCredentials({ resource: 'database', authentication: 'apiKey', operation: 'getAll' }), ['oxyPagesApi']);
	assert.deepEqual(activeCredentials({ resource: 'fileStorage', authentication: 'apiKey', operation: 'getBuckets' }), ['oxyPagesApi']);
});

test('description: Domain resource, new Project operations, per-Authentication operation lists', () => {
	const { description } = new OxyPages();
	const resource = description.properties.find((p) => p.name === 'resource');
	assert.deepEqual(resource.options.map((o) => o.value), ['database', 'domain', 'fileStorage', 'project']);
	const ops = (show) =>
		description.properties
			.filter((p) => p.name === 'operation' && Object.entries(show).every(([k, v]) => (p.displayOptions.show[k] ?? [])[0] === v))
			.flatMap((p) => p.options.map((o) => o.value));
	assert.deepEqual(ops({ resource: 'project' }), ['create', 'deployFile', 'deployHtml', 'get', 'getDeployments', 'getFiles', 'getAll', 'restoreVersion', 'update']);
	assert.deepEqual(ops({ resource: 'domain' }), ['add', 'check', 'getAll', 'remove']);
	assert.deepEqual(ops({ resource: 'database', authentication: 'databaseAccessKey' }), ['executeQuery', 'getTables', 'insert']);
	assert.deepEqual(ops({ resource: 'database', authentication: 'apiKey' }), ['executeQuery', 'getAll', 'getTables', 'insert']);
	assert.deepEqual(ops({ resource: 'fileStorage', authentication: 'fileStorageAccessKey' }), ['delete', 'download', 'get', 'getAll', 'upload']);
	assert.deepEqual(ops({ resource: 'fileStorage', authentication: 'apiKey' }), ['delete', 'getDownloadLink', 'getAll', 'getBuckets', 'upload']);
});

// ---------------------------------------------------------------- Project > Update / Restore

test('Project > Update: PATCH /v1/sites/:id with only the fields set, mapped to the API names', async () => {
	const ctx = context({
		params: {
			resource: 'project',
			operation: 'update',
			projectId: { mode: 'list', value: PROJECT },
			updateFields: { name: ' Spring ', spaMode: true, notFoundHome: false, badge: false, password: 'hunter22' },
		},
		responses: [{ statusCode: 200, body: { ok: true, applied: ['name', 'spa_mode'], project: { id: PROJECT, name: 'Spring' } } }],
	});
	const out = await run(ctx);
	assertApiCall(ctx.calls[0], 'PATCH', `/v1/sites/${PROJECT}`, {
		name: 'Spring',
		password: 'hunter22',
		spa_mode: true,
		not_found_home: false,
		badge: false,
	});
	assert.deepEqual(out[0].json, { id: PROJECT, name: 'Spring', applied: ['name', 'spa_mode'] });
});

test('Project > Update: subdomain and password removal carry confirm only when I Confirm is on', async () => {
	const on = context({
		params: { resource: 'project', operation: 'update', projectId: PROJECT, confirm: true, updateFields: { subdomain: 'New-Name', removePassword: true } },
		responses: [{ statusCode: 200, body: { ok: true, applied: ['subdomain', 'password'], project: {} } }],
	});
	await run(on);
	assert.deepEqual(on.calls[0].options.body, { subdomain: 'new-name', password: null, confirm: true });

	const off = context({
		params: { resource: 'project', operation: 'update', projectId: PROJECT, updateFields: { subdomain: 'new-name' } },
		responses: [
			{
				statusCode: 400,
				body: {
					ok: false,
					error: 'This changes what is live or removes something, so it needs "confirm": true. Check with the person first, then send it again with "confirm": true.',
					code: 'confirm_required',
				},
			},
		],
	});
	await assert.rejects(run(off), (error) => {
		assert.ok(error instanceof NodeApiError);
		assert.match(error.message, /needs "confirm": true/);
		assert.match(error.description, /Code: confirm_required/);
		assert.equal(error.httpCode, '400');
		return true;
	});
	assert.deepEqual(off.calls[0].options.body, { subdomain: 'new-name' });
});

test('Project > Update: nothing to change, or password set and removed, stops before a request', async () => {
	const empty = context({ params: { resource: 'project', operation: 'update', projectId: PROJECT, updateFields: {} } });
	await assert.rejects(run(empty), /at least one field/);
	const both = context({
		params: { resource: 'project', operation: 'update', projectId: PROJECT, updateFields: { password: 'x', removePassword: true } },
	});
	await assert.rejects(run(both), /not both/);
	assert.equal(empty.calls.length + both.calls.length, 0);
});

test('Project > Restore a Version: POST .../deployments/:n/restore with confirm', async () => {
	const ctx = context({
		params: { resource: 'project', operation: 'restoreVersion', projectId: PROJECT, deploymentNumber: 7, confirm: true },
		responses: [{ statusCode: 200, body: { ok: true, deploymentNumber: 7, changed: true } }],
	});
	const out = await run(ctx);
	assertApiCall(ctx.calls[0], 'POST', `/v1/sites/${PROJECT}/deployments/7/restore`, { confirm: true });
	assert.deepEqual(out[0].json, { projectId: PROJECT, deploymentNumber: 7, changed: true });
});

test('Project > Restore a Version: the Free plan refusal is relayed with its upgrade link', async () => {
	const ctx = context({
		params: { resource: 'project', operation: 'restoreVersion', projectId: PROJECT, deploymentNumber: 2, confirm: true },
		responses: [
			{
				statusCode: 403,
				body: { ok: false, code: 'plan', error: 'Restoring an earlier version is available on paid plans.', upgradeHref: '/billing?tab=plan' },
			},
		],
	});
	await assert.rejects(run(ctx), (error) => {
		assert.ok(error instanceof NodeApiError);
		assert.equal(error.message, 'Restoring an earlier version is available on paid plans.');
		assert.match(error.description, /Code: plan\. Upgrade: https:\/\/app\.oxypages\.com\/billing\?tab=plan/);
		return true;
	});
});

test('Project > Restore a Version: without I Confirm no confirm is sent; a bad number never leaves', async () => {
	const ctx = context({
		params: { resource: 'project', operation: 'restoreVersion', projectId: PROJECT, deploymentNumber: 3 },
		responses: [{ statusCode: 400, body: { ok: false, error: 'needs "confirm": true', code: 'confirm_required' } }],
	});
	await assert.rejects(run(ctx), /confirm/);
	assert.deepEqual(ctx.calls[0].options.body, {});
	const bad = context({ params: { resource: 'project', operation: 'restoreVersion', projectId: PROJECT, deploymentNumber: 1.5, confirm: true } });
	await assert.rejects(run(bad), /whole number/);
	assert.equal(bad.calls.length, 0);
});

// ---------------------------------------------------------------- Domain

test('Domain > Get Many: GET /v1/sites/:id/domains, one item per domain, limited', async () => {
	const ctx = context({
		params: { resource: 'domain', operation: 'getAll', projectId: PROJECT, returnAll: false, limit: 1 },
		responses: [
			{
				statusCode: 200,
				body: { ok: true, subdomain: {}, domains: [{ domain: 'www.a.com', status: 'verified' }, { domain: 'shop.a.com', status: 'pending' }] },
			},
		],
	});
	const out = await run(ctx);
	assertApiCall(ctx.calls[0], 'GET', `/v1/sites/${PROJECT}/domains`);
	assert.deepEqual(out, [{ json: { domain: 'www.a.com', status: 'verified' }, pairedItem: { item: 0 } }]);
});

test('Domain > Add: POST {domain}, cleaned of scheme and path', async () => {
	const ctx = context({
		params: { resource: 'domain', operation: 'add', projectId: PROJECT, domain: ' https://WWW.Example.com/home ' },
		responses: [{ statusCode: 201, body: { ok: true, domain: 'www.example.com', status: 'pending', dns: { type: 'CNAME' } } }],
	});
	const out = await run(ctx);
	assertApiCall(ctx.calls[0], 'POST', `/v1/sites/${PROJECT}/domains`, { domain: 'www.example.com' });
	assert.deepEqual(out[0].json, { projectId: PROJECT, domain: 'www.example.com', status: 'pending', dns: { type: 'CNAME' } });
});

test('Domain > Add: a Free plan refusal is relayed', async () => {
	const ctx = context({
		params: { resource: 'domain', operation: 'add', projectId: PROJECT, domain: 'www.example.com' },
		responses: [{ statusCode: 403, body: { ok: false, code: 'plan', error: 'Custom domains are available on paid plans. Upgrade your plan to connect one.', upgradeHref: '/billing?tab=plan' } }],
	});
	await assert.rejects(run(ctx), (error) => error instanceof NodeApiError && /Custom domains are available on paid plans/.test(error.message));
});

test('Domain > Check: POST /domains/check {domain}', async () => {
	const ctx = context({
		params: { resource: 'domain', operation: 'check', projectId: PROJECT, domain: 'www.example.com' },
		responses: [{ statusCode: 200, body: { ok: true, domain: 'www.example.com', state: 'valid', verified: true } }],
	});
	const out = await run(ctx);
	assertApiCall(ctx.calls[0], 'POST', `/v1/sites/${PROJECT}/domains/check`, { domain: 'www.example.com' });
	assert.equal(out[0].json.state, 'valid');
});

test('Domain > Remove: DELETE /domains/:domain with confirm', async () => {
	const ctx = context({
		params: { resource: 'domain', operation: 'remove', projectId: PROJECT, domain: 'www.example.com', confirm: true },
		responses: [{ statusCode: 200, body: { ok: true, removed: 'www.example.com' } }],
	});
	const out = await run(ctx);
	assertApiCall(ctx.calls[0], 'DELETE', `/v1/sites/${PROJECT}/domains/www.example.com`, { confirm: true });
	assert.deepEqual(out[0].json, { projectId: PROJECT, domain: 'www.example.com', removed: true });
});

test('Domain > Remove: a key without the permission gets the forbidden refusal', async () => {
	const ctx = context({
		params: { resource: 'domain', operation: 'remove', projectId: PROJECT, domain: 'www.example.com', confirm: true },
		responses: [
			{
				statusCode: 403,
				body: { ok: false, code: 'forbidden', error: "This API key doesn't have permission to do this. It needs Domains > Project domains (write)." },
			},
		],
	});
	await assert.rejects(run(ctx), (error) => {
		assert.match(error.message, /doesn't have permission/);
		assert.match(error.description, /Code: forbidden/);
		return true;
	});
});

// ---------------------------------------------------------------- Database with the account API key

test('Database > Get Many: GET /v1/databases, one item per database', async () => {
	const ctx = context({
		params: { resource: 'database', authentication: 'apiKey', operation: 'getAll', returnAll: true },
		responses: [{ statusCode: 200, body: { ok: true, databases: [{ id: DB, name: 'shop' }], usage: {} } }],
	});
	const out = await run(ctx);
	assertApiCall(ctx.calls[0], 'GET', '/v1/databases');
	assert.deepEqual(out, [{ json: { id: DB, name: 'shop' }, pairedItem: { item: 0 } }]);
});

test('Database > Get Many: with an access key it says to switch Authentication', async () => {
	const ctx = context({ params: { resource: 'database', authentication: 'databaseAccessKey', operation: 'getAll' } });
	await assert.rejects(run(ctx), /Account API Key/);
	assert.equal(ctx.calls.length, 0);
});

test('Database > Execute Query (API key): POST /v1/databases/:id/query, rows as items', async () => {
	const ctx = context({
		params: {
			resource: 'database',
			authentication: 'apiKey',
			operation: 'executeQuery',
			databaseId: { mode: 'list', value: DB },
			query: 'SELECT * FROM t WHERE id = ?',
			queryParameters: '[3]',
		},
		responses: [
			{ statusCode: 200, body: { ok: true, ms: 4, results: [{ rows: [{ id: 3 }, { id: 4 }], truncated: false, rowsRead: 2, rowsWritten: 0, changes: 0 }] } },
		],
	});
	const out = await run(ctx);
	assertApiCall(ctx.calls[0], 'POST', `/v1/databases/${DB}/query`, { sql: 'SELECT * FROM t WHERE id = ?', params: [3] });
	assert.deepEqual(out.map((o) => o.json.id), [3, 4]);
});

test('Database > Execute Query (API key): no rows reports the counts; one item keeps them too', async () => {
	const ctx = context({
		params: { resource: 'database', authentication: 'apiKey', operation: 'executeQuery', databaseId: DB, query: 'DELETE FROM t' },
		responses: [{ statusCode: 200, body: { ok: true, ms: 2, results: [{ rows: [], rowsRead: 5, rowsWritten: 2, changes: 2 }] } }],
	});
	const out = await run(ctx);
	assert.deepEqual(out[0].json, { success: true, rows_read: 5, rows_written: 2, changes: 2, duration_ms: 2 });
});

test('Database > Insert (API key): the same INSERT ... RETURNING * to the account route', async () => {
	const ctx = context({
		params: { resource: 'database', authentication: 'apiKey', operation: 'insert', databaseId: DB, table: 'signups', dataMode: 'autoMapInputData' },
		items: [{ json: { email: 'a@b.c' } }],
		responses: [{ statusCode: 200, body: { ok: true, ms: 3, results: [{ rows: [{ id: 1, email: 'a@b.c' }], rowsWritten: 1, changes: 1 }] } }],
	});
	const out = await run(ctx);
	assertApiCall(ctx.calls[0], 'POST', `/v1/databases/${DB}/query`, {
		sql: 'INSERT INTO "signups" ("email") VALUES (?) RETURNING *',
		params: ['a@b.c'],
	});
	assert.deepEqual(out[0].json, { id: 1, email: 'a@b.c' });
});

test('Database > Get Tables (API key) and the read-only refusal', async () => {
	const ok = context({
		params: { resource: 'database', authentication: 'apiKey', operation: 'getTables', databaseId: DB },
		responses: [{ statusCode: 200, body: { ok: true, results: [{ rows: [{ name: 'notes', sql: 'CREATE TABLE notes (id)' }] }] } }],
	});
	const out = await run(ok);
	assert.match(ok.calls[0].options.body.sql, /FROM sqlite_master/);
	assert.equal(out[0].json.name, 'notes');

	const ro = context({
		params: { resource: 'database', authentication: 'apiKey', operation: 'executeQuery', databaseId: DB, query: 'DELETE FROM t' },
		responses: [{ statusCode: 403, body: { ok: false, code: 'read_only', error: 'You have read-only access to this database: run a single SELECT or EXPLAIN (no WITH clauses, PRAGMA or changes).' } }],
	});
	await assert.rejects(run(ro), (error) => /read-only access/.test(error.message) && /Code: read_only/.test(error.description));
});

test('Database (API key): no database chosen stops before a request', async () => {
	const ctx = context({ params: { resource: 'database', authentication: 'apiKey', operation: 'executeQuery', query: 'SELECT 1' } });
	await assert.rejects(run(ctx), /Choose a database/);
	assert.equal(ctx.calls.length, 0);
});

test('Database (access key): still goes to db.myoxypages.com with the access key credential', async () => {
	const ctx = context({
		params: { resource: 'database', operation: 'executeQuery', query: 'SELECT 1' },
		responses: [{ statusCode: 200, body: { results: [{ one: 1 }], meta: {} } }],
	});
	await run(ctx);
	assert.equal(ctx.calls[0].credentialType, 'oxyPagesDatabaseApi');
	assert.equal(ctx.calls[0].options.baseURL, 'https://db.myoxypages.com');
});

// ---------------------------------------------------------------- File Storage with the account API key

test('File Storage > Get Many Buckets: GET /v1/buckets', async () => {
	const ctx = context({
		params: { resource: 'fileStorage', authentication: 'apiKey', operation: 'getBuckets', returnAll: false, limit: 5 },
		responses: [{ statusCode: 200, body: { ok: true, buckets: [{ id: BUCKET, name: 'backups', objects: 3 }] } }],
	});
	const out = await run(ctx);
	assertApiCall(ctx.calls[0], 'GET', '/v1/buckets');
	assert.deepEqual(out[0].json, { id: BUCKET, name: 'backups', objects: 3 });
});

test('File Storage > Get a Download Link: POST /v1/buckets/:id/files/link {key, expires_in}', async () => {
	const ctx = context({
		params: {
			resource: 'fileStorage',
			authentication: 'apiKey',
			operation: 'getDownloadLink',
			bucketId: { mode: 'list', value: BUCKET },
			key: 'reports/2026.pdf',
			linkOptions: { expiresIn: 3600 },
		},
		responses: [{ statusCode: 200, body: { ok: true, url: 'https://files.myoxypages.com/l/abc/2026.pdf', expiresIn: 3600 } }],
	});
	const out = await run(ctx);
	assertApiCall(ctx.calls[0], 'POST', `/v1/buckets/${BUCKET}/files/link`, { key: 'reports/2026.pdf', expires_in: 3600 });
	assert.deepEqual(out[0].json, { key: 'reports/2026.pdf', url: 'https://files.myoxypages.com/l/abc/2026.pdf', expiresIn: 3600 });
});

test('File Storage > Get a Download Link: no expiry sent when not set; "being checked" is relayed', async () => {
	const ctx = context({
		params: { resource: 'fileStorage', authentication: 'apiKey', operation: 'getDownloadLink', bucketId: BUCKET, key: 'new.png' },
		responses: [{ statusCode: 409, body: { ok: false, code: 'scan_pending', error: 'This file is still being checked. Try again in a minute.' }, headers: { 'retry-after': '60' } }],
	});
	await assert.rejects(run(ctx), /still being checked/);
	assert.deepEqual(ctx.calls[0].options.body, { key: 'new.png' });
});

test('File Storage > Upload (API key): base64 JSON to POST /v1/buckets/:id/files', async () => {
	const data = Buffer.from('a,b\n1,2\n');
	const ctx = context({
		params: { resource: 'fileStorage', authentication: 'apiKey', operation: 'upload', bucketId: BUCKET, binaryPropertyName: 'data', key: 'exports/a.csv' },
		binaries: [{ data: { fileName: 'a.csv', mimeType: 'text/csv', data } }],
		responses: [{ statusCode: 200, body: { ok: true, key: 'exports/a.csv', size: 8, contentType: 'text/csv', scan: 'clean' } }],
	});
	const out = await run(ctx);
	assertApiCall(ctx.calls[0], 'POST', `/v1/buckets/${BUCKET}/files`, {
		key: 'exports/a.csv',
		content_type: 'text/csv',
		base64: data.toString('base64'),
	});
	assert.deepEqual(out[0].json, { key: 'exports/a.csv', contentType: 'text/csv', size: 8, scan: 'clean' });
});

test('File Storage > Upload (API key): over 5 MB is refused locally and points to the access key', async () => {
	const ctx = context({
		params: { resource: 'fileStorage', authentication: 'apiKey', operation: 'upload', bucketId: BUCKET, binaryPropertyName: 'data', key: 'big.bin' },
		binaries: [{ data: { fileName: 'big.bin', mimeType: 'application/octet-stream', data: Buffer.alloc(5 * 1024 * 1024 + 1) } }],
	});
	await assert.rejects(run(ctx), (error) => /up to 5 MB/.test(error.message) && /Access Key/.test(error.description));
	assert.equal(ctx.calls.length, 0);
});

test('File Storage > Delete (API key): DELETE /v1/buckets/:id/files {keys, confirm}', async () => {
	const ctx = context({
		params: { resource: 'fileStorage', authentication: 'apiKey', operation: 'delete', bucketId: BUCKET, key: 'old/a.txt', confirm: true },
		responses: [{ statusCode: 200, body: { ok: true, deleted: 1 } }],
	});
	const out = await run(ctx);
	assertApiCall(ctx.calls[0], 'DELETE', `/v1/buckets/${BUCKET}/files`, { keys: ['old/a.txt'], confirm: true });
	assert.deepEqual(out[0].json, { key: 'old/a.txt', deleted: true });

	const unconfirmed = context({
		params: { resource: 'fileStorage', authentication: 'apiKey', operation: 'delete', bucketId: BUCKET, key: 'old/a.txt' },
		responses: [{ statusCode: 400, body: { ok: false, code: 'confirm_required', error: 'This changes what is live or removes something, so it needs "confirm": true.' } }],
	});
	await assert.rejects(run(unconfirmed), /needs "confirm": true/);
	assert.deepEqual(unconfirmed.calls[0].options.body, { keys: ['old/a.txt'] });
});

test('File Storage > Get Many (API key): GET .../files with prefix, following the cursor', async () => {
	const ctx = context({
		params: { resource: 'fileStorage', authentication: 'apiKey', operation: 'getAll', bucketId: BUCKET, prefix: '/img/', returnAll: true },
		responses: [
			{ statusCode: 200, body: { ok: true, prefix: 'img/', folders: ['img/old/'], objects: [{ key: 'img/a.png', size: 1, uploaded: '2026-12-11T00:00:00Z', etag: 'e', scan: 'clean' }], cursor: 'c1' } },
			{ statusCode: 200, body: { ok: true, prefix: 'img/', folders: [], objects: [{ key: 'img/b.png', size: 2, scan: 'pending' }], cursor: null } },
		],
	});
	const out = await run(ctx);
	assert.deepEqual(ctx.calls.map((c) => [c.options.url, c.options.qs]), [
		[`/v1/buckets/${BUCKET}/files`, { prefix: 'img/' }],
		[`/v1/buckets/${BUCKET}/files`, { prefix: 'img/', cursor: 'c1' }],
	]);
	assert.deepEqual(out.map((o) => [o.json.type, o.json.key, o.json.scan]), [
		['folder', 'img/old/', undefined],
		['file', 'img/a.png', 'clean'],
		['file', 'img/b.png', 'pending'],
	]);
});

test('File Storage (API key): an hourly API budget refusal is reported at once, not retried', async () => {
	const ctx = context({
		params: { resource: 'fileStorage', authentication: 'apiKey', operation: 'getBuckets', returnAll: true },
		responses: [{ statusCode: 429, body: { ok: false, code: 'rate_limited', error: 'Rate limit exceeded - 300 reads per hour.' } }],
	});
	await assert.rejects(run(ctx), (error) => error instanceof NodeApiError && error.httpCode === '429' && /300 reads per hour/.test(error.message));
	assert.equal(ctx.calls.length, 1);
});

test('File Storage (access key): Get a Download Link needs the account API key', async () => {
	const ctx = context({ params: { resource: 'fileStorage', authentication: 'fileStorageAccessKey', operation: 'getDownloadLink', key: 'a.txt' } });
	await assert.rejects(run(ctx), /Account API Key/);
	assert.equal(ctx.calls.length, 0);
});

// ---------------------------------------------------------------- list searches

test('Database and bucket pickers list the account with the API key, filtered', async () => {
	const node = new OxyPages();
	const ctx = context({
		params: {},
		responses: [
			{ statusCode: 200, body: { ok: true, databases: [{ id: DB, name: 'shop' }, { id: 'x', name: 'blog' }] } },
			{ statusCode: 200, body: { ok: true, buckets: [{ id: BUCKET, name: 'backups' }] } },
		],
	});
	const dbs = await node.methods.listSearch.searchDatabases.call(ctx, 'SHO');
	assert.deepEqual(dbs.results, [{ name: 'shop', value: DB }]);
	const buckets = await node.methods.listSearch.searchBuckets.call(ctx);
	assert.deepEqual(buckets.results, [{ name: 'backups', value: BUCKET }]);
	assert.deepEqual(ctx.calls.map((c) => [c.credentialType, c.options.url]), [
		['oxyPagesApi', '/v1/databases'],
		['oxyPagesApi', '/v1/buckets'],
	]);
});

// ---------------------------------------------------------------- helpers

test('buildProjectUpdate: empty values are mistakes, booleans pass through as set', () => {
	assert.deepEqual(account.buildProjectUpdate({ badge: true }, false), { body: { badge: true } });
	assert.deepEqual(account.buildProjectUpdate({ removePassword: false, badge: false }, true), { body: { badge: false, confirm: true } });
	assert.match(account.buildProjectUpdate({ name: '  ' }, false).error, /Name is empty/);
	assert.match(account.buildProjectUpdate({ password: '' }, false).error, /Password is empty/);
	assert.match(account.buildProjectUpdate({ removePassword: false }, true).error, /at least one field/);
});

test('cleanDomain and limitList', () => {
	assert.equal(account.cleanDomain('http://Shop.Example.com./x?y'), 'shop.example.com');
	assert.equal(account.cleanDomain('www.example.com'), 'www.example.com');
	assert.deepEqual(account.limitList([1, 2, 3], false, 2), [1, 2]);
	assert.deepEqual(account.limitList([1, 2, 3], true, 1), [1, 2, 3]);
	assert.equal(account.usesAccountApiKey('apiKey'), true);
	assert.equal(account.usesAccountApiKey(undefined), false);
});

test('normalizeAccountQueryResponse: several statements add up, truncation is kept', () => {
	const { rows, meta } = sql.normalizeAccountQueryResponse({
		ok: true,
		ms: 9,
		results: [
			{ rows: [], rowsRead: 0, rowsWritten: 1, changes: 1 },
			{ rows: [{ a: 1 }], truncated: true, rowsRead: 500, rowsWritten: 0, changes: 0 },
		],
	});
	assert.deepEqual(rows, [{ a: 1 }]);
	assert.deepEqual(meta, { rows_read: 500, rows_written: 1, changes: 1, truncated: true, duration_ms: 9, statements: 2 });
	assert.deepEqual(sql.normalizeAccountQueryResponse(null), { rows: [], meta: {} });
});

test('mapFileList: the account listing (objects, scan) maps like the access-key one', () => {
	const page = files.mapFileList({ objects: [{ key: 'a', size: 1, uploaded: null, etag: 'e', scan: 'held' }], folders: [], cursor: '' });
	assert.deepEqual(page.files, [{ type: 'file', key: 'a', size: 1, uploaded: null, etag: 'e', contentType: null, scan: 'held' }]);
	assert.equal(page.cursor, null);
});

test('examples: every OxyPages node names an operation its resource and Authentication offer', () => {
	const fs = require('node:fs');
	const path = require('node:path');
	const { description } = new OxyPages();
	const dir = path.join(__dirname, '..', 'examples');
	for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.json'))) {
		const workflow = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'));
		for (const node of workflow.nodes.filter((n) => n.type === 'n8n-nodes-oxypages.oxyPages')) {
			const params = NodeHelpers.getNodeParameters(description.properties, node.parameters, true, false, { typeVersion: 1 }, description);
			const operation = description.properties.find(
				(p) => p.name === 'operation' && NodeHelpers.displayParameter(params, p, { typeVersion: 1 }, description),
			);
			assert.ok(operation, `${file} / ${node.name}: no operation list for these settings`);
			assert.ok(
				operation.options.some((o) => o.value === node.parameters.operation),
				`${file} / ${node.name}: ${node.parameters.operation} is not offered`,
			);
		}
	}
});
