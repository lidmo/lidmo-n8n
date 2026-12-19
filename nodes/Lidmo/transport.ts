import {
	NodeOperationError,
	type IDataObject,
	type IExecuteSingleFunctions,
	type IHttpRequestOptions,
	type PreSendAction,
} from 'n8n-workflow';

export function normalizeBaseUrl(u: string): string {
	return u.replace(/\/+$/, '');
}

export type ConnectorEventType = 'order.created' | 'order.paid' | 'order.shipped' | 'cart.abandoned';

export interface ConnectorItem {
	sku?: string;
	name?: string;
	qty?: number;
	unitPriceCents?: number;
}

export interface ConnectorEventParams {
	sourceEventId: string;
	occurredAt?: string;
	buyer: { phone: string; name?: string; cpfCnpj?: string; email?: string };
	order: {
		externalRef?: string;
		status?: string;
		currency?: string;
		totalCents?: number;
		items?: ConnectorItem[];
		checkoutUrl?: string;
	};
}

export interface ConnectorEventBody {
	type: ConnectorEventType;
	source: 'n8n';
	source_event_id: string;
	occurred_at?: string;
	buyer: { phone: string; name?: string; cpf_cnpj?: string; email?: string };
	order: IDataObject;
}

const isSet = (v: unknown): boolean => v !== undefined && v !== null && v !== '';

/** Copy only the entries whose value is set (drops '', undefined, null). */
function compact<T extends IDataObject>(obj: T): T {
	return Object.fromEntries(Object.entries(obj).filter(([, v]) => isSet(v))) as T;
}

export function buildConnectorEvent(
	op: ConnectorEventType,
	params: ConnectorEventParams,
): ConnectorEventBody {
	const { buyer, order } = params;
	if (!params.sourceEventId?.trim()) {
		throw new Error('source_event_id is required (set it to a unique ID from your store)');
	}
	if (!buyer?.phone?.trim()) {
		throw new Error('buyer.phone is required (E.164, e.g. +5511999999999)');
	}
	const items = (order.items ?? []).map((i) =>
		compact({ sku: i.sku, name: i.name, qty: i.qty, unit_price_cents: i.unitPriceCents }),
	);
	return {
		type: op,
		source: 'n8n',
		source_event_id: params.sourceEventId,
		...(isSet(params.occurredAt) ? { occurred_at: params.occurredAt } : {}),
		buyer: compact({
			phone: buyer.phone,
			name: buyer.name,
			cpf_cnpj: buyer.cpfCnpj,
			email: buyer.email,
		}) as ConnectorEventBody['buyer'],
		order: compact({
			external_ref: order.externalRef,
			status: order.status,
			currency: order.currency,
			total_cents: order.totalCents,
			items: items.length > 0 ? items : undefined,
			checkout_url: order.checkoutUrl,
		}),
	};
}

/**
 * Shared request assembly for every operation: pins the (normalized) base URL
 * from the credential, then lets the operation supply the body. Reused by the
 * Message operations.
 */
export async function assembleRequest(
	this: IExecuteSingleFunctions,
	requestOptions: IHttpRequestOptions,
	buildBody: (ctx: IExecuteSingleFunctions) => IDataObject,
): Promise<IHttpRequestOptions> {
	const credentials = await this.getCredentials('lidmoApi');
	requestOptions.baseURL = normalizeBaseUrl(String(credentials.baseUrl ?? ''));
	try {
		requestOptions.body = buildBody(this);
	} catch (e) {
		throw new NodeOperationError(this.getNode(), (e as Error).message);
	}
	return requestOptions;
}

function readParams(ctx: IExecuteSingleFunctions): ConnectorEventParams {
	const buyer = ctx.getNodeParameter('buyer', {}) as IDataObject;
	const order = ctx.getNodeParameter('order', {}) as IDataObject;
	const rawItems = ((order.items as IDataObject | undefined)?.item ?? []) as IDataObject[];
	return {
		sourceEventId: String(ctx.getNodeParameter('sourceEventId', '')),
		occurredAt: String(ctx.getNodeParameter('occurredAt', '')),
		buyer: {
			phone: String(buyer.phone ?? ''),
			name: buyer.name as string | undefined,
			cpfCnpj: buyer.cpfCnpj as string | undefined,
			email: buyer.email as string | undefined,
		},
		order: {
			externalRef: order.externalRef as string | undefined,
			status: order.status as string | undefined,
			currency: order.currency as string | undefined,
			totalCents: order.totalCents as number | undefined,
			checkoutUrl: order.checkoutUrl as string | undefined,
			items: rawItems.map((i) => ({
				sku: i.sku as string | undefined,
				name: i.name as string | undefined,
				qty: i.qty as number | undefined,
				unitPriceCents: i.unitPriceCents as number | undefined,
			})),
		},
	};
}

/** Build the preSend action for a Commerce Event operation. */
export function connectorEventPreSend(op: ConnectorEventType): PreSendAction {
	return async function (this: IExecuteSingleFunctions, requestOptions: IHttpRequestOptions) {
		return assembleRequest.call(
			this,
			requestOptions,
			(ctx) => buildConnectorEvent(op, readParams(ctx)) as unknown as IDataObject,
		);
	};
}
