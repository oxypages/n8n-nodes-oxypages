import type {
	IAuthenticateGeneric,
	Icon,
	ICredentialTestRequest,
	ICredentialType,
	INodeProperties,
} from 'n8n-workflow';

export class OxyPagesApi implements ICredentialType {
	name = 'oxyPagesApi';

	displayName = 'OxyPages API';

	icon: Icon = { light: 'file:../icons/oxypages.svg', dark: 'file:../icons/oxypages.dark.svg' };

	documentationUrl = 'https://oxypages.com/help/automation/api-keys';

	properties: INodeProperties[] = [
		{
			displayName: 'API Key',
			name: 'apiKey',
			type: 'string',
			typeOptions: { password: true },
			default: '',
			required: true,
			placeholder: 'oxy_...',
			description:
				'An API key from your OxyPages dashboard: Profile, API Keys, Create API Key. It starts with oxy_ and is shown once.',
		},
	];

	authenticate: IAuthenticateGeneric = {
		type: 'generic',
		properties: {
			headers: {
				Authorization: '=Bearer {{$credentials.apiKey}}',
			},
		},
	};

	test: ICredentialTestRequest = {
		request: {
			baseURL: 'https://api.oxypages.com',
			url: '/v1/sites',
			method: 'GET',
		},
	};
}
