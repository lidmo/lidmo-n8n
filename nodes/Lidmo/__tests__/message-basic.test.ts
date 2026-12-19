import {
	buildMediaBody,
	buildMessageEnvelope,
	buildTextBody,
	capClientReference,
	validateMediaLinkXorId,
} from '../transport';

describe('message basics', () => {
	test('capClientReference truncates to 255', () => {
		expect(capClientReference('x'.repeat(300)).length).toBe(255);
	});

	test('buildMessageEnvelope assembles text', () => {
		expect(
			buildMessageEnvelope('text', { body: 'hi' }, { to: '+55119', clientReference: 'r1' }),
		).toEqual({
			channel: 'whatsapp',
			to: '+55119',
			type: 'text',
			text: { body: 'hi' },
			client_reference: 'r1',
		});
	});

	test('buildMessageEnvelope omits empty from/client_reference and caps reference', () => {
		const e = buildMessageEnvelope('text', { body: 'hi' }, { to: '+1', from: '', clientReference: '' });
		expect(e).toEqual({ channel: 'whatsapp', to: '+1', type: 'text', text: { body: 'hi' } });
		const f = buildMessageEnvelope('text', { body: 'hi' }, { to: '+1', from: '+2', clientReference: 'y'.repeat(300) });
		expect(f.from).toBe('+2');
		expect((f.client_reference as string).length).toBe(255);
	});

	test('buildTextBody omits preview_url unless true', () => {
		expect(buildTextBody({ body: 'a' })).toEqual({ body: 'a' });
		expect(buildTextBody({ body: 'a', previewUrl: false })).toEqual({ body: 'a' });
		expect(buildTextBody({ body: 'a', previewUrl: true })).toEqual({ body: 'a', preview_url: true });
	});

	test('validateMediaLinkXorId requires exactly one of link/id', () => {
		expect(() => validateMediaLinkXorId('', '')).toThrow(/link.*id|exactly one/i);
		expect(() => validateMediaLinkXorId('http://a', 'id1')).toThrow();
		expect(() => validateMediaLinkXorId('http://a', '')).not.toThrow();
		expect(() => validateMediaLinkXorId(undefined, 'id1')).not.toThrow();
	});

	test('buildMediaBody maps kind + caption + filename', () => {
		expect(buildMediaBody({ kind: 'document', link: 'http://a/f.pdf', filename: 'f.pdf' })).toEqual({
			kind: 'document',
			link: 'http://a/f.pdf',
			filename: 'f.pdf',
		});
		expect(buildMediaBody({ kind: 'image', id: 'm1', caption: 'c' })).toEqual({
			kind: 'image',
			id: 'm1',
			caption: 'c',
		});
	});
});
