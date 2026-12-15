# Implementation Plan: Catálogo de eventos e lotes

**Branch**: `001-event-catalog` | **Date**: 2026-11-05 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `/specs/001-event-catalog/spec.md`

## Summary

O bloco 001 cria o serviço `catalog`, o primeiro dos três. O organizador cadastra eventos em
rascunho, define lotes com preço, quantidade e janela de vendas, publica e encerra vendas. O
público lista os eventos publicados e vê, por lote, se está à venda e quanto resta. O organizador
acompanha total, reservado, vendido e disponível. Os requisitos atendidos são RF-01 a RF-09, RN-01
a RN-08 e os RNF marcados "desde 001".

Abordagem técnica:

- **Serviço.** NestJS 11 sobre Node.js 24, em Clean Architecture. Um agregado `Event` com seus
  `Lot` concentra as regras.
- **Banco.** PostgreSQL 18 exclusivo do serviço, acessado com Drizzle. As migrations são SQL
  gerado pelo drizzle-kit, versionado e revisado antes do commit.
- **Concorrência.** Lock pessimista na linha do evento serializa os comandos do organizador.
  Constraints `CHECK` tornam a invariante do estoque impossível de violar em qualquer commit.
- **Valores derivados.** Disponível, "à venda" e o rótulo de esgotamento são calculados por
  funções puras do domínio, iguais nas duas visões.
- **Broker.** O RabbitMQ sobe desde já, e o serviço mantém conexão só para a prontidão; nenhuma
  mensagem é trocada até o 002.
- **Operação.** Logs JSON com correlation id, OpenAPI gerado e conferido contra o contrato,
  configuração validada no boot e `docker compose up` sem passo manual.
- **Testes e CI.** Testes de integração contra PostgreSQL e RabbitMQ reais via Testcontainers, e
  CI no GitHub Actions.

As decisões e alternativas estão em [research.md](research.md).

## Technical Context

**Language/Version**: TypeScript 5.x com `"strict": true`, em Node.js 24 LTS (`24.20.0`, fixado
em `.nvmrc`, `engines` e imagem base).

**Primary Dependencies**:

- NestJS 11 (adaptador Express).
- `drizzle-orm` + `pg` para acesso a dados e para aplicar as migrations, e `drizzle-kit`
  (desenvolvimento) para gerá-las ([ADR-0001](../../docs/adr/0001-acesso-a-dados-com-drizzle.md)).
- `amqplib` + `amqp-connection-manager` para a conexão com o broker
  ([ADR-0002](../../docs/adr/0002-cliente-rabbitmq.md)).
- `@nestjs/config` + `class-validator`/`class-transformer`.
- `@nestjs/swagger`.
- `@nestjs/terminus`.
- `nestjs-pino`/`pino`.

**Storage**: PostgreSQL 18, banco `catalog` em container próprio, com credenciais exclusivas
(RNF-01). Tabelas `events` e `lots` ([data-model.md](data-model.md)).

**Testing**:

- Jest + `ts-jest` e `supertest`.
- Testcontainers (`@testcontainers/postgresql`, `@testcontainers/rabbitmq`) para integração
  contra PostgreSQL e RabbitMQ reais.
- ESLint (`no-restricted-imports`) para a regra de dependência entre camadas.
- Prettier (aspas simples, ponto e vírgula, `trailingComma: all`, largura 100, fim de linha LF)
  com `eslint-config-prettier`; `npm run lint` também confere a formatação e `npm run format`
  corrige.

**Target Platform**: containers Linux orquestrados por Docker Compose, com CI em GitHub Actions
(`ubuntu-24.04`).

**Project Type**: web service (API HTTP), primeiro serviço de um repositório com três
microsserviços independentes.

**Performance Goals**: nenhuma meta numérica no 001. Carga e p95 são medidos no 004 (RNF-16).
SC-005 exige paginação correta com pelo menos 1.000 eventos; a ordenação é atendida por índice.

**Constraints**:

- Invariantes RN-07 garantidas no banco.
- Comandos do organizador serializados por evento (FR-022).
- API key nunca em log.
- Configuração só por variáveis de ambiente, sem valor padrão no código.
- Imagens com tag completa fixada.
- HTTP continua atendendo com o broker fora (Princípio II).

**Scale/Scope**:

- 1 serviço, 2 tabelas e 14 operações HTTP: 12 de negócio e 2 de saúde, mais a documentação.
- 4 containers no compose: `rabbitmq`, `catalog-db`, `catalog-migrate` e `catalog`.

Nenhum item ficou como NEEDS CLARIFICATION. As versões e escolhas acima estão justificadas em
[research.md](research.md) R1 a R20.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

Avaliação inicial, antes da pesquisa, contra a constituição v1.0.0:

| Princípio | Exigência aplicável ao 001 | Situação |
|---|---|---|
| I. Autonomia dos serviços | Banco próprio com credenciais exclusivas. Nenhum código de domínio compartilhado. | **PASSA**: `catalog-db` próprio, usuário `catalog`, nenhum pacote compartilhado no 001. |
| II. Comunicação assíncrona | Nenhum HTTP entre serviços; aceitar requisições com dependências fora. | **PASSA**: não há outro serviço no 001, e o HTTP continua atendendo com o broker fora. |
| III. Confiabilidade de mensagens | Outbox, idempotência, DLQ. | **N/A no 001**: nenhuma mensagem é trocada. O `UnitOfWork` já comporta o outbox na mesma transação (R7). |
| IV. Integridade do estoque | Invariantes atômicas no banco; técnica em ADR; teste concorrente real. | **PASSA**: `CHECK` + lock por evento ([ADR-0003](../../docs/adr/0003-concorrencia-nas-escritas-do-catalogo.md)), com testes concorrentes contra PostgreSQL real (R17). |
| V. Rastreabilidade | Correlation id na entrada e no header da resposta; logs JSON com campos mínimos; API key fora do log. | **PASSA**: R15. |
| VI. Clean Architecture | Domínio, casos de uso e infraestrutura; NestJS só na composição e nos adaptadores; regra checada no CI. | **PASSA**: R7 e R18. |
| VII. Teste como critério de pronto | Unitário por regra; integração contra infraestrutura real; CI com lint, tipos e testes. | **PASSA**: R17 e R19. O e2e não se aplica até o 003. |
| VIII. Escopo travado | Só requisitos do bloco 001; complexidade nova com ADR. | **PASSA com registro**: Drizzle e o cliente RabbitMQ são complexidade nova, com ADR (ver Complexity Tracking). |
| IX. Reprodutibilidade | `docker compose up` sem passo manual; health checks; config só por env, validada; versões fixas. | **PASSA**: R5, R10, R11, R20. Ver nota sobre o escopo do compose. |
| Restrições técnicas | Node LTS fixo, TS strict, NestJS, PostgreSQL, RabbitMQ, OpenAPI, GitHub Actions; código em inglês com mapeamento no plan; docs em pt-BR; ADR no formato Nygard. | **PASSA**: R1, mapeamento abaixo, ADRs 0001 a 0003. |
| Fluxo de desenvolvimento | Uma feature por branch; specify → clarify → plan → tasks → analyze. | **PASSA com ressalva**: specify e clarify feitos, mas o repositório ainda está na `main`. A branch `001-event-catalog` precisa ser criada antes do primeiro commit. |

**Nota sobre o escopo do compose (Princípio IX).** O princípio pede que o compose suba "os três
serviços, seus bancos, o RabbitMQ e as migrations". No 001 só o `catalog` existe. O compose sobe
tudo o que existe (`catalog`, `catalog-db`, `rabbitmq` e a migration), e `orders` e `payments`
entram nele nos blocos 002 e 003. Não é exceção ao princípio, porque não há serviço existente
fora do compose.

Resultado: **nenhuma violação**. A pesquisa pode prosseguir.

## Mapeamento de termos (pt-BR → código)

A constituição exige código em inglês e o registro do mapeamento no plan da feature que introduz
os termos ([research.md](research.md) R3).

| Termo em `docs/requisitos.md` e no spec | No código e na API | No banco |
|---|---|---|
| Evento (o show) | `Event` | `events` |
| Lote | `Lot` | `lots` |
| Mensagem (o que trafega entre serviços) | `Message` (nunca "event") | — |
| `RASCUNHO` / `PUBLICADO` / `ENCERRADO` | `DRAFT` / `PUBLISHED` / `CLOSED` | `status` |
| nome / descrição / local | `name` / `description` / `venue` | `name` / `description` / `venue` |
| data/hora de início | `startsAt` | `starts_at` |
| preço em centavos | `priceCents` | `price_cents` |
| quantidade total | `totalQuantity` | `total_quantity` |
| reservado / vendido | `reserved` / `sold` | `reserved` / `sold` |
| disponível, "quantos restam" | `available` | (derivado) |
| início e fim da janela de vendas | `salesStartsAt` / `salesEndsAt` | `sales_starts_at` / `sales_ends_at` |
| à venda | `onSale` | (derivado) |
| "esgotado" | `outOfStock: SOLD_OUT` | (derivado) |
| "indisponível no momento" | `outOfStock: TEMPORARILY_UNAVAILABLE` | (derivado) |
| publicar / encerrar vendas | `publish` / `close` | — |
| organizador | rotas `/organizer/**` | — |
| credencial do organizador (API key) | header `X-API-Key`, variável `ORGANIZER_API_KEY` | — |
| identificador de correlação | `correlationId`, header `X-Correlation-Id` | — |

Os códigos de erro da API estão em [contracts/README.md](contracts/README.md). Os motivos de
rejeição do RN-11 (`ESGOTADO`, `LOTE_FORA_DA_JANELA`, `EVENTO_INDISPONIVEL`) são do 002 e serão
mapeados no plan do 002.

## Project Structure

### Documentation (this feature)

```text
specs/001-event-catalog/
├── spec.md              # especificação (specify + clarify)
├── plan.md              # este arquivo
├── research.md          # decisões R1–R20 (Phase 0)
├── data-model.md        # agregado, invariantes, tabelas (Phase 1)
├── quickstart.md        # roteiro de validação ponta a ponta (Phase 1)
├── traceability.md      # qual teste prova cada requisito (criado na T096)
├── contracts/
│   ├── README.md                    # operações e catálogo de erros
│   └── catalog-http.openapi.yaml    # contrato HTTP de referência
├── checklists/
│   ├── requirements.md
│   └── review.md
└── tasks.md             # Phase 2 (/speckit-tasks; não criado por este comando)

docs/adr/
├── 0001-acesso-a-dados-com-drizzle.md
├── 0002-cliente-rabbitmq.md
└── 0003-concorrencia-nas-escritas-do-catalogo.md
```

### Source Code (repository root)

```text
.nvmrc                              # 24.20.0
compose.yaml                        # rabbitmq, catalog-db, catalog-migrate, catalog
.github/workflows/ci.yml            # jobs catalog e compose-smoke

services/catalog/
├── Dockerfile                      # multi-stage, runtime como usuário node, com drizzle/
├── .dockerignore
├── package.json / package-lock.json
├── tsconfig.json / tsconfig.build.json / nest-cli.json
├── eslint.config.mjs               # inclui a regra de dependência entre camadas (R18)
├── jest.config.ts                  # projetos unit e integration
├── drizzle.config.ts               # drizzle-kit: schema.ts → drizzle/, sem credencial
├── drizzle/                        # migrations SQL geradas, revisadas e versionadas (R5)
│   ├── 0000_create_catalog_schema.sql
│   └── meta/                       # journal e snapshots do drizzle-kit
├── src/
│   ├── main.ts                     # bootstrap (infraestrutura)
│   ├── domain/                     # sem framework, ORM, driver ou broker
│   │   ├── shared/
│   │   │   └── domain-error.ts
│   │   ├── event/
│   │   │   ├── event.ts            # agregado: RN-01, RN-02, RN-03, RN-05 (início), FR-015
│   │   │   ├── event-status.ts
│   │   │   ├── lot.ts              # RN-04, RN-05 (janela), RN-06
│   │   │   ├── lot-availability.ts # available, onSale, outOfStock: RN-07, RN-08, FR-019
│   │   │   └── errors.ts           # códigos de erro de domínio
│   │   └── ports/                  # portas que a infraestrutura implementa (Princípio VI)
│   │       ├── clock.ts
│   │       ├── id-generator.ts
│   │       ├── unit-of-work.ts
│   │       ├── event-repository.ts
│   │       └── catalog-read-repository.ts
│   ├── application/                # casos de uso puros, sem @nestjs
│   │   ├── commands/
│   │   │   ├── create-event.ts     # RF-01
│   │   │   ├── update-event.ts     # RF-02
│   │   │   ├── delete-event.ts     # RF-02
│   │   │   ├── publish-event.ts    # RF-04
│   │   │   ├── close-event.ts      # RF-05
│   │   │   ├── create-lot.ts       # RF-03
│   │   │   ├── update-lot.ts       # RF-03
│   │   │   └── remove-lot.ts       # RF-03
│   │   └── queries/
│   │       ├── list-public-events.ts     # RF-07
│   │       ├── get-public-event.ts       # RF-08
│   │       ├── list-organizer-events.ts  # RF-06
│   │       └── get-organizer-event.ts    # RF-09
│   └── infrastructure/
│       ├── app.module.ts           # composição: instancia casos de uso com useFactory
│       ├── config/                 # classe de env validada (RNF-12)
│       ├── database/
│       │   ├── schema.ts           # pgTable, índices e CHECK; fonte dos tipos e das migrations
│       │   ├── migrate.ts          # aplica drizzle/ com advisory lock; catalog-migrate e testes
│       │   ├── drizzle-unit-of-work.ts
│       │   ├── drizzle-event-repository.ts     # FOR UPDATE, sync de lotes, DELETE com guarda
│       │   └── drizzle-catalog-read-repository.ts
│       ├── messaging/
│       │   └── rabbitmq-connection.ts          # conexão para a prontidão (001)
│       ├── health/                 # /health/live, /health/ready (Terminus)
│       ├── http/
│       │   ├── public/             # GET /events, GET /events/{id} + DTOs
│       │   ├── organizer/          # /organizer/events/** + DTOs
│       │   ├── api-key.guard.ts    # X-API-Key, comparação em tempo constante
│       │   ├── domain-error.filter.ts
│       │   └── openapi.ts          # /docs e /docs/openapi.json
│       ├── observability/
│       │   ├── correlation-context.ts          # AsyncLocalStorage
│       │   ├── correlation-id.middleware.ts
│       │   └── logger.module.ts                # pino: JSON, mixin, redact
│       └── system/
│           ├── system-clock.ts
│           └── uuid-id-generator.ts
└── test/
    ├── unit/                       # domínio e casos de uso
    │   ├── domain/
    │   └── application/
    ├── integration/                # PostgreSQL e RabbitMQ reais (Testcontainers)
    │   ├── database/               # migrations, repositórios, CHECK constraints
    │   ├── http/                   # contrato, auth, validação, visões, paginação
    │   ├── concurrency/            # FR-022, RN-06 sob concorrência
    │   ├── health/                 # prontidão com banco ou broker parados
    │   ├── observability/          # correlation id, logs sem API key
    │   └── openapi/                # documento gerado × contracts/
    └── support/
        ├── containers.ts           # sobe PostgreSQL e RabbitMQ com as imagens do compose
        ├── app-factory.ts          # app Nest para testes HTTP
        └── fixtures.ts             # lotes preparados com reservado/vendido ≠ 0
```

**Structure Decision**:

- **Layout.** Cada microsserviço é um projeto npm independente em `services/<nome>/` (research
  R2). A raiz guarda só o ambiente compartilhado: compose, CI, `.nvmrc` e documentação. No 001
  existe apenas `services/catalog/`. `services/orders/` e `services/payments/` nascem nos blocos
  002 e 003, com a mesma estrutura interna.
- **Camadas.** `domain/`, `application/` e `infrastructure/` refletem o Princípio VI, e o ESLint
  impede imports para fora da camada.
- **Testes.** Ficam fora de `src/`, separados em `unit/` e `integration/`. Essa é a divisão que o
  Princípio VII usa para decidir o que vale como teste de integração.

## Constitution Check pós-design

Reavaliação depois da Phase 1, com os artefatos gerados:

| Princípio | Evidência no design | Situação |
|---|---|---|
| I | [data-model.md](data-model.md): só tabelas do `catalog`. Compose com `catalog-db` próprio (R20). Nenhum pacote compartilhado. | **PASSA** |
| II | Nenhuma operação do [contrato](contracts/catalog-http.openapi.yaml) chama outro serviço. Quickstart passo 2: `GET /events` responde com o broker parado. | **PASSA** |
| III | Sem mensagens no 001. `UnitOfWork` desenhado para receber o outbox no 002 (R7). | **N/A** |
| IV | `CHECK (reserved + sold <= total_quantity)` e demais invariantes na tabela `lots`. Lock evento → lotes. Testes concorrentes listados em R17 e no ADR-0003. | **PASSA** |
| V | Header `X-Correlation-Id` em todas as respostas do contrato. Logs com `time`, `level`, `service`, `msg` e `correlationId`. Teste de ausência da API key (quickstart passo 6). | **PASSA** |
| VI | Árvore de código com domínio sem dependências externas, portas definidas no domínio (`src/domain/ports/`) e implementadas pela infraestrutura, casos de uso sem `@nestjs` e regra de import no lint (R7, R18). | **PASSA** |
| VII | Testes unitários para RN-01 a RN-08; integração via Testcontainers; CI com lint, typecheck, unitários e integração (R19). | **PASSA** |
| VIII | O contrato cobre só RF-01 a RF-09. Visão pública sem campos além de RF-08. Complexidade nova registrada abaixo, com ADR. | **PASSA com registro** |
| IX | `catalog-migrate` + `depends_on` por health check; env obrigatório e validado (R11); tags fixas (R1); valores de dev no compose. | **PASSA** |
| Restrições técnicas | Nomes em inglês com mapeamento acima; artefatos em pt-BR; ADRs no formato Nygard. | **PASSA** |
| Fluxo de desenvolvimento | Branch `001-event-catalog` criada; spec, plan e ADRs commitados nela. A ressalva da avaliação inicial não vale mais. | **PASSA** |

Resultado: **nenhuma violação**. O design pode seguir para `/speckit-tasks`.

Os ADRs 0001 a 0003 estão com status **Proposto**. Pela constituição, a justificativa da
complexidade nova precisa existir antes da implementação. Os ADRs passam a **Aceito** depois que
o `/speckit-analyze` passar sem problema CRITICAL, antes da primeira tarefa de código. Assim, uma
correção que o analyze aponte num ADR ainda pode ser feita no próprio ADR.

### Reavaliação em 2026-11-06

O checklist de revisão ([checklists/review.md](checklists/review.md)) mudou spec, data-model,
contrato, research, quickstart e ADR-0003. Depois disso, o Constitution Check foi refeito contra
a constituição v1.0.0, e o resultado continua **nenhuma violação**. Pontos reforçados:

- **II**: o serviço sobe com banco ou broker fora, com a prontidão em "não pronto" (R10).
- **IV**: cada teste concorrente tem os resultados aceitos definidos (R17). As consultas leem
  evento e lotes de um único snapshot (R7). A espera sem limite pelo lock está justificada no
  ADR-0003.
- **V**: `X-Correlation-Id` em toda resposta, inclusive saúde e `/docs`. O erro de configuração
  não mostra o valor. Todo log sai em JSON, inclusive na subida e no `catalog-migrate` (R11,
  R15).
- **VIII**: nenhum requisito novo. As exclusões ficaram registradas como decisão de escopo nas
  Assumptions do spec.
- **IX**: o `catalog-migrate` valida `LOG_LEVEL`, e a chave real entra por variável, sem editar
  arquivo versionado (R11).

### Troca da biblioteca de acesso a dados (2026-11-06)

O acesso a dados passou de Kysely para Drizzle, com o
[ADR-0001](../../docs/adr/0001-acesso-a-dados-com-drizzle.md) reescrito e ainda **Proposto**.
Mudaram research (R4, R5, R17, R18 e R20), este plan, data-model e quickstart. O ADR-0003 não
mudou. O Constitution Check continua sem violação:

- **VI**: o `schema.ts` do Drizzle é modelo de persistência e fica na infraestrutura. As entidades
  continuam sem decorators, e a regra de import barra `drizzle-orm` e `drizzle-kit` no domínio e
  nos casos de uso (R18).
- **VIII**: a biblioteca nova continua registrada com ADR (Complexity Tracking).
- **IX**: o `catalog-migrate` continua aplicando as migrations no `docker compose up`, agora a
  partir de SQL gerado pelo drizzle-kit, versionado e revisado (R5).

### Correções do `/speckit-analyze` (2026-11-07)

O analyze apontou um conflito CRITICAL com o Princípio VII. O CI só disparava em PR para `main`,
e a constituição e o RNF-15 pedem CI em todo PR. FR-034, o cenário 7 da US6, R19 e T082 passaram
a disparar em todo `pull_request`, sem filtro de branch, e em `push` na `main`.

Ajustes menores, sem mudança de decisão:

- **V**: todo log, inclusive a falha de configuração e o `catalog-migrate`, vai para stdout
  (R11, R15). O `compose-smoke` confere isso.
- **VII**: há testes para a saída do `catalog-migrate` e para a subida com o banco inacessível.
  O teste do OpenAPI agora compara também parâmetros e corpos (R16, R17).
- **VIII**: as tarefas de fundação passaram a citar os requisitos que atendem.
- O filtro "público só vê `PUBLISHED`" ficou registrado como contrato da porta de leitura (R7).
- `INVALID_LOT_QUANTITY` tem um único motivo por recusa (data-model, contrato).

O Constitution Check continua **sem violação**.

### Segunda rodada do `/speckit-analyze` (2026-11-07)

O analyze apontou um conflito CRITICAL com o Princípio VI. A constituição diz que a
infraestrutura implementa as portas definidas pelo domínio, e o design punha as cinco portas em
`src/application/ports/`. Elas passaram para `src/domain/ports/` (R7, T014 a T016). São
interfaces sem dependência externa, então a regra de import (R18) não muda: o domínio continua
sem importar nada de fora, e os casos de uso importam as portas do domínio.

Ajustes menores, sem mudança de decisão:

- O `reason` de cada código de erro passou de tasks.md para
  [contracts/README.md](contracts/README.md), e T040 confere o corpo de cada erro contra ele.
- **IV**: os testes de concorrência cobrem encerrar durante a criação, a alteração e a remoção
  de lote (R17, ADR-0003, T086).
- **IX**: T076 confere que o `.nvmrc`, o `engines` e todo `FROM` do Dockerfile usam a mesma
  versão do Node.
- O quickstart, passo 6, usa `-T`, como o `compose-smoke`.

O Constitution Check continua **sem violação**.

### Emenda 2.0.0 da constituição (2026-12-10)

A constituição passou a proibir IDs da spec no código: o nome do teste descreve o comportamento,
em inglês, e o comentário explica o próprio código (Princípios VII e VIII). Mudaram FR-033,
SC-008, R17, tasks.md e quickstart. A T096 deixou de ser um teste que procura IDs nos títulos e
passou a criar o `traceability.md`, que diz qual teste prova cada requisito.

O Constitution Check contra a v2.0.0 continua **sem violação**.

## Complexity Tracking

Complexidade nova, no sentido do Princípio VIII: bibliotecas que definem a forma do código.

| Complexidade nova | Por que é necessária | Alternativa mais simples descartada porque |
|---|---|---|
| Drizzle (`drizzle-orm` para acesso a dados e para aplicar migrations, `drizzle-kit` para gerá-las), [ADR-0001](../../docs/adr/0001-acesso-a-dados-com-drizzle.md) | SQL explícito e tipado para `FOR UPDATE`, `CHECK` e, no 002, `UPDATE` condicional e outbox na mesma transação. Os tipos derivam do schema, que também gera as migrations SQL exigidas por RNF-13. | `pg` puro não tipa as consultas. ORMs (TypeORM, Prisma) põem decorators nas entidades ou dificultam o `UPDATE` condicional entre colunas. |
| `amqplib` + `amqp-connection-manager`, [ADR-0002](../../docs/adr/0002-cliente-rabbitmq.md) | A prontidão precisa conferir o broker já no 001 (FR-029, RNF-08) e voltar a OK quando ele reconecta. No 002, controle de ack, DLQ e topologia (Princípio III). | `amqplib` sozinho exige laço de reconexão próprio. O transporte do `@nestjs/microservices` traz request/reply, proibido pelo Princípio II, e limita ack e DLQ. |

Não entra nenhum componente de infraestrutura além de PostgreSQL e RabbitMQ, nenhum serviço além
do `catalog` e nenhum padrão arquitetural fora da constituição. O `catalog-migrate` usa a mesma
imagem do serviço com outro comando. O Testcontainers é ferramenta de teste e não aparece no
sistema em execução.
