# lidmo-n8n — Contexto do Repositório

> Community node do **n8n self-hosted** (MIT, TypeScript). Pacote npm:
> **`@lidmo/n8n-nodes-lidmo`** v0.1.0 (`publishConfig.access: public`).

## Estado real (2026-12-22)

- Branch atual: **`feature/node-v1`** (em `origin`, ainda **não mergeada** na
  `main`). Não é n8n-verified / n8n Cloud.
- **Drift conhecido no `README.md`:** ainda referencia `n8n-nodes-lidmo` sem o
  escopo `@lidmo/` definido em `package.json`.
- Release npm via `.github/workflows/publish.yml` em GitHub Release (exige
  secret `NPM_TOKEN`). Checklist pré-piloto em `docs/PILOT-E2E.md`.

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

- Ao mergear `feature/node-v1` ou publicar no npm, atualize
  `../lidmo-bsp/docs/delivery-plan.md` (§19) e
  `../lidmo-bsp/docs/integration-channels-map.md`.
- `CLAUDE.md` contém apenas `@AGENTS.md`; edite sempre este arquivo.
