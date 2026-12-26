import type { INodeProperties } from 'n8n-workflow';

const showForDatabase = { resource: ['database'] };

export const databaseOperations: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { ...showForDatabase, authentication: ['databaseAccessKey'] } },
		options: [
			{
				name: 'Execute Query',
				value: 'executeQuery',
				description: 'Run one SQL statement, with ? placeholders filled from parameters',
				action: 'Execute a SQL query',
			},
			{
				name: 'Get Tables',
				value: 'getTables',
				description: 'List the tables of the database with their CREATE statements',
				action: 'Get tables of a database',
			},
			{
				name: 'Insert',
				value: 'insert',
				description: 'Insert one row per input item into a table',
				action: 'Insert rows in a table',
			},
		],
		default: 'insert',
	},
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { ...showForDatabase, authentication: ['apiKey'] } },
		options: [
			{
				name: 'Execute Query',
				value: 'executeQuery',
				description: 'Run one SQL statement, with ? placeholders filled from parameters',
				action: 'Execute a SQL query',
			},
			{
				name: 'Get Many',
				value: 'getAll',
				description: 'List the databases of your account with their size and table count',
				action: 'Get many databases',
			},
			{
				name: 'Get Tables',
				value: 'getTables',
				description: 'List the tables of the database with their CREATE statements',
				action: 'Get tables of a database',
			},
			{
				name: 'Insert',
				value: 'insert',
				description: 'Insert one row per input item into a table',
				action: 'Insert rows in a table',
			},
		],
		default: 'insert',
	},
];

export const databaseFields: INodeProperties[] = [
	{
		displayName:
			'The database is chosen by the access key in the credential. Read Only keys run single SELECT statements only.',
		name: 'databaseNotice',
		type: 'notice',
		default: '',
		displayOptions: { show: { ...showForDatabase, authentication: ['databaseAccessKey'] } },
	},

	// ----- database picker (account API key)
	{
		displayName: 'Database',
		name: 'databaseId',
		type: 'resourceLocator',
		default: { mode: 'list', value: '' },
		required: true,
		description: 'The database to work on',
		displayOptions: {
			show: {
				...showForDatabase,
				authentication: ['apiKey'],
				operation: ['executeQuery', 'getTables', 'insert'],
			},
		},
		modes: [
			{
				displayName: 'From List',
				name: 'list',
				type: 'list',
				typeOptions: {
					searchListMethod: 'searchDatabases',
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
							errorMessage: 'A database ID looks like 3f2b1c9e-8a4d-4c1e-9f7a-2b6d5e8c1a40',
						},
					},
				],
			},
		],
	},

	// ----- getAll (account API key)
	{
		displayName: 'Return All',
		name: 'returnAll',
		type: 'boolean',
		default: false,
		description: 'Whether to return all results or only up to a given limit',
		displayOptions: {
			show: { ...showForDatabase, authentication: ['apiKey'], operation: ['getAll'] },
		},
	},
	{
		displayName: 'Limit',
		name: 'limit',
		type: 'number',
		typeOptions: { minValue: 1 },
		default: 50,
		description: 'Max number of results to return',
		displayOptions: {
			show: {
				...showForDatabase,
				authentication: ['apiKey'],
				operation: ['getAll'],
				returnAll: [false],
			},
		},
	},

	// ----- executeQuery
	{
		displayName: 'Query',
		name: 'query',
		type: 'string',
		typeOptions: { rows: 5 },
		default: '',
		required: true,
		placeholder: 'e.g. SELECT * FROM signups WHERE email = ?',
		description:
			'One SQLite statement. Use ? placeholders for values and put the values in Query Parameters, never inside the SQL text.',
		displayOptions: { show: { ...showForDatabase, operation: ['executeQuery'] } },
	},
	{
		displayName: 'Query Parameters',
		name: 'queryParameters',
		type: 'json',
		default: '[]',
		placeholder: 'e.g. ["ada@example.com"]',
		description:
			'A JSON array of values for the ? placeholders, in order. Usually an expression that builds the array from fields of the input item.',
		displayOptions: { show: { ...showForDatabase, operation: ['executeQuery'] } },
	},
	{
		displayName: 'Options',
		name: 'queryOptions',
		type: 'collection',
		placeholder: 'Add Option',
		default: {},
		displayOptions: { show: { ...showForDatabase, operation: ['executeQuery'] } },
		options: [
			{
				displayName: 'Split Rows Into Items',
				name: 'splitRows',
				type: 'boolean',
				default: true,
				description:
					'Whether to output one item per returned row. When off, one item holds all rows and the query details.',
			},
		],
	},

	// ----- insert
	{
		displayName: 'Table',
		name: 'table',
		type: 'string',
		default: '',
		required: true,
		placeholder: 'e.g. signups',
		description: 'The table to insert into. Create it first with Execute Query (CREATE TABLE ...).',
		displayOptions: { show: { ...showForDatabase, operation: ['insert'] } },
	},
	{
		displayName: 'Mapping Column Mode',
		name: 'dataMode',
		type: 'options',
		default: 'autoMapInputData',
		displayOptions: { show: { ...showForDatabase, operation: ['insert'] } },
		options: [
			{
				name: 'Map Automatically',
				value: 'autoMapInputData',
				description: 'Each top-level field of the input item becomes a column of the same name',
			},
			{
				name: 'Map Each Column Manually',
				value: 'defineBelow',
				description: 'Set the value of each column below',
			},
		],
	},
	{
		displayName: 'Columns',
		name: 'columns',
		type: 'fixedCollection',
		typeOptions: { multipleValues: true },
		placeholder: 'Add Column',
		default: {},
		displayOptions: {
			show: { ...showForDatabase, operation: ['insert'], dataMode: ['defineBelow'] },
		},
		options: [
			{
				displayName: 'Column',
				name: 'column',
				values: [
					{
						displayName: 'Column Name',
						name: 'name',
						type: 'string',
						default: '',
						placeholder: 'e.g. email',
					},
					{
						displayName: 'Value',
						name: 'value',
						type: 'string',
						default: '',
					},
				],
			},
		],
	},
	{
		displayName: 'Options',
		name: 'insertOptions',
		type: 'collection',
		placeholder: 'Add Option',
		default: {},
		displayOptions: { show: { ...showForDatabase, operation: ['insert'] } },
		options: [
			{
				displayName: 'Columns to Skip',
				name: 'skipColumns',
				type: 'string',
				default: '',
				placeholder: 'e.g. headers, params',
				description: 'Comma-separated input fields to leave out when mapping automatically',
			},
			{
				displayName: 'Return Inserted Row',
				name: 'returnRow',
				type: 'boolean',
				default: true,
				description:
					'Whether to output the row as stored (with its ID and defaults) instead of the query details',
			},
		],
	},
];
