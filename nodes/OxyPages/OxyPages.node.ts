import type {
	IDataObject,
	IExecuteFunctions,
	ILoadOptionsFunctions,
	INodeExecutionData,
	INodeListSearchResult,
	INodeType,
	INodeTypeDescription,
} from 'n8n-workflow';
import { NodeApiError, NodeConnectionTypes, NodeOperationError } from 'n8n-workflow';

import { executeDatabase } from './actions/database';
import { executeDomain } from './actions/domain';
import { executeFileStorage } from './actions/fileStorage';
import { executeProject } from './actions/project';
import { databaseFields, databaseOperations } from './descriptions/DatabaseDescription';
import { domainFields, domainOperations } from './descriptions/DomainDescription';
import { fileStorageFields, fileStorageOperations } from './descriptions/FileStorageDescription';
import { projectFields, projectOperations } from './descriptions/ProjectDescription';
import { listOf } from './shared/account';
import { API_BASE_URL, API_CREDENTIAL } from './shared/constants';
import { oxyRequest } from './transport';

/** Databases or buckets of the account (account API key), by name or ID, for a From List picker. */
async function searchAccountList(
	ctx: ILoadOptionsFunctions,
	url: string,
	field: 'databases' | 'buckets',
	filter?: string,
): Promise<INodeListSearchResult> {
	const { body } = await oxyRequest.call(ctx, API_CREDENTIAL, {
		baseURL: API_BASE_URL,
		url,
		method: 'GET',
		json: true,
	});
	const needle = (filter ?? '').trim().toLowerCase();
	return {
		results: listOf(body, field)
			.filter(
				(entry) =>
					!needle ||
					[entry.name, entry.id].some((v) =>
						String(v ?? '')
							.toLowerCase()
							.includes(needle),
					),
			)
			.map((entry) => ({
				name: String(entry.name ?? entry.id),
				value: String(entry.id),
			})),
	};
}

export class OxyPages implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'OxyPages',
		name: 'oxyPages',
		icon: { light: 'file:../../icons/oxypages.svg', dark: 'file:../../icons/oxypages.dark.svg' },
		group: ['output'],
		version: 1,
		subtitle: '={{$parameter["operation"] + ": " + $parameter["resource"]}}',
		description:
			'Publish websites, manage their domains, run SQL on an OxyPages Database and store files in OxyPages File Storage',
		defaults: {
			name: 'OxyPages',
		},
		usableAsTool: true,
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		credentials: [
			// One credential at a time, picked by Authentication (always apiKey for Project and Domain).
			{
				name: 'oxyPagesApi',
				required: true,
				displayOptions: { show: { authentication: ['apiKey'] } },
			},
			{
				name: 'oxyPagesDatabaseApi',
				required: true,
				displayOptions: { show: { authentication: ['databaseAccessKey'] } },
			},
			{
				name: 'oxyPagesFileStorageApi',
				required: true,
				displayOptions: { show: { authentication: ['fileStorageAccessKey'] } },
			},
		],
		properties: [
			{
				displayName: 'Resource',
				name: 'resource',
				type: 'options',
				noDataExpression: true,
				options: [
					{
						name: 'Database',
						value: 'database',
						description: 'Run SQL on a database (database access key or account API key)',
					},
					{
						name: 'Domain',
						value: 'domain',
						description: 'Custom domains of a project: add, check, list and remove (API key)',
					},
					{
						name: 'File Storage',
						value: 'fileStorage',
						description:
							'Upload, list, download, share and delete files in a bucket (File Storage access key or account API key)',
					},
					{
						name: 'Project',
						value: 'project',
						description: 'Websites: create, deploy, update, restore and read them (API key)',
					},
				],
				default: 'project',
			},
			{
				displayName: 'Authentication',
				name: 'authentication',
				type: 'hidden',
				displayOptions: { show: { resource: ['domain', 'project'] } },
				default: 'apiKey',
			},
			{
				displayName: 'Authentication',
				name: 'authentication',
				type: 'options',
				noDataExpression: true,
				displayOptions: { show: { resource: ['database'] } },
				options: [
					{
						name: 'Access Key',
						value: 'databaseAccessKey',
						description:
							"A key for one database (oxy_db_...), made on the database's Access Keys page",
					},
					{
						name: 'Account API Key',
						value: 'apiKey',
						description:
							'Your account API key (oxy_...): list your databases and pick one in the node',
					},
				],
				default: 'databaseAccessKey',
			},
			{
				displayName: 'Authentication',
				name: 'authentication',
				type: 'options',
				noDataExpression: true,
				displayOptions: { show: { resource: ['fileStorage'] } },
				options: [
					{
						name: 'Access Key',
						value: 'fileStorageAccessKey',
						description: "A key for one bucket (oxy_fs_...), made on the bucket's Access Keys page",
					},
					{
						name: 'Account API Key',
						value: 'apiKey',
						description:
							'Your account API key (oxy_...): list your buckets, pick one in the node, get download links',
					},
				],
				default: 'fileStorageAccessKey',
			},
			...projectOperations,
			...projectFields,
			...domainOperations,
			...domainFields,
			...databaseOperations,
			...databaseFields,
			...fileStorageOperations,
			...fileStorageFields,
		],
	};

	methods = {
		listSearch: {
			async searchProjects(
				this: ILoadOptionsFunctions,
				filter?: string,
			): Promise<INodeListSearchResult> {
				const { body } = await oxyRequest.call(this, API_CREDENTIAL, {
					baseURL: API_BASE_URL,
					url: '/v1/sites',
					method: 'GET',
					json: true,
				});
				const sites = ((body as IDataObject)?.sites ?? []) as IDataObject[];
				const needle = (filter ?? '').trim().toLowerCase();
				return {
					results: sites
						.filter((site) => {
							if (!needle) return true;
							return [site.name, site.subdomain, site.id].some((v) =>
								String(v ?? '')
									.toLowerCase()
									.includes(needle),
							);
						})
						.map((site) => ({
							name: `${String(site.name ?? site.subdomain ?? site.id)}${site.subdomain ? ` (${String(site.subdomain)})` : ''}`,
							value: String(site.id),
							url: typeof site.url === 'string' ? site.url : undefined,
						})),
				};
			},

			async searchDatabases(
				this: ILoadOptionsFunctions,
				filter?: string,
			): Promise<INodeListSearchResult> {
				return searchAccountList(this, '/v1/databases', 'databases', filter);
			},

			async searchBuckets(
				this: ILoadOptionsFunctions,
				filter?: string,
			): Promise<INodeListSearchResult> {
				return searchAccountList(this, '/v1/buckets', 'buckets', filter);
			},
		},
	};

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const items = this.getInputData();
		const returnData: INodeExecutionData[] = [];
		const resource = this.getNodeParameter('resource', 0) as string;
		const operation = this.getNodeParameter('operation', 0) as string;

		for (let i = 0; i < items.length; i++) {
			try {
				let result: INodeExecutionData[];
				if (resource === 'project') result = await executeProject.call(this, operation, i);
				else if (resource === 'domain') result = await executeDomain.call(this, operation, i);
				else if (resource === 'database') result = await executeDatabase.call(this, operation, i);
				else result = await executeFileStorage.call(this, operation, i);
				returnData.push(...result);
			} catch (error) {
				// Refusals from OxyPages are already NodeApiErrors with the server's message; keep them as they are.
				const nodeError =
					error instanceof NodeApiError || error instanceof NodeOperationError
						? error
						: new NodeOperationError(this.getNode(), error as Error, { itemIndex: i });
				if (this.continueOnFail()) {
					returnData.push({
						json: {
							error: nodeError.message,
							...(nodeError.description ? { description: nodeError.description } : {}),
						},
						pairedItem: { item: i },
					});
					continue;
				}
				throw nodeError;
			}
		}

		return [returnData];
	}
}
