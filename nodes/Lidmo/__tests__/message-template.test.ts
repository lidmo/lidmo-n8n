import { buildMessageEnvelope, buildTemplateContent, parseRawJson } from '../transport';

describe('message template', () => {
	test('buildTemplateContent maps body variables to a body component', () => {
		expect(
			buildTemplateContent({ name: 'order_update', language: 'pt_BR', bodyVariables: ['Ana', '#123'] }),
		).toEqual({
			name: 'order_update',
			language: 'pt_BR',
			components: [
				{
					type: 'body',
					parameters: [
						{ type: 'text', text: 'Ana' },
						{ type: 'text', text: '#123' },
					],
				},
			],
		});
	});

	test('buildTemplateContent with no variables omits components', () => {
		expect(buildTemplateContent({ name: 'hello', language: 'pt_BR' })).toEqual({
			name: 'hello',
			language: 'pt_BR',
		});
	});

	test('buildTemplateContent raw components override the simple builder', () => {
		const raw = '[{"type":"header","parameters":[{"type":"image","image":{"link":"http://a"}}]}]';
		expect(
			buildTemplateContent({ name: 'h', language: 'pt_BR', bodyVariables: ['ignored'], componentsRaw: raw })
				.components,
		).toEqual(JSON.parse(raw));
	});

	test('parseRawJson throws a readable error on invalid JSON', () => {
		expect(() => parseRawJson('{not json', 'Components (JSON)')).toThrow(/Components \(JSON\)/);
	});

	test('template content nests under the envelope', () => {
		const body = buildMessageEnvelope(
			'template',
			buildTemplateContent({ name: 'hello', language: 'pt_BR' }),
			{ to: '+5511999999999' },
		);
		expect(body).toEqual({
			channel: 'whatsapp',
			to: '+5511999999999',
			type: 'template',
			template: { name: 'hello', language: 'pt_BR' },
		});
	});
});
