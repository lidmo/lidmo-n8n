# Lídmo n8n Community Node — Design

> Criado: 2026-12-18. Design do **community node do n8n** (`n8n-nodes-lidmo`),
> o terceiro canal de distribuição do backlog
> ([`../../integration-channels-map.md`](../../integration-channels-map.md) #3 —
> "prova da API-conector"). Adapter **fino** sobre a API pública do BSP; consome
> o contrato do `connector-core`
> ([`2026-12-17-connector-core-design.md`](2026-12-17-connector-core-design.md)),
> que já está **construído e no ar** (`POST /v1/connector/events` montado em
> `internal/api/router.go:166`, atrás de API key + flag `CONNECTOR_ENABLED`).
> **Nada é construído até este doc ser aprovado.**

## Intenção e porquê

O gargalo da Lídmo é **distribuição**. O n8n é um ecossistema de automação sem
portão de publicação (community node = `npm publish`, sem revisão obrigatória).
Publicar a Lídmo como node posiciona a marca como **infraestrutura** de WhatsApp+Pix
dentro dos fluxos que agências e lojistas técnicos já montam — e serve de **banco
de prova barato** do contrato `connector-core` antes dos canais de volume.

Cada uso do node dispara os use cases já monetizados do BSP (mensagem/Pix via broker).
O node **não** tem lógica de negócio: mapeia a entrada do fluxo para o contrato HTTP
do BSP e posta. A reação (qual template, se cobra Pix) é decidida pelo servidor por
regras do tenant (v1 = defaults hardcoded).

## Goals

- Um pacote npm `n8n-nodes-lidmo` (TypeScript) instalável como **community node**.
- Uma **credencial "Lídmo API"**: API key `lidmo_sk_` + base URL (default
  `https://api-bsp.lidmo.app`), com **teste de credencial**.
- Um **node de ação** (estilo *declarative*, ideal para REST) com **duas resources**:
  1. **Commerce Event** → `POST /v1/connector/events` (o "mesmo trabalho do WP":
     evento da loja → BSP reage com WhatsApp+Pix). Operações por tipo de evento.
  2. **Message** → `POST /v1/messages` (envio WhatsApp: **texto, mídia, template e
     interativo**, + escape hatch raw JSON; decisão do usuário 2026-12-18, ampliada
     de "só template" para cobrir a janela de atendimento de 24h).
- Campos de entrada mapeiam 1:1 para o contrato do BSP; valores vêm de expressões
  n8n (saída de nodes anteriores).
- Publicável sem portão; alvo secundário: selo *verified* do n8n (opcional, pós-v1).

## Non-goals (v1)

- **Trigger node** (Lídmo *emitindo* eventos para o n8n — status de entrega,
  mensagem recebida). Exige node programático + registro de webhook e é um projeto
  à parte. Decisão do usuário (2026-12-18): **fora do v1** (decisão A adiada).
- **Alcance n8n Cloud / selo *verified***. Decisão do usuário (2026-12-18): v1 é
  **self-hosted only** — community node publicado no npm, sem portão. A submissão ao
  programa verified (sem deps de runtime, regras de naming/eslint, review da n8n)
  fica para **v2**.
- **location / reaction / contacts** como operações dedicadas no v1. Existem no
  `/v1/messages` mas são de baixo valor para messaging de comércio; ficam acessíveis
  via a operação **Send (Raw JSON)** no v1 e podem virar operações próprias no v2.
- Qualquer mudança no `lidmo-bsp`. O contrato já existe; o node é 100% cliente.
- Provisionar/aprovar templates ou conexão PSP — **pré-condições do tenant**.

## Anti-goals (invalidam o design mesmo "funcionando")

- Pôr política de negócio no node (decidir template/cobrança). O node manda **fato**
  (Commerce Event) ou um envio explícito (Message); o servidor decide a reação.
- Reimplementar normalização (telefone, idempotência) no node. O **servidor**
  normaliza telefone e deduplica por `(tenant, source, source_event_id)`.
- Acoplar o node a uma versão do BSP além do contrato HTTP público versionado `/v1`.
- Vazar a API key em logs/erros do node.

## Constraints

- **n8n node API** (verificar na doc atual ao implementar — Context7 `/n8n-io/n8n-docs`):
  pacote com `package.json` campo `n8n` (nodes + credentials), build TS, estrutura
  `credentials/*.credentials.ts` e `nodes/Lidmo/*.node.ts`. Node Linter + `n8n-node`
  CLI/scaffold. Compatível com a versão de Node LTS exigida pelo n8n atual.
- **Estilo declarative** (description-based `routing`) para as duas resources, pois
  ambas são um único POST REST. Programmatic só seria necessário para trigger/webhook
  (fora do v1).
- Contrato do BSP é **fonte de verdade** (tags JSON exatas em §Contrato). Mudou o
  contrato → muda o node, não o inverso.
- Licença/atribuição coerentes com o ecossistema n8n (community node); README com
  disclosure do serviço externo (BSP) no mesmo espírito do readme do `lidmo-wp`.

## Contrato do BSP (fonte: código, 2026-12-18)

### Commerce Event — `POST /v1/connector/events` → `202 {"status":"accepted"}`
```jsonc
{
  "type": "order.created" | "order.paid" | "order.shipped" | "cart.abandoned",
  "source": "n8n",                 // fixo pelo node
  "source_event_id": "string",     // idempotência por (tenant, source, source_event_id)
  "occurred_at": "RFC3339",
  "buyer": { "name?": "", "cpf_cnpj?": "", "email?": "", "phone": "obrigatório" },
  "order": {
    "external_ref": "string",
    "status?": "", "currency?": "BRL", "total_cents": 0,
    "items?": [ { "sku?": "", "name?": "", "qty": 0, "unit_price_cents": 0 } ],
    "checkout_url?": ""
  }
}
```
Validação do servidor: `type` conhecido; `source` e `source_event_id` não-vazios;
`buyer.phone` presente; `total_cents>0` para eventos que cobram. Resposta 400 em
payload inválido; 401/403 pelo gate de tenant (API key).

### Message — `POST /v1/messages`
Envelope comum (todos os tipos). `type` conhecido: text | media | template |
interactive | location | contacts | reaction (`internal/core/message.go:24-34`).
```jsonc
{
  "channel": "whatsapp",           // fixo pelo node (v1)
  "to": "string",                  // destinatário
  "type": "text|media|template|interactive|...",
  // ...exatamente UM sub-objeto conforme o type (abaixo)...
  "from?": "sender_external_id",   // opcional → default sender do tenant
  "client_reference?": "string"    // idempotência; servidor trunca em 255 chars — o node pode validar/cortar
}
```
Sub-objetos por tipo (tags JSON do `internal/core/message.go`):
```jsonc
"text":  { "body": "string", "preview_url?": false }
"media": { "kind": "image|video|document|audio|sticker", "link?": "", "id?": "", "caption?": "", "filename?": "" }   // link OU id
"template": {
  "name": "string",
  "language": "string",            // ex. "pt_BR" — Language é string simples (confirmado), não {code,policy}
  "components": [ { "type": "", "sub_type?": "", "index?": 0, "parameters": [ /* Meta shape */ ] } ]
}
"interactive": { "type": "button|list|cta_url|flow|...", "body": "string", "header?": "", "footer?": "",
                 "button_text?": "", "buttons?": [...], "sections?": [...], "cta_display_text?": "", "cta_url?": "" }
// location / reaction / contacts: ver struct; expostos via Send (Raw JSON) no v1
```
Validação: `type` conhecido e o sub-objeto correspondente presente. Erros de
validação → `422 {code,message}` (ao contrário do Commerce Event, que é 400 genérico).

## Abordagens consideradas

### Decisão 1 — onde mora o de→para por plataforma (resolvida pelo connector-core)
Herdada: **canônico-no-plugin**. O node monta o `ConnectorEvent`/payload de mensagem
e posta; o servidor não faz parsing específico de n8n. ✅ zero deploy no BSP por canal.

### Decisão 2 — estilo do node: declarative vs programmatic
**Declarative (ESCOLHIDA).** Ambas as resources são um POST REST simples; o `routing`
declarativo expressa URL+body sem código imperativo, é o padrão recomendado do n8n
para APIs e reduz superfície de bug. Programmatic só entraria para o trigger (adiado).

### Decisão 3 — escopo da resource Message
**Cobrir a superfície de mensagem útil no v1, como operações por tipo** (decisão do
usuário 2026-12-18, ampliada de "só template"). Operações: **Send Text, Send Media,
Send Template, Send Interactive** + **Send (Raw JSON)**. Racional: só template limita
o node a *business-initiated*; dentro da janela de 24h do WhatsApp (resposta a mensagem
recebida — caso central de um fluxo n8n) o lojista responde com texto/mídia/interativo.
Operações separadas (não um "Send" com dropdown) porque no n8n a operação é como o
usuário escolhe a ação — cada uma mostra só seus campos. location/reaction/contacts
(baixo valor para comércio) ficam no Raw JSON no v1. Alternativa descartada: um único
"Send" com seletor "Message Type" e campos condicionais — mais compacto, porém UI mais
confusa e menos descobrível.

### Decisão 4 — UX das variáveis de template (parameters é free-form Meta)
`template.components[].parameters` é `[]json.RawMessage` (shape Meta cru). Expor isso
puro é hostil ao usuário n8n. **Escolhido: modo simples + escape hatch.**
- **Simples (default):** campos "Template Name", "Language", e uma lista ordenada
  **"Body Variables"** (strings) que o node converte em um component
  `{type:"body", parameters:[{type:"text", text:<v>}, …]}`. Opcional: um "Header
  Variable" (texto/mídia) e "Button Variables". Espelha o que o `TemplateMessageBuilder`
  do `lidmo-wp` fazia.
- **Avançado (opcional):** campo "Components (raw JSON)" que, quando preenchido,
  substitui a montagem simples e é enviado verbatim. Para quem precisa de 100% do Meta.

## Desenho

### Estrutura do pacote (`n8n-nodes-lidmo`, repo novo)
```
credentials/LidmoApi.credentials.ts   // apiKey (password) + baseUrl (default prod) + test
nodes/Lidmo/Lidmo.node.ts             // declarative: resources Commerce Event | Message
nodes/Lidmo/lidmo.svg                  // ícone
package.json (campo "n8n": {credentials, nodes}) · tsconfig · gulp/tsc build
README.md (disclosure do serviço externo) · LICENSE
.github/workflows/ci.yml (lint + build + test) · publish (npm no release)
```

### Credencial "Lídmo API"
- `apiKey` (string, tipo password) → header `Authorization: Bearer <apiKey>`.
- `baseUrl` (string, default `https://api-bsp.lidmo.app`) → prefixo das rotas.
- **Credential test:** uma chamada leve autenticada (ex. `GET /v1/assets` ou
  `/v1/business-profile` — a mais barata que exista e retorne 200 com key válida;
  o builder confirma qual no código do BSP).

### Node "Lídmo" (declarative)
- **Resource: Commerce Event**
  - **Operation** = o tipo do evento: *Order Created / Order Paid / Order Shipped /
    Cart Abandoned* (cada uma fixa `type`). `routing` → `POST {{baseUrl}}/v1/connector/events`.
  - Campos: `source_event_id` (string; **default** = expressão do id do pedido do
    node anterior, mas editável — ver §Builder), `occurred_at` (default `={{$now}}`),
    Buyer (phone obrigatório; name/cpf_cnpj/email opcionais), Order (external_ref,
    status, currency default "BRL", total_cents, items fixedCollection, checkout_url).
    `source` é injetado como `"n8n"` (constante, não exposto).
- **Resource: Message** — `routing` → `POST {{baseUrl}}/v1/messages`, `channel:"whatsapp"`
  fixo. Campos comuns a todas as operações: `to`, `from` (opcional), `client_reference`
  (opcional; default expressão estável se o usuário quiser idempotência). Cada operação
  fixa o `type` e monta seu sub-objeto:
  - *Send Text* (`type:text`): `body`, `preview_url` (bool, opcional).
  - *Send Media* (`type:media`): `kind` (image/video/document/audio), `link` **ou** `id`
    (um dos dois), `caption?`, `filename?`.
  - *Send Template* (`type:template`): Template (name, language, Body Variables list,
    Header/Button opcionais, ou Components raw JSON — ver Decisão 4).
  - *Send Interactive* (`type:interactive`): `interactiveType` (button/list/cta_url),
    `body`, `header?`, `footer?`, e botões (fixedCollection) / seções / cta_url conforme
    o tipo. flow/product/catalog ficam no Raw JSON no v1.
  - *Send (Raw JSON)*: campo "Message (JSON)" com o corpo completo (sem `channel`, que o
    node injeta) — escape hatch para location/reaction/contacts e tipos novos. Validar
    JSON no node antes de enviar.

### Erros
- Mapear status do BSP para `NodeApiError` com a mensagem do corpo (`code`/`message`)
  — sem vazar a API key. 402 (tenant inadimplente) → mensagem clara "assinatura do
  BSP suspensa". 400/422 → "payload inválido" com o campo, quando o corpo disser.

## Pré-condições (do piloto, não escopo do node)
- `CONNECTOR_ENABLED=true` no ambiente do BSP para a resource Commerce Event reagir.
- Tenant com **template aprovado** na WABA (envio business-initiated) e, para eventos
  que cobram, **conexão PSP** ativa. O node só posta; a falta disso vira erro claro
  vindo do servidor.
- A API key `lidmo_sk_` do tenant é colada na credencial pelo usuário do n8n.
- A key piloto deve ser emitida com um **role de projeto não-vazio**
  (admin/developer/viewer). `RequireAuthorization` 403a ("no_authorization")
  qualquer principal com lista de roles vazia, e o principal de uma API key é
  `Roles: []string{key.Role}` (`internal/core/api_key.go:30-32`). Provisionamento
  da key = ops, não escopo do node; o node só envia o header com o que o usuário colar.

## Casos de borda a cobrir nos testes (Review Focus)
- `buyer.phone` ausente → o **servidor** rejeita (400); o node deve propagar o erro
  legível, e idealmente marcar `phone` como obrigatório na UI.
- **Erro de validação do Commerce Event é genérico** no servidor ("event failed
  validation", `400 invalid_event`, sem nome de campo) — o node **não** consegue
  apontar o campo específico; surface a mensagem genérica. Já a resource Message usa
  `422` com `{code,message}` que pode trazer detalhe. (Confirmado no `connector.go`.)
- `source_event_id` repetido → servidor deduplica (202 idempotente); o node não trata.
- Body Variables vazias para um template com placeholders → o servidor/Meta rejeita;
  propagar erro claro (sem "fallback" silencioso).
- "Components raw JSON" / "Message (JSON)" inválido → erro de validação **no node**
  antes de enviar (não mandar corpo malformado ao BSP).
- *Send Media* com `link` e `id` ambos vazios, ou ambos preenchidos → o node valida
  (exatamente um) antes de enviar; mensagem clara.
- Enviar texto/mídia/interativo fora da janela de 24h → o Meta/servidor rejeita; o node
  propaga o erro (não é papel do node rastrear a janela). Documentar no README.
- Base URL sem/with barra final → o node normaliza (`rtrim('/')` + rota) como o
  `lidmo-wp` fazia.
- 402/401/403 do BSP → mensagens específicas (assinatura suspensa / key inválida).
- Expressões n8n não resolvidas (undefined) em campos obrigatórios → validar antes
  de montar o request.

## O que fica a cargo do builder
- Versão/estrutura exatas do scaffold n8n atual (confirmar na doc via Context7
  `/n8n-io/n8n-docs`: `routing`, `IExecuteSingleFunctions`, credential `test`, linter).
- Rota exata e mais barata para o **credential test** (confirmar no `router.go` do BSP
  qual GET autenticado é mais leve).
- Forma final da UI de template (fixedCollection de Body Variables; se expõe
  Header/Button no v1 ou só Body + raw).
- Default de `source_event_id` (expressão sugerida) e de `client_reference`.
- Forma exata dos campos de *Send Interactive* (quais de button/list/cta_url ganham UI
  dedicada vs. caem no Raw JSON no v1) e de *Send Media* (enum de `kind`, validação
  link-xor-id).
- Nome do pacote (`n8n-nodes-lidmo`) e repositório (`lidmo-n8n`), licença, e CI
  (lint+build+test; publish npm no release, espelhando o pipeline do `lidmo-wp`).

## Escopo de build v1 (preview do plano)
1. Scaffold `n8n-nodes-lidmo` (TS, build, lint) + repo + CI.
2. Credencial `LidmoApi` (apiKey+baseUrl+test).
3. Node declarative, resource **Commerce Event** (4 operações) → `/v1/connector/events`.
4. Node declarative, resource **Message** → `/v1/messages`, operações *Send Text*,
   *Send Media*, *Send Template* (modo simples + raw components), *Send Interactive*,
   *Send (Raw JSON)*. Campos comuns: to, from?, client_reference?.
5. Mapeamento de erros do BSP → `NodeApiError`.
6. Testes **unit/mock contra o contrato HTTP** (mapeamento request/resposta, montagem
   de template, mapeamento de erros) — o n8n permite testar nodes com mocks de HTTP.
   **Validação live ponta-a-ponta é adiada** para quando houver tenant piloto
   (CONNECTOR_ENABLED on + key com role + template aprovado). Decisão do usuário
   (2026-12-18). Entregar um **checklist de E2E manual** junto, para rodar no piloto.
   + README com disclosure do serviço externo.
7. Publicação npm no release (pipeline espelhando `lidmo-wp`).

## Decisões do usuário (fechadas)
- **Resource Message incluída e ampliada** — v1 tem Commerce Event *e* envio de
  mensagem (Text, Media, Template, Interactive + Raw JSON), não só template
  (ampliado 2026-12-19 para cobrir a janela de 24h do WhatsApp).
- **Sem trigger node (A adiado)** — v1 é action-only.
- **E2E adiada** — build valida com unit/mock contra o contrato; live no piloto depois.
- **Self-hosted only no v1** — verified/Cloud fica para v2.

Builder-check (2026-12-18) rodado: contrato/endpoints/auth/erros/teste de credencial
confirmados no código; as 2 perguntas abertas (ambiente E2E e alvo de distribuição)
foram decididas acima; pontos menores (role da key, erro genérico do connector,
`language` string, cap 255 do `client_reference`) já foram incorporados ao doc.
Nenhuma decisão do usuário pendente.
