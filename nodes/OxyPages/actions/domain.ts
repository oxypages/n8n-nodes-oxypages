import type { IExecuteFunctions, INodeExecutionData } from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';

import { cleanDomain, limitList, listOf } from '../shared/account';
import { API_BASE_URL, API_CREDENTIAL } from '../shared/constants';
import { oxyRequest } from '../transport';
import { asObject, items, projectIdOf, sitePath, withoutOk } from './project';

/** Custom domains of a project, through the account API key (REST twins of the MCP domain tools). */
export async function executeDomain(
	this: IExecuteFunctions,
	operation: string,
	i: number,
): Promise<INodeExecutionData[]> {
	const request = (options: Parameters<typeof oxyRequest>[1]) =>
		oxyRequest.call(this, API_CREDENTIAL, { baseURL: API_BASE_URL, json: true, ...options }, i);
	const projectId = projectIdOf(this, i);

	if (operation === 'getAll') {
		const { body } = await request({ method: 'GET', url: sitePath(projectId, '/domains') });
		const returnAll = this.getNodeParameter('returnAll', i, false) as boolean;
		const limit = this.getNodeParameter('limit', i, 50) as number;
		return items(limitList(listOf(body, 'domains'), returnAll, limit), i);
	}

	const domain = cleanDomain(this.getNodeParameter('domain', i, ''));
	if (!domain) throw new NodeOperationError(this.getNode(), 'Domain is empty.', { itemIndex: i });

	if (operation === 'add') {
		const { body } = await request({
			method: 'POST',
			url: sitePath(projectId, '/domains'),
			body: { domain },
		});
		return [{ json: { projectId, ...withoutOk(body) }, pairedItem: { item: i } }];
	}

	if (operation === 'check') {
		const { body } = await request({
			method: 'POST',
			url: sitePath(projectId, '/domains/check'),
			body: { domain },
		});
		return [{ json: { projectId, ...withoutOk(body) }, pairedItem: { item: i } }];
	}

	if (operation === 'remove') {
		const confirm = this.getNodeParameter('confirm', i, false) === true;
		const { body } = await request({
			method: 'DELETE',
			url: sitePath(projectId, `/domains/${encodeURIComponent(domain)}`),
			body: confirm ? { confirm: true } : {},
		});
		const removed = asObject(body).removed;
		return [
			{
				json: { projectId, domain: typeof removed === 'string' ? removed : domain, removed: true },
				pairedItem: { item: i },
			},
		];
	}

	throw new NodeOperationError(this.getNode(), `The operation "${operation}" is not supported.`, {
		itemIndex: i,
	});
}
