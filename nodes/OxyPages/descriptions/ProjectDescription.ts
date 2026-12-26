import type { INodeProperties } from 'n8n-workflow';

const showForProject = { resource: ['project'] };

/** The Project picker (From List via searchProjects, or By ID); Domain uses it too. */
export function projectIdProperty(
	show: NonNullable<INodeProperties['displayOptions']>['show'],
	description = 'The project to work on',
): INodeProperties {
	return {
		displayName: 'Project',
		name: 'projectId',
		type: 'resourceLocator',
		default: { mode: 'list', value: '' },
		required: true,
		description,
		displayOptions: { show },
		modes: [
			{
				displayName: 'From List',
				name: 'list',
				type: 'list',
				typeOptions: {
					searchListMethod: 'searchProjects',
					searchable: true,
				},
			},
			{
				displayName: 'By ID',
				name: 'id',
				type: 'string',
				placeholder: 'e.g. 3f2b1c9e-8a4d-4c1e-9f7a-2b6d5e8c1a40',
				validation: [
					{
						type: 'regex',
						properties: {
							regex: '^[0-9a-fA-F-]{36}$',
							errorMessage: 'A project ID looks like 3f2b1c9e-8a4d-4c1e-9f7a-2b6d5e8c1a40',
						},
					},
				],
			},
		],
	};
}

export const projectOperations: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: showForProject },
		options: [
			{
				name: 'Create',
				value: 'create',
				description: 'Create a new project (website)',
				action: 'Create a project',
			},
			{
				name: 'Deploy File',
				value: 'deployFile',
				description:
					'Publish files from binary data: an HTML page, a ZIP of a website, a PDF or an image',
				action: 'Deploy files to a project',
			},
			{
				name: 'Deploy HTML',
				value: 'deployHtml',
				description: 'Publish an HTML page from text, for example a page an AI model wrote',
				action: 'Deploy HTML to a project',
			},
			{
				name: 'Get',
				value: 'get',
				description: 'Get a project',
				action: 'Get a project',
			},
			{
				name: 'Get Deployments',
				value: 'getDeployments',
				description: 'Get the version history of a project',
				action: 'Get deployments of a project',
			},
			{
				name: 'Get Files',
				value: 'getFiles',
				description: 'Read the live files of a project',
				action: 'Get files of a project',
			},
			{
				name: 'Get Many',
				value: 'getAll',
				description: 'Get many projects',
				action: 'Get many projects',
			},
			{
				name: 'Restore a Version',
				value: 'restoreVersion',
				description: 'Make an earlier deployment live again (paid plans)',
				action: 'Restore a version of a project',
			},
			{
				name: 'Update',
				value: 'update',
				description:
					'Change settings: name, subdomain, password, Single-Page App mode, missing pages, badge',
				action: 'Update a project',
			},
		],
		default: 'deployHtml',
	},
];

export const projectFields: INodeProperties[] = [
	// ----- project (every operation except create and getAll)
	projectIdProperty({
		...showForProject,
		operation: [
			'deployFile',
			'deployHtml',
			'get',
			'getDeployments',
			'getFiles',
			'restoreVersion',
			'update',
		],
	}),

	// ----- create
	{
		displayName: 'Name',
		name: 'name',
		type: 'string',
		default: '',
		placeholder: 'e.g. Spring Launch',
		description:
			'The project name. Leave empty to get a generated one. The web address is made from it.',
		displayOptions: { show: { ...showForProject, operation: ['create'] } },
	},

	// ----- deployHtml
	{
		displayName: 'HTML',
		name: 'html',
		type: 'string',
		typeOptions: { rows: 10 },
		default: '',
		required: true,
		placeholder: '<!doctype html><html>...</html>',
		description:
			'The page to publish. A fragment without &lt;html&gt; is wrapped into a full page. Usually an expression, such as the output of an AI node.',
		displayOptions: { show: { ...showForProject, operation: ['deployHtml'] } },
	},
	{
		displayName: 'Publish Mode',
		name: 'publishMode',
		type: 'options',
		default: 'replace',
		description:
			'Whether the page replaces the whole website or is added next to what is already live',
		displayOptions: { show: { ...showForProject, operation: ['deployHtml'] } },
		options: [
			{
				name: 'Replace Whole Website',
				value: 'replace',
				description: 'The page becomes index.html and is the only file of the new version',
			},
			{
				name: 'Add or Update One Page',
				value: 'page',
				description: 'Only this page changes; every other file stays as it is',
			},
		],
	},
	{
		displayName: 'Page Path',
		name: 'pagePath',
		type: 'string',
		default: 'index.html',
		placeholder: 'e.g. blog/spring-launch.html',
		description: 'Where the page goes in the website. index.html is the home page.',
		displayOptions: {
			show: { ...showForProject, operation: ['deployHtml'], publishMode: ['page'] },
		},
	},

	// ----- deployFile
	{
		displayName: 'Input Binary Field',
		name: 'binaryPropertyName',
		type: 'string',
		default: 'data',
		required: true,
		hint: 'The name of the input binary field. Separate several with commas to publish several files together.',
		description:
			'An HTML file, a ZIP of a whole website (with index.html at its top), a PDF, an image or other files. Every deploy replaces the whole website.',
		displayOptions: { show: { ...showForProject, operation: ['deployFile'] } },
	},
	{
		displayName: 'Options',
		name: 'deployOptions',
		type: 'collection',
		placeholder: 'Add Option',
		default: {},
		displayOptions: { show: { ...showForProject, operation: ['deployFile'] } },
		options: [
			{
				displayName: 'Add Viewer Page',
				name: 'addViewerPage',
				type: 'boolean',
				default: true,
				description:
					'Whether to add a simple index.html that shows the files when there is no HTML page among them (for a PDF, an image or a recording)',
			},
			{
				displayName: 'Page Title',
				name: 'pageTitle',
				type: 'string',
				default: '',
				description: 'Title of the viewer page. Defaults to the first file name.',
			},
		],
	},

	// ----- getFiles
	{
		displayName: 'Options',
		name: 'filesOptions',
		type: 'collection',
		placeholder: 'Add Option',
		default: {},
		displayOptions: { show: { ...showForProject, operation: ['getFiles'] } },
		options: [
			{
				displayName: 'File Path',
				name: 'path',
				type: 'string',
				default: '',
				placeholder: 'e.g. index.html',
				description: 'Read only this file. Leave empty to read every file.',
			},
		],
	},

	// ----- getAll
	{
		displayName: 'Return All',
		name: 'returnAll',
		type: 'boolean',
		default: false,
		description: 'Whether to return all results or only up to a given limit',
		displayOptions: { show: { ...showForProject, operation: ['getAll'] } },
	},
	{
		displayName: 'Limit',
		name: 'limit',
		type: 'number',
		typeOptions: { minValue: 1 },
		default: 50,
		description: 'Max number of results to return',
		displayOptions: { show: { ...showForProject, operation: ['getAll'], returnAll: [false] } },
	},

	// ----- update
	{
		displayName: 'Update Fields',
		name: 'updateFields',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		displayOptions: { show: { ...showForProject, operation: ['update'] } },
		options: [
			{
				displayName: 'Name',
				name: 'name',
				type: 'string',
				default: '',
				placeholder: 'e.g. Spring Launch',
				description: 'The project name shown in the dashboard',
			},
			{
				displayName: 'Password',
				name: 'password',
				type: 'string',
				typeOptions: { password: true },
				default: '',
				description:
					'Protect the whole website with this password (paid plans). Replaces the current password.',
			},
			{
				displayName: 'Remove Password',
				name: 'removePassword',
				type: 'boolean',
				default: true,
				description:
					'Whether to remove the password so the website is public again. Needs I Confirm Subdomain Change or Password Removal.',
			},
			{
				displayName: 'Send Missing Pages to Home Page',
				name: 'notFoundHome',
				type: 'boolean',
				default: true,
				description:
					'Whether an address with no page redirects to the home page instead of showing "not found" (paid plans)',
			},
			{
				displayName: 'Show OxyPages Badge',
				name: 'badge',
				type: 'boolean',
				default: false,
				description:
					'Whether the website shows the OxyPages badge, where the plan lets you hide it',
			},
			{
				displayName: 'Single-Page App Mode',
				name: 'spaMode',
				type: 'boolean',
				default: true,
				description:
					'Whether every unknown address serves index.html, for apps that do their own routing (React, Vue)',
			},
			{
				displayName: 'Subdomain',
				name: 'subdomain',
				type: 'string',
				default: '',
				placeholder: 'e.g. spring-launch',
				description:
					'The new web address: lowercase letters, numbers and dashes, and not taken. The old address stops working at once. Needs I Confirm Subdomain Change or Password Removal.',
			},
		],
	},
	{
		displayName: 'I Confirm Subdomain Change or Password Removal',
		name: 'confirm',
		type: 'boolean',
		default: false,
		description:
			'Whether you confirm a change that cannot simply be undone: a new subdomain (the old address stops working and someone else can take it) or removing the password (the website becomes public). Other fields do not need it.',
		displayOptions: { show: { ...showForProject, operation: ['update'] } },
	},

	// ----- restoreVersion
	{
		displayName: 'Deployment Number',
		name: 'deploymentNumber',
		type: 'number',
		typeOptions: { minValue: 1, numberPrecision: 0 },
		default: 1,
		required: true,
		description:
			'The version to make live again, as numbered in Get Deployments (deployment_number)',
		displayOptions: { show: { ...showForProject, operation: ['restoreVersion'] } },
	},
	{
		displayName: 'I Confirm Making This Version Live',
		name: 'confirm',
		type: 'boolean',
		default: false,
		description:
			'Whether you confirm replacing what visitors see now with this earlier version. Without it OxyPages refuses the request.',
		displayOptions: { show: { ...showForProject, operation: ['restoreVersion'] } },
	},
];
