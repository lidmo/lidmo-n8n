# lidmo-n8n — Contexto do Repositório

> Community node do **n8n self-hosted** (MIT, TypeScript). Pacote npm:
> **`@lidmo/n8n-nodes-lidmo`** v0.1.0 (`publishConfig.access: public`).

## Estado real (2026-12-29)

- **`main` (PR #1 mergeado em 2026-12-22, CI Node 20/22/24 verde).** Ainda
  não é n8n-verified / n8n Cloud.
- **`@lidmo/n8n-nodes-lidmo@0.1.0` publicado no npm** (2026-12-28, dist-tag
  `latest`, com provenance/attestations). O escopo `@lidmo` tem **staged
  publishing** obrigatório: cada release fica em stage e exige aprovação com
  2FA antes de ir ao ar.
- `README.md` alinhado ao escopo `@lidmo/` (drift resolvido em `d6c5e3a`).
- Release npm via `.github/workflows/publish.yml` em GitHub Release
  (`npm publish --access public --provenance`, `NODE_AUTH_TOKEN` ← secret
  `NPM_TOKEN`, `id-token: write`). Secret `NPM_TOKEN` expira **2027-01-04** →
  **migrar para Trusted Publishing (OIDC)** antes disso. Checklist pré-piloto
  em `docs/PILOT-E2E.md`.

## Contrato com o `lidmo-bsp`

- Credencial (`lidmo_sk_`) testada via `GET /v1/assets` (base URL default
  `https://api-bsp.lidmo.app`).
- **Commerce Event:** `POST /v1/connector/events` (exige `CONNECTOR_ENABLED=true`
  no BSP): `order.created`, `order.paid`, `order.shipped`, `cart.abandoned`.
- **Message:** `POST /v1/messages` (`text`, `media`, `template`, `interactive`,
  `raw`), com suporte a `from` e `client_reference`.

## Comandos

```bash
npm ci --ignore-scripts  # evita build nativo do isolated-vm
npm run build            # tsc && gulp build:icons
npm run lint             # eslint nodes credentials package.json
npm test                 # jest
```

## Manutenção

- Ao publicar release/npm ou alterar contratos/operações, atualize
  `../lidmo-bsp/docs/delivery-plan.md` (§19) e
  `../lidmo-bsp/docs/integration-channels-map.md`.
- `CLAUDE.md` contém apenas `@AGENTS.md`; edite sempre este arquivo.
