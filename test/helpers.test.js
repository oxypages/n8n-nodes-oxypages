// Pure request-building and response-mapping helpers (run against dist: `npm test` builds first).
const test = require('node:test');
const assert = require('node:assert/strict');

const deploy = require('../dist/nodes/OxyPages/shared/deploy');
const errors = require('../dist/nodes/OxyPages/shared/errors');
const files = require('../dist/nodes/OxyPages/shared/files');
const sql = require('../dist/nodes/OxyPages/shared/sql');

test('planDeploy: a lone ZIP is sent as the zip field', () => {
	const plan = deploy.planDeploy([{ fileName: 'site.zip', mimeType: 'application/zip' }], { addViewerPage: true });
	assert.deepEqual(plan, { kind: 'zip', inputIndex: 0, notes: [] });
});

test('planDeploy: a ZIP together with other files is refused', () => {
	const plan = deploy.planDeploy(
		[{ fileName: 'site.zip', mimeType: 'application/zip' }, { fileName: 'a.png', mimeType: 'image/png' }],
		{ addViewerPage: true },
	);
	assert.equal(plan.kind, 'error');
	assert.match(plan.message, /ZIP on its own/);
});

test('planDeploy: a single HTML page not called index.html is renamed', () => {
	const plan = deploy.planDeploy(
		[{ fileName: 'landing.html', mimeType: 'text/html' }, { fileName: 'style.css', mimeType: 'text/css' }],
		{ addViewerPage: true },
	);
	assert.equal(plan.kind, 'files');
	assert.deepEqual(
		plan.entries.map((e) => [e.path, e.inputIndex]),
		[
			['index.html', 0],
			['style.css', 1],
		],
	);
	assert.match(plan.notes[0], /landing\.html was published as index\.html/);
});

test('planDeploy: several HTML pages without index.html are refused', () => {
	const plan = deploy.planDeploy([{ fileName: 'a.html' }, { fileName: 'b.html' }], { addViewerPage: true });
	assert.equal(plan.kind, 'error');
	assert.match(plan.message, /index\.html/);
});

test('planDeploy: a PDF gets a viewer page, or is refused when that is off', () => {
	const plan = deploy.planDeploy([{ fileName: 'menu.pdf', mimeType: 'application/pdf' }], {
		addViewerPage: true,
		pageTitle: 'Our <Menu>',
	});
	assert.equal(plan.kind, 'files');
	assert.equal(plan.entries[0].path, 'index.html');
	assert.equal(plan.entries[0].inputIndex, undefined);
	assert.match(plan.entries[0].content, /<object data="menu\.pdf" type="application\/pdf"/);
	assert.match(plan.entries[0].content, /<title>Our &lt;Menu&gt;<\/title>/);
	assert.equal(plan.entries[1].path, 'menu.pdf');

	const off = deploy.planDeploy([{ fileName: 'menu.pdf', mimeType: 'application/pdf' }], { addViewerPage: false });
	assert.equal(off.kind, 'error');
});

test('planDeploy: duplicate names and missing names', () => {
	const dup = deploy.planDeploy([{ fileName: 'a.png' }, { fileName: 'A.PNG' }], { addViewerPage: true });
	assert.equal(dup.kind, 'error');
	assert.equal(deploy.sitePathFor({ mimeType: 'image/png' }, 2), 'file-3.png');
	assert.equal(deploy.sitePathFor({ mimeType: 'text/html' }, 0), 'index.html');
	assert.equal(deploy.sitePathFor({ fileName: '../../etc/.hidden.png' }, 0), 'hidden.png');
});

test('viewerPage: image paths are encoded and names escaped', () => {
	const html = deploy.viewerPage([{ path: 'my "photo".jpg', contentType: 'image/jpeg' }], 'x');
	assert.match(html, /src="my%20%22photo%22\.jpg"/);
	assert.match(html, /alt="my &quot;photo&quot;\.jpg"/);
});

test('buildMultipart: parsed back by a standard FormData parser', async () => {
	const { body, contentType } = deploy.buildMultipart([
		{ field: 'source', value: 'files' },
		{ field: 'paths', value: 'index.html' },
		{ field: 'files', fileName: 'index.html', contentType: 'text/html', data: Buffer.from('<h1>Hi</h1>') },
		{ field: 'paths', value: 'logo.png' },
		{ field: 'files', fileName: 'logo.png', contentType: 'image/png', data: Buffer.from([0, 1, 2, 255]) },
	]);
	const form = await new Response(body, { headers: { 'content-type': contentType } }).formData();
	assert.equal(form.get('source'), 'files');
	assert.deepEqual(form.getAll('paths'), ['index.html', 'logo.png']);
	const parts = form.getAll('files');
	assert.equal(parts.length, 2);
	assert.equal(await parts[0].text(), '<h1>Hi</h1>');
	assert.equal(parts[1].type, 'image/png');
	assert.deepEqual([...new Uint8Array(await parts[1].arrayBuffer())], [0, 1, 2, 255]);
});

test('describeApiError: API refusal keeps the sentence and makes the upgrade link absolute', () => {
	const d = errors.describeApiError(403, {
		ok: false,
		error: 'Your plan allows 3 projects.',
		code: 'site_limit',
		upgradeHref: '/billing?tab=plan',
	});
	assert.equal(d.message, 'Your plan allows 3 projects.');
	assert.match(d.description, /Code: site_limit\./);
	assert.match(d.description, /Upgrade: https:\/\/app\.oxypages\.com\/billing\?tab=plan/);
	assert.equal(d.httpCode, '403');
});

test('describeApiError: gateway refusal uses message, code and Retry-After', () => {
	const d = errors.describeApiError(
		429,
		Buffer.from(JSON.stringify({ error: 'rate_limited', message: 'Too many requests for this key.' })),
		{ 'Retry-After': '30', 'x-oxy-request-id': 'req_1' },
	);
	assert.equal(d.message, 'Too many requests for this key.');
	assert.match(d.description, /Code: rate_limited\./);
	assert.match(d.description, /Retry after 30 seconds\./);
	assert.match(d.description, /Request ID: req_1/);
});

test('describeApiError: empty bodies still say something useful', () => {
	assert.match(errors.describeApiError(404, '').message, /Not found/);
	assert.match(errors.describeApiError(401, null).message, /key was not accepted/);
	assert.match(errors.describeApiError(502, '<html>bad gateway</html>').message, /HTTP 502/);
	assert.equal(errors.isRefusal(200, { ok: false, error: 'x' }), true);
	assert.equal(errors.isRefusal(200, { ok: true }), false);
});

test('encodeFileKey: encodes each folder level, refuses unsafe keys', () => {
	assert.deepEqual(files.encodeFileKey('reports/2026 Q1.pdf'), { path: 'reports/2026%20Q1.pdf' });
	assert.deepEqual(files.encodeFileKey('a/b#c?.txt'), { path: 'a/b%23c%3F.txt' });
	assert.ok('error' in files.encodeFileKey('/abs.txt'));
	assert.ok('error' in files.encodeFileKey('a/../b.txt'));
	assert.ok('error' in files.encodeFileKey('bad\nname'));
	assert.ok('error' in files.encodeFileKey('  '));
});

test('mapFileList and fileDetailsFromHeaders', () => {
	const list = files.mapFileList({
		files: [{ key: 'r/a.pdf', size: 10, uploaded: '2026-12-11T09:30:00.000Z', etag: '"e"', content_type: 'application/pdf' }],
		folders: ['r/old/'],
		cursor: null,
	});
	assert.deepEqual(list.files[0], {
		type: 'file',
		key: 'r/a.pdf',
		size: 10,
		uploaded: '2026-12-11T09:30:00.000Z',
		etag: '"e"',
		contentType: 'application/pdf',
	});
	assert.deepEqual(list.folders, [{ type: 'folder', key: 'r/old/' }]);
	assert.equal(list.cursor, null);
	assert.deepEqual(files.fileDetailsFromHeaders('a.txt', { 'Content-Length': '5', 'content-type': 'text/plain' }), {
		key: 'a.txt',
		size: 5,
		contentType: 'text/plain',
		etag: null,
		lastModified: null,
	});
	assert.equal(files.fileNameFromKey('backups/2026/db.sql'), 'db.sql');
});

test('buildInsert: quotes identifiers, orders params, converts values', () => {
	const r = sql.buildInsert('sign "ups"', { email: 'a@b.c', age: 41, tags: ['x'], meta: { a: 1 }, ok: true, gone: undefined }, { returning: true });
	assert.equal(
		r.sql,
		'INSERT INTO "sign ""ups""" ("email", "age", "tags", "meta", "ok", "gone") VALUES (?, ?, ?, ?, ?, ?) RETURNING *',
	);
	assert.deepEqual(r.params, ['a@b.c', 41, '["x"]', '{"a":1}', true, null]);
	assert.ok('error' in sql.buildInsert('', { a: 1 }));
	assert.ok('error' in sql.buildInsert('t', {}));
});

test('parseQueryParameters: arrays, JSON text, single values, bad JSON', () => {
	assert.deepEqual(sql.parseQueryParameters('[1, "a", null]'), { values: [1, 'a', null] });
	assert.deepEqual(sql.parseQueryParameters([{ a: 1 }]), { values: ['{"a":1}'] });
	assert.deepEqual(sql.parseQueryParameters(7), { values: [7] });
	assert.deepEqual(sql.parseQueryParameters(''), { values: [] });
	assert.ok('error' in sql.parseQueryParameters('[1,'));
});

test('normalizeQueryResponse: rows and meta, never undefined', () => {
	assert.deepEqual(sql.normalizeQueryResponse({ results: [{ id: 1 }], meta: { rows_read: 1 } }), {
		rows: [{ id: 1 }],
		meta: { rows_read: 1 },
	});
	assert.deepEqual(sql.normalizeQueryResponse(null), { rows: [], meta: {} });
});

test('retryDelayMs: only short burst limits are retried', () => {
	const burst = { error: 'rate_limited', message: 'Too many requests with this access key: the limit is per second.' };
	assert.equal(errors.retryDelayMs(429, burst, { 'retry-after': '1' }, 0), 1000);
	assert.equal(errors.retryDelayMs(429, Buffer.from(JSON.stringify(burst)), { 'Retry-After': '2' }, 1), 2000);
	assert.equal(errors.retryDelayMs(429, burst, { 'retry-after': '0' }, 0), 1000);
	assert.equal(errors.retryDelayMs(429, burst, { 'retry-after': '1' }, 3), null, 'gives up after three retries');
	assert.equal(errors.retryDelayMs(429, burst, {}, 0), null, 'no Retry-After: report it');
	assert.equal(errors.retryDelayMs(429, burst, { 'retry-after': '60' }, 0), null, 'long waits are reported');
	assert.equal(errors.retryDelayMs(429, { error: 'monthly_limit_reached', message: 'x' }, { 'retry-after': '1' }, 0), null);
	assert.equal(errors.retryDelayMs(429, { ok: false, error: 'Rate limit exceeded.', code: 'rate_limited' }, { 'retry-after': '3' }, 0), 3000);
	assert.equal(errors.retryDelayMs(503, burst, { 'retry-after': '1' }, 0), null);
});

test('describeApiError: bodyless 403 and 409 (HEAD requests) still explain themselves', () => {
	assert.match(errors.describeApiError(409, '').message, /being checked for safety/);
	assert.match(errors.describeApiError(403, '').message, /not allowed/);
});
