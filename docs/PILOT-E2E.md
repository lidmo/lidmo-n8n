# Pilot E2E checklist

Manual validation against a real pilot tenant on a self-hosted n8n. Unit tests
cover the node logic; these items verify behavior that only exists at runtime.

## Pre-conditions

- [ ] `CONNECTOR_ENABLED=true` on the BSP.
- [ ] An API key (`lidmo_sk_...`) with a **non-empty role**.
- [ ] An **approved** WhatsApp template (for Send Template).
- [ ] A test contact that has messaged the number in the last 24h (for free-form sends) and one that has not (to see the window rejection).
- [ ] Node installed in self-hosted n8n (Community nodes > `n8n-nodes-lidmo`).

## Runtime-verification items

- [ ] **Base URL**: `preSend` sets `baseURL` correctly at runtime. Set Base URL with a trailing slash (`https://api-bsp.lidmo.app/`) and confirm requests hit `.../v1/...` with no double slash (trailing-slash normalization actually applies).
- [ ] **Nested fixedCollection**: in the real editor, Send Interactive > List > Sections > Rows can be added, saved, reopened and populated; the extracted body contains sections with their rows.
- [ ] **Error delivery**: `ignoreHttpStatusErrors` + `postReceive` actually deliver `{statusCode, body}` so `mapBspError` runs and a `NodeApiError` surfaces (not a raw HTTP-layer error), with the API key redacted.
- [ ] **Credential test**: saving the credential with a valid key passes; an invalid key fails.
- [ ] **Credential test route**: the test calls `GET /v1/assets` (not `/v1/business-profile`, which requires `?asset` and 422s for a valid key). Confirm a valid key returns 200 and the credential saves.
- [ ] **Credential test trailing-slash expression**: the test `baseURL` uses `={{$credentials.baseUrl.replace(/\/+$/, '')}}`. Confirm n8n evaluates the `.replace()` inside a declarative credential-test expression (a Base URL with a trailing slash still tests cleanly). If n8n does NOT evaluate it, strip the trailing slash in the Base URL field instead — production sends already normalize via `assembleRequest`.
- [ ] **Nested error detail**: trigger a real 422 from `/v1/messages` and confirm the surfaced `NodeApiError` carries the BSP `{error:{code,message}}` detail (not the generic fallback), with the API key redacted.

## Per-operation smoke

- [ ] Commerce Event > Order Created returns **202**.
- [ ] Commerce Event > Order Paid returns **202**.
- [ ] Commerce Event > Order Shipped returns **202**.
- [ ] Commerce Event > Cart Abandoned returns **202**.
- [ ] Message > Send Text succeeds (inside the 24h window); response returned.
- [ ] Message > Send Media succeeds (link and ID variants).
- [ ] Message > Send Template succeeds with an approved template and body variables.
- [ ] Message > Send Interactive succeeds for buttons, list and CTA URL.
- [ ] Message > Send (Raw JSON) succeeds.
- [ ] Re-send with the same Client Reference is idempotent.
- [ ] A **422** (e.g. malformed phone) shows the mapped validation message.
- [ ] A **402** (suspended tenant) shows the mapped "subscription suspended" message.
- [ ] A **401/403** (bad key) shows the mapped key/authorization message.
- [ ] Free-form send outside the 24h window is rejected by the server with a readable error.
