import type {
	IAuthenticateGeneric,
	Icon,
	ICredentialTestRequest,
	ICredentialType,
	INodeProperties,
} from 'n8n-workflow';

export class OxyPagesDatabaseApi implements ICredentialType {
	name = 'oxyPagesDatabaseApi';

	displayName = 'OxyPages Database API';

	icon: Icon = { light: 'file:../icons/oxypages.svg', dark: 'file:../icons/oxypages.dark.svg' };

	documentationUrl = 'https://oxypages.com/help/backend/access-keys-for-databases-and-buckets';

	properties: INodeProperties[] = [
		{
			displayName: 'Access Key',
			name: 'accessKey',
			type: 'string',
			typeOptions: { password: true },
			default: '',
			required: true,
			placeholder: 'oxy_db_...',
			description:
				'A database access key: open the database in the OxyPages dashboard, then Access Keys, Create Key. It starts with oxy_db_ and reaches that one database. Read Only keys can run single SELECT statements only.',
		},
	];

	authenticate: IAuthenticateGeneric = {
		type: 'generic',
		properties: {
			headers: {
				Authorization: '=Bearer {{$credentials.accessKey}}',
			},
		},
	};

	test: ICredentialTestRequest = {
		request: {
			baseURL: 'https://db.myoxypages.com',
			url: '/v1/health',
			method: 'GET',
		},
	};
}
