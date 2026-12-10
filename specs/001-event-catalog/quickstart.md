# Quickstart: validar o bloco 001

**Feature**: [spec.md](spec.md) | **Plan**: [plan.md](plan.md) | **Contrato**: [contracts/](contracts/README.md)

Roteiro para provar, a partir de um clone limpo, que o `catalog` cumpre o spec. Cada passo diz o
resultado esperado e a história ou critério que ele demonstra. Os formatos de entrada e saída
estão no [contrato OpenAPI](contracts/catalog-http.openapi.yaml), e os códigos de erro em
[contracts/README.md](contracts/README.md).

## Pré-requisitos

- Docker com Compose v2 ou superior. É o único requisito para os passos 1 a 6.
- Node.js `24.20.0` (ver `.nvmrc`), só para rodar a suíte de testes (passo 7).
- `curl` e um shell POSIX (bash, zsh ou Git Bash). No PowerShell, use `curl.exe`.

Valores de desenvolvimento declarados no `compose.yaml` (não são segredo):

```bash
export BASE=http://localhost:3000
export API_KEY=local-dev-organizer-key-not-a-secret
```

Para usar outra chave sem editar arquivo versionado, exporte `ORGANIZER_API_KEY` antes de subir,
ou ponha a variável num `.env` local, que o git ignora, e use o mesmo valor em `API_KEY`. Trocar
a chave exige recriar o container do `catalog`.

## 1. Subir o ambiente (US6-1, SC-006, RNF-13)

```bash
git clone <repo> && cd ticketing-microservices
docker compose up -d --wait
docker compose ps
```

**Esperado**:

- `rabbitmq`, `catalog-db` e `catalog` aparecem como `healthy`.
- `catalog-migrate` aparece como `exited (0)`.
- Nenhum passo manual foi necessário.

## 2. Saúde e documentação (US6-2, US6-6, RNF-08, RNF-10)

```bash
curl -i $BASE/health/live
curl -i $BASE/health/ready
```

**Esperado**: as duas respondem `200`. A prontidão mostra `database` e `broker` como `up`.

Abra `$BASE/docs` no navegador.

**Esperado**:

- As 14 operações do contrato aparecem.
- As rotas `/organizer/**` mostram o cadeado de API key.
- `$BASE/docs/openapi.json` devolve o documento.

**Prontidão com dependência fora**:

```bash
docker compose stop rabbitmq
curl -i $BASE/health/ready
curl -i $BASE/health/live
curl -i $BASE/events
docker compose start rabbitmq
# repita até responder 200: a reconexão é automática e não tem prazo definido (Assumptions do spec)
curl -i $BASE/health/ready
```

**Esperado**:

- Com o broker parado, a prontidão responde `503` com `broker: down`.
- A vida continua `200`, e `GET /events` continua respondendo `200`: o serviço aceita requisições
  com o broker fora (Princípio II).
- Depois do `start`, a prontidão volta a `200` sem reiniciar o `catalog`.

Repita com `docker compose stop catalog-db`.

**Esperado**: a prontidão responde `503` com `database: down` e volta a `200` depois do `start`.

## 3. Organizador monta e publica (US1, SC-001)

```bash
curl -i -X POST $BASE/organizer/events \
  -H "X-API-Key: $API_KEY" -H "Content-Type: application/json" \
  -d '{"name":"Show de Lançamento","description":"Noite de estreia","venue":"Teatro Central","startsAt":"2027-03-20T21:00:00-03:00"}'
export EVENT_ID=<id da resposta>
```

**Esperado**: `201`, com `status: DRAFT` e `lots: []`.

**Publicar sem lote** (RN-02):

```bash
curl -i -X POST $BASE/organizer/events/$EVENT_ID/publish -H "X-API-Key: $API_KEY"
```

**Esperado**: `422 EVENT_NOT_PUBLISHABLE` com `NO_LOTS`.

**Criar um lote** com janela já aberta e que termina antes do início:

```bash
curl -i -X POST $BASE/organizer/events/$EVENT_ID/lots \
  -H "X-API-Key: $API_KEY" -H "Content-Type: application/json" \
  -d '{"name":"1º lote","priceCents":15000,"totalQuantity":100,"salesStartsAt":"2026-11-01T00:00:00Z","salesEndsAt":"2027-03-20T20:00:00-03:00"}'
export LOT_ID=<id da resposta>
```

**Esperado**: `201`, com `totalQuantity: 100`, `reserved: 0`, `sold: 0`, `available: 100` e
`onSale: false`, porque o evento ainda é rascunho.

**Publicar**:

```bash
curl -i -X POST $BASE/organizer/events/$EVENT_ID/publish -H "X-API-Key: $API_KEY"
```

**Esperado**: `200`, `status: PUBLISHED`.

**Violações** (cada uma responde `422` e não altera nada; SC-002):

| Entrada | Esperado |
|---|---|
| lote com `priceCents` `0`, `-1` ou `150.5` | `INVALID_LOT_PRICE` |
| lote com `salesStartsAt` ≥ `salesEndsAt`, ou `salesEndsAt` depois de `startsAt` | `INVALID_SALES_WINDOW` |
| lote com `totalQuantity` `0` ou `1.5` | `INVALID_LOT_QUANTITY` |
| sem `X-API-Key`, ou com valor errado, em qualquer rota `/organizer/**` (inclusive com id inexistente) | `401 UNAUTHENTICATED` |
| `startsAt` sem fuso (`2027-03-20T21:00:00`) | `400 VALIDATION_ERROR` |

## 4. Público consulta (US2, SC-004)

```bash
curl -s "$BASE/events?page=1&pageSize=20"
curl -s $BASE/events/$EVENT_ID
```

**Esperado**:

- A listagem traz o evento, com `hasNext: false`.
- A consulta traz o lote com `priceCents`, `onSale: true`, `available: 100` e
  `outOfStock: null`.
- Não aparecem `reserved`, `sold`, `totalQuantity` nem a janela.

Um evento em rascunho, criado como no passo 3 mas sem publicar, responde `404 EVENT_NOT_FOUND`
na consulta pública, igual a um UUID inexistente. Ele também não aparece na listagem.

Os rótulos `SOLD_OUT` e `TEMPORARILY_UNAVAILABLE` só aparecem em lotes com reservado ou vendido
diferentes de zero. No 001 isso só acontece em dados preparados pelos testes de integração (passo
7).

## 5. Manutenção e encerramento (US3, US4, US5)

```bash
# descrição pode mudar depois de publicado; nome não (RN-03)
curl -i -X PATCH $BASE/organizer/events/$EVENT_ID -H "X-API-Key: $API_KEY" \
  -H "Content-Type: application/json" -d '{"description":"Nova descrição"}'
curl -i -X PATCH $BASE/organizer/events/$EVENT_ID -H "X-API-Key: $API_KEY" \
  -H "Content-Type: application/json" -d '{"name":"Outro nome"}'

# estoque visto pelo organizador (RF-09)
curl -i -X PATCH $BASE/organizer/events/$EVENT_ID/lots/$LOT_ID -H "X-API-Key: $API_KEY" \
  -H "Content-Type: application/json" -d '{"totalQuantity":80}'
curl -s $BASE/organizer/events/$EVENT_ID -H "X-API-Key: $API_KEY"

# encerrar (RF-05)
curl -i -X POST $BASE/organizer/events/$EVENT_ID/close -H "X-API-Key: $API_KEY"
curl -i $BASE/events/$EVENT_ID
curl -i -X POST $BASE/organizer/events/$EVENT_ID/lots -H "X-API-Key: $API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"name":"2º lote","priceCents":20000,"totalQuantity":50,"salesStartsAt":"2026-11-01T00:00:00Z","salesEndsAt":"2027-03-20T20:00:00-03:00"}'
curl -i -X DELETE $BASE/organizer/events/$EVENT_ID -H "X-API-Key: $API_KEY"
curl -s "$BASE/organizer/events?status=CLOSED" -H "X-API-Key: $API_KEY"
```

**Esperado**, na ordem dos comandos:

1. `200`: a descrição muda.
2. `422 EVENT_FIELD_NOT_EDITABLE`: o nome não pode mudar depois de publicado.
3. `200`, com `available: 80`.
4. A visão do organizador mostra `totalQuantity: 80`, `reserved: 0`, `sold: 0` e `available: 80`.
5. `200`, `status: CLOSED`.
6. `404` na consulta pública: o evento encerrado saiu da vitrine.
7. `422 LOTS_FROZEN`: não se cria lote em evento encerrado.
8. `422 EVENT_NOT_DELETABLE`: evento encerrado não pode ser excluído.
9. A listagem filtrada por `CLOSED` traz o evento.

## 6. Correlation id e logs (US6-4, US6-5, SC-007, RNF-06, RNF-07)

```bash
CID=3f1c2a9e-8b7d-4c6e-9f10-2a3b4c5d6e7f
curl -i $BASE/events -H "X-Correlation-Id: $CID"
curl -i $BASE/events
docker compose logs catalog | grep "$CID"
docker compose logs catalog | grep -c "$API_KEY"
```

**Esperado**:

- A primeira resposta devolve `X-Correlation-Id: $CID`. A segunda devolve um UUID gerado pelo
  serviço.
- As linhas filtradas são JSON com `time`, `level`, `service: "catalog"`, `msg` e
  `correlationId: $CID`.
- A contagem de linhas com a API key é `0`.

**Configuração inválida** (US6-3, RNF-12):

```bash
docker compose run --rm --no-deps -T -e ORGANIZER_API_KEY=curta-demais catalog 2>/dev/null
```

**Esperado**: o processo termina com erro numa linha JSON, na saída padrão, que nomeia
`ORGANIZER_API_KEY` e o motivo, sem mostrar `curta-demais`. O `--no-deps` evita subir banco e
broker, que não são necessários para a validação da configuração. O `-T` dispensa o terminal
interativo, que juntaria stderr e stdout, e o `2>/dev/null` descarta o stderr, então a linha
que aparece veio da saída padrão. O `compose-smoke` do CI faz a mesma verificação.

## 7. Suíte de testes (SC-002, SC-003, SC-005, SC-008, RNF-14)

Requer Docker em execução, porque os testes de integração sobem PostgreSQL e RabbitMQ reais via
Testcontainers.

```bash
cd services/catalog
npm ci
npm run lint
npm run typecheck
npm run test:unit
npm run test:integration
```

**Esperado**: tudo passa.

- **Lint** inclui a regra de dependência entre camadas (Princípio VI). Um import de `@nestjs/*`,
  `drizzle-orm` (inclusive subcaminhos como `drizzle-orm/pg-core`) ou `pg` em `src/domain/` ou
  `src/application/` falha o lint.
- **Unitários** provam RN-01 a RN-08. O `traceability.md` (T096) diz qual teste prova cada regra,
  e um filtro pelo nome roda só ele, por exemplo `npm run test:unit -- -t "Lot on sale"`.
- **Integração** cobre:
  - lotes preparados com reservado e vendido diferentes de zero (`SOLD_OUT`,
    `TEMPORARILY_UNAVAILABLE`, `BELOW_COMMITTED`, `LOT_NOT_REMOVABLE`, encerramento com reserva);
  - paginação com 1.000 eventos (SC-005);
  - os testes de concorrência de FR-022;
  - prontidão com dependência parada;
  - ausência da credencial nos logs;
  - documento OpenAPI gerado contra o contrato.

## 8. Integração contínua (US6-7, RNF-15)

Abra um PR, para `main` ou para qualquer outra branch.

**Esperado**: o workflow `ci` roda dois jobs:

- `catalog`: lint, typecheck, unitários e integração;
- `compose-smoke`: `docker compose up --wait`, a prontidão e a configuração inválida do passo 6.

**Configuração única do repositório no GitHub**, para que uma falha bloqueie o merge:
**Settings → Branches → Branch protection rule** em `main`, com "Require status checks to pass"
marcando `catalog` e `compose-smoke`.

## Encerrar

```bash
docker compose down -v
```
