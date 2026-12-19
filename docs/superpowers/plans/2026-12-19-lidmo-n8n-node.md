# Lídmo n8n Community Node — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build and publish `n8n-nodes-lidmo`, a declarative-style n8n community node that lets n8n flows (a) emit commerce events to the Lídmo BSP connector and (b) send WhatsApp messages (text/media/template/interactive/raw) via the BSP.

**Architecture:** One TypeScript npm package, a NEW repo `lidmo-n8n`. A single declarative node (`Lidmo.node.ts`) with two resources — Commerce Event (→ `POST /v1/connector/events`) and Message (→ `POST /v1/messages`) — plus one credential (`LidmoApi`). All non-trivial body assembly and validation live in pure helper functions in `nodes/Lidmo/transport.ts`, called from the operations' `routing.send.preSend` hooks; those helpers are the unit-test surface. The node is a 100% client of the BSP's public `/v1` HTTP contract — no BSP code changes.

**Tech Stack:** TypeScript, `n8n-workflow` (peer dep), declarative node style (`routing`), Jest + ts-jest for unit tests, GitHub Actions for CI + npm publish. No runtime dependencies.

**Spec:** `docs/superpowers/specs/2026-12-18-lidmo-n8n-node-design.md` (lives in the lidmo-bsp repo; this plan and that spec travel together — read both).

## Global Constraints

- Package name `n8n-nodes-lidmo`; `package.json` MUST include keyword `n8n-community-node-package` and the `n8n` object `{ n8nNodesApiVersion: 1, credentials: ["dist/credentials/LidmoApi.credentials.js"], nodes: ["dist/nodes/Lidmo/Lidmo.node.js"] }`.
- **Declarative style only** (description + `routing`); no `execute()` method. Programmatic/trigger is out of scope (v2).
- Auth header EXACTLY `Authorization: Bearer {{$credentials.apiKey}}` (via `IAuthenticateGeneric`). Base URL comes from the credential field `baseUrl`, default `https://api-bsp.lidmo.app`.
- JSON field names sent to the BSP MUST match the spec §Contrato verbatim (snake_case: `source_event_id`, `cpf_cnpj`, `total_cents`, `unit_price_cents`, `checkout_url`, `preview_url`, `client_reference`, etc.).
- `channel` is always `"whatsapp"` (injected, not user-exposed) in v1. `source` is always `"n8n"` (injected) for Commerce Event.
- NEVER include the API key in any thrown error, `NodeApiError` message, or log.
- No runtime `dependencies` in `package.json` (keeps the door open to the verified program later; self-hosted is the v1 target).
- `client_reference` capped at 255 chars before send. `baseUrl` trailing slash normalized away.
- Tests are unit/mock against the HTTP contract. NO live end-to-end calls in CI (deferred to a manual pilot checklist).

## Review Focus

- **Missing `buyer.phone`** on a Commerce Event → server rejects 400; node must mark `phone` required in the UI AND propagate a readable error. → Task 3 tests.
- **Commerce Event validation error is generic** (`400 invalid_event`, no field name) → node surfaces the generic server message, does not fabricate a field. → Task 7 tests.
- **Send Media with neither or both of `link`/`id`** → node validates exactly one is set, before sending. → Task 4 tests.
- **Invalid raw JSON** ("Components raw JSON" or "Message (JSON)") → node throws a validation error before sending, never posts a malformed body. → Tasks 5 & 6 tests.
- **`client_reference` longer than 255** → node truncates to 255 before send. → Task 4 tests.
- **`baseUrl` with a trailing slash** → node normalizes so the final URL has no `//`. → Task 2 tests.
- **BSP 402 / 401 / 403** → specific messages ("assinatura do BSP suspensa" / "API key inválida"); API key never echoed. → Task 7 tests.

---

## Task 1: Repo scaffold, build, lint, CI skeleton

**Files:**
- Create: `package.json`, `tsconfig.json`, `.eslintrc.js`, `gulpfile.js` (icon copy), `jest.config.js`, `index.js`, `.gitignore`, `.github/workflows/ci.yml`
- Create: `nodes/Lidmo/Lidmo.node.ts` (minimal valid node — description with displayName/name/icon/group/version/inputs/outputs/credentials/requestDefaults and an empty `properties: []`)
- Create: `nodes/Lidmo/lidmo.svg` (placeholder icon)
- Test: `nodes/Lidmo/__tests__/build.test.ts` (trivial import test)

**Interfaces:**
- Produces: the package layout and `npm run build` / `npm run lint` / `npm test` scripts that every later task relies on. `requestDefaults.baseURL` = `={{$credentials.baseUrl}}`, headers `Accept`/`Content-Type: application/json`.

- [ ] **Step 1: Write the failing test** — `build.test.ts` imports `Lidmo` from `../Lidmo.node` and asserts `new Lidmo().description.name === 'lidmo'`.
- [ ] **Step 2: Run test, verify it fails** (`npm test`) — FAIL: cannot find module / not built.
- [ ] **Step 3: Scaffold the package.** Use the n8n declarative template layout (Context7 `/n8n-io/n8n-docs`, "build a declarative-style node"). `package.json`: name `n8n-nodes-lidmo`, keyword `n8n-community-node-package`, the `n8n` object (above), scripts `build` (tsc + gulp icons), `lint` (eslint, with `eslint-plugin-n8n-nodes-base`), `test` (jest), `files: ["dist"]`, `n8n-workflow` as peerDependency, no runtime deps. `Lidmo.node.ts`: minimal `INodeType` with `description` (displayName `Lídmo`, name `lidmo`, icon `file:lidmo.svg`, group `['transform']`, version `1`, `inputs`/`outputs` `[NodeConnectionTypes.Main]`, `credentials: [{ name: 'lidmoApi', required: true }]`, `requestDefaults` as above, `properties: []`).
- [ ] **Step 4: Run test + lint + build, verify green** (`npm run build && npm run lint && npm test`) — PASS, no lint errors.
- [ ] **Step 5: CI.** `.github/workflows/ci.yml` runs `npm ci`, `npm run lint`, `npm run build`, `npm test` on push/PR (Node LTS matrix per n8n's current requirement — confirm via Context7).
- [ ] **Step 6: Commit.** `feat: scaffold n8n-nodes-lidmo declarative node + CI`

---

## Task 2: Credential `LidmoApi` (apiKey + baseUrl + auth + test + baseUrl normalization)

**Files:**
- Create: `credentials/LidmoApi.credentials.ts`
- Create: `nodes/Lidmo/transport.ts` (start the helpers module)
- Test: `nodes/Lidmo/__tests__/transport.test.ts`

**Interfaces:**
- Consumes: scaffold from Task 1.
- Produces: credential name `lidmoApi`; fields `apiKey` (string, `typeOptions: { password: true }`) and `baseUrl` (string, default `https://api-bsp.lidmo.app`). `authenticate: IAuthenticateGeneric` header `Authorization: =Bearer {{$credentials.apiKey}}`. `test: ICredentialTestRequest` → `{ request: { baseURL: '={{$credentials.baseUrl}}', url: '/v1/business-profile' } }`. Exports `normalizeBaseUrl(u: string): string` from `transport.ts`.

- [ ] **Step 1: Write the failing test** for `normalizeBaseUrl`:
```ts
test('normalizeBaseUrl strips a single trailing slash', () => {
  expect(normalizeBaseUrl('https://api-bsp.lidmo.app/')).toBe('https://api-bsp.lidmo.app');
});
test('normalizeBaseUrl leaves a clean url unchanged', () => {
  expect(normalizeBaseUrl('https://api-bsp.lidmo.app')).toBe('https://api-bsp.lidmo.app');
});
```
- [ ] **Step 2: Run, verify fail** — `normalizeBaseUrl` not defined.
- [ ] **Step 3: Implement `normalizeBaseUrl(u: string): string`** in `transport.ts` (`u.replace(/\/+$/, '')`). Create `LidmoApi.credentials.ts` per the Interfaces block (Context7 reference: credentials-files `authenticate` + `test`). The credential-test route `/v1/business-profile` is a cheap authenticated GET confirmed to exist in the BSP; the builder may swap to `/v1/assets` or `/me` if lighter — any 200-on-valid-key authenticated GET is acceptable.
- [ ] **Step 4: Run test + build + lint, verify green.**
- [ ] **Step 5: Commit.** `feat(cred): LidmoApi credential (bearer apiKey + baseUrl + test)`

---

## Task 3: Commerce Event resource (4 operations → `/v1/connector/events`)

**Files:**
- Modify: `nodes/Lidmo/Lidmo.node.ts` (add Resource property; add Commerce Event operations + fields)
- Modify: `nodes/Lidmo/transport.ts` (add `buildConnectorEvent`)
- Test: `nodes/Lidmo/__tests__/connector.test.ts`

**Interfaces:**
- Consumes: scaffold (Task 1), `requestDefaults` base URL.
- Produces: `buildConnectorEvent(op: 'order.created'|'order.paid'|'order.shipped'|'cart.abandoned', params: ConnectorEventParams): ConnectorEventBody`. `ConnectorEventBody` matches spec §Contrato Commerce Event. The `Resource` options property (`resource` ∈ `commerceEvent` | `message`) is created here and reused by Task 4+.

- [ ] **Step 1: Write failing tests** in `connector.test.ts` — one per operation plus phone handling. Exact expected body for `order.created`:
```ts
test('buildConnectorEvent(order.created) maps to the BSP contract', () => {
  const body = buildConnectorEvent('order.created', {
    sourceEventId: 'o-123', occurredAt: '2026-12-19T12:00:00Z',
    buyer: { phone: '+5511999999999', name: 'Ana', cpfCnpj: '', email: 'ana@x.com' },
    order: { externalRef: 'o-123', status: 'paid', currency: 'BRL', totalCents: 9990,
             items: [{ sku: 'A1', name: 'Item', qty: 2, unitPriceCents: 4995 }],
             checkoutUrl: 'https://loja/x' },
  });
  expect(body).toEqual({
    type: 'order.created', source: 'n8n', source_event_id: 'o-123',
    occurred_at: '2026-12-19T12:00:00Z',
    buyer: { phone: '+5511999999999', name: 'Ana', email: 'ana@x.com' }, // empty cpf_cnpj omitted
    order: { external_ref: 'o-123', status: 'paid', currency: 'BRL', total_cents: 9990,
             items: [{ sku: 'A1', name: 'Item', qty: 2, unit_price_cents: 4995 }],
             checkout_url: 'https://loja/x' },
  });
});
test('buildConnectorEvent throws when buyer.phone is empty', () => {
  expect(() => buildConnectorEvent('order.paid', { sourceEventId: 'x', buyer: { phone: '' }, order: { externalRef: 'x', totalCents: 1 } }))
    .toThrow(/phone/i);
});
```
Add analogous one-line type assertions for `order.paid`, `order.shipped`, `cart.abandoned` (same shape, different `type`).
- [ ] **Step 2: Run, verify fail.**
- [ ] **Step 3: Implement `buildConnectorEvent`** in `transport.ts`: assemble the body with snake_case keys; inject `source: 'n8n'`; omit empty-string optional fields (`name`, `cpf_cnpj`, `email`, `status`, `currency`, `checkout_url`, `items`); throw `NodeOperationError`-style error if `buyer.phone` is empty. Add the node properties: `Resource` (options: Commerce Event, Message); `Operation` (shown when `resource=commerceEvent`): Order Created/Paid/Shipped/Cart Abandoned, each with `routing.request.method='POST'`, `url='/v1/connector/events'`, and `routing.send.preSend` calling a wrapper that reads the node params and sets `requestOptions.body = buildConnectorEvent(op, params)`. Fields: `source_event_id` (string, default `={{$json.id}}`, editable), `occurred_at` (string, default `={{$now}}`), Buyer collection (`phone` required, `name`/`cpf_cnpj`/`email` optional), Order collection (`external_ref`, `status`, `currency` default `BRL`, `total_cents` number, `items` fixedCollection of `{sku,name,qty,unit_price_cents}`, `checkout_url`).
- [ ] **Step 4: Run test + build + lint, verify green.**
- [ ] **Step 5: Commit.** `feat(node): Commerce Event resource → /v1/connector/events`

---

## Task 4: Message resource — common envelope + Send Text + Send Media

**Files:**
- Modify: `nodes/Lidmo/Lidmo.node.ts` (Message operations: Send Text, Send Media; common fields)
- Modify: `nodes/Lidmo/transport.ts` (add `capClientReference`, `buildMessageEnvelope`, `validateMediaLinkXorId`, `buildTextBody`, `buildMediaBody`)
- Test: `nodes/Lidmo/__tests__/message-basic.test.ts`

**Interfaces:**
- Consumes: `Resource` property (Task 3), `normalizeBaseUrl` (Task 2).
- Produces:
  - `capClientReference(s: string): string` (truncate to 255).
  - `buildMessageEnvelope(type: string, sub: object, opts: { to: string; from?: string; clientReference?: string }): MessageBody` → `{ channel:'whatsapp', to, type, [type]: sub, from?, client_reference? }` (omit empty `from`; cap + omit empty `client_reference`).
  - `buildTextBody(params): { body: string; preview_url?: boolean }`, `buildMediaBody(params): { kind; link?; id?; caption?; filename? }`. `validateMediaLinkXorId(link?: string, id?: string): void` (throws unless exactly one set). These are the assembly surface reused by Tasks 5–6.

- [ ] **Step 1: Write failing tests** in `message-basic.test.ts`:
```ts
test('capClientReference truncates to 255', () => {
  expect(capClientReference('x'.repeat(300)).length).toBe(255);
});
test('buildMessageEnvelope assembles text', () => {
  expect(buildMessageEnvelope('text', { body: 'hi' }, { to: '+55119', clientReference: 'r1' }))
    .toEqual({ channel: 'whatsapp', to: '+55119', type: 'text', text: { body: 'hi' }, client_reference: 'r1' });
});
test('buildMediaBody requires exactly one of link/id', () => {
  expect(() => validateMediaLinkXorId('', '')).toThrow(/link.*id|exactly one/i);
  expect(() => validateMediaLinkXorId('http://a', 'id1')).toThrow();
  expect(() => validateMediaLinkXorId('http://a', '')).not.toThrow();
});
test('buildMediaBody maps kind + caption + filename', () => {
  expect(buildMediaBody({ kind: 'document', link: 'http://a/f.pdf', filename: 'f.pdf' }))
    .toEqual({ kind: 'document', link: 'http://a/f.pdf', filename: 'f.pdf' });
});
```
- [ ] **Step 2: Run, verify fail.**
- [ ] **Step 3: Implement** the five helpers in `transport.ts` (omit empty optional keys; `from` omitted when empty; `client_reference` capped then omitted when empty). Add Message operations `Send Text` (`type:text`; fields: `body` required, `preview_url` boolean) and `Send Media` (`type:media`; fields: `kind` options [image,video,document,audio,sticker], `link`, `id`, `caption`, `filename`; preSend calls `validateMediaLinkXorId` then `buildMediaBody`). Add the common Message fields shown for `resource=message`: `to` (required), `from` (optional), `client_reference` (optional). Each operation's `routing.request` = POST `/v1/messages`; `preSend` builds `requestOptions.body = buildMessageEnvelope(type, sub, {to,from,clientReference})`.
- [ ] **Step 4: Run test + build + lint, verify green.**
- [ ] **Step 5: Commit.** `feat(node): Message resource — Send Text + Send Media`

---

## Task 5: Message resource — Send Template

**Files:**
- Modify: `nodes/Lidmo/Lidmo.node.ts` (Send Template operation + fields)
- Modify: `nodes/Lidmo/transport.ts` (add `buildTemplateContent`, `parseRawJson`)
- Test: `nodes/Lidmo/__tests__/message-template.test.ts`

**Interfaces:**
- Consumes: `buildMessageEnvelope` (Task 4).
- Produces: `buildTemplateContent(params: { name; language; bodyVariables?: string[]; componentsRaw?: string }): TemplateContent`. `parseRawJson(s: string, fieldLabel: string): unknown` (throws a readable error on invalid JSON).

- [ ] **Step 1: Write failing tests** in `message-template.test.ts`:
```ts
test('buildTemplateContent maps body variables to a body component', () => {
  expect(buildTemplateContent({ name: 'order_update', language: 'pt_BR', bodyVariables: ['Ana', '#123'] }))
    .toEqual({ name: 'order_update', language: 'pt_BR', components: [
      { type: 'body', parameters: [ { type: 'text', text: 'Ana' }, { type: 'text', text: '#123' } ] } ] });
});
test('buildTemplateContent with no variables omits components', () => {
  expect(buildTemplateContent({ name: 'hello', language: 'pt_BR' }))
    .toEqual({ name: 'hello', language: 'pt_BR' });
});
test('buildTemplateContent raw components override the simple builder', () => {
  const raw = '[{"type":"header","parameters":[{"type":"image","image":{"link":"http://a"}}]}]';
  expect(buildTemplateContent({ name: 'h', language: 'pt_BR', bodyVariables: ['ignored'], componentsRaw: raw }).components)
    .toEqual(JSON.parse(raw));
});
test('parseRawJson throws a readable error on invalid JSON', () => {
  expect(() => parseRawJson('{not json', 'Components (JSON)')).toThrow(/Components \(JSON\)/);
});
```
- [ ] **Step 2: Run, verify fail.**
- [ ] **Step 3: Implement** `buildTemplateContent`: if `componentsRaw` is non-empty, `components = parseRawJson(componentsRaw, 'Components (JSON)')` (array); else if `bodyVariables?.length`, build one `{type:'body', parameters:[{type:'text',text:v}...]}`; else omit `components`. Add the Send Template operation (`type:template`): fields `name`, `language` (default `pt_BR`), `bodyVariables` (fixedCollection/string list), `componentsRaw` (string, JSON). preSend → `buildMessageEnvelope('template', buildTemplateContent(params), envelopeOpts)`.
- [ ] **Step 4: Run test + build + lint, verify green.**
- [ ] **Step 5: Commit.** `feat(node): Message resource — Send Template`

---

## Task 6: Message resource — Send Interactive + Send (Raw JSON)

**Files:**
- Modify: `nodes/Lidmo/Lidmo.node.ts` (Send Interactive + Send Raw operations)
- Modify: `nodes/Lidmo/transport.ts` (add `buildInteractiveBody`, `buildRawMessageBody`)
- Test: `nodes/Lidmo/__tests__/message-interactive.test.ts`

**Interfaces:**
- Consumes: `buildMessageEnvelope`, `parseRawJson`.
- Produces: `buildInteractiveBody(params): InteractiveContent`; `buildRawMessageBody(params: { to; from?; clientReference?; json: string }): MessageBody` (parses JSON, injects `channel:'whatsapp'`, merges `to`/`from`/`client_reference`, caps client_reference).

- [ ] **Step 1: Write failing tests** in `message-interactive.test.ts`:
```ts
test('buildInteractiveBody (button) maps body + reply buttons', () => {
  expect(buildInteractiveBody({ interactiveType: 'button', body: 'Choose', buttons: ['Yes', 'No'] }))
    .toEqual({ type: 'button', body: 'Choose', buttons: ['Yes', 'No'] }); // exact button shape per core.ReplyButton — builder confirms
});
test('buildInteractiveBody (cta_url) maps display text + url', () => {
  expect(buildInteractiveBody({ interactiveType: 'cta_url', body: 'Open', ctaDisplayText: 'Go', ctaUrl: 'http://a' }))
    .toEqual({ type: 'cta_url', body: 'Open', cta_display_text: 'Go', cta_url: 'http://a' });
});
test('buildRawMessageBody parses JSON and injects channel + to', () => {
  expect(buildRawMessageBody({ to: '+55119', json: '{"type":"reaction","reaction":{"message_id":"m1","emoji":"👍"}}' }))
    .toEqual({ channel: 'whatsapp', to: '+55119', type: 'reaction', reaction: { message_id: 'm1', emoji: '👍' } });
});
test('buildRawMessageBody throws on invalid JSON', () => {
  expect(() => buildRawMessageBody({ to: 'x', json: 'nope' })).toThrow(/Message \(JSON\)/);
});
```
- [ ] **Step 2: Run, verify fail.**
- [ ] **Step 3: Implement.** `buildInteractiveBody`: map `interactiveType`→`type`, `body` required, optional `header`/`footer`, and per-type `buttons` (button), `sections`+`button_text` (list), `cta_display_text`+`cta_url` (cta_url); omit empty keys. Confirm `buttons`/`sections` element shape against `core.ReplyButton`/`core.ListSection` in the BSP (`internal/core/message.go`) — flow/product/catalog are NOT exposed here (Raw JSON covers them). `buildRawMessageBody`: `parseRawJson(json, 'Message (JSON)')` → object, set `channel:'whatsapp'`, `to`, optional `from`, capped `client_reference`. Add the two operations; preSend wires the helpers.
- [ ] **Step 4: Run test + build + lint, verify green.**
- [ ] **Step 5: Commit.** `feat(node): Message resource — Send Interactive + Send Raw JSON`

---

## Task 7: Error mapping (BSP status → NodeApiError, no key leak)

**Files:**
- Modify: `nodes/Lidmo/transport.ts` (add `mapBspError`)
- Modify: `nodes/Lidmo/Lidmo.node.ts` (wire `mapBspError` into each operation's `routing.output.postReceive` / error handling, or a shared `errorHandler`)
- Test: `nodes/Lidmo/__tests__/errors.test.ts`

**Interfaces:**
- Consumes: all operations.
- Produces: `mapBspError(statusCode: number, body: unknown): { message: string; description?: string }` — the message factory the node uses to build its `NodeApiError`.

- [ ] **Step 1: Write failing tests** in `errors.test.ts`:
```ts
test('402 → subscription suspended', () => {
  expect(mapBspError(402, { code: 'billing_suspended', message: 'x' }).message).toMatch(/assinatura.*suspensa/i);
});
test('401/403 → invalid key, without echoing the key', () => {
  const m = mapBspError(401, { code: 'unauthorized' }).message;
  expect(m).toMatch(/API key inválida|não autorizado/i);
  expect(m).not.toMatch(/lidmo_sk_/);
});
test('connector 400 generic → surfaces the server message as-is', () => {
  expect(mapBspError(400, { code: 'invalid_event', message: 'event failed validation' }).message)
    .toMatch(/event failed validation|inválid/i);
});
test('422 → surfaces {code,message} detail', () => {
  expect(mapBspError(422, { code: 'invalid_template', message: 'template not approved' }).message)
    .toMatch(/template not approved/i);
});
```
- [ ] **Step 2: Run, verify fail.**
- [ ] **Step 3: Implement `mapBspError`** (switch on statusCode; use `body.message`/`body.code` when present; fixed friendly strings for 402/401/403; generic passthrough for 400/422; default fallback). Ensure NO branch includes credential material. Wire it so failed requests produce a `NodeApiError` built from `mapBspError` (declarative error handling — confirm the current hook via Context7, e.g. `routing.output` error handling or node-level `errorHandler`).
- [ ] **Step 4: Run test + build + lint, verify green.**
- [ ] **Step 5: Commit.** `feat(node): map BSP errors to NodeApiError without leaking the key`

---

## Task 8: README, manual E2E checklist, npm publish workflow

**Files:**
- Create: `README.md`, `docs/e2e-pilot-checklist.md`, `.github/workflows/publish.yml`, `LICENSE` (MIT)
- Modify: `package.json` (repository URL, author, homepage)

**Interfaces:**
- Consumes: the finished node + credential.

- [ ] **Step 1:** Write `README.md`: what it is, install (self-hosted community node), the credential setup (`lidmo_sk_` + base URL), the two resources with each operation's fields, an **external-service disclosure** (calls the Lídmo BSP; same spirit as `lidmo-wp`'s readme), and a note that **text/media/interactive only send inside WhatsApp's 24h customer-service window — outside it, use a template** (Meta rule, enforced by the server, not the node).
- [ ] **Step 2:** Write `docs/e2e-pilot-checklist.md`: the manual steps to validate against a real pilot tenant once it exists — `CONNECTOR_ENABLED=true`, an API key minted with a non-empty project role, an approved template; one check per operation (expected 202/response). This is the deferred live validation.
- [ ] **Step 3:** `publish.yml`: on GitHub release, `npm ci` → `npm run build` → `npm test` → `npm publish --access public` using an `NPM_TOKEN` secret (mirror the `lidmo-wp` release pipeline shape). Document that the maintainer adds `NPM_TOKEN` as a repo secret (ops, not code).
- [ ] **Step 4:** Fill `package.json` repository/author/homepage for the `lidmo-n8n` repo. Run `npm run build && npm run lint && npm test` — all green.
- [ ] **Step 5: Commit.** `docs+ci: README, pilot E2E checklist, npm publish workflow`

---

## Notes left to the builder
- Confirm the exact current n8n scaffold details via Context7 `/n8n-io/n8n-docs` at build time: `routing.send.preSend` signature, how declarative nodes surface request errors as `NodeApiError`, the Node LTS version in CI, and the `eslint-plugin-n8n-nodes-base` ruleset. The plan's helper/test design is stable regardless; only the wiring syntax is version-sensitive.
- Confirm `core.ReplyButton` / `core.ListSection` element shapes in `internal/core/message.go` before finalizing `buildInteractiveBody`'s button/section mapping.
- The credential-test route (`/v1/business-profile`) may be swapped for any lighter authenticated GET that 200s on a valid key.
