import type { INodeProperties } from 'n8n-workflow';

import { projectIdProperty } from './ProjectDescription';

const showForDomain = { resource: ['domain'] };

export const domainOperations: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: showForDomain },
		options: [
			{
				name: 'Add',
				value: 'add',
				description:
					'Connect a domain you own to a project (paid plans) and get the DNS records to create',
				action: 'Add a domain',
			},
			{
				name: 'Check',
				value: 'check',
				description: 'Check the DNS and certificate of a domain now and get its status',
				action: 'Check a domain',
			},
			{
				name: 'Get Many',
				value: 'getAll',
				description: 'Get the custom domains of a project with their DNS records and status',
				action: 'Get many domains',
			},
			{
				name: 'Remove',
				value: 'remove',
				description: 'Disconnect a domain from a project. It stops serving the website at once.',
				action: 'Remove a domain',
			},
		],
		default: 'getAll',
	},
];

export const domainFields: INodeProperties[] = [
	projectIdProperty(showForDomain, 'The project the domain belongs to'),
	{
		displayName: 'Domain',
		name: 'domain',
		type: 'string',
		default: '',
		required: true,
		placeholder: 'e.g. www.example.com',
		description:
			'The domain, without https://. Custom domains connect by CNAME, so use a subdomain such as www, or an apex domain only where the DNS provider flattens CNAMEs.',
		displayOptions: { show: { ...showForDomain, operation: ['add', 'check', 'remove'] } },
	},
	{
		displayName: 'I Confirm Removing This Domain',
		name: 'confirm',
		type: 'boolean',
		default: false,
		description:
			'Whether you confirm the domain stops serving the website at once. Without it OxyPages refuses the request.',
		displayOptions: { show: { ...showForDomain, operation: ['remove'] } },
	},
	{
		displayName: 'Return All',
		name: 'returnAll',
		type: 'boolean',
		default: false,
		description: 'Whether to return all results or only up to a given limit',
		displayOptions: { show: { ...showForDomain, operation: ['getAll'] } },
	},
	{
		displayName: 'Limit',
		name: 'limit',
		type: 'number',
		typeOptions: { minValue: 1 },
		default: 50,
		description: 'Max number of results to return',
		displayOptions: { show: { ...showForDomain, operation: ['getAll'], returnAll: [false] } },
	},
];
