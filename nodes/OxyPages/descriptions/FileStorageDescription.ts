import type { INodeProperties } from 'n8n-workflow';

const showForFiles = { resource: ['fileStorage'] };

export const fileStorageOperations: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { ...showForFiles, authentication: ['fileStorageAccessKey'] } },
		options: [
			{
				name: 'Delete',
				value: 'delete',
				description: 'Delete a file',
				action: 'Delete a file',
			},
			{
				name: 'Download',
				value: 'download',
				description: 'Download a file as binary data',
				action: 'Download a file',
			},
			{
				name: 'Get',
				value: 'get',
				description: 'Get the details of a file (size, type, last change)',
				action: 'Get a file',
			},
			{
				name: 'Get Many',
				value: 'getAll',
				description: 'List the files in a folder',
				action: 'Get many files',
			},
			{
				name: 'Upload',
				value: 'upload',
				description: 'Upload binary data as a file (a file with the same path is replaced)',
				action: 'Upload a file',
			},
		],
		default: 'upload',
	},
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { ...showForFiles, authentication: ['apiKey'] } },
		options: [
			{
				name: 'Delete',
				value: 'delete',
				description: 'Delete a file',
				action: 'Delete a file',
			},
			{
				name: 'Get a Download Link',
				value: 'getDownloadLink',
				description:
					'Get a temporary link to a private file, to send to someone or to another service',
				action: 'Get a download link for a file',
			},
			{
				name: 'Get Many',
				value: 'getAll',
				description: 'List the files in a folder',
				action: 'Get many files',
			},
			{
				name: 'Get Many Buckets',
				value: 'getBuckets',
				description: 'List the buckets of your account with their size and file count',
				action: 'Get many buckets',
			},
			{
				name: 'Upload',
				value: 'upload',
				description:
					'Upload binary data as a file, up to 5 MB (a file with the same path is replaced)',
				action: 'Upload a file',
			},
		],
		default: 'upload',
	},
];

export const fileStorageFields: INodeProperties[] = [
	{
		displayName:
			'The bucket is chosen by the access key in the credential. Read Only keys can list and download only.',
		name: 'fileStorageNotice',
		type: 'notice',
		default: '',
		displayOptions: { show: { ...showForFiles, authentication: ['fileStorageAccessKey'] } },
	},

	// ----- bucket picker (account API key)
	{
		displayName: 'Bucket',
		name: 'bucketId',
		type: 'resourceLocator',
		default: { mode: 'list', value: '' },
		required: true,
		description: 'The bucket to work on',
		displayOptions: {
			show: {
				...showForFiles,
				authentication: ['apiKey'],
				operation: ['delete', 'getAll', 'getDownloadLink', 'upload'],
			},
		},
		modes: [
			{
				displayName: 'From List',
				name: 'list',
				type: 'list',
				typeOptions: {
					searchListMethod: 'searchBuckets',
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
							errorMessage: 'A bucket ID looks like 3f2b1c9e-8a4d-4c1e-9f7a-2b6d5e8c1a40',
						},
					},
				],
			},
		],
	},

	// ----- key (file path)
	{
		displayName: 'File Path',
		name: 'key',
		type: 'string',
		default: '',
		required: true,
		placeholder: 'e.g. reports/2026.pdf',
		description: 'The file path inside the bucket. Folders are made by slashes.',
		displayOptions: {
			show: { ...showForFiles, operation: ['delete', 'download', 'get', 'getDownloadLink'] },
		},
	},
	{
		displayName: 'I Confirm Deleting This File',
		name: 'confirm',
		type: 'boolean',
		default: false,
		description:
			'Whether you confirm the file is deleted for good. Without it OxyPages refuses the request.',
		displayOptions: {
			show: { ...showForFiles, authentication: ['apiKey'], operation: ['delete'] },
		},
	},

	// ----- getDownloadLink
	{
		displayName: 'Options',
		name: 'linkOptions',
		type: 'collection',
		placeholder: 'Add Option',
		default: {},
		displayOptions: { show: { ...showForFiles, operation: ['getDownloadLink'] } },
		options: [
			{
				displayName: 'Expires In (Seconds)',
				name: 'expiresIn',
				type: 'number',
				typeOptions: { minValue: 60, maxValue: 604800 },
				default: 300,
				description:
					'How long the link works, from 60 seconds to 7 days (604800). OxyPages uses 5 minutes when this is not set.',
			},
		],
	},
	{
		displayName: 'File Path',
		name: 'key',
		type: 'string',
		default: '={{ $binary.data.fileName }}',
		required: true,
		placeholder: 'e.g. backups/{{ $now.toFormat("yyyy-MM-dd") }}/report.pdf',
		description: 'The file path inside the bucket. A file with the same path is replaced.',
		displayOptions: { show: { ...showForFiles, operation: ['upload'] } },
	},

	// ----- upload
	{
		displayName: 'Input Binary Field',
		name: 'binaryPropertyName',
		type: 'string',
		default: 'data',
		required: true,
		hint: 'The name of the input binary field containing the file to upload',
		displayOptions: { show: { ...showForFiles, operation: ['upload'] } },
	},
	{
		displayName: 'Options',
		name: 'uploadOptions',
		type: 'collection',
		placeholder: 'Add Option',
		default: {},
		displayOptions: { show: { ...showForFiles, operation: ['upload'] } },
		options: [
			{
				displayName: 'Content Type',
				name: 'contentType',
				type: 'string',
				default: '',
				placeholder: 'e.g. application/pdf',
				description:
					'The type stored with the file and sent back when it is downloaded. Defaults to the type of the binary data.',
			},
		],
	},

	// ----- download
	{
		displayName: 'Put Output File in Field',
		name: 'binaryPropertyName',
		type: 'string',
		default: 'data',
		required: true,
		hint: 'The name of the output binary field to put the file in',
		displayOptions: { show: { ...showForFiles, operation: ['download'] } },
	},

	// ----- getAll
	{
		displayName: 'Folder',
		name: 'prefix',
		type: 'string',
		default: '',
		placeholder: 'e.g. reports/',
		description: 'The folder to list, ending in /. Leave empty for the top of the bucket.',
		displayOptions: { show: { ...showForFiles, operation: ['getAll'] } },
	},
	{
		displayName: 'Return All',
		name: 'returnAll',
		type: 'boolean',
		default: false,
		description: 'Whether to return all results or only up to a given limit',
		displayOptions: { show: { ...showForFiles, operation: ['getAll', 'getBuckets'] } },
	},
	{
		displayName: 'Limit',
		name: 'limit',
		type: 'number',
		typeOptions: { minValue: 1, maxValue: 1000 },
		default: 50,
		description: 'Max number of results to return',
		displayOptions: {
			show: { ...showForFiles, operation: ['getAll', 'getBuckets'], returnAll: [false] },
		},
	},
	{
		displayName: 'Options',
		name: 'listOptions',
		type: 'collection',
		placeholder: 'Add Option',
		default: {},
		displayOptions: { show: { ...showForFiles, operation: ['getAll'] } },
		options: [
			{
				displayName: 'Include Folders',
				name: 'includeFolders',
				type: 'boolean',
				default: true,
				description: 'Whether to also output one item per sub-folder (with type "folder")',
			},
		],
	},
];
