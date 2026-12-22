import type {
	IAuthenticateGeneric,
	ICredentialTestRequest,
	ICredentialType,
	INodeProperties,
} from 'n8n-workflow';

export class LidmoApi implements ICredentialType {
	name = 'lidmoApi';

	displayName = 'Lídmo API';
	documentationUrl = 'https://github.com/lidmo/lidmo-n8n#readme';

	properties: INodeProperties[] = [
		{
			displayName: 'API Key',
			name: 'apiKey',
			type: 'string',
			typeOptions: { password: true },
			default: '',
		},
		{
			displayName: 'Base URL',
			name: 'baseUrl',
			type: 'string',
			default: 'https://api-bsp.lidmo.app',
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
			// Strip trailing slashes so a baseUrl like "https://x/" never yields "//v1/assets".
			baseURL: "={{$credentials.baseUrl.replace(/\\/+$/, '')}}",
			// GET /v1/assets needs no query params and returns 200 for any valid key
			// (business-profile 422s without ?asset=).
			url: '/v1/assets',
		},
	};
}
