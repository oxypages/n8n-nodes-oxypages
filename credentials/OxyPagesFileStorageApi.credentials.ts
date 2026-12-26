import type {
	IAuthenticateGeneric,
	Icon,
	ICredentialTestRequest,
	ICredentialType,
	INodeProperties,
} from 'n8n-workflow';

export class OxyPagesFileStorageApi implements ICredentialType {
	name = 'oxyPagesFileStorageApi';

	displayName = 'OxyPages File Storage API';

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
			placeholder: 'oxy_fs_...',
			description:
				'A File Storage access key: open the bucket in the OxyPages dashboard, then Access Keys, Create Key. It starts with oxy_fs_ and reaches that one bucket. Read Only keys can list and download only.',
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
			baseURL: 'https://files.myoxypages.com',
			url: '/v1/health',
			method: 'GET',
		},
	};
}
