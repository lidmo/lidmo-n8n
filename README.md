# @lidmo/n8n-nodes-lidmo

n8n community node for the **Lídmo BSP API**. It lets n8n workflows send
WhatsApp messages and report commerce events (orders, abandoned carts) through
your Lídmo account.

> **Distribution (v1):** this package is for **self-hosted n8n** only, installed
> as a community node. It is **not** n8n-verified and is **not** available on
> n8n Cloud. Verification/Cloud submission is planned for a later version.

## External service disclosure

This node sends data to the Lídmo BSP API (default `https://api-bsp.lidmo.app`,
or the base URL you configure). Message recipients' phone numbers, message
content, and commerce-event payloads (buyer name, phone, email, CPF/CNPJ, order
items) leave your n8n instance and are processed by Lídmo, which relays
WhatsApp messages through Meta. Only use it with data you are allowed to share
with Lídmo and Meta. The node does not send telemetry anywhere else.

## Installation (self-hosted n8n)

1. In n8n go to **Instance settings > Community nodes** and select **Install**.
2. Enter the npm package name `@lidmo/n8n-nodes-lidmo` (optionally `@version`).
3. Accept the risk notice for unverified community nodes and select **Install**.

Alternatively, install manually in your n8n nodes directory and restart n8n:

```sh
npm i @lidmo/n8n-nodes-lidmo
```

## Credentials

Create a **Lídmo API** credential:

| Field | Value |
| --- | --- |
| API Key | Your key, format `lidmo_sk_...` (the key must carry a non-empty role) |
| Base URL | `https://api-bsp.lidmo.app` (default; override for other environments) |

The credential test calls `GET /v1/assets`. The key is sent as a
bearer credential and is redacted from any error message the node produces.

## Resources and operations

### Commerce Event

Reports a commerce event to Lídmo (`202 Accepted` on success). Requires
`CONNECTOR_ENABLED=true` on the BSP.

- **Order Created** (`order.created`)
- **Order Paid** (`order.paid`)
- **Order Shipped** (`order.shipped`)
- **Cart Abandoned** (`cart.abandoned`)

Fields: Source Event ID, Occurred At, Buyer (phone, name, CPF/CNPJ, email),
Order (checkout URL, currency, external ref, items with SKU/name/quantity/unit
price in cents, status, total in cents).

### Message

Common fields: **To**, optional **From**, optional **Client Reference**
(idempotency / echoed back in status updates).

- **Send Text**: body, preview URL toggle.
- **Send Media**: kind (audio, document, image, sticker, video), link or media
  ID, caption, filename.
- **Send Template**: template name, language, body variables, optional
  components JSON.
- **Send Interactive**: reply buttons, list (sections and rows), or CTA URL
  button; with body, header and footer.
- **Send (Raw JSON)**: supply the message JSON yourself.

## WhatsApp 24-hour window

**Free-form messages (text, media, interactive) can only be delivered inside
WhatsApp's 24-hour customer-service window**, i.e. within 24 hours of the
contact's last inbound message. Outside the window, only **approved templates**
(Send Template) can be sent. This is a Meta rule enforced by the server, not by
the node; a free-form send outside the window will be rejected.

## Error handling

Errors from the BSP surface as n8n node errors with a mapped message:

- **402**: Lídmo subscription suspended; settle payment to resume sending.
- **401 / 403**: invalid API key or not authorized; check the credential.
- **400 / 422**: validation error; the message from the API is shown.
- Other statuses: generic Lídmo API error with the HTTP status.

## Development

```sh
npm ci
npm run build
npm run lint
npm test
```

Releases are published to npm by `.github/workflows/publish.yml` when a GitHub
release is published (requires the `NPM_TOKEN` repository secret).

Before relying on a new build against a real tenant, run the
[pilot E2E checklist](docs/PILOT-E2E.md).

## License

MIT
