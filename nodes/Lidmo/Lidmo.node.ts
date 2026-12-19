import {
	NodeConnectionTypes,
	type INodeProperties,
	type INodePropertyOptions,
	type INodeType,
	type INodeTypeDescription,
} from 'n8n-workflow';
import {
	connectorEventPreSend,
	sendMediaPreSend,
	sendTemplatePreSend,
	sendTextPreSend,
	type ConnectorEventType,
} from './transport';

const commerceOp = (
	name: string,
	value: string,
	type: ConnectorEventType,
	description: string,
): INodePropertyOptions => ({
	name,
	value,
	description,
	action: name,
	routing: {
		request: { method: 'POST', url: '/v1/connector/events' },
		send: { preSend: [connectorEventPreSend(type)] },
	},
});

const showCommerce = { show: { resource: ['commerceEvent'] } };

const commerceProperties: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: showCommerce,
		options: [
			commerceOp('Order Created', 'orderCreated', 'order.created', 'An order was created'),
			commerceOp('Order Paid', 'orderPaid', 'order.paid', 'An order was paid'),
			commerceOp('Order Shipped', 'orderShipped', 'order.shipped', 'An order was shipped'),
			commerceOp('Cart Abandoned', 'cartAbandoned', 'cart.abandoned', 'A cart was abandoned'),
		],
		default: 'orderCreated',
	},
	{
		displayName: 'Source Event ID',
		name: 'sourceEventId',
		type: 'string',
		default: '={{$json.id}}',
		required: true,
		displayOptions: showCommerce,
		description: 'Unique ID of the event in your store; used by Lídmo for idempotency',
	},
	{
		displayName: 'Occurred At',
		name: 'occurredAt',
		type: 'string',
		default: '={{$now}}',
		displayOptions: showCommerce,
		description: 'When the event happened (ISO 8601)',
	},
	{
		displayName: 'Buyer',
		name: 'buyer',
		type: 'collection',
		placeholder: 'Add Buyer Field',
		default: { phone: '' },
		displayOptions: showCommerce,
		options: [
			{
				displayName: 'Phone',
				name: 'phone',
				type: 'string',
				default: '',
				placeholder: '+5511999999999',
				description: 'Buyer phone in E.164 format (required; the node errors when empty)',
			},
			{ displayName: 'Name', name: 'name', type: 'string', default: '' },
			{ displayName: 'CPF/CNPJ', name: 'cpfCnpj', type: 'string', default: '' },
			{ displayName: 'Email', name: 'email', type: 'string', default: '', placeholder: 'name@email.com' },
		],
	},
	{
		displayName: 'Order',
		name: 'order',
		type: 'collection',
		placeholder: 'Add Order Field',
		default: {},
		displayOptions: showCommerce,
		options: [
			{ displayName: 'Checkout URL', name: 'checkoutUrl', type: 'string', default: '' },
			{ displayName: 'Currency', name: 'currency', type: 'string', default: 'BRL' },
			{ displayName: 'External Ref', name: 'externalRef', type: 'string', default: '' },
			{
				displayName: 'Items',
				name: 'items',
				type: 'fixedCollection',
				typeOptions: { multipleValues: true },
				placeholder: 'Add Item',
				default: {},
				options: [
					{
						displayName: 'Item',
						name: 'item',
						values: [
							{ displayName: 'SKU', name: 'sku', type: 'string', default: '' },
							{ displayName: 'Name', name: 'name', type: 'string', default: '' },
							{ displayName: 'Quantity', name: 'qty', type: 'number', default: 1 },
							{
								displayName: 'Unit Price (Cents)',
								name: 'unitPriceCents',
								type: 'number',
								default: 0,
							},
						],
					},
				],
			},
			{ displayName: 'Status', name: 'status', type: 'string', default: '' },
			{ displayName: 'Total (Cents)', name: 'totalCents', type: 'number', default: 0 },
		],
	},
];

const showMessage = { show: { resource: ['message'] } };
const showSendText = { show: { resource: ['message'], operation: ['sendText'] } };
const showSendTemplate = { show: { resource: ['message'], operation: ['sendTemplate'] } };
const showSendMedia = { show: { resource: ['message'], operation: ['sendMedia'] } };

const messageProperties: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: showMessage,
		options: [
			{
				name: 'Send Text',
				value: 'sendText',
				description: 'Send a free-form text message',
				action: 'Send a text message',
				routing: {
					request: { method: 'POST', url: '/v1/messages' },
					send: { preSend: [sendTextPreSend] },
				},
			},
			{
				name: 'Send Media',
				value: 'sendMedia',
				description: 'Send an image, video, document, audio or sticker',
				action: 'Send a media message',
				routing: {
					request: { method: 'POST', url: '/v1/messages' },
					send: { preSend: [sendMediaPreSend] },
				},
			},
			{
				name: 'Send Template',
				value: 'sendTemplate',
				description: 'Send an approved WhatsApp template message',
				action: 'Send a template message',
				routing: {
					request: { method: 'POST', url: '/v1/messages' },
					send: { preSend: [sendTemplatePreSend] },
				},
			},
		],
		default: 'sendText',
	},
	{
		displayName: 'To',
		name: 'to',
		type: 'string',
		default: '',
		required: true,
		placeholder: '+5511999999999',
		displayOptions: showMessage,
		description: 'Recipient phone in E.164 format',
	},
	{
		displayName: 'From',
		name: 'from',
		type: 'string',
		default: '',
		displayOptions: showMessage,
		description: 'Optional sender phone number; leave empty to use the tenant default',
	},
	{
		displayName: 'Client Reference',
		name: 'clientReference',
		type: 'string',
		default: '',
		displayOptions: showMessage,
		description:
			'Optional idempotency key (max 255 characters); echoed back in message status events',
	},
	{
		displayName: 'Body',
		name: 'body',
		type: 'string',
		typeOptions: { rows: 4 },
		default: '',
		required: true,
		displayOptions: showSendText,
		description: 'Text of the message',
	},
	{
		displayName: 'Preview URL',
		name: 'previewUrl',
		type: 'boolean',
		default: false,
		displayOptions: showSendText,
		description: 'Whether WhatsApp should render a link preview for URLs in the body',
	},
	{
		displayName: 'Kind',
		name: 'kind',
		type: 'options',
		options: [
			{ name: 'Audio', value: 'audio' },
			{ name: 'Document', value: 'document' },
			{ name: 'Image', value: 'image' },
			{ name: 'Sticker', value: 'sticker' },
			{ name: 'Video', value: 'video' },
		],
		default: 'image',
		displayOptions: showSendMedia,
		description: 'Type of media to send',
	},
	{
		displayName: 'Link',
		name: 'link',
		type: 'string',
		default: '',
		displayOptions: showSendMedia,
		description: 'Public URL of the media. Set exactly one of Link or ID (enforced at runtime).',
	},
	{
		displayName: 'ID',
		name: 'id',
		type: 'string',
		default: '',
		displayOptions: showSendMedia,
		description: 'ID of previously uploaded media. Set exactly one of Link or ID (enforced at runtime).',
	},
	{
		displayName: 'Caption',
		name: 'caption',
		type: 'string',
		default: '',
		displayOptions: showSendMedia,
		description: 'Optional caption (image, video and document)',
	},
	{
		displayName: 'Filename',
		name: 'filename',
		type: 'string',
		default: '',
		displayOptions: showSendMedia,
		description: 'Optional filename (document)',
	},
	{
		displayName: 'Template Name',
		name: 'name',
		type: 'string',
		default: '',
		required: true,
		displayOptions: showSendTemplate,
		description: 'Name of the approved template',
	},
	{
		displayName: 'Language',
		name: 'language',
		type: 'string',
		default: 'pt_BR',
		required: true,
		displayOptions: showSendTemplate,
		description: 'Template language code, e.g. pt_BR',
	},
	{
		displayName: 'Body Variables',
		name: 'bodyVariables',
		type: 'fixedCollection',
		typeOptions: { multipleValues: true },
		placeholder: 'Add Variable',
		default: {},
		displayOptions: showSendTemplate,
		description: 'Values for the body placeholders, in order ({{1}}, {{2}}, ...)',
		options: [
			{
				displayName: 'Variable',
				name: 'variable',
				values: [{ displayName: 'Value', name: 'value', type: 'string', default: '' }],
			},
		],
	},
	{
		displayName: 'Components (JSON)',
		name: 'componentsRaw',
		type: 'string',
		typeOptions: { rows: 4 },
		default: '',
		displayOptions: showSendTemplate,
		description:
			'Optional raw components array (header, buttons, ...). When set, it overrides Body Variables.',
	},
];

export class Lidmo implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Lídmo',
		name: 'lidmo',
		icon: 'file:lidmo.svg',
		group: ['transform'],
		version: 1,
		subtitle: '={{$parameter["resource"] + ($parameter["operation"] ? ": " + $parameter["operation"] : "")}}',
		description: 'Interact with the Lídmo BSP API',
		defaults: {
			name: 'Lídmo',
		},
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		credentials: [
			{
				name: 'lidmoApi',
				required: true,
			},
		],
		requestDefaults: {
			baseURL: '={{$credentials.baseUrl}}',
			headers: {
				Accept: 'application/json',
				'Content-Type': 'application/json',
			},
		},
		properties: [
			{
				displayName: 'Resource',
				name: 'resource',
				type: 'options',
				noDataExpression: true,
				options: [
					{ name: 'Commerce Event', value: 'commerceEvent' },
					{ name: 'Message', value: 'message' },
				],
				default: 'commerceEvent',
			},
			...commerceProperties,
			...messageProperties,
		],
	};
}
