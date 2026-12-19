import { buildConnectorEvent, connectorEventPreSend } from '../transport';

const base = {
	sourceEventId: 'o-123',
	buyer: { phone: '+5511999999999' },
	order: { externalRef: 'o-123', totalCents: 1 },
};

test('buildConnectorEvent(order.created) maps to the BSP contract', () => {
	const body = buildConnectorEvent('order.created', {
		sourceEventId: 'o-123',
		occurredAt: '2026-12-19T12:00:00Z',
		buyer: { phone: '+5511999999999', name: 'Ana', cpfCnpj: '', email: 'ana@x.com' },
		order: {
			externalRef: 'o-123',
			status: 'paid',
			currency: 'BRL',
			totalCents: 9990,
			items: [{ sku: 'A1', name: 'Item', qty: 2, unitPriceCents: 4995 }],
			checkoutUrl: 'https://loja/x',
		},
	});
	expect(body).toEqual({
		type: 'order.created',
		source: 'n8n',
		source_event_id: 'o-123',
		occurred_at: '2026-12-19T12:00:00Z',
		buyer: { phone: '+5511999999999', name: 'Ana', email: 'ana@x.com' },
		order: {
			external_ref: 'o-123',
			status: 'paid',
			currency: 'BRL',
			total_cents: 9990,
			items: [{ sku: 'A1', name: 'Item', qty: 2, unit_price_cents: 4995 }],
			checkout_url: 'https://loja/x',
		},
	});
});

test('buildConnectorEvent throws when buyer.phone is empty', () => {
	expect(() =>
		buildConnectorEvent('order.paid', {
			sourceEventId: 'x',
			buyer: { phone: '' },
			order: { externalRef: 'x', totalCents: 1 },
		}),
	).toThrow(/phone/i);
});

test('buildConnectorEvent omits empty optionals and empty items', () => {
	const body = buildConnectorEvent('order.paid', {
		...base,
		order: { externalRef: 'o-123', totalCents: 1, status: '', currency: '', checkoutUrl: '', items: [] },
	});
	expect(body.order).toEqual({ external_ref: 'o-123', total_cents: 1 });
	expect(body.buyer).toEqual({ phone: '+5511999999999' });
});

test.each(['order.paid', 'order.shipped', 'cart.abandoned'] as const)(
	'buildConnectorEvent(%s) sets type and source',
	(op) => {
		const body = buildConnectorEvent(op, base);
		expect(body.type).toBe(op);
		expect(body.source).toBe('n8n');
	},
);

test('connectorEventPreSend sets normalized baseURL and body from node params', async () => {
	const params: Record<string, unknown> = {
		sourceEventId: 'o-1',
		occurredAt: '2026-12-19T12:00:00Z',
		buyer: { phone: '+5511999999999', name: 'Ana' },
		order: {
			externalRef: 'o-1',
			totalCents: 100,
			items: { item: [{ sku: 'A', name: 'N', qty: 1, unitPriceCents: 100 }] },
		},
	};
	const ctx = {
		getCredentials: async () => ({ baseUrl: 'https://api-bsp.lidmo.app//' }),
		getNodeParameter: (n: string, d: unknown) => params[n] ?? d,
		getNode: () => ({ name: 'Lídmo' }),
	};
	const out = await connectorEventPreSend('order.shipped').call(
		ctx as never,
		{ url: '/v1/connector/events' } as never,
	);
	expect(out.baseURL).toBe('https://api-bsp.lidmo.app');
	expect(out.body).toMatchObject({
		type: 'order.shipped',
		source: 'n8n',
		buyer: { phone: '+5511999999999', name: 'Ana' },
		order: { items: [{ sku: 'A', name: 'N', qty: 1, unit_price_cents: 100 }] },
	});
});

test.each(['', '   '])('buildConnectorEvent throws when source_event_id is %j', (id) => {
	expect(() => buildConnectorEvent('order.paid', { ...base, sourceEventId: id })).toThrow(
		/source_event_id/i,
	);
});

test('buildConnectorEvent throws when buyer.phone is whitespace-only', () => {
	expect(() => buildConnectorEvent('order.paid', { ...base, buyer: { phone: '  ' } })).toThrow(
		/phone/i,
	);
});
