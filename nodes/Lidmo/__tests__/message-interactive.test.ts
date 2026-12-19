import type { IExecuteSingleFunctions, IHttpRequestOptions } from 'n8n-workflow';
import { buildInteractiveBody, buildRawMessageBody, sendInteractivePreSend } from '../transport';

describe('message interactive', () => {
	test('button maps body + reply buttons as {id,title}', () => {
		expect(
			buildInteractiveBody({
				interactiveType: 'button',
				body: 'Choose',
				header: 'Hi',
				footer: 'Bye',
				buttons: [
					{ id: 'y', title: 'Yes' },
					{ id: 'n', title: 'No' },
				],
			}),
		).toEqual({
			type: 'button',
			body: 'Choose',
			header: 'Hi',
			footer: 'Bye',
			buttons: [
				{ id: 'y', title: 'Yes' },
				{ id: 'n', title: 'No' },
			],
		});
	});

	test('omits empty optionals', () => {
		expect(
			buildInteractiveBody({ interactiveType: 'button', body: 'B', header: '', footer: '', buttons: [{ id: 'a', title: 'A' }] }),
		).toEqual({ type: 'button', body: 'B', buttons: [{ id: 'a', title: 'A' }] });
	});

	test('list maps sections/rows and button_text', () => {
		expect(
			buildInteractiveBody({
				interactiveType: 'list',
				body: 'Pick',
				buttonText: 'Open',
				sections: [
					{
						title: 'Sizes',
						rows: [
							{ id: 's', title: 'Small', description: '10cm' },
							{ id: 'm', title: 'Medium', description: '' },
						],
					},
					{ title: '', rows: [{ id: 'l', title: 'Large' }] },
				],
			}),
		).toEqual({
			type: 'list',
			body: 'Pick',
			button_text: 'Open',
			sections: [
				{
					title: 'Sizes',
					rows: [
						{ id: 's', title: 'Small', description: '10cm' },
						{ id: 'm', title: 'Medium' },
					],
				},
				{ rows: [{ id: 'l', title: 'Large' }] },
			],
		});
	});

	test('cta_url maps display text + url', () => {
		expect(
			buildInteractiveBody({ interactiveType: 'cta_url', body: 'Open', ctaDisplayText: 'Go', ctaUrl: 'http://a' }),
		).toEqual({ type: 'cta_url', body: 'Open', cta_display_text: 'Go', cta_url: 'http://a' });
	});

	test('requires body', () => {
		expect(() => buildInteractiveBody({ interactiveType: 'button', body: ' ' })).toThrow(/body/);
	});

	test('buildRawMessageBody parses JSON and injects channel + to', () => {
		expect(
			buildRawMessageBody({
				to: '+55119',
				json: '{"type":"reaction","reaction":{"message_id":"m1","emoji":"👍"}}',
			}),
		).toEqual({ channel: 'whatsapp', to: '+55119', type: 'reaction', reaction: { message_id: 'm1', emoji: '👍' } });
	});

	test('buildRawMessageBody injects from + capped client_reference', () => {
		const b = buildRawMessageBody({ to: '+1', from: '+2', clientReference: 'x'.repeat(300), json: '{"type":"text"}' });
		expect(b.from).toBe('+2');
		expect((b.client_reference as string).length).toBe(255);
	});

	test('buildRawMessageBody throws on invalid JSON', () => {
		expect(() => buildRawMessageBody({ to: 'x', json: 'nope' })).toThrow(/Message \(JSON\)/);
	});

	test('buildRawMessageBody rejects non-object JSON', () => {
		expect(() => buildRawMessageBody({ to: 'x', json: '[1]' })).toThrow(/Message \(JSON\)/);
	});

	test('buildRawMessageBody: JSON can never supply channel/to/from/client_reference', () => {
		const json = JSON.stringify({
			type: 'text',
			channel: 'sms',
			to: 'x',
			from: 'y',
			client_reference: 'z'.repeat(300),
		});
		const none = buildRawMessageBody({ to: '+55119', json });
		expect(none).toEqual({ type: 'text', channel: 'whatsapp', to: '+55119' });

		const withNode = buildRawMessageBody({ to: '+55119', from: '+2', clientReference: 'r'.repeat(300), json });
		expect(withNode.channel).toBe('whatsapp');
		expect(withNode.to).toBe('+55119');
		expect(withNode.from).toBe('+2');
		expect(withNode.client_reference).toBe('r'.repeat(255));
	});

	test('buildRawMessageBody throws on empty to', () => {
		expect(() => buildRawMessageBody({ to: ' ', json: '{"type":"text"}' })).toThrow(/to is required/);
	});

	test('sendInteractivePreSend extracts nested sections -> rows (list)', async () => {
		const params: Record<string, unknown> = {
			to: '+5511999999999',
			from: '',
			clientReference: '',
			interactiveType: 'list',
			interactiveBody: 'Pick one',
			header: '',
			footer: '',
			buttons: {},
			buttonText: 'Open',
			sections: {
				section: [
					{
						title: 'Sizes',
						rows: {
							row: [
								{ id: 's', title: 'Small', description: '10cm' },
								{ id: 'm', title: 'Medium', description: '' },
							],
						},
					},
				],
			},
			ctaDisplayText: '',
			ctaUrl: '',
		};
		const ctx = {
			getCredentials: async () => ({ baseUrl: 'https://api.example.com/' }),
			getNode: () => ({ name: 'Lidmo' }),
			getNodeParameter: (name: string, fallback: unknown) => (name in params ? params[name] : fallback),
		} as unknown as IExecuteSingleFunctions;

		const out = await sendInteractivePreSend.call(ctx, {} as IHttpRequestOptions);
		expect(out.baseURL).toBe('https://api.example.com');
		expect(out.body).toEqual({
			channel: 'whatsapp',
			to: '+5511999999999',
			type: 'interactive',
			interactive: {
				type: 'list',
				body: 'Pick one',
				button_text: 'Open',
				sections: [
					{
						title: 'Sizes',
						rows: [
							{ id: 's', title: 'Small', description: '10cm' },
							{ id: 'm', title: 'Medium' },
						],
					},
				],
			},
		});
	});
});
