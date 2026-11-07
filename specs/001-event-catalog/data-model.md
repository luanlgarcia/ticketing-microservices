# Data Model: Catálogo de eventos e lotes

**Feature**: [spec.md](spec.md) | **Plan**: [plan.md](plan.md) | **Research**: [research.md](research.md)

O modelo tem um agregado, `Event`, que contém os seus `Lot`. As regras que cruzam evento e lote
dependem dos dois ao mesmo tempo, por isso ficam no agregado e são aplicadas sob o lock da linha
do evento ([ADR-0003](../../docs/adr/0003-concorrencia-nas-escritas-do-catalogo.md)):

- fim da janela ≤ início do evento (RN-05);
- publicar exige ao menos um lote (RN-02);
- lotes congelados em `CLOSED` (FR-015).

Os nomes em inglês seguem o [mapeamento de termos do plan](plan.md#mapeamento-de-termos-pt-br--código).

## Entidades

### Event (Evento)

| Campo | Tipo no domínio | Regras | Origem |
|---|---|---|---|
| `id` | UUID (texto) | Gerado pela aplicação na criação (`IdGenerator`); imutável. | FR-001 |
| `name` | texto | Obrigatório. Aparado, não vazio, até 200 caracteres. | RF-01, FR-024 |
| `description` | texto ou `null` | Opcional. Aparado, até 5.000 caracteres. `null` limpa; vazio depois de aparado vira `null`. | RF-01 |
| `venue` | texto | Obrigatório. Aparado, não vazio, até 200 caracteres. | RF-01 |
| `startsAt` | instante (`Date`) | Obrigatório, recebido com fuso. Pode estar no passado em `DRAFT`. | RF-01, FR-025 |
| `status` | `EventStatus` | `DRAFT` na criação; muda só por `publish()` e `close()`. | RN-01 |
| `lots` | `Lot[]` | Zero ou mais, sem limite (decisão de escopo). Lotes de outro evento nunca são acessíveis por este. | RF-03 |

Textos (`name`, `description`, `venue` e o `name` do lote) são aparados nas pontas antes de
validar e gravar. Os limites contam caracteres Unicode (code points), a mesma unidade do
`varchar` do PostgreSQL e do `maxLength` do JSON Schema.

Comportamentos do agregado. Cada um recusa com erro de domínio e não altera nada quando falha:

| Operação | Pré-condições | Erro de domínio quando falha |
|---|---|---|
| `Event.create(props)` | Campos válidos. | (forma: validação da borda) |
| `updateDetails(changes)` | `DRAFT`: qualquer campo. `PUBLISHED` ou `CLOSED`: só `description`. Se `startsAt` muda, nenhum lote pode ter `salesEndsAt` > novo `startsAt`. | `EVENT_FIELD_NOT_EDITABLE` (RN-03); `EVENT_START_CONFLICTS_WITH_LOTS` com os ids dos lotes (RN-05, FR-006) |
| `ensureDeletable()` | `DRAFT`. | `EVENT_NOT_DELETABLE` (RN-03) |
| `publish(now)` | `DRAFT`, ≥ 1 lote e `startsAt` > `now`. A recusa lista todas as condições não atendidas. | `INVALID_STATUS_TRANSITION` (RN-01); `EVENT_NOT_PUBLISHABLE` com `NO_LOTS` e/ou `START_NOT_IN_FUTURE` (RN-02) |
| `close()` | `PUBLISHED`. Sem outra condição: aceito com `reserved > 0`, e não altera `reserved` nem `sold`. | `INVALID_STATUS_TRANSITION` (RN-01, FR-004) |
| `addLot(id, props)` | `DRAFT` ou `PUBLISHED`, e lote válido (ver `Lot`). | `LOTS_FROZEN` (FR-015) + erros de `Lot` |
| `updateLot(lotId, changes)` | `DRAFT` ou `PUBLISHED`, lote do evento e resultado válido. | `LOT_NOT_FOUND`; `LOTS_FROZEN` + erros de `Lot` |
| `removeLot(lotId)` | `DRAFT` ou `PUBLISHED`, lote do evento, `reserved = 0` e `sold = 0`. | `LOT_NOT_FOUND`; `LOTS_FROZEN`; `LOT_NOT_REMOVABLE` (RN-06) |

Quando uma operação viola mais de uma regra, ela recusa com a primeira, nesta ordem (FR-024):
as regras de status (`INVALID_STATUS_TRANSITION`, `EVENT_NOT_DELETABLE`,
`EVENT_FIELD_NOT_EDITABLE`, `LOTS_FROZEN`) e depois RN-02, RN-04, RN-05 e RN-06. Dentro do
mesmo código, `details` traz todos os motivos, como `NO_LOTS` e `START_NOT_IN_FUTURE` juntos.

### Lot (Lote)

| Campo | Tipo no domínio | Regras | Origem |
|---|---|---|---|
| `id` | UUID (texto) | Gerado pela aplicação; imutável. | RF-03 |
| `eventId` | UUID | Evento dono; imutável. | RF-03 |
| `name` | texto | Obrigatório. Aparado, não vazio, até 100 caracteres. Não precisa ser único no evento. | RF-03 |
| `priceCents` | inteiro | Inteiro > 0 (centavos de real). Até 2.147.483.647; acima disso é recusado na borda como forma inválida. | RN-04 |
| `totalQuantity` | inteiro | Inteiro > 0 e ≥ `reserved + sold`. Até 2.147.483.647, com a mesma regra de borda. | RN-06 |
| `reserved` | inteiro | ≥ 0. Nunca alterado pelo organizador. No 001 é sempre 0, exceto em lotes preparados por teste. | RN-07, FR-016 |
| `sold` | inteiro | ≥ 0. Mesma regra de `reserved`. | RN-07, FR-016 |
| `salesStartsAt` | instante | < `salesEndsAt`. Pode estar no passado. | RN-05 |
| `salesEndsAt` | instante | > `salesStartsAt` e ≤ `startsAt` do evento (igualdade permitida). | RN-05 |

Erros de domínio do lote:

| Código | Regra | Detalhe |
|---|---|---|
| `INVALID_LOT_PRICE` | RN-04 | `reason`: `NOT_POSITIVE_INTEGER` (preço não inteiro ou ≤ 0) |
| `INVALID_SALES_WINDOW` | RN-05 | `reason`: `START_NOT_BEFORE_END` ou `END_AFTER_EVENT_START` |
| `INVALID_LOT_QUANTITY` | RN-06 | `reason`: `NOT_POSITIVE_INTEGER` ou `BELOW_COMMITTED` (com `committed = reserved + sold`), nunca os dois: `BELOW_COMMITTED` só é avaliado quando o total é inteiro positivo |

## Valores derivados

São calculados por funções puras do domínio (`lot-availability.ts`), nunca armazenados nem
informados, e são os mesmos nas duas visões (FR-017):

| Valor | Definição | Regra |
|---|---|---|
| `available` | `totalQuantity − reserved − sold`; sempre ≥ 0 pelos invariantes | RN-07, FR-016 |
| `onSale(now)` | `status = PUBLISHED` **e** `salesStartsAt ≤ now < salesEndsAt` **e** `available > 0` | RN-08, FR-017 |
| `outOfStock` | `null` se `available > 0`; senão `SOLD_OUT` se `sold = totalQuantity`, senão `TEMPORARILY_UNAVAILABLE` (então `reserved > 0`) | FR-019 |

O rótulo `outOfStock` depende só do estoque, não da janela nem do status. Com `available = 0`, os
dois casos são exaustivos. Se `reserved = 0`, então `sold = totalQuantity`. Se `reserved > 0`, há
reserva que pode expirar. Por isso `SOLD_OUT` vence quando `sold = totalQuantity` (o que implica
`reserved = 0`).

Exemplos (fazem parte dos testes unitários):

| total | reserved | sold | available | outOfStock |
|---|---|---|---|---|
| 100 | 0 | 0 | 100 | `null` |
| 100 | 10 | 25 | 65 | `null` |
| 100 | 0 | 100 | 0 | `SOLD_OUT` |
| 100 | 10 | 90 | 0 | `TEMPORARILY_UNAVAILABLE` |
| 30 | 30 | 0 | 0 | `TEMPORARILY_UNAVAILABLE` |

## Ciclo de vida do evento

```mermaid
stateDiagram-v2
    [*] --> DRAFT: create
    DRAFT --> PUBLISHED: publish (≥ 1 lote e startsAt > now)
    PUBLISHED --> CLOSED: close
    DRAFT --> [*]: delete
    CLOSED --> [*]
```

Qualquer outra transição pedida é recusada com `INVALID_STATUS_TRANSITION`, informando o status
atual (RN-01, FR-002): publicar de novo, encerrar rascunho ou encerrar de novo. Voltar a
rascunho não tem operação, então não há como pedir. Rascunho que não vai acontecer é excluído,
não encerrado.

### Operações permitidas por status

| Operação | `DRAFT` | `PUBLISHED` | `CLOSED` |
|---|---|---|---|
| Alterar nome, local, `startsAt` | sim | não (`EVENT_FIELD_NOT_EDITABLE`) | não (`EVENT_FIELD_NOT_EDITABLE`) |
| Alterar descrição | sim | sim | sim |
| Excluir evento | sim | não (`EVENT_NOT_DELETABLE`) | não (`EVENT_NOT_DELETABLE`) |
| Publicar | sim, se RN-02 | não (`INVALID_STATUS_TRANSITION`) | não (`INVALID_STATUS_TRANSITION`) |
| Encerrar | não (`INVALID_STATUS_TRANSITION`) | sim | não (`INVALID_STATUS_TRANSITION`) |
| Criar, alterar ou remover lote | sim | sim | não (`LOTS_FROZEN`) |
| Aparece na visão pública | não | sim | não |
| Aparece na visão do organizador | sim | sim | sim |

## Persistência (banco `catalog`)

Descrição lógica das tabelas. Na implementação, ela vira o `schema.ts` do Drizzle, de onde o
drizzle-kit gera a migration SQL. Antes do commit, o SQL gerado é revisado contra esta seção (R4,
R5).

### Tabela `events`

| Coluna | Tipo | Nulo | Restrições |
|---|---|---|---|
| `id` | `uuid` | não | PK |
| `name` | `varchar(200)` | não | |
| `description` | `varchar(5000)` | sim | |
| `venue` | `varchar(200)` | não | |
| `starts_at` | `timestamptz` | não | |
| `status` | `text` | não | `CHECK (status IN ('DRAFT', 'PUBLISHED', 'CLOSED'))` |

Índice: `events_status_starts_at_id_idx` em `(status, starts_at, id)`, usado pela listagem
pública e pelo filtro do organizador. A listagem do organizador sem filtro usa
`events_starts_at_id_idx` em `(starts_at, id)`.

### Tabela `lots`

| Coluna | Tipo | Nulo | Restrições |
|---|---|---|---|
| `id` | `uuid` | não | PK |
| `event_id` | `uuid` | não | FK → `events(id)` `ON DELETE CASCADE` |
| `name` | `varchar(100)` | não | |
| `price_cents` | `integer` | não | `CHECK (price_cents > 0)` |
| `total_quantity` | `integer` | não | `CHECK (total_quantity > 0)` |
| `reserved` | `integer` | não | `DEFAULT 0`, `CHECK (reserved >= 0)` |
| `sold` | `integer` | não | `DEFAULT 0`, `CHECK (sold >= 0)` |
| `sales_starts_at` | `timestamptz` | não | |
| `sales_ends_at` | `timestamptz` | não | `CHECK (sales_starts_at < sales_ends_at)` |

Constraint de tabela: `lots_stock_invariant CHECK (reserved + sold <= total_quantity)`. Com os
`CHECK` de `reserved` e `sold`, ela garante `available ≥ 0` em qualquer commit (RN-07, Princípio
IV), venha a escrita do organizador (001) ou da reserva (002).

Todo `CHECK` tem nome, porque o `check()` do Drizzle exige um, e a revisão da migration confere
cada nome com sua expressão:

- `events_status_check` em `events`;
- `lots_price_cents_check`, `lots_total_quantity_check`, `lots_reserved_check`,
  `lots_sold_check`, `lots_sales_window_check` e `lots_stock_invariant` em `lots`.

Índice: `lots_event_id_idx` em `(event_id, id)`, que atende a carga dos lotes do evento e o lock
na ordem por id.

O `integer` comporta até R$ 21 milhões por ingresso e 2,1 bilhões de unidades por lote, muito
além do domínio. A borda recusa valores acima de 2.147.483.647 com `VALIDATION_ERROR`, para que
nenhum chegue ao banco e vire erro interno.

### O que o banco não garante sozinho

| Regra | Onde é garantida |
|---|---|
| `sales_ends_at <= events.starts_at` (RN-05) | Domínio, sob o lock do evento, na criação ou alteração de lote e na alteração de `startsAt` |
| Publicar exige ≥ 1 lote e início no futuro (RN-02) | Domínio, sob o lock do evento |
| Lotes congelados em `CLOSED` (FR-015) | Domínio, sob o lock do evento |
| Transições de status (RN-01) | Domínio, sob o lock do evento |

A gravação do organizador nunca escreve `reserved` nem `sold`. A remoção de lote usa
`reserved = 0 AND sold = 0` na própria cláusula do `DELETE`, como guarda adicional.

Se um `CHECK` recusar uma escrita, ou se a guarda do `DELETE` impedir a remoção, é defeito no
domínio, que deveria ter recusado antes. A transação é desfeita e a operação responde 500
`INTERNAL_ERROR`, sem detalhe no corpo.

## Visões de leitura

São montadas pelos casos de uso de consulta a partir dos dados crus mais as funções derivadas. O
formato exato está em [contracts/catalog-http.openapi.yaml](contracts/catalog-http.openapi.yaml).

| Visão | Conteúdo | Requisito |
|---|---|---|
| Item da listagem pública | `id`, `name`, `venue`, `startsAt` | RF-07, FR-018 |
| Evento público | `id`, `name`, `description`, `venue`, `startsAt`, `lots[]` com `id`, `name`, `priceCents`, `onSale`, `available`, `outOfStock` | RF-08, FR-019 |
| Item da listagem do organizador | `id`, `name`, `venue`, `startsAt`, `status` | RF-06, FR-008 |
| Evento do organizador | campos do evento + `status` + `lots[]` com `id`, `name`, `priceCents`, `totalQuantity`, `reserved`, `sold`, `available`, `salesStartsAt`, `salesEndsAt`, `onSale` | RF-09, FR-021 |

A visão pública nunca expõe `reserved`, `sold`, `totalQuantity` nem a janela, e só existe para
`PUBLISHED`. Para `DRAFT`, `CLOSED` ou id inexistente, a resposta é `EVENT_NOT_FOUND`, sem
distinção (FR-020).

Nas duas visões, `lots[]` vem ordenado por `salesStartsAt` crescente, com desempate por `id`
(FR-019, FR-021). Evento e lotes de uma consulta vêm de um mesmo snapshot do banco (FR-022,
[research.md](research.md) R7).
