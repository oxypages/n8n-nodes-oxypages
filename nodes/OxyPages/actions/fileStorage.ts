import type { IDataObject, IExecuteFunctions, INodeExecutionData } from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';

import { usesAccountApiKey, INLINE_UPLOAD_MAX_BYTES, limitList, listOf } from '../shared/account';
import {
	API_BASE_URL,
	API_CREDENTIAL,
	FILES_BASE_URL,
	FILE_STORAGE_CREDENTIAL,
} from '../shared/constants';
import { contentTypeFor } from '../shared/deploy';
import {
	encodeFileKey,
	fileDetailsFromHeaders,
	fileNameFromKey,
	mapFileList,
} from '../shared/files';
import { oxyRequest } from '../transport';
import { withoutOk } from './project';

/** The largest page the File Storage API returns per request. */
const PAGE_SIZE = 1000;

function filePath(ctx: IExecuteFunctions, i: number): { key: string; path: string } {
	const key = String(ctx.getNodeParameter('key', i, '') ?? '').trim();
	const encoded = encodeFileKey(key);
	if ('error' in encoded)
		throw new NodeOperationError(ctx.getNode(), encoded.error, { itemIndex: i });
	return { key, path: `/v1/files/${encoded.path}` };
}

function bucketIdOf(ctx: IExecuteFunctions, i: number): string {
	const id = String(ctx.getNodeParameter('bucketId', i, '', { extractValue: true }) ?? '').trim();
	if (!id) throw new NodeOperationError(ctx.getNode(), 'Choose a bucket.', { itemIndex: i });
	return id;
}

/** The binary input to upload: its bytes and the content type to store. */
async function uploadInput(ctx: IExecuteFunctions, i: number, key: string) {
	const field = String(ctx.getNodeParameter('binaryPropertyName', i, 'data') ?? '').trim();
	const binary = ctx.helpers.assertBinaryData(i, field);
	const data = await ctx.helpers.getBinaryDataBuffer(i, field);
	const options = ctx.getNodeParameter('uploadOptions', i, {}) as IDataObject;
	const contentType =
		(typeof options.contentType === 'string' && options.contentType.trim()) ||
		contentTypeFor(binary.fileName ?? key, binary.mimeType);
	return { data, contentType };
}

/** Folder, Return All, Limit and Include Folders, read the same way for both credentials. */
function listParameters(ctx: IExecuteFunctions, i: number) {
	const prefix = String(ctx.getNodeParameter('prefix', i, '') ?? '')
		.trim()
		.replace(/^\/+/, '');
	const returnAll = ctx.getNodeParameter('returnAll', i, false) as boolean;
	const limit = returnAll ? Infinity : (ctx.getNodeParameter('limit', i, 50) as number);
	const options = ctx.getNodeParameter('listOptions', i, {}) as IDataObject;
	return { prefix, limit, includeFolders: options.includeFolders !== false };
}

/**
 * File Storage with the account API key: the bucket is chosen in the node and
 * the calls go to api.oxypages.com (REST twins of the MCP File Storage tools).
 */
async function executeWithApiKey(
	ctx: IExecuteFunctions,
	operation: string,
	i: number,
): Promise<INodeExecutionData[]> {
	const request = (options: Parameters<typeof oxyRequest>[1]) =>
		oxyRequest.call(ctx, API_CREDENTIAL, { baseURL: API_BASE_URL, json: true, ...options }, i);

	if (operation === 'getBuckets') {
		const { body } = await request({ method: 'GET', url: '/v1/buckets' });
		const returnAll = ctx.getNodeParameter('returnAll', i, false) as boolean;
		const limit = ctx.getNodeParameter('limit', i, 50) as number;
		return limitList(listOf(body, 'buckets'), returnAll, limit).map((bucket) => ({
			json: bucket as IDataObject,
			pairedItem: { item: i },
		}));
	}

	const bucketPath = `/v1/buckets/${encodeURIComponent(bucketIdOf(ctx, i))}`;

	if (operation === 'getAll') {
		const { prefix, limit, includeFolders } = listParameters(ctx, i);
		const out: IDataObject[] = [];
		let cursor: string | null = null;
		do {
			const qs: IDataObject = {};
			if (prefix) qs.prefix = prefix;
			if (cursor) qs.cursor = cursor;
			const { body } = await request({ method: 'GET', url: `${bucketPath}/files`, qs });
			const page = mapFileList(body);
			if (includeFolders) out.push(...(page.folders as unknown as IDataObject[]));
			out.push(...(page.files as unknown as IDataObject[]));
			cursor = page.cursor;
		} while (cursor && out.length < limit);
		return out
			.slice(0, Number.isFinite(limit) ? limit : undefined)
			.map((json) => ({ json, pairedItem: { item: i } }));
	}

	const { key } = filePath(ctx, i);

	if (operation === 'upload') {
		const { data, contentType } = await uploadInput(ctx, i, key);
		if (data.length > INLINE_UPLOAD_MAX_BYTES) {
			throw new NodeOperationError(
				ctx.getNode(),
				'With the account API key a file can be up to 5 MB.',
				{
					itemIndex: i,
					description:
						'Upload larger files with Authentication set to Access Key (a Read And Write File Storage access key for this bucket).',
				},
			);
		}
		const { body } = await request({
			method: 'POST',
			url: `${bucketPath}/files`,
			body: { key, content_type: contentType, base64: data.toString('base64') },
		});
		return [{ json: { key, contentType, ...withoutOk(body) }, pairedItem: { item: i } }];
	}

	if (operation === 'delete') {
		const confirm = ctx.getNodeParameter('confirm', i, false) === true;
		const { body } = await request({
			method: 'DELETE',
			url: `${bucketPath}/files`,
			body: { keys: [key], ...(confirm ? { confirm: true } : {}) },
		});
		const deleted = (body as IDataObject | null)?.deleted;
		return [
			{
				json: { key, deleted: typeof deleted === 'number' ? deleted > 0 : true },
				pairedItem: { item: i },
			},
		];
	}

	if (operation === 'getDownloadLink') {
		const options = ctx.getNodeParameter('linkOptions', i, {}) as IDataObject;
		const expiresIn = Number(options.expiresIn);
		const { body } = await request({
			method: 'POST',
			url: `${bucketPath}/files/link`,
			body: {
				key,
				...(options.expiresIn !== undefined && Number.isFinite(expiresIn)
					? { expires_in: Math.round(expiresIn) }
					: {}),
			},
		});
		return [{ json: { key, ...withoutOk(body) }, pairedItem: { item: i } }];
	}

	throw new NodeOperationError(
		ctx.getNode(),
		`The operation "${operation}" is not available with the account API key. Set Authentication to Access Key for it.`,
		{ itemIndex: i },
	);
}

export async function executeFileStorage(
	this: IExecuteFunctions,
	operation: string,
	i: number,
): Promise<INodeExecutionData[]> {
	if (usesAccountApiKey(this.getNodeParameter('authentication', i, '')))
		return executeWithApiKey(this, operation, i);
	if (operation === 'getBuckets' || operation === 'getDownloadLink') {
		throw new NodeOperationError(
			this.getNode(),
			'This operation needs the account API key: set Authentication to Account API Key.',
			{ itemIndex: i },
		);
	}

	const request = (options: Parameters<typeof oxyRequest>[1]) =>
		oxyRequest.call(this, FILE_STORAGE_CREDENTIAL, { baseURL: FILES_BASE_URL, ...options }, i);

	if (operation === 'upload') {
		const { key, path } = filePath(this, i);
		const { data, contentType } = await uploadInput(this, i, key);
		const { body } = await request({
			method: 'PUT',
			url: path,
			body: data,
			headers: { 'Content-Type': contentType, 'Content-Length': String(data.length) },
			json: false,
		});
		return [{ json: { ...(body as IDataObject), contentType }, pairedItem: { item: i } }];
	}

	if (operation === 'download') {
		const { key, path } = filePath(this, i);
		const field =
			String(this.getNodeParameter('binaryPropertyName', i, 'data') ?? '').trim() || 'data';
		const response = await request({
			method: 'GET',
			url: path,
			encoding: 'arraybuffer',
			json: false,
		});
		const raw = response.body;
		const buffer = Buffer.isBuffer(raw)
			? raw
			: raw instanceof ArrayBuffer
				? Buffer.from(raw)
				: Buffer.from(String(raw ?? ''), 'utf8');
		const details = fileDetailsFromHeaders(key, response.headers);
		const mimeType = (details.contentType ?? '').split(';')[0] || undefined;
		const binary = await this.helpers.prepareBinaryData(buffer, fileNameFromKey(key), mimeType);
		return [
			{
				json: { ...details, size: buffer.length } as IDataObject,
				binary: { [field]: binary },
				pairedItem: { item: i },
			},
		];
	}

	if (operation === 'get') {
		const { key, path } = filePath(this, i);
		const response = await request({ method: 'HEAD', url: path, json: false });
		return [
			{
				json: fileDetailsFromHeaders(key, response.headers) as IDataObject,
				pairedItem: { item: i },
			},
		];
	}

	if (operation === 'delete') {
		const { path } = filePath(this, i);
		const { body } = await request({ method: 'DELETE', url: path, json: true });
		return [{ json: body as IDataObject, pairedItem: { item: i } }];
	}

	if (operation === 'getAll') {
		const { prefix, limit, includeFolders } = listParameters(this, i);
		const out: IDataObject[] = [];
		let cursor: string | null = null;
		do {
			const qs: IDataObject = {
				limit: Math.min(PAGE_SIZE, Number.isFinite(limit) ? limit - out.length : PAGE_SIZE),
			};
			if (prefix) qs.prefix = prefix;
			if (cursor) qs.cursor = cursor;
			const { body } = await request({ method: 'GET', url: '/v1/files', qs, json: true });
			const page = mapFileList(body);
			if (includeFolders) out.push(...(page.folders as unknown as IDataObject[]));
			out.push(...(page.files as unknown as IDataObject[]));
			cursor = page.cursor;
		} while (cursor && out.length < limit);
		return out
			.slice(0, Number.isFinite(limit) ? limit : undefined)
			.map((json) => ({ json, pairedItem: { item: i } }));
	}

	throw new NodeOperationError(this.getNode(), `The operation "${operation}" is not supported.`, {
		itemIndex: i,
	});
}
