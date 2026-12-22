import {
	NodeApiError,
	NodeOperationError,
	type IDataObject,
	type IExecuteSingleFunctions,
	type IHttpRequestOptions,
	type IN8nHttpFullResponse,
	type INodeExecutionData,
	type JsonObject,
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

// ---------------------------------------------------------------------------
// Message resource
// ---------------------------------------------------------------------------

export type MediaKind = 'image' | 'video' | 'document' | 'audio' | 'sticker';

export interface MessageBody extends IDataObject {
	channel: 'whatsapp';
	to: string;
	type: string;
	from?: string;
	client_reference?: string;
}

export interface MessageEnvelopeOpts {
	to: string;
	from?: string;
	clientReference?: string;
}

const CLIENT_REFERENCE_MAX = 255;

export function capClientReference(s: string): string {
	return s.slice(0, CLIENT_REFERENCE_MAX);
}

export function buildMessageEnvelope(
	type: string,
	sub: IDataObject,
	opts: MessageEnvelopeOpts,
): MessageBody {
	if (!opts.to?.trim()) {
		throw new Error('to is required (recipient phone, E.164, e.g. +5511999999999)');
	}
	return {
		channel: 'whatsapp',
		to: opts.to,
		type,
		[type]: sub,
		...(isSet(opts.from) ? { from: opts.from } : {}),
		...(isSet(opts.clientReference)
			? { client_reference: capClientReference(String(opts.clientReference)) }
			: {}),
	};
}

export function buildTextBody(params: { body: string; previewUrl?: boolean }): IDataObject {
	if (!params.body?.trim()) {
		throw new Error('body is required for a text message');
	}
	return {
		body: params.body,
		...(params.previewUrl === true ? { preview_url: true } : {}),
	};
}

export function validateMediaLinkXorId(link?: string, id?: string): void {
	if (isSet(link) === isSet(id)) {
		throw new Error('Set exactly one of link or id for a media message');
	}
}

export function buildMediaBody(params: {
	kind: MediaKind;
	link?: string;
	id?: string;
	caption?: string;
	filename?: string;
}): IDataObject {
	return compact({
		kind: params.kind,
		link: params.link,
		id: params.id,
		caption: params.caption,
		filename: params.filename,
	});
}

export function parseRawJson(s: string, fieldLabel: string): unknown {
	try {
		return JSON.parse(s);
	} catch (e) {
		throw new Error(`${fieldLabel} is not valid JSON: ${(e as Error).message}`);
	}
}

export interface TemplateContent extends IDataObject {
	name: string;
	language: string;
	components?: IDataObject[];
}

export function buildTemplateContent(params: {
	name: string;
	language: string;
	bodyVariables?: string[];
	componentsRaw?: string;
}): TemplateContent {
	if (!params.name?.trim()) {
		throw new Error('name is required for a template message');
	}
	const base = { name: params.name, language: params.language };
	if (isSet(params.componentsRaw) && params.componentsRaw!.trim() !== '') {
		const parsed = parseRawJson(params.componentsRaw!, 'Components (JSON)');
		if (!Array.isArray(parsed)) {
			throw new Error('Components (JSON) must be a JSON array');
		}
		return { ...base, components: parsed as IDataObject[] };
	}
	if (params.bodyVariables?.length) {
		return {
			...base,
			components: [
				{
					type: 'body',
					parameters: params.bodyVariables.map((v) => ({ type: 'text', text: v })),
				},
			],
		};
	}
	return base;
}

export function readEnvelopeOpts(ctx: IExecuteSingleFunctions): MessageEnvelopeOpts {
	return {
		to: String(ctx.getNodeParameter('to', '')),
		from: String(ctx.getNodeParameter('from', '')),
		clientReference: String(ctx.getNodeParameter('clientReference', '')),
	};
}

export const sendTextPreSend: PreSendAction = async function (
	this: IExecuteSingleFunctions,
	requestOptions: IHttpRequestOptions,
) {
	return assembleRequest.call(this, requestOptions, (ctx) =>
		buildMessageEnvelope(
			'text',
			buildTextBody({
				body: String(ctx.getNodeParameter('body', '')),
				previewUrl: ctx.getNodeParameter('previewUrl', false) as boolean,
			}),
			readEnvelopeOpts(ctx),
		),
	);
};

export const sendMediaPreSend: PreSendAction = async function (
	this: IExecuteSingleFunctions,
	requestOptions: IHttpRequestOptions,
) {
	return assembleRequest.call(this, requestOptions, (ctx) => {
		const link = String(ctx.getNodeParameter('link', ''));
		const id = String(ctx.getNodeParameter('id', ''));
		validateMediaLinkXorId(link, id);
		return buildMessageEnvelope(
			'media',
			buildMediaBody({
				kind: ctx.getNodeParameter('kind', 'image') as MediaKind,
				link,
				id,
				caption: String(ctx.getNodeParameter('caption', '')),
				filename: String(ctx.getNodeParameter('filename', '')),
			}),
			readEnvelopeOpts(ctx),
		);
	});
};

export const sendTemplatePreSend: PreSendAction = async function (
	this: IExecuteSingleFunctions,
	requestOptions: IHttpRequestOptions,
) {
	return assembleRequest.call(this, requestOptions, (ctx) => {
		const vars = ctx.getNodeParameter('bodyVariables', {}) as IDataObject;
		const list = ((vars.variable ?? []) as IDataObject[]).map((v) => String(v.value ?? ''));
		return buildMessageEnvelope(
			'template',
			buildTemplateContent({
				name: String(ctx.getNodeParameter('name', '')),
				language: String(ctx.getNodeParameter('language', 'pt_BR')),
				bodyVariables: list,
				componentsRaw: String(ctx.getNodeParameter('componentsRaw', '')),
			}),
			readEnvelopeOpts(ctx),
		);
	});
};

// ---------------------------------------------------------------------------
// Interactive + Raw JSON
// ---------------------------------------------------------------------------

export type InteractiveType = 'button' | 'list' | 'cta_url';

export interface InteractiveParams {
	interactiveType: InteractiveType;
	body: string;
	header?: string;
	footer?: string;
	buttons?: Array<{ id: string; title: string }>;
	buttonText?: string;
	sections?: Array<{
		title?: string;
		rows: Array<{ id: string; title: string; description?: string }>;
	}>;
	ctaDisplayText?: string;
	ctaUrl?: string;
}

/** Maps to core.InteractiveContent (button | list | cta_url only). */
export function buildInteractiveBody(params: InteractiveParams): IDataObject {
	if (!params.body?.trim()) {
		throw new Error('body is required for an interactive message');
	}
	const base = compact({
		type: params.interactiveType,
		header: params.header,
		body: params.body,
		footer: params.footer,
	});
	switch (params.interactiveType) {
		case 'button':
			return {
				...base,
				buttons: (params.buttons ?? []).map((b) => ({ id: b.id, title: b.title })),
			};
		case 'list':
			return {
				...base,
				...compact({ button_text: params.buttonText }),
				sections: (params.sections ?? []).map((sec) =>
					compact({
						title: sec.title,
						rows: sec.rows.map((r) =>
							compact({ id: r.id, title: r.title, description: r.description }),
						),
					}),
				),
			};
		case 'cta_url':
			return {
				...base,
				...compact({ cta_display_text: params.ctaDisplayText, cta_url: params.ctaUrl }),
			};
		default:
			throw new Error(`Unsupported interactive type: ${String(params.interactiveType)}`);
	}
}

/** Parses the user's raw message JSON and overlays the envelope fields. */
export function buildRawMessageBody(params: {
	to: string;
	from?: string;
	clientReference?: string;
	json: string;
}): MessageBody {
	const parsed = parseRawJson(params.json, 'Message (JSON)');
	if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
		throw new Error('Message (JSON) must be a JSON object');
	}
	if (!params.to?.trim()) {
		throw new Error('to is required (recipient phone, E.164, e.g. +5511999999999)');
	}
	// Envelope fields are authoritative: the user's JSON can never supply them.
	const {
		channel: _channel,
		to: _to,
		from: _from,
		client_reference: _clientReference,
		...rest
	} = parsed as IDataObject;
	void [_channel, _to, _from, _clientReference];
	return {
		...rest,
		channel: 'whatsapp',
		to: params.to,
		...(isSet(params.from) ? { from: params.from } : {}),
		...(isSet(params.clientReference)
			? { client_reference: capClientReference(String(params.clientReference)) }
			: {}),
	} as MessageBody;
}

export const sendInteractivePreSend: PreSendAction = async function (
	this: IExecuteSingleFunctions,
	requestOptions: IHttpRequestOptions,
) {
	return assembleRequest.call(this, requestOptions, (ctx) => {
		const buttons = (ctx.getNodeParameter('buttons', {}) as IDataObject).button as
			| IDataObject[]
			| undefined;
		const sections = (ctx.getNodeParameter('sections', {}) as IDataObject).section as
			| IDataObject[]
			| undefined;
		return buildMessageEnvelope(
			'interactive',
			buildInteractiveBody({
				interactiveType: ctx.getNodeParameter('interactiveType', 'button') as InteractiveType,
				body: String(ctx.getNodeParameter('interactiveBody', '')),
				header: String(ctx.getNodeParameter('header', '')),
				footer: String(ctx.getNodeParameter('footer', '')),
				buttons: (buttons ?? []).map((b) => ({ id: String(b.id ?? ''), title: String(b.title ?? '') })),
				buttonText: String(ctx.getNodeParameter('buttonText', '')),
				sections: (sections ?? []).map((sec) => ({
					title: String(sec.title ?? ''),
					rows: (((sec.rows as IDataObject | undefined)?.row ?? []) as IDataObject[]).map((r) => ({
						id: String(r.id ?? ''),
						title: String(r.title ?? ''),
						description: String(r.description ?? ''),
					})),
				})),
				ctaDisplayText: String(ctx.getNodeParameter('ctaDisplayText', '')),
				ctaUrl: String(ctx.getNodeParameter('ctaUrl', '')),
			}),
			readEnvelopeOpts(ctx),
		);
	});
};

export const sendRawPreSend: PreSendAction = async function (
	this: IExecuteSingleFunctions,
	requestOptions: IHttpRequestOptions,
) {
	return assembleRequest.call(this, requestOptions, (ctx) =>
		buildRawMessageBody({
			...readEnvelopeOpts(ctx),
			json: String(ctx.getNodeParameter('rawJson', '')),
		}),
	);
};

// ---------------------------------------------------------------------------
// BSP HTTP error mapping (response errors; pre-send validation stays NodeOperationError)
// ---------------------------------------------------------------------------

export interface MappedBspError {
	message: string;
	description?: string;
}

/** Defense in depth: never let anything shaped like a Lídmo key reach an error. */
function redact(s: string): string {
	return s.replace(/lidmo_sk_\S*/gi, '[redacted]');
}

/**
 * BSP wraps errors as {"error":{"code","message"},"request_id"?}. Read the
 * nested envelope first, then fall back to a flat top-level {code,message}.
 */
function bodyField(body: unknown, key: 'code' | 'message'): string | undefined {
	if (!body || typeof body !== 'object') return undefined;
	const top = body as Record<string, unknown>;
	const nested = top.error;
	const candidates: unknown[] = [
		nested && typeof nested === 'object' ? (nested as Record<string, unknown>)[key] : undefined,
		top[key],
	];
	for (const v of candidates) {
		if (typeof v === 'string' && v.trim()) return redact(v);
	}
	return undefined;
}

export function mapBspError(statusCode: number, body: unknown): MappedBspError {
	const code = bodyField(body, 'code');
	const msg = bodyField(body, 'message');
	const description = code ? `Código: ${code}` : undefined;
	switch (statusCode) {
		case 402:
			return {
				message: 'Assinatura Lídmo suspensa — regularize o pagamento para voltar a enviar',
				description,
			};
		case 401:
		case 403:
			return {
				message: 'API key inválida ou não autorizado — confira a credencial Lídmo API',
				description,
			};
		case 400:
		case 422:
			return { message: msg ?? `Requisição inválida (HTTP ${statusCode})`, description };
		default:
			return { message: msg ?? `Erro da API Lídmo (HTTP ${statusCode})`, description };
	}
}

/**
 * postReceive hook. Requires the request to set ignoreHttpStatusErrors: true so
 * 4xx/5xx reach here instead of being thrown by the HTTP layer.
 */
export async function bspErrorPostReceive(
	this: IExecuteSingleFunctions,
	items: INodeExecutionData[],
	response: IN8nHttpFullResponse,
): Promise<INodeExecutionData[]> {
	if (response.statusCode < 400) return items;
	const mapped = mapBspError(response.statusCode, response.body);
	// Only status + sanitized code go into the error payload — never request headers/options.
	throw new NodeApiError(
		this.getNode(),
		{ statusCode: response.statusCode, code: bodyField(response.body, 'code') } as JsonObject,
		{
			message: mapped.message,
			description: mapped.description,
			httpCode: String(response.statusCode),
		},
	);
}
