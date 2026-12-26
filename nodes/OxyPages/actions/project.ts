import type { IDataObject, IExecuteFunctions, INodeExecutionData } from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';

import { buildProjectUpdate, type ProjectUpdateFields } from '../shared/account';
import { API_BASE_URL, API_CREDENTIAL } from '../shared/constants';
import { buildMultipart, planDeploy, type MultipartPart } from '../shared/deploy';
import { oxyRequest } from '../transport';

export function projectIdOf(ctx: IExecuteFunctions, i: number): string {
	const id = String(ctx.getNodeParameter('projectId', i, '', { extractValue: true }) ?? '').trim();
	if (!id) throw new NodeOperationError(ctx.getNode(), 'Choose a project.', { itemIndex: i });
	return id;
}

export function asObject(body: unknown): IDataObject {
	return body && typeof body === 'object' && !Array.isArray(body) ? (body as IDataObject) : {};
}

/** The API's success bodies carry ok: true, which says nothing to a workflow. */
export function withoutOk(body: unknown): IDataObject {
	const rest: IDataObject = { ...asObject(body) };
	delete rest.ok;
	return rest;
}

export function items(list: unknown, i: number): INodeExecutionData[] {
	const arr = Array.isArray(list) ? list : [];
	return arr.map((entry) => ({ json: asObject(entry), pairedItem: { item: i } }));
}

export const sitePath = (id: string, suffix = '') => `/v1/sites/${encodeURIComponent(id)}${suffix}`;

export async function executeProject(
	this: IExecuteFunctions,
	operation: string,
	i: number,
): Promise<INodeExecutionData[]> {
	const request = (options: Parameters<typeof oxyRequest>[1]) =>
		oxyRequest.call(this, API_CREDENTIAL, { baseURL: API_BASE_URL, json: true, ...options }, i);

	if (operation === 'getAll') {
		const { body } = await request({ method: 'GET', url: '/v1/sites' });
		const sites = Array.isArray(asObject(body).sites) ? (asObject(body).sites as unknown[]) : [];
		const returnAll = this.getNodeParameter('returnAll', i, false) as boolean;
		const limit = returnAll ? sites.length : (this.getNodeParameter('limit', i, 50) as number);
		return items(sites.slice(0, limit), i);
	}

	if (operation === 'create') {
		const name = String(this.getNodeParameter('name', i, '') ?? '').trim();
		const { body } = await request({
			method: 'POST',
			url: '/v1/sites',
			body: name ? { name } : {},
		});
		return [{ json: asObject(asObject(body).site), pairedItem: { item: i } }];
	}

	const projectId = projectIdOf(this, i);

	if (operation === 'get') {
		const { body } = await request({ method: 'GET', url: sitePath(projectId) });
		return [{ json: asObject(asObject(body).site), pairedItem: { item: i } }];
	}

	if (operation === 'getDeployments') {
		const { body } = await request({ method: 'GET', url: sitePath(projectId, '/deployments') });
		return items(asObject(body).deployments, i);
	}

	if (operation === 'getFiles') {
		const options = this.getNodeParameter('filesOptions', i, {}) as IDataObject;
		const path = String(options.path ?? '')
			.trim()
			.replace(/^\/+/, '');
		const { body } = await request({
			method: 'GET',
			url: sitePath(projectId, '/files'),
			...(path ? { qs: { path } } : {}),
		});
		return [{ json: withoutOk(body), pairedItem: { item: i } }];
	}

	if (operation === 'update') {
		const fields = this.getNodeParameter('updateFields', i, {}) as ProjectUpdateFields;
		const confirm = this.getNodeParameter('confirm', i, false) === true;
		const update = buildProjectUpdate(fields, confirm);
		if ('error' in update)
			throw new NodeOperationError(this.getNode(), update.error, { itemIndex: i });
		const { body } = await request({
			method: 'PATCH',
			url: sitePath(projectId),
			body: update.body,
		});
		const answer = asObject(body);
		return [
			{
				json: { ...asObject(answer.project), applied: answer.applied ?? [] },
				pairedItem: { item: i },
			},
		];
	}

	if (operation === 'restoreVersion') {
		const number = Number(this.getNodeParameter('deploymentNumber', i, 0));
		if (!Number.isSafeInteger(number) || number < 1) {
			throw new NodeOperationError(
				this.getNode(),
				'Deployment Number must be a whole number from 1 up.',
				{ itemIndex: i },
			);
		}
		const confirm = this.getNodeParameter('confirm', i, false) === true;
		const { body } = await request({
			method: 'POST',
			url: sitePath(projectId, `/deployments/${number}/restore`),
			body: confirm ? { confirm: true } : {},
		});
		return [{ json: { projectId, ...withoutOk(body) }, pairedItem: { item: i } }];
	}

	if (operation === 'deployHtml') {
		const html = String(this.getNodeParameter('html', i, '') ?? '');
		if (!html.trim())
			throw new NodeOperationError(this.getNode(), 'HTML is empty.', { itemIndex: i });
		const mode = this.getNodeParameter('publishMode', i, 'replace') as string;
		if (mode === 'page') {
			const pagePath =
				String(this.getNodeParameter('pagePath', i, 'index.html') ?? '')
					.trim()
					.replace(/^\/+/, '') || 'index.html';
			const { body } = await request({
				method: 'POST',
				url: sitePath(projectId, '/files'),
				body: { files: [{ path: pagePath, content: html }] },
			});
			return [{ json: { projectId, path: pagePath, ...withoutOk(body) }, pairedItem: { item: i } }];
		}
		const { body } = await request({
			method: 'POST',
			url: sitePath(projectId, '/deployments'),
			body: { files: [{ path: 'index.html', content: html }] },
		});
		return [{ json: { projectId, ...withoutOk(body) }, pairedItem: { item: i } }];
	}

	if (operation === 'deployFile') {
		const fields = String(this.getNodeParameter('binaryPropertyName', i, 'data') ?? '')
			.split(',')
			.map((s) => s.trim())
			.filter(Boolean);
		if (fields.length === 0) {
			throw new NodeOperationError(this.getNode(), 'Input Binary Field is empty.', {
				itemIndex: i,
			});
		}
		const options = this.getNodeParameter('deployOptions', i, {}) as IDataObject;
		const binaries = fields.map((field) => this.helpers.assertBinaryData(i, field));
		const plan = planDeploy(
			binaries.map((b) => ({ fileName: b.fileName, mimeType: b.mimeType })),
			{
				addViewerPage: options.addViewerPage !== false,
				pageTitle: typeof options.pageTitle === 'string' ? options.pageTitle : undefined,
			},
		);
		if (plan.kind === 'error') {
			throw new NodeOperationError(this.getNode(), plan.message, {
				itemIndex: i,
				description: plan.description,
			});
		}

		let parts: MultipartPart[];
		if (plan.kind === 'zip') {
			const data = await this.helpers.getBinaryDataBuffer(i, fields[plan.inputIndex]);
			parts = [{ field: 'zip', fileName: 'site.zip', contentType: 'application/zip', data }];
		} else {
			parts = [{ field: 'source', value: 'files' }];
			for (const entry of plan.entries) {
				const data =
					entry.inputIndex !== undefined
						? await this.helpers.getBinaryDataBuffer(i, fields[entry.inputIndex])
						: Buffer.from(entry.content ?? '', 'utf8');
				parts.push({ field: 'paths', value: entry.path });
				parts.push({
					field: 'files',
					fileName: entry.path.split('/').pop(),
					contentType: entry.contentType,
					data,
				});
			}
		}
		const multipart = buildMultipart(parts);
		const { body } = await request({
			method: 'POST',
			url: sitePath(projectId, '/deployments'),
			body: multipart.body,
			headers: { 'Content-Type': multipart.contentType },
			json: false,
		});
		const result = withoutOk(body);
		if (plan.notes.length) {
			const warnings = Array.isArray(result.warnings) ? (result.warnings as unknown[]) : [];
			result.warnings = [...plan.notes, ...warnings.map(String)];
		}
		return [{ json: { projectId, ...result }, pairedItem: { item: i } }];
	}

	throw new NodeOperationError(this.getNode(), `The operation "${operation}" is not supported.`, {
		itemIndex: i,
	});
}
