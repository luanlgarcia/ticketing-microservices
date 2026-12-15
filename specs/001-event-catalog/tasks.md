---

description: "Lista de tarefas do bloco 001: catálogo de eventos e lotes"
---

# Tasks: Catálogo de eventos e lotes

**Input**: artefatos de design em `specs/001-event-catalog/`

**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md),
[data-model.md](data-model.md), [contracts/](contracts/README.md), [quickstart.md](quickstart.md)

**Tests**: obrigatórios. FR-033 e o Princípio VII exigem teste unitário para cada regra de RN-01 a
RN-08 e testes de integração contra PostgreSQL e RabbitMQ reais. Pela constituição,
tarefa sem teste passando não está concluída. Em cada história, os testes vêm antes da
implementação e precisam falhar antes dela.

**Organization**: as tarefas estão agrupadas por história de usuário, para que cada história possa
ser implementada e testada de forma independente.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: pode rodar em paralelo (arquivos diferentes, sem dependência de tarefa incompleta).
- **[Story]**: história a que a tarefa pertence (US1 a US6).
- Toda descrição traz o caminho exato do arquivo.

## Path Conventions

- O serviço é um projeto npm independente em `services/catalog/` (R2). O ambiente compartilhado
  fica na raiz: `compose.yaml`, `.github/workflows/`, `.nvmrc` e `docs/`.
- Os caminhos das tarefas partem da raiz do repositório.
- Os códigos de erro e o corpo `{ code, message, details? }` estão em
  [contracts/README.md](contracts/README.md). As operações e os schemas estão em
  [contracts/catalog-http.openapi.yaml](contracts/catalog-http.openapi.yaml).
- Os nomes de teste descrevem o comportamento, em inglês (`should ...`). Nem eles nem os
  comentários do código citam IDs (Princípio VII): o requisito que cada teste prova está na
  própria tarefa e, no fim, em traceability.md (T096).

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: aceitar os ADRs e inicializar o projeto do `catalog`.

- [X] T001 Mudar o Status de `Proposto` para `Aceito` em docs/adr/0001-acesso-a-dados-com-drizzle.md, docs/adr/0002-cliente-rabbitmq.md e docs/adr/0003-concorrencia-nas-escritas-do-catalogo.md, só depois que o `/speckit-analyze` passar sem problema CRITICAL e antes de qualquer tarefa de código (plan.md, Constitution Check pós-design; Princípio VIII). Obs: Decidi não fazer.
- [X] T002 Criar .nvmrc na raiz com `24.20.0` (RNF-13, RNF-15; R1)
- [X] T003 Criar services/catalog/package.json com `"name": "catalog"`, `"private": true`, `"engines": { "node": "24.20.0" }` e os scripts `build` (`nest build`), `start` (`node dist/main.js`), `migrate` (`node dist/infrastructure/database/migrate.js`), `db:generate` (`drizzle-kit generate`), `lint` (`eslint . && prettier --check .`), `format` (`prettier --write .`), `typecheck` (`tsc --noEmit`), `test:unit` (`jest --selectProjects unit`) e `test:integration` (`jest --selectProjects integration --runInBand`); instalar NestJS 11 (`@nestjs/common`, `@nestjs/core`, `@nestjs/platform-express`, `@nestjs/config`, `@nestjs/swagger`, `@nestjs/terminus`), `drizzle-orm`, `pg`, `amqplib`, `amqp-connection-manager`, `class-validator`, `class-transformer`, `nestjs-pino`, `pino`, `pino-http`, `reflect-metadata`, `rxjs` e `express` (a mesma major usada pelo `@nestjs/platform-express`, porque T032 importa o parser JSON dele), e como desenvolvimento TypeScript 5.x, `drizzle-kit`, `@nestjs/cli`, `@nestjs/testing` (T035 troca o `Clock` com `overrideProvider`), `jest`, `ts-jest`, `@types/jest`, `supertest`, `@types/supertest`, `@types/express`, `@types/pg`, `@types/amqplib`, `@types/node`, `testcontainers`, `@testcontainers/postgresql`, `@testcontainers/rabbitmq`, `eslint`, `typescript-eslint`, `@eslint/js`, `prettier`, `eslint-config-prettier` e `yaml`, com versões exatas, gerando services/catalog/package-lock.json (RNF-14, RNF-15; R1, R4, R5, R9 a R11, R15 a R17)
- [X] T004 [P] Criar services/catalog/tsconfig.json (`"strict": true`, `experimentalDecorators`, `emitDecoratorMetadata`, `target` ES2023, incluindo `src`, `test`, `jest.config.ts` e `drizzle.config.ts`, para que typecheck e lint cubram os dois arquivos de configuração), services/catalog/tsconfig.build.json (só `src`, `rootDir` `src`, saída em `dist/`) e services/catalog/nest-cli.json apontando para `tsconfig.build.json` (RNF-15; Restrições técnicas: TypeScript strict)
- [X] T005 [P] Criar services/catalog/eslint.config.mjs com `typescript-eslint` e a regra de dependência entre camadas de R18: em `src/domain/**`, `no-restricted-imports` proíbe `@nestjs/*`, `drizzle-orm`, `drizzle-kit`, `pg`, `amqplib`, `amqp-connection-manager`, `class-validator`, `class-transformer`, `nestjs-pino`, `pino` e qualquer import de `application/` ou `infrastructure/`; em `src/application/**`, os mesmos pacotes e qualquer import de `infrastructure/`; os pacotes entram em `patterns` (`drizzle-orm` e `drizzle-orm/*`, como `@nestjs/*`), porque `paths` só casa o nome exato e o Drizzle é importado por subcaminho (`drizzle-orm/pg-core`, `drizzle-orm/node-postgres`); em todo o código, `no-restricted-globals` proíbe `Event` (R3); a pasta `drizzle/` fica fora do lint (RNF-14, RNF-15; Princípio VI, R18)
- [X] T006 [P] Criar services/catalog/jest.config.ts com dois projetos, ambos com `ts-jest` e `tsconfig.json`: `unit` (`test/unit/**/*.spec.ts`) e `integration` (`test/integration/**/*.spec.ts`, `globalSetup` e `globalTeardown` de `test/support/`, `testTimeout` de 120 s) (FR-033, RNF-14; R17)
- [X] T007 Escrever services/catalog/test/unit/architecture/layer-rules.spec.ts, que usa a API do ESLint (`lintText` com `filePath` virtual) para provar que um import de `@nestjs/common`, `drizzle-orm`, `drizzle-orm/pg-core`, `drizzle-kit` ou `pg` em `src/domain/` e em `src/application/`, um import de `infrastructure/` em `src/application/` e o uso do global `Event` falham o lint, e que os mesmos imports em `src/infrastructure/` passam (RNF-14; Princípio VI, R18)

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: domínio base, portas, configuração, logs com correlation id, banco com migrations e
repositórios, pipeline HTTP comum e suporte de teste. Todas as histórias usam essas peças.

**⚠️ CRITICAL**: nenhuma história começa antes desta fase terminar.

### Domínio base

- [X] T008 [P] Criar services/catalog/src/domain/shared/domain-error.ts com a classe abstrata `DomainError` (`code: string`, `details: ErrorDetail[]`) e o tipo `ErrorDetail` (`reason`, `field?`, `currentStatus?`, `lotIds?`, `committed?`), espelhando `ErrorDetail` do contrato, sem import externo (FR-024, SC-002)
- [x] T009 [P] Criar services/catalog/src/domain/event/event-status.ts com `EventStatus` = `'DRAFT' | 'PUBLISHED' | 'CLOSED'` e a lista dos três valores (RN-01; mapeamento de termos em plan.md)
- [x] T010 Criar services/catalog/src/domain/event/errors.ts com uma subclasse de `DomainError` por código de contracts/README.md, exceto `VALIDATION_ERROR`, `UNAUTHENTICATED` e `INTERNAL_ERROR`, que são da borda: `EventNotFoundError` e `LotNotFoundError` sem detalhe; `InvalidStatusTransitionError`, `EventNotDeletableError` e `LotsFrozenError` com `{ reason: 'STATUS_NOT_ALLOWED', currentStatus }`; `EventNotPublishableError` com `NO_LOTS` e/ou `START_NOT_IN_FUTURE`; `EventFieldNotEditableError` com `{ reason: 'NOT_EDITABLE', field }` por campo recusado; `EventStartConflictsWithLotsError` com `{ reason: 'LOT_WINDOW_ENDS_AFTER_START', lotIds }` (ids em ordem crescente); `InvalidLotPriceError` com `{ reason: 'NOT_POSITIVE_INTEGER', field: 'priceCents' }`; `InvalidSalesWindowError` com `START_NOT_BEFORE_END` e/ou `END_AFTER_EVENT_START`; `InvalidLotQuantityError` com um único detalhe, `NOT_POSITIVE_INTEGER` ou `BELOW_COMMITTED` (+ `committed`), com `field: 'totalQuantity'`; `LotNotRemovableError` sem detalhe (FR-024, SC-002; RN-01 a RN-06, FR-015)
- [x] T011 [P] Escrever services/catalog/test/unit/domain/lot-availability.spec.ts, falhando antes de T012, para provar RN-07 e RN-08: a tabela de exemplos de data-model.md, seção "Valores derivados" (100/0/0 → 100 e `null`; 100/10/25 → 65 e `null`; 100/0/100 → 0 e `SOLD_OUT`; 100/10/90 → 0 e `TEMPORARILY_UNAVAILABLE`; 30/30/0 → 0 e `TEMPORARILY_UNAVAILABLE`); `onSale` verdadeiro só com `status = PUBLISHED`, `salesStartsAt ≤ now < salesEndsAt` e `available > 0`, cobrindo `now` igual ao início (à venda), `now` igual ao fim (não está), `DRAFT`, `CLOSED` e disponível zero; `outOfStock` independente da janela e do status (FR-019)
- [x] T012 Criar services/catalog/src/domain/event/lot-availability.ts com as funções puras `available(lot)`, `isOnSale(status, lot, now)` e `outOfStock(lot)`, exatamente como em data-model.md, seção "Valores derivados" (RN-07, RN-08, FR-016, FR-017, FR-019)
- [x] T013 Criar o esqueleto do agregado em services/catalog/src/domain/event/lot.ts e services/catalog/src/domain/event/event.ts: estado com getters somente leitura (`Event`: `id`, `name`, `description`, `venue`, `startsAt`, `status`, `lots`; `Lot`: `id`, `eventId`, `name`, `priceCents`, `totalQuantity`, `reserved`, `sold`, `salesStartsAt`, `salesEndsAt`), `Event.rehydrate(props)` e `Lot.rehydrate(props)` para reconstruir a partir do banco sem revalidar, e a lista `removedLotIds` do evento, que `removeLot` preenche (US3) e o repositório consome; ainda sem comportamento de negócio (RF-01, RF-03)

### Portas do domínio

As portas ficam em `src/domain/ports/`, porque o Princípio VI diz que a infraestrutura implementa
as portas definidas pelo domínio (R7). São interfaces sem dependência externa; os casos de uso as
importam do domínio.

- [x] T014 [P] Criar services/catalog/src/domain/ports/clock.ts (`Clock.now(): Date`) e services/catalog/src/domain/ports/id-generator.ts (`IdGenerator.next(): string`) (FR-001, FR-025; R7, R8; Princípio VI)
- [x] T015 Criar services/catalog/src/domain/ports/event-repository.ts (`findByIdForUpdate(id): Promise<Event | null>`, `save(event)`, `delete(id)`) e services/catalog/src/domain/ports/unit-of-work.ts (`run<T>(work: (repos: { events: EventRepository }) => Promise<T>): Promise<T>`) (FR-022; R7)
- [x] T016 Criar services/catalog/src/domain/ports/catalog-read-repository.ts com os read models crus (evento com `status` e lotes com `totalQuantity`, `reserved`, `sold` e janela; item de listagem com `id`, `name`, `venue`, `startsAt` e `status`) e os métodos `listPublished({ page, pageSize })`, `findPublishedById(id)`, `listForOrganizer({ status?, page, pageSize })` e `findByIdForOrganizer(id)`; as listagens devolvem `{ items, hasNext }`; o comentário da porta registra que `listPublished` e `findPublishedById` só devolvem eventos `PUBLISHED`, contrato que todo adaptador cumpre (RF-06 a RF-09, FR-020, FR-022; R7, R14)
- [x] T017 [P] Criar services/catalog/test/unit/support/fakes.ts, depois de T013, T015 e T016, com `FixedClock`, `SequentialIdGenerator`, `InMemoryUnitOfWork` com `InMemoryEventRepository` (que reidrata cópias, para que uma recusa não altere o estado guardado) e `InMemoryCatalogReadRepository`, que cumpre o mesmo contrato da porta (só `PUBLISHED` nas consultas públicas), usados só nos testes unitários dos casos de uso; não valem como teste de integração (FR-033; Princípio VII)

### Configuração, logs e correlation id

- [x] T018 [P] Escrever services/catalog/test/unit/infrastructure/config/env.spec.ts, falhando antes de T019: para cada variável de R11 (`PORT` inteiro de 1 a 65535; `DATABASE_URL` URL `postgres://`; `RABBITMQ_URL` URL `amqp://`; `ORGANIZER_API_KEY` texto com pelo menos 32 caracteres; `LOG_LEVEL` `fatal`, `error`, `warn`, `info`, `debug` ou `trace`), ausência ou valor inválido gera erro que nomeia a variável e o motivo e nunca contém o valor; o subconjunto do `catalog-migrate` exige só `DATABASE_URL` e `LOG_LEVEL`; a linha formatada do erro é JSON com `time`, `level`, `service` e `msg`; `writeConfigError(error, stream)` escreve essa linha no stream recebido, que no boot é `process.stdout` (FR-031, RNF-12; Princípio V)
- [x] T019 Criar services/catalog/src/infrastructure/config/env.ts: classes `CatalogEnv` e `MigrateEnv` com `class-validator`, função `validateEnv(schema, env)` usada no `ConfigModule.forRoot({ validate })`, sem valor padrão no código, `ConfigValidationError` com a lista `{ variable, reason }`, `formatConfigError(error)`, que produz uma linha JSON no formato de R15 sem nenhum valor, e `writeConfigError(error, stream = process.stdout)`, que a escreve na saída padrão, nunca em stderr (FR-031, R11, R15; Princípios V e IX)
- [x] T020 Criar services/catalog/src/infrastructure/observability/correlation-context.ts (`AsyncLocalStorage` com `run(id, fn)` e `get()`) e services/catalog/src/infrastructure/observability/correlation-id.middleware.ts, que reaproveita `X-Correlation-Id` quando é UUID, senão gera UUID v4, executa o resto da requisição dentro do contexto e devolve o header em toda resposta, inclusive de erro (FR-027, R15)
- [x] T021 Criar services/catalog/src/infrastructure/observability/logger.module.ts com `nestjs-pino`: uma linha JSON por ocorrência com `time` ISO 8601, `level` como texto, `service: "catalog"`, `msg` e `correlationId` vindo de `CorrelationContext`, sem chave repetida; linha de acesso só com método, caminho sem query string, status, duração e `correlationId`, inclusive na linha emitida no fim da resposta, e nunca headers, corpo, query string ou valores de entrada; `redact` de `x-api-key` e `authorization` como segunda barreira; nível de `LOG_LEVEL`; destino `process.stdout` para todos os níveis, inclusive `error` e `fatal`; e `createLogger(level, stream = process.stdout)` exportado para o boot, o `catalog-migrate` e a captura de linhas nos testes (FR-028, R15; Princípio V)
- [x] T022 [P] Criar, depois de T014, services/catalog/src/infrastructure/system/system-clock.ts (`SystemClock`) e services/catalog/src/infrastructure/system/uuid-id-generator.ts (`crypto.randomUUID()`) (FR-001, FR-025; R8)

### Banco de dados

- [x] T023 Criar services/catalog/src/infrastructure/database/schema.ts com `pgTable` (R4, ADR-0001), seguindo data-model.md, seção "Persistência", com propriedades em camelCase e o nome da coluna em snake_case escrito explicitamente: `events` com `id` `uuid` PK sem default no banco (o id vem do `IdGenerator`, R8), `name` `varchar(200)` não nulo, `description` `varchar(5000)` nulo, `venue` `varchar(200)` não nulo, `starts_at` `timestamptz` não nulo e `status` `text` não nulo, tipado com `$type<EventStatus>()` por `import type` de T009; `lots` com todas as colunas não nulas: `id` `uuid` PK sem default, `event_id` `uuid` com `references(() => events.id, { onDelete: 'cascade' })`, `name` `varchar(100)`, `price_cents` e `total_quantity` `integer`, `reserved` e `sold` `integer` com `default(0)`, `sales_starts_at` e `sales_ends_at` `timestamptz`; toda coluna `timestamptz` declarada como `timestamp(nome, { withTimezone: true, mode: 'date' })`, porque sem `withTimezone` o Drizzle cria `timestamp` sem fuso (R4, R13); os sete `CHECK` com os nomes de data-model.md, cada um como `` check(nome, sql`...`) `` interpolando só colunas e com as constantes escritas no texto do template, porque DDL não aceita parâmetro: `events_status_check` (`CHECK (status IN ('DRAFT', 'PUBLISHED', 'CLOSED'))`), `lots_price_cents_check` (`CHECK (price_cents > 0)`), `lots_total_quantity_check` (`CHECK (total_quantity > 0)`), `lots_reserved_check` (`CHECK (reserved >= 0)`), `lots_sold_check` (`CHECK (sold >= 0)`), `lots_sales_window_check` (`CHECK (sales_starts_at < sales_ends_at)`) e `lots_stock_invariant` (`CHECK (reserved + sold <= total_quantity)`); os índices `events_status_starts_at_id_idx` em `(status, starts_at, id)`, `events_starts_at_id_idx` em `(starts_at, id)` e `lots_event_id_idx` em `(event_id, id)`; e os tipos de linha exportados com `$inferSelect` e `$inferInsert`, sem tipo escrito à mão (RN-04 a RN-07, Princípio IV)
- [x] T024 Criar services/catalog/drizzle.config.ts (`defineConfig` com `dialect: 'postgresql'`, `schema: './src/infrastructure/database/schema.ts'` e `out: './drizzle'`, sem `dbCredentials`, porque `generate` não conecta) e gerar a primeira migration com `npm run db:generate -- --name create_catalog_schema`, que cria services/catalog/drizzle/0000_create_catalog_schema.sql e services/catalog/drizzle/meta/ (journal e snapshot); antes do commit, ler o SQL gerado e conferir contra data-model.md, seção "Persistência" (R5): tipos e nulidade, com `starts_at`, `sales_starts_at` e `sales_ends_at` como `timestamp with time zone`; `DEFAULT 0` em `reserved` e `sold`; cada `CHECK`, com nome e expressão; FK com `ON DELETE CASCADE`; e os três índices. Se a revisão achar divergência, corrigir T023 e gerar de novo, sem editar o SQL à mão. Versionar o `.sql` e a pasta `meta/`, e nunca usar `drizzle-kit push` (FR-032, RNF-13; R5)
- [ ] T025 Criar services/catalog/src/infrastructure/database/create-database.ts (`pg.Pool` a partir de `DATABASE_URL`, `drizzle(pool, { schema })` de `drizzle-orm/node-postgres`, o tipo `Database` exportado e `pool.on('error')` registrado em log, para que a queda do banco não derrube o processo) e services/catalog/src/infrastructure/database/migrate.ts (R5, FR-032) com: (a) a função exportada `runMigrations(databaseUrl, migrationsFolder = path.resolve(__dirname, '../../../drizzle'))`, caminho que aponta para services/catalog/drizzle/ tanto a partir de `src/` (testes) quanto de `dist/` (imagem); ela abre um único `pg.Client`, toma `` sql`select pg_advisory_lock(${MIGRATION_LOCK_KEY})` `` com a chave constante como parâmetro, roda o `migrate` de `drizzle-orm/node-postgres/migrator` nessa mesma conexão e, num `finally`, libera o lock com `pg_advisory_unlock` e fecha a conexão; (b) a função exportada `runMigrateCommand(env, stream = process.stdout): Promise<number>`, que valida `MigrateEnv` (T019; na falha, `writeConfigError` no mesmo stream), registra início, fim e falha em JSON com `createLogger(level, stream)` (T021), sem a URL do banco, e devolve 0 no sucesso ou 1 na falha; (c) o entrypoint do `catalog-migrate`, executado só quando o arquivo é o principal (`require.main === module`), que chama `runMigrateCommand(process.env)` e sai com o código devolvido. Todas as linhas vão para stdout (FR-028; Princípio V)
- [ ] T026 Criar services/catalog/src/infrastructure/database/drizzle-unit-of-work.ts e services/catalog/src/infrastructure/database/drizzle-event-repository.ts (FR-011, FR-016, FR-022, RN-06, RN-07; ADR-0003; ADR-0001, técnicas 1 e 3; R6, R7). As duas usam só o query builder, sem `db.query`, `sql.raw` nem concatenação de string:
  - `run` abre `db.transaction(..., { isolationLevel: 'read committed' })` e entrega um `DrizzleEventRepository` ligado ao `tx`.
  - `findByIdForUpdate` devolve `null` sem consultar quando o id não é UUID. Caso contrário, lê primeiro o evento com `.where(eq(events.id, id)).for('update')`, depois os lotes com `.where(eq(lots.eventId, id)).orderBy(asc(lots.id)).for('update')`, e reidrata o agregado.
  - `save` faz upsert (`onConflictDoUpdate`) do evento e de cada lote atual. Os valores do lote são tipados como `Omit<typeof lots.$inferInsert, 'reserved' | 'sold'>`: o insert usa o `DEFAULT 0` do banco, e o update grava só `name`, `priceCents`, `totalQuantity`, `salesStartsAt` e `salesEndsAt`.
  - Para cada id em `removedLotIds`, `save` roda `tx.delete(lots).where(and(eq(lots.id, lotId), eq(lots.eventId, eventId), eq(lots.reserved, 0), eq(lots.sold, 0))).returning({ id: lots.id })` e lança erro (500) se nenhuma linha voltar.
  - `delete` remove o evento, e os lotes saem em cascata.
  - Erros do banco, inclusive `CHECK` violado, sobem sem conversão e viram 500.
- [ ] T027 Criar services/catalog/src/infrastructure/database/drizzle-catalog-read-repository.ts (FR-018 a FR-022; R7, R14), com o query builder:
  - Cada consulta de evento lê evento e lotes de um mesmo snapshot: numa única instrução SQL, ou numa transação `db.transaction(..., { isolationLevel: 'repeatable read', accessMode: 'read only' })`. Os lotes vêm em `asc(lots.salesStartsAt), asc(lots.id)`.
  - `listPublished` e `findPublishedById` só devolvem eventos `PUBLISHED`, como pede o contrato da porta (T016).
  - As listagens ordenam por `asc(events.startsAt), asc(events.id)` e usam `.limit(pageSize + 1).offset((page − 1) × pageSize)` para calcular `hasNext`, sem `COUNT`.
  - Id que não é UUID devolve `null` sem consultar o banco.

### Pipeline HTTP

- [ ] T028 [P] Escrever services/catalog/test/unit/infrastructure/http/validation.spec.ts, falhando antes de T029, chamando `validate` do `class-validator` sobre DTOs de teste: data com `Z` ou `±hh:mm` e ano de quatro dígitos é aceita e vira `Date`, com frações além do milissegundo descartadas; data sem fuso → `MISSING_TIMEZONE`; data fora do formato, ano com mais de quatro dígitos ou data inexistente (`2027-02-30`) → `INVALID_DATE`; texto aparado nas pontas; vazio depois de aparado → `EMPTY`; acima do limite contado em code points → `TOO_LONG`, com um emoji contando 1; descrição vazia ou só com espaços vira `null`; número acima de 2.147.483.647 → `OUT_OF_RANGE`; tipo JSON errado → `INVALID_TYPE` (FR-024, FR-025)
- [ ] T029 Criar services/catalog/src/infrastructure/http/validation.ts com os motivos de `VALIDATION_ERROR` de contracts/README.md (`MALFORMED_BODY`, `BODY_TOO_LARGE`, `REQUIRED`, `UNKNOWN_FIELD`, `INVALID_TYPE`, `NULL_NOT_ALLOWED`, `EMPTY`, `EMPTY_PATCH`, `TOO_LONG`, `MISSING_TIMEZONE`, `INVALID_DATE`, `OUT_OF_RANGE`), os decorators reutilizáveis `IsDateTimeWithOffset`, `TrimmedText(max)`, `OptionalDescription` e `IntegerCeiling` (até 2.147.483.647), a contagem de tamanho por code points (`[...texto].length`, não o `MaxLength` do `class-validator`, que desconta seletores de variação e divergiria do `varchar`) e o `ValidationPipe` do serviço: corpo ausente ou que não é objeto JSON → `MALFORMED_BODY`, e o `exceptionFactory` gera `{ code: 'VALIDATION_ERROR', message, details: [{ reason, field }] }` sem ecoar o valor recebido (FR-024, FR-025, R12, R13)
- [ ] T030 Criar services/catalog/src/infrastructure/http/domain-error.filter.ts (R12): `EVENT_NOT_FOUND` e `LOT_NOT_FOUND` → 404; os demais `DomainError` → 422; falha de validação → 400 `VALIDATION_ERROR`; `ServiceUnavailableException` do Terminus passa sem conversão (corpo `HealthStatus`); as demais `HttpException` do framework mantêm o status; qualquer outro erro, inclusive banco indisponível, `CHECK` violado e `DELETE` com guarda que não removeu nada, → 500 `{ code: 'INTERNAL_ERROR', message }` sem detalhe, com log em nível `error` contendo `correlationId`, `code` e stack (FR-024, FR-028; Edge Case "Falha do armazenamento"; data-model.md)
- [ ] T031 [P] Criar, depois de T019, de onde vem a chave, services/catalog/src/infrastructure/http/api-key.guard.ts: lê `X-API-Key`, compara com `ORGANIZER_API_KEY` por `crypto.timingSafeEqual` sobre os hashes SHA-256 das duas chaves e, quando falta ou difere, responde 401 `UNAUTHENTICATED` sem consultar nada; nunca loga o valor (FR-023, RNF-11, R12)
- [ ] T032 Criar services/catalog/src/infrastructure/http/configure-app.ts, usado igualmente por `main.ts` e pelos testes, e services/catalog/src/infrastructure/http/json-body.decorator.ts: `app.use` do middleware de correlation id antes de tudo; parser JSON com limite `100kb` registrado à mão (a app nasce com `bodyParser: false`), que guarda o próprio erro na requisição em vez de responder (`entity.parse.failed` → `MALFORMED_BODY`, `entity.too.large` → `BODY_TOO_LARGE`); o decorator de parâmetro `@JsonBody()`, que roda depois do guard e transforma esse erro em 400, mantendo a ordem credencial (401) → forma (400) → existência (404) → regras (422) de contracts/README.md, enquanto rotas sem corpo ignoram o que vier; `ValidationPipe` de T029 global com `whitelist`, `forbidNonWhitelisted` e `transform`; e o filtro de T030 (FR-023, FR-024, R12)
- [ ] T033 Criar services/catalog/src/infrastructure/tokens.ts (tokens de injeção das portas), services/catalog/src/infrastructure/app.module.ts (composição exposta como módulo dinâmico `AppModule.register({ logStream? })`, que chama `ConfigModule.forRoot({ isGlobal: true, validate })` de T019 no registro, e não na carga do arquivo, para que cada app de teste valide o próprio ambiente; `LoggerModule` de T021 escrevendo em `logStream` ou, sem ele, em `process.stdout`; `createDatabase` de T025 sem consultar o banco na subida, porque o pool só conecta na primeira consulta e o serviço precisa subir com o banco inacessível, e com o pool fechado no `onModuleDestroy`; e `Clock`, `IdGenerator`, `UnitOfWork` e `CatalogReadRepository` ligados às implementações; o guard de T031 não é global e entra só nos controllers do organizador), services/catalog/src/infrastructure/http/organizer/organizer.module.ts e services/catalog/src/infrastructure/http/public/public.module.ts, ainda sem controllers, e services/catalog/src/main.ts, que valida o ambiente antes de criar a app (na falha, `writeConfigError` em stdout e `process.exit(1)`), cria a app com `AppModule.register()`, `bufferLogs` e `bodyParser: false`, usa o logger do pino, chama `configureApp` e escuta em `PORT` (FR-029, FR-031; R7, R10, R11; Princípio V)

### Suporte de teste e testes da fundação

- [ ] T034 Criar services/catalog/test/support/containers.ts com as tags completas das imagens, conferidas no registro (PostgreSQL 18 e RabbitMQ 4, variante `-alpine`, nunca `latest` nem tag só de major; R1), exportadas como `POSTGRES_IMAGE` e `RABBITMQ_IMAGE`, repetidas no compose (T081) e conferidas por T076, e com funções para subir cada container; e services/catalog/test/support/global-setup.ts e services/catalog/test/support/global-teardown.ts, que sobem um PostgreSQL e um RabbitMQ compartilhados, criam o schema com `runMigrations` (T025) a partir das migrations SQL versionadas em services/catalog/drizzle/, nunca com `drizzle-kit push`, e expõem `DATABASE_URL` e `RABBITMQ_URL` aos testes (FR-033, RNF-14; R5, R17)
- [ ] T035 Criar services/catalog/test/support/app-factory.ts e services/catalog/test/support/fixtures.ts (FR-033, RNF-14; R17).
  - A fábrica ajusta `process.env` antes de chamar `AppModule.register({ logStream })` de T033: `DATABASE_URL` e `RABBITMQ_URL` próprios, quando informados, e uma `ORGANIZER_API_KEY` de teste com 32 caracteres ou mais.
  - Ela monta a app com `Test.createTestingModule` do `@nestjs/testing` e troca o `Clock` por um relógio fixo com `overrideProvider` do token de T033.
  - Ela aceita controllers extras, registrados no módulo de teste, como a sonda de T040.
  - O stream recebido captura as linhas de log desde a subida da app.
  - A fábrica chama `configureApp`.
  - As fixtures limpam as tabelas entre testes, inserem eventos em qualquer status e lotes, e gravam `reserved` e `sold` arbitrários com `db.update(lots).set({ reserved, sold })` do Drizzle (os lotes preparados de R17).
  - Elas também leem o estado gravado, para conferir que uma recusa não alterou nada.
- [ ] T036 [P] Escrever services/catalog/test/integration/database/migrations.spec.ts, em bancos vazios criados com `CREATE DATABASE` no PostgreSQL compartilhado (R5, R17):
  - `runMigrations` cria as colunas, tipos, nulidade, FK com `ON DELETE CASCADE`, os três índices e os sete `CHECK` com os nomes de data-model.md, conferidos em `pg_constraint` e `pg_indexes`.
  - Rodar de novo não muda nada, e a tabela de controle do migrator continua com uma linha por migration.
  - Duas execuções simultâneas terminam sem erro e aplicam cada migration uma vez (advisory lock).
  - Tudo ou nada (Edge Case "Falha ao aplicar o esquema", FR-032): uma pasta temporária com journal próprio e duas migrations, a segunda com SQL inválido, faz `runMigrations` falhar sem deixar nenhuma tabela da primeira. Se a versão fixada do Drizzle não aplicar as pendentes numa única transação, este teste falha, e R5 precisa ser revisto antes de seguir.
  - Os `CHECK` recusam, direto no banco: `price_cents = 0` (RN-04); `sales_starts_at >= sales_ends_at` (RN-05); `total_quantity = 0`, `reserved < 0`, `sold < 0` e `reserved + sold > total_quantity` (RN-06, RN-07); e status desconhecido.
  - Saída do `runMigrateCommand` de T025 (FR-028, FR-032), com um stream de captura:
    - no sucesso, código 0 e linhas JSON com `time`, `level`, `service` e `msg`;
    - com `DATABASE_URL` inválida, código 1 e a linha de `writeConfigError`;
    - com o banco inacessível, código 1 e uma linha `error` em JSON;
    - em nenhum caso aparece `DATABASE_URL` nem a senha dela.
- [ ] T037 [P] Escrever services/catalog/test/integration/database/drizzle-event-repository.spec.ts (FR-011, FR-016, FR-022; ADR-0003):
  - `findByIdForUpdate` reidrata evento e lotes, e devolve `null` para id inexistente e para id que não é UUID.
  - Enquanto outra conexão mantém o evento travado, `findByIdForUpdate` espera o commit dela.
  - `save` insere, altera e remove lotes.
  - `save` sobre um lote preparado com `reserved = 10` e `sold = 5` não altera esses valores (FR-016).
  - Guarda do `DELETE`: monta-se à mão um agregado reidratado, com o lote em `removedLotIds` e `reserved = 0` em memória, enquanto o banco tem `reserved = 5`. O `DELETE` não remove nada, `save` lança erro e a transação é desfeita.
  - `delete` remove o evento e os lotes.
- [ ] T038 [P] Escrever services/catalog/test/integration/database/drizzle-catalog-read-repository.spec.ts: ordem `starts_at, id`, inclusive com inícios empatados; `hasNext` com exatamente `pageSize` e com `pageSize + 1` itens; página além da última vazia; filtro por status; `listPublished` e `findPublishedById` ignoram `DRAFT` e `CLOSED`; lotes em ordem de `sales_starts_at, id` (FR-019, FR-021)
- [ ] T039 [P] Escrever services/catalog/test/integration/concurrency/read-snapshot.spec.ts (FR-022): enquanto transações concorrentes, em `Promise.all` sobre conexões distintas, gravam o mesmo marcador na descrição do evento e no nome dos lotes, centenas de leituras de `findByIdForOrganizer` e `findPublishedById` nunca mostram marcadores diferentes entre o evento e os lotes
- [ ] T040 [P] Escrever services/catalog/test/integration/http/http-pipeline.spec.ts, com um controller de sonda em services/catalog/test/support/probe.controller.ts. A sonda tem uma rota pública com corpo, uma rota protegida pelo guard e rotas que lançam cada `DomainError`, um erro qualquer e uma escrita que viola `lots_stock_invariant`. O teste confere (FR-023, FR-024, RNF-11):
  - Cada código de contracts/README.md sai com o status e o corpo previstos, inclusive o `reason` e os campos de cada item de `details`, e o 500 não traz detalhe.
  - Sem `X-API-Key`, ou com chave errada, a resposta é 401 mesmo com corpo malformado (401 antes de 400).
  - JSON malformado → `MALFORMED_BODY`.
  - Corpo acima de 100 KB → 400 `BODY_TOO_LARGE`, não 413.
  - Sem `Content-Type: application/json` → 400.
  - Campo desconhecido → `UNKNOWN_FIELD`.
  - Toda resposta, inclusive de erro, traz `X-Correlation-Id`.
- [ ] T041 [P] Escrever services/catalog/test/integration/observability/correlation-id.spec.ts (RNF-06, FR-027, SC-007): UUID enviado é devolvido; valor que não é UUID é trocado por um UUID gerado; sem header, a resposta traz um UUID novo; com requisições simultâneas, filtrar as linhas capturadas pelo id devolvido traz todas as linhas daquela requisição e nenhuma de outra
- [ ] T042 [P] Escrever services/catalog/test/integration/observability/logging.spec.ts (RNF-07, FR-028, SC-007): toda linha capturada, inclusive as da subida da app, é JSON com `time`, `level` em texto, `service: "catalog"`, `msg` e um único `correlationId`; a linha de acesso traz só método, caminho sem query string, status, duração e `correlationId`; o valor de `X-API-Key`, válido ou inválido, o corpo e os valores da query nunca aparecem, nem em 400 nem em 401; o 500 gera linha `error` com `code` e stack

**Checkpoint**: fundação pronta. As histórias podem começar.

---

## Phase 3: User Story 1 - Organizador monta e publica um evento (Priority: P1) 🎯 MVP

**Goal**: o organizador cria um evento em `DRAFT`, adiciona lotes e publica (RF-01, RF-03 na
criação, RF-04, RN-01, RN-02, RN-04, RN-05, RN-06, RNF-11).

**Independent Test**: com a credencial, criar um evento, criar um lote e publicar; cada violação
de RN-02, RN-04, RN-05 e RN-06 responde 422 com o código da regra e não altera nada.

### Tests for User Story 1 ⚠️

> Escrever primeiro e confirmar que falham antes da implementação.

- [ ] T043 [P] [US1] Escrever services/catalog/test/unit/domain/lot-rules.spec.ts para provar RN-04, RN-05 e RN-06 em `Lot.create`: preço `0`, `-1` e `150.5` → `INVALID_LOT_PRICE`; início igual ao fim ou depois dele → `START_NOT_BEFORE_END`; fim depois do início do evento → `END_AFTER_EVENT_START`; fim igual ao início do evento aceito; os dois motivos da janela juntos no mesmo erro; janela que começa no passado ou que já terminou aceita (Edge Cases); quantidade `0`, `-1` e `1.5` → `NOT_POSITIVE_INTEGER`; com mais de uma regra violada, recusa pela primeira na ordem RN-04 → RN-05 → RN-06; lote novo com `reserved = 0`, `sold = 0` e disponível igual ao total (FR-009)
- [ ] T044 [P] [US1] Escrever services/catalog/test/unit/domain/event-create-publish.spec.ts para provar RN-01, RN-02 e FR-015: `Event.create` nasce `DRAFT`, inclusive com início no passado (Assumptions); `addLot` aceita em `DRAFT` e `PUBLISHED`, aceita janelas sobrepostas e, em `CLOSED` (reidratado), recusa com `LOTS_FROZEN` antes de qualquer erro do lote; `publish(now)` sem lote → `NO_LOTS`, com `startsAt` igual ou anterior a `now` → `START_NOT_IN_FUTURE`, e os dois juntos no mesmo `EVENT_NOT_PUBLISHABLE`; publicar sem nenhum lote dentro da janela é aceito; publicar `PUBLISHED` ou `CLOSED` → `INVALID_STATUS_TRANSITION` com `currentStatus`, antes de RN-02
- [ ] T045 [P] [US1] Escrever services/catalog/test/unit/application/create-event.spec.ts, services/catalog/test/unit/application/create-lot.spec.ts e services/catalog/test/unit/application/publish-event.spec.ts com os fakes de T017: o id vem do `IdGenerator`; evento inexistente → `EVENT_NOT_FOUND`; `publish` usa `clock.now()`; uma recusa não grava nada (RF-01, RF-03, RF-04)
- [ ] T046 [P] [US1] Escrever services/catalog/test/integration/http/organizer-create-publish.spec.ts com os cenários 1 a 9 da US1, para provar RF-01, RF-03 e RF-04:
  - Criar evento → 201 com `status: DRAFT` e `lots: []`.
  - Criar lote em rascunho → 201 com `totalQuantity: 100`, `reserved: 0`, `sold: 0`, `available: 100` e `onSale: false`.
  - Publicar → 200 `PUBLISHED`.
  - 422 `EVENT_NOT_PUBLISHABLE`, `INVALID_LOT_PRICE`, `INVALID_SALES_WINDOW` e `INVALID_LOT_QUANTITY`, cada um sem alterar o banco (conferido pelas fixtures).
  - Evento inexistente e id que não é UUID → 404 `EVENT_NOT_FOUND`.
  - Sem credencial, ou com credencial errada → 401, inclusive com id inexistente, sem alterar nada.
  - Datas devolvidas em UTC, com `Z` e milissegundos.
- [ ] T047 [P] [US1] Escrever services/catalog/test/integration/http/organizer-input-validation.spec.ts (FR-024, FR-025) em `POST /organizer/events` e `POST /organizer/events/{eventId}/lots`:
  - Respondem 400 `VALIDATION_ERROR`, com `reason` e `field`:
    - campo obrigatório ausente, campo desconhecido e `null` em campo obrigatório;
    - nome vazio ou só com espaços;
    - nome do evento ou local acima de 200 code points, nome do lote acima de 100 e descrição acima de 5.000;
    - `startsAt` sem fuso e data inexistente;
    - `priceCents` ou `totalQuantity` acima de 2.147.483.647.
  - Descrição só com espaços é gravada como `null`.
  - Os textos são gravados aparados.
  - Fração de segundo além do milissegundo é descartada.
- [ ] T048 [P] [US1] Escrever services/catalog/test/integration/concurrency/publish-concurrency.spec.ts (FR-022, RN-01, R17): N publicações simultâneas do mesmo rascunho, em `Promise.all` sobre conexões distintas, dão exatamente uma 200 e N−1 422 `INVALID_STATUS_TRANSITION` com `currentStatus: PUBLISHED`, e o evento termina `PUBLISHED`

### Implementation for User Story 1

- [ ] T049 [US1] Implementar `Lot.create(id, eventId, props, eventStartsAt)` em services/catalog/src/domain/event/lot.ts (FR-009, FR-012 a FR-014). As regras ficam em funções reaproveitáveis pela alteração (US3) e são aplicadas nesta ordem:
  1. RN-04, `priceCents`: "Inteiro > 0 (centavos de real)".
  2. RN-05, `salesStartsAt`: "< `salesEndsAt`. Pode estar no passado."; `salesEndsAt`: "> `salesStartsAt` e ≤ `startsAt` do evento (igualdade permitida)".
  3. RN-06, `totalQuantity`: "Inteiro > 0 e ≥ `reserved + sold`".

  A violação lança o erro de T010. Em RN-05, o erro traz todos os motivos não atendidos. Em RN-06, traz um só: `NOT_POSITIVE_INTEGER` quando o total não é inteiro positivo; senão, `BELOW_COMMITTED`, se o total ficar abaixo de `reserved + sold`. O lote nasce com `reserved = 0` e `sold = 0`.
- [ ] T050 [US1] Implementar `Event.create(id, props)`, `addLot(lotId, props)` e `publish(now)` em services/catalog/src/domain/event/event.ts, conforme a tabela de comportamentos de data-model.md: `addLot` exige `DRAFT` ou `PUBLISHED` (senão `LOTS_FROZEN`) e delega a `Lot.create` com o `startsAt` do evento; `publish` exige `DRAFT` (senão `INVALID_STATUS_TRANSITION`) e depois pelo menos um lote e `startsAt` > `now`, listando todas as condições não atendidas em `EVENT_NOT_PUBLISHABLE` (RN-01, RN-02, FR-002, FR-003, FR-015)
- [ ] T051 [P] [US1] Criar services/catalog/src/application/views/organizer-event-view.ts com `toOrganizerEventView(event, now)` e `toOrganizerLotView(lot, status, now)`, que aceitam qualquer objeto com o formato do agregado ou do read model (tipagem estrutural), usam as funções de T012 e devolvem os campos de `OrganizerEvent` e `OrganizerLot` do contrato, com `lots` ordenados por `salesStartsAt` e `id` (FR-019, FR-021)
- [ ] T052 [US1] Criar services/catalog/src/application/commands/create-event.ts, services/catalog/src/application/commands/create-lot.ts e services/catalog/src/application/commands/publish-event.ts como classes sem `@nestjs`: cada uma roda em `uow.run`, carrega com `findByIdForUpdate` (exceto a criação do evento) e lança `EventNotFoundError` quando não acha, lê `clock.now()` depois do lock, aplica o comportamento do agregado, grava com `save` e devolve a visão de T051 (RF-01, RF-03, RF-04, R7)
- [ ] T053 [P] [US1] Criar os DTOs de entrada services/catalog/src/infrastructure/http/organizer/dto/create-event.request.ts e services/catalog/src/infrastructure/http/organizer/dto/create-lot.request.ts, com os decorators de T029 e `@ApiProperty`, e os DTOs de resposta services/catalog/src/infrastructure/http/organizer/dto/organizer-event.response.ts e services/catalog/src/infrastructure/http/organizer/dto/organizer-lot.response.ts, usados só no OpenAPI (RF-01, RF-03, FR-024, FR-030). Os DTOs de entrada seguem o contrato e data-model.md:
  - Evento: `name` "Obrigatório. Aparado, não vazio, até 200 caracteres."; `description` "Opcional. Aparado, até 5.000 caracteres. `null` limpa; vazio depois de aparado vira `null`."; `venue` "Obrigatório. Aparado, não vazio, até 200 caracteres."; `startsAt` "Obrigatório, recebido com fuso.".
  - Lote: `name` "Obrigatório. Aparado, não vazio, até 100 caracteres."; `priceCents` e `totalQuantity` números JSON até 2.147.483.647 (acima disso → 400; inteiro positivo é verificado no domínio → 422); `salesStartsAt` e `salesEndsAt` obrigatórios e com fuso.
- [ ] T054 [US1] Criar services/catalog/src/infrastructure/http/organizer/organizer-events.controller.ts (`POST /organizer/events` → 201 e `POST /organizer/events/:eventId/publish` → 200, ambos com `OrganizerEvent`) e services/catalog/src/infrastructure/http/organizer/organizer-lots.controller.ts (`POST /organizer/events/:eventId/lots` → 201 com `OrganizerLot`). Os controllers usam o guard de T031, `@JsonBody()` nas rotas com corpo, `@ApiTags('organizer')`, `@ApiSecurity('OrganizerApiKey')`, o `operationId` do contrato e `@ApiResponse` para cada status que o contrato lista na operação. Registrar os casos de uso de T052 com `useFactory` em services/catalog/src/infrastructure/http/organizer/organizer.module.ts (RNF-11, R12)

**Checkpoint**: a US1 funciona e é testável sozinha.

---

## Phase 4: User Story 2 - Público descobre eventos e vê o que está à venda (Priority: P1)

**Goal**: qualquer pessoa, sem credencial, lista os eventos publicados e vê, por lote, o preço, se
está à venda e quantos ingressos restam (RF-07, RF-08, RN-07, RN-08, RNF-11).

**Independent Test**: com eventos preparados pelas fixtures nos três status e lotes dentro e fora
da janela, consultar sem credencial: só eventos publicados aparecem, e cada lote mostra "à venda"
exatamente quando RN-08 é satisfeita.

### Tests for User Story 2 ⚠️

- [ ] T055 [P] [US2] Escrever services/catalog/test/unit/application/list-public-events.spec.ts e services/catalog/test/unit/application/get-public-event.spec.ts com os fakes de T017, para provar RF-07, RF-08, RN-07 e RN-08: read model `null` → `EVENT_NOT_FOUND` (o filtro por `PUBLISHED` é contrato da porta, provado contra o banco em T038 e T056; R7); a listagem repassa a paginação e devolve `items`, `page`, `pageSize` e `hasNext`; cada lote com `onSale`, `available` e `outOfStock` calculados pelas funções de T012 com o relógio fixo; a visão não tem `reserved`, `sold`, `totalQuantity` nem a janela
- [ ] T056 [P] [US2] Escrever services/catalog/test/integration/http/public-events.spec.ts com os cenários 1 a 7 da US2, para provar RF-07, RF-08, RN-07 e RN-08, com relógio fixo e fixtures:
  - Só `PUBLISHED` na listagem, por `startsAt` e `id`.
  - `onSale: true` dentro da janela com disponível, e `onSale: false` antes e depois da janela.
  - `SOLD_OUT` com vendido igual ao total, e `TEMPORARILY_UNAVAILABLE` com reservado 10 e vendido 90 de 100, ambos com `available: 0`.
  - `DRAFT`, `CLOSED`, inexistente e id que não é UUID → 404, com o mesmo corpo.
  - Nenhuma resposta tem `reserved`, `sold`, `totalQuantity`, `salesStartsAt` nem `salesEndsAt`.
  - Lotes por início da janela e `id`.
  - Evento publicado com início no passado continua listado (Edge Cases).
  - Nenhuma rota pública exige credencial.
- [ ] T057 [P] [US2] Escrever services/catalog/test/integration/http/public-pagination.spec.ts (SC-005, RF-07): com 1.000 eventos publicados, parte deles com o mesmo `startsAt`, percorrer as páginas com `pageSize` 20 e com 100 devolve cada evento exatamente uma vez, na ordem; toda página traz `page` e `pageSize` iguais aos pedidos, e `hasNext` é falso só na última página; página além da última → `items: []` e `hasNext: false`; `page` 0 ou acima de 2.147.483.647, `pageSize` 0 ou 101, valor não inteiro e parâmetro desconhecido → 400 `VALIDATION_ERROR`; sem parâmetros, `page` 1 e `pageSize` 20

### Implementation for User Story 2

- [ ] T058 [P] [US2] Criar services/catalog/src/application/views/public-event-view.ts com `toPublicEventSummary(item)` (`id`, `name`, `venue`, `startsAt`) e `toPublicEventView(event, now)` (`id`, `name`, `description`, `venue`, `startsAt` e `lots[]` com `id`, `name`, `priceCents`, `onSale`, `available` e `outOfStock`), usando as funções de T012 e a mesma ordem de lotes de T051 (RF-08, FR-019; data-model.md, seção "Visões de leitura")
- [ ] T059 [US2] Criar services/catalog/src/application/queries/list-public-events.ts e services/catalog/src/application/queries/get-public-event.ts como classes sem `@nestjs`, sobre `CatalogReadRepository` e `Clock`; a consulta de um evento lança `EventNotFoundError` quando o read model é `null` (RF-07, RF-08, FR-020)
- [ ] T060 [P] [US2] Criar services/catalog/src/infrastructure/http/pagination.query.ts (`page` inteiro de 1 a 2.147.483.647, padrão 1; `pageSize` inteiro de 1 a 100, padrão 20; R14) e os DTOs de resposta `PublicEventPage`, `PublicEventSummary`, `PublicEvent` e `PublicLot` em services/catalog/src/infrastructure/http/public/dto/public-event.response.ts, usados só no OpenAPI (RF-07, RF-08, FR-018, FR-030)
- [ ] T061 [US2] Criar services/catalog/src/infrastructure/http/public/public-events.controller.ts (`GET /events` e `GET /events/:eventId`, sem guard, com `@ApiTags('public')`, o `operationId` do contrato e `@ApiResponse` para cada status que o contrato lista) e registrar os casos de uso de T059 com `useFactory` em services/catalog/src/infrastructure/http/public/public.module.ts (FR-018 a FR-020)

**Checkpoint**: US1 e US2 funcionam, cada uma testável sozinha.

---

## Phase 5: User Story 3 - Organizador mantém eventos e lotes (Priority: P2)

**Goal**: o organizador lista eventos com filtro, altera e exclui eventos, e altera e remove lotes
sem deixar o estoque inconsistente (RF-02, RF-03 na edição e remoção, RF-06, RN-03, RN-05, RN-06,
RN-07).

**Independent Test**: com eventos preparados nos três status e lotes com e sem reserva ou venda,
cada operação de edição, exclusão e remoção é aceita exatamente nos casos que RN-03, RN-05 e
RN-06 permitem.

### Tests for User Story 3 ⚠️

- [ ] T062 [P] [US3] Escrever services/catalog/test/unit/domain/event-maintenance.spec.ts para provar RN-03 e RN-05:
  - `updateDetails` em `DRAFT` altera qualquer campo, inclusive `startsAt` para o passado.
  - Em `PUBLISHED` e `CLOSED`, só `description`. A presença de `name`, `venue` ou `startsAt` recusa a alteração inteira com `EVENT_FIELD_NOT_EDITABLE`, um detalhe por campo, mesmo com valor igual ao atual.
  - `description: null` limpa a descrição.
  - Novo `startsAt` anterior ao fim da janela de algum lote → `EVENT_START_CONFLICTS_WITH_LOTS` com os ids (cenário 3: fim às 20h, novo início às 19h). Fim igual ao novo início é aceito.
  - A regra de status vem antes de RN-05.
  - `ensureDeletable` passa só em `DRAFT`; senão, `EVENT_NOT_DELETABLE` com `currentStatus`.
- [ ] T063 [P] [US3] Escrever services/catalog/test/unit/domain/lot-maintenance.spec.ts para provar RN-04, RN-05, RN-06, RN-07 e FR-015:
  - `updateLot` de lote inexistente ou de outro evento → `LOT_NOT_FOUND`, inclusive em `CLOSED` (existência antes das regras).
  - Em `CLOSED` → `LOTS_FROZEN`, antes das regras do lote.
  - O resultado mesclado é validado por RN-04, RN-05 e RN-06, nessa ordem.
  - Com lote preparado com reservado + vendido = 30: total 29 → `BELOW_COMMITTED` com `committed: 30`; total 30 aceito, com disponível 0.
  - Com reservado + vendido = 30, total `0` ou `-1` → um único detalhe, `NOT_POSITIVE_INTEGER`, sem `BELOW_COMMITTED`.
  - `removeLot` em `CLOSED` → `LOTS_FROZEN`; com reserva ou venda → `LOT_NOT_REMOVABLE`.
  - Sem reserva nem venda, `removeLot` remove e registra o id em `removedLotIds`, inclusive o último lote de evento `PUBLISHED` (Edge Cases).
- [ ] T064 [P] [US3] Escrever services/catalog/test/unit/application/update-event.spec.ts, services/catalog/test/unit/application/delete-event.spec.ts, services/catalog/test/unit/application/update-lot.spec.ts, services/catalog/test/unit/application/remove-lot.spec.ts e services/catalog/test/unit/application/list-organizer-events.spec.ts com os fakes de T017: evento inexistente → `EVENT_NOT_FOUND`; a exclusão chama `ensureDeletable` antes de `delete`; uma recusa não grava nada; a listagem repassa filtro e paginação e devolve `page` e `pageSize` (RF-02, RF-03, RF-06)
- [ ] T065 [P] [US3] Escrever services/catalog/test/integration/http/organizer-maintenance.spec.ts com os cenários 2 a 10 da US3, para provar RF-02 e RF-03, usando fixtures para os eventos em `PUBLISHED` e `CLOSED`:
  - Alteração do evento aceita e recusada conforme o status, e conflito do início com lote.
  - Exclusão → 204, e o evento e os lotes somem do banco. Exclusão fora de `DRAFT` → 422.
  - Alteração de lote recalcula `available`.
  - Redução do total para 29 recusada; para 30, aceita com `available: 0`.
  - Remoção de lote com e sem reserva.
  - Criar, alterar ou remover lote em `CLOSED` → `LOTS_FROZEN`.
  - Lote de outro evento, ou `lotId` que não é UUID → 404 `LOT_NOT_FOUND`.
  - PATCH com `{}` → 400 `EMPTY_PATCH`; `name: null` → 400 `NULL_NOT_ALLOWED`.
  - `description` `null` ou só com espaços limpa a descrição.
  - Sem credencial → 401.
  - Nenhuma recusa altera o banco.
- [ ] T066 [P] [US3] Escrever services/catalog/test/integration/http/organizer-list.spec.ts (RF-06, FR-008, cenário 1 da US3): sem filtro, eventos nos três status, cada um com `status`; `status=PUBLISHED` traz só os publicados; status desconhecido ou parâmetro de query desconhecido → 400 `VALIDATION_ERROR`; ordem por `startsAt` e `id` e paginação iguais às da listagem pública, com `page` e `pageSize` na resposta; sem credencial → 401
- [ ] T067 [P] [US3] Escrever services/catalog/test/integration/concurrency/maintenance-concurrency.spec.ts (FR-022, RN-01, RN-03, RN-05, RN-06; tabela de R17), com operações em `Promise.all` sobre conexões distintas:
  - Publicar e excluir o mesmo rascunho: 200 e 422 `EVENT_NOT_DELETABLE`, com o evento `PUBLISHED`; ou 204 e 404, com evento e lotes inexistentes.
  - Reduções simultâneas do total de um lote com reservado + vendido = 30, para valores ≥ 30 e para 29: 200 para cada valor ≥ 30 e 422 `BELOW_COMMITTED` para 29, com `reserved + sold <= total_quantity` no fim.
  - Mudar o início de 21h para 19h e o fim da janela de 20h para 18h ao mesmo tempo: um dos dois resultados em série de R17.
  - Nenhum estado final tem evento excluído publicado, fim de janela depois do início ou disponível negativo.

### Implementation for User Story 3

- [ ] T068 [US3] Implementar `updateDetails(changes)` e `ensureDeletable()` em services/catalog/src/domain/event/event.ts, conforme data-model.md: em `DRAFT`, qualquer campo; em `PUBLISHED` ou `CLOSED`, só `description`, e qualquer outro campo presente recusa tudo com `EVENT_FIELD_NOT_EDITABLE`; se `startsAt` muda, nenhum lote pode ter `salesEndsAt` > novo `startsAt` (`EVENT_START_CONFLICTS_WITH_LOTS` com os ids); excluir só em `DRAFT` (`EVENT_NOT_DELETABLE`) (RN-03, RN-05, FR-005 a FR-007)
- [ ] T069 [US3] Implementar `updateLot(lotId, changes)` e `removeLot(lotId)` em services/catalog/src/domain/event/event.ts e a aplicação das mudanças em services/catalog/src/domain/event/lot.ts, reaproveitando as regras de T049 (FR-010, FR-011, FR-014 a FR-016):
  - O lote precisa ser do evento (senão `LOT_NOT_FOUND`), e o evento precisa estar em `DRAFT` ou `PUBLISHED` (senão `LOTS_FROZEN`).
  - O resultado mesclado precisa ser válido por RN-04, RN-05 e RN-06, com `totalQuantity` "Inteiro > 0 e ≥ `reserved + sold`" (senão `BELOW_COMMITTED` com `committed`).
  - A remoção exige `reserved = 0` e `sold = 0` (senão `LOT_NOT_REMOVABLE`) e registra o id em `removedLotIds`.
  - Reservado e vendido nunca mudam.
- [ ] T070 [US3] Criar services/catalog/src/application/commands/update-event.ts, services/catalog/src/application/commands/delete-event.ts (`ensureDeletable` e depois `delete` na mesma transação), services/catalog/src/application/commands/update-lot.ts e services/catalog/src/application/commands/remove-lot.ts, no mesmo formato de T052; `delete-event` e `remove-lot` não devolvem visão, porque as rotas respondem 204 sem corpo (RF-02, RF-03, R7)
- [ ] T071 [US3] Criar services/catalog/src/application/queries/list-organizer-events.ts, sem `@nestjs`, sobre `CatalogReadRepository.listForOrganizer`, e acrescentar `toOrganizerEventSummary(item)` (`id`, `name`, `venue`, `startsAt`, `status`) em services/catalog/src/application/views/organizer-event-view.ts (RF-06, FR-008)
- [ ] T072 [P] [US3] Criar os DTOs da manutenção, depois de T060, que define a paginação (RF-02, RF-03, RF-06, FR-024; R12, "Semântica de PATCH"):
  - services/catalog/src/infrastructure/http/organizer/dto/update-event.request.ts: pelo menos um campo, senão `EMPTY_PATCH`; `name`, `venue` e `startsAt` opcionais e sem `null`, com as regras de T053; `description` aceita `null`.
  - services/catalog/src/infrastructure/http/organizer/dto/update-lot.request.ts: pelo menos um campo; `name`, `priceCents`, `totalQuantity`, `salesStartsAt` e `salesEndsAt` opcionais e sem `null`, com as regras de T053.
  - services/catalog/src/infrastructure/http/organizer/dto/list-organizer-events.query.ts: paginação de T060 mais `status` opcional, `DRAFT`, `PUBLISHED` ou `CLOSED`.
  - services/catalog/src/infrastructure/http/organizer/dto/organizer-event-page.response.ts, usado só no OpenAPI.
- [ ] T073 [US3] Acrescentar `GET /organizer/events` (200 com `OrganizerEventPage`), `PATCH /organizer/events/:eventId` (200 com `OrganizerEvent`) e `DELETE /organizer/events/:eventId` (204) em services/catalog/src/infrastructure/http/organizer/organizer-events.controller.ts, e `PATCH /organizer/events/:eventId/lots/:lotId` (200 com `OrganizerLot`) e `DELETE /organizer/events/:eventId/lots/:lotId` (204) em services/catalog/src/infrastructure/http/organizer/organizer-lots.controller.ts, com `operationId` e `@ApiResponse` do contrato; registrar os casos de uso de T070 e T071 em services/catalog/src/infrastructure/http/organizer/organizer.module.ts (RF-02, RF-03, RF-06)

**Checkpoint**: US1, US2 e US3 funcionam, cada uma testável sozinha.

---

## Phase 6: User Story 6 - Quem avalia sobe, verifica e rastreia o serviço (Priority: P2)

**Goal**: subir o ambiente com um comando, conferir vida e prontidão, ler a documentação do
contrato e ter CI em toda proposta de mudança (RNF-06 na parte de requisições, RNF-07, RNF-08,
RNF-10, RNF-12, RNF-13, RNF-15).

**Independent Test**: a partir de um clone limpo, `docker compose up -d --wait`, consultar saúde e
documentação, fazer requisições e filtrar os logs pelo correlation id devolvido.

Os cenários US6-4 e US6-5 (correlation id e credencial fora do log) já são provados por T041 e
T042. O US6-3 (configuração inválida) é provado por T018 e pela verificação de T082.

### Tests for User Story 6 ⚠️

- [ ] T074 [P] [US6] Escrever services/catalog/test/integration/health/readiness.spec.ts (RNF-08, FR-028, FR-029, Princípio II, cenário 2 da US6). O teste usa PostgreSQL e RabbitMQ próprios (T034), com o schema aplicado por `runMigrations` (T025), e a app de T035 apontada para eles, com o log capturado:
  - Com tudo de pé, vida e prontidão respondem 200, com `database` e `broker` `up`.
  - RabbitMQ parado (`rabbitmqctl stop_app`): prontidão 503 com `broker: down`, vida 200 e `GET /events` 200. Depois de `start_app`, a prontidão volta a 200 sem recriar a app.
  - PostgreSQL pausado pelo cliente Docker do Testcontainers: a prontidão responde 503 com `database: down` em menos de 3 s, e a vida responde 200. Os 3 s são o timeout de 1 s mais margem. O spec não tem meta de tempo; a asserção só prova que a verificação não fica pendurada. Depois de retomado, a prontidão volta a 200.
  - A app sobe com o broker inacessível e, em outro caso, com o banco inacessível. Nos dois, a prontidão responde 503 com a dependência `down`, e a vida responde 200.
  - PostgreSQL parado de vez: `GET /events` responde 500 `INTERNAL_ERROR` sem detalhe, e o processo continua no ar.
  - As linhas de conexão, queda e reconexão do banco e do broker são JSON e não contêm `DATABASE_URL`, `RABBITMQ_URL` nem as senhas delas.
  - As chamadas a `/health/*` trazem `X-Correlation-Id` e não geram linha de log de acesso.
- [ ] T075 [P] [US6] Escrever services/catalog/test/integration/openapi/docs.spec.ts (RNF-10, FR-030, cenário 6 da US6): `/docs` e `/docs/openapi.json` respondem 200 sem credencial e com `X-Correlation-Id`; o documento tem o esquema de segurança `OrganizerApiKey` (`apiKey` no header `X-API-Key`); toda operação em `/organizer/**` exige esse esquema e nenhuma outra exige; toda operação tem `operationId`; `liveness` e `readiness` estão no documento
- [ ] T076 [P] [US6] Escrever services/catalog/test/unit/architecture/compose-images.spec.ts (RNF-13; R1, R17, Princípio IX), que lê compose.yaml com `yaml` e confere:
  - `catalog-db` e `rabbitmq` usam exatamente `POSTGRES_IMAGE` e `RABBITMQ_IMAGE` de T034;
  - nenhuma imagem usa `latest` nem tag sem versão completa;
  - a versão do Node é a mesma nos três lugares do plan: o `.nvmrc` da raiz, `engines.node` de services/catalog/package.json e todo `FROM` de services/catalog/Dockerfile que não aponta para outro estágio, que usa `node:<versão do .nvmrc>-alpine`.

### Implementation for User Story 6

- [ ] T077 [US6] Criar services/catalog/src/infrastructure/messaging/rabbitmq-connection.ts com `amqp-connection-manager`: conecta em `RABBITMQ_URL` sem bloquear a subida, reconecta sozinho, expõe `isConnected()`, loga conexão e queda em JSON sem a URL (que contém senha) e fecha no `onModuleDestroy`; não declara fila nem exchange e não publica nem consome; registrar em services/catalog/src/infrastructure/app.module.ts (R9, ADR-0002, FR-029)
- [ ] T078 [US6] Criar a prontidão em services/catalog/src/infrastructure/health/ (FR-028, FR-029, R10):
  - database.health.ts: `` db.execute(sql`select 1`) `` com timeout constante de 1 s.
  - broker.health.ts: `isConnected()`.
  - health.controller.ts: `GET /health/live` sem consultar dependências; `GET /health/ready` → 200 ou 503, com `details` de `database` e `broker` em `up` ou `down`; `@ApiTags('health')` e `operationId` `liveness` e `readiness`.
  - health.module.ts: Terminus com os indicadores próprios.

  Excluir `/health/*` da linha de acesso em services/catalog/src/infrastructure/observability/logger.module.ts.
- [ ] T079 [US6] Criar services/catalog/src/infrastructure/http/openapi.ts com `@nestjs/swagger` (título `catalog`, versão `0.1.0`, esquema `OrganizerApiKey` do tipo `apiKey` no header `X-API-Key`), servindo `/docs` e `/docs/openapi.json` sem credencial, e chamá-lo em services/catalog/src/infrastructure/http/configure-app.ts depois do middleware de correlation id (FR-030, R16)
- [ ] T080 [P] [US6] Criar services/catalog/Dockerfile multi-stage sobre `node:24.20.0-alpine`, com a tag conferida no registro (RNF-13, FR-032; R20, R1, R5):
  - estágio `deps`: `npm ci`;
  - estágio `build`: `nest build`;
  - estágio `runtime`: `npm ci --omit=dev`, o `dist/` e a pasta `drizzle/` ao lado dele, rodando como usuário `node` com `CMD ["node", "dist/main.js"]`. A pasta `drizzle/` vai porque o `catalog-migrate` lê os SQL do disco; o `drizzle-kit` não entra, porque é dependência de desenvolvimento.

  Criar também services/catalog/.dockerignore excluindo `node_modules`, `dist`, `coverage`, `test` e `.env`, e mantendo `drizzle/`.
- [ ] T081 [US6] Criar compose.yaml na raiz (R20, R11, FR-026, FR-032), com banco e broker sem porta no host:
  - `rabbitmq`: `RABBITMQ_IMAGE` de T034, usuário e senha de desenvolvimento e healthcheck `rabbitmq-diagnostics -q ping`.
  - `catalog-db`: `POSTGRES_IMAGE`; usuário, senha e banco `catalog`; volume nomeado montado em `/var/lib/postgresql`, como pede a imagem 18 (conferir na documentação da imagem); healthcheck `pg_isready`.
  - `catalog-migrate`: imagem de T080 com o comando `node dist/infrastructure/database/migrate.js`, só `DATABASE_URL` e `LOG_LEVEL`, e dependência de `catalog-db` saudável.
  - `catalog`: a mesma imagem, com `PORT: 3000`, `DATABASE_URL`, `RABBITMQ_URL`, `LOG_LEVEL` e `ORGANIZER_API_KEY: ${ORGANIZER_API_KEY:-local-dev-organizer-key-not-a-secret}`. Depende de `catalog-migrate` concluído com sucesso e de `rabbitmq` saudável. Healthcheck pela prontidão com `fetch` do Node e porta 3000 publicada.

  Conferir que `docker compose up -d --wait` termina com sucesso e que o `catalog-migrate` encerra com código 0.
- [ ] T082 [US6] Criar .github/workflows/ci.yml (R19, FR-034, FR-031, SC-006), disparado em todo `pull_request`, sem filtro de branch de destino (Princípio VII: CI em todo PR), e em `push` na `main`, em `ubuntu-24.04`, com actions de versão maior fixada:
  - Job `catalog`: `working-directory: services/catalog`; `actions/setup-node` com `node-version-file: .nvmrc` e cache npm de `services/catalog/package-lock.json`; depois `npm ci`, `npm run lint`, `npm run typecheck`, `npm run test:unit` e `npm run test:integration`.
  - Job `compose-smoke`:
    - `docker compose up -d --wait`;
    - consulta à prontidão, esperando 200;
    - a verificação de configuração inválida do quickstart.md, passo 6, com `-T` para manter stdout e stderr separados: `docker compose run --rm --no-deps -T -e ORGANIZER_API_KEY=curta-demais catalog` termina com código diferente de zero, e o stdout, lido sozinho, traz uma linha JSON que nomeia `ORGANIZER_API_KEY` sem conter `curta-demais` (Princípio V: log na saída padrão);
    - `docker compose down -v` sempre, mesmo em falha.

**Checkpoint**: o ambiente sobe com um comando e o CI roda em todo PR.

---

## Phase 7: User Story 4 - Organizador encerra as vendas (Priority: P3)

**Goal**: o organizador encerra as vendas de um evento publicado; nenhum lote fica à venda e o
evento sai da vitrine pública (RF-05, RN-01, RN-07, RN-08).

**Independent Test**: com um evento publicado preparado pelas fixtures e um lote à venda,
encerrar e confirmar que o lote deixou de estar à venda, que o evento saiu da listagem pública e
que nenhuma transição a partir de `CLOSED` é aceita.

### Tests for User Story 4 ⚠️

- [ ] T083 [P] [US4] Escrever services/catalog/test/unit/domain/event-close.spec.ts para provar RN-01, RN-07 e RN-08: `close()` em `PUBLISHED` → `CLOSED`, sem alterar `reserved` nem `sold` de um lote preparado com reservado 10 e vendido 5; em `DRAFT` e em `CLOSED` → `INVALID_STATUS_TRANSITION` com `currentStatus`; `publish` depois do encerramento → `INVALID_STATUS_TRANSITION`; depois do encerramento, `isOnSale` é falso para todo lote (FR-004)
- [ ] T084 [P] [US4] Escrever services/catalog/test/unit/application/close-event.spec.ts com os fakes de T017: evento inexistente → `EVENT_NOT_FOUND`; uma recusa não grava nada (RF-05)
- [ ] T085 [P] [US4] Escrever services/catalog/test/integration/http/organizer-close.spec.ts com os cenários 1 a 5 da US4, para provar RF-05, usando fixtures e relógio fixo:
  - Encerrar → 200 `CLOSED`. O evento some de `GET /events`, e `GET /events/{eventId}` responde 404.
  - Encerrar rascunho, e encerrar ou publicar de novo → 422 `INVALID_STATUS_TRANSITION` com `currentStatus`.
  - O lote preparado com reservado 10 e vendido 5 mantém os dois valores no banco.
  - Depois do encerramento, a descrição ainda pode ser alterada, e criar lote → `LOTS_FROZEN` (Assumptions, "`ENCERRADO` é estado final").
  - Sem credencial → 401.
- [ ] T086 [P] [US4] Escrever services/catalog/test/integration/concurrency/close-concurrency.spec.ts (FR-022, FR-015; tabela de R17), com operações em `Promise.all` sobre conexões distintas. Encerrar um evento `PUBLISHED` ao mesmo tempo que outra requisição:
  - cria um lote: 201 e 200, com o lote novo; ou 200 e 422 `LOTS_FROZEN`, sem o lote novo;
  - altera um lote: 200 e 200, com o lote alterado; ou 200 e 422 `LOTS_FROZEN`, com o lote como estava;
  - remove um lote sem reserva nem venda: 204 e 200, sem o lote; ou 200 e 422 `LOTS_FROZEN`, com o lote.

  Em todos os casos o evento termina `CLOSED`.

### Implementation for User Story 4

- [ ] T087 [US4] Implementar `close()` em services/catalog/src/domain/event/event.ts: exige `PUBLISHED` (senão `INVALID_STATUS_TRANSITION` com `currentStatus`), sem outra condição, e não altera `reserved` nem `sold` (RN-01, FR-002, FR-004)
- [ ] T088 [US4] Criar services/catalog/src/application/commands/close-event.ts no mesmo formato de T052 (RF-05)
- [ ] T089 [US4] Acrescentar `POST /organizer/events/:eventId/close` (200 com `OrganizerEvent`, `operationId` `closeEvent` e `@ApiResponse` do contrato) em services/catalog/src/infrastructure/http/organizer/organizer-events.controller.ts e registrar o caso de uso de T088 em services/catalog/src/infrastructure/http/organizer/organizer.module.ts (RF-05)

**Checkpoint**: o ciclo de vida do evento está completo.

---

## Phase 8: User Story 5 - Organizador acompanha o estoque por lote (Priority: P3)

**Goal**: o organizador consulta um evento em qualquer status e vê, por lote, total, reservado,
vendido, disponível e se está à venda (RF-09, RN-06, RN-07, RNF-11).

**Independent Test**: com lotes preparados pelas fixtures com reservado e vendido diferentes de
zero, a consulta devolve números que obedecem RN-07 em todos os casos.

### Tests for User Story 5 ⚠️

- [ ] T090 [P] [US5] Escrever services/catalog/test/unit/application/get-organizer-event.spec.ts com os fakes de T017, para provar RF-09 e RN-07: evento inexistente → `EVENT_NOT_FOUND`; lote com total 100, reservado 10 e vendido 25 → `available: 65`; `onSale` pelas funções de T012; lotes ordenados por `salesStartsAt` e `id`
- [ ] T091 [P] [US5] Escrever services/catalog/test/integration/http/organizer-stock.spec.ts com os cenários 1 a 5 da US5, para provar RF-09, RN-06 e RN-07, usando fixtures:
  - Lote novo com total 100 → `reserved: 0`, `sold: 0`, `available: 100`.
  - Total alterado para 80 pela fixture → `available: 80`. A alteração pela rota do organizador, como no cenário 2 da US5, é provada em T095.
  - Total 100, reservado 10 e vendido 25 → `available: 65`.
  - Evento em `DRAFT` visível ao organizador, com os lotes; em `CLOSED` também.
  - Toda resposta tem os campos de `OrganizerLot`.
  - Inexistente e id que não é UUID → 404.
  - Sem credencial válida → 401.

### Implementation for User Story 5

- [ ] T092 [US5] Criar services/catalog/src/application/queries/get-organizer-event.ts, sem `@nestjs`, sobre `CatalogReadRepository.findByIdForOrganizer`, `Clock` e `toOrganizerEventView` de T051, lançando `EventNotFoundError` quando o read model é `null` (RF-09, FR-021)
- [ ] T093 [US5] Acrescentar `GET /organizer/events/:eventId` (200 com `OrganizerEvent`, `operationId` `getOrganizerEvent` e `@ApiResponse` do contrato) em services/catalog/src/infrastructure/http/organizer/organizer-events.controller.ts e registrar o caso de uso de T092 em services/catalog/src/infrastructure/http/organizer/organizer.module.ts (RF-09)

**Checkpoint**: todas as histórias funcionam, cada uma testável sozinha.

---

## Phase 9: Polish & Cross-Cutting Concerns

**Purpose**: provas que cruzam histórias, documentação e fechamento da feature.

- [ ] T094 [P] Escrever services/catalog/test/integration/openapi/contract.spec.ts (RNF-10, FR-030, R16), que lê specs/001-event-catalog/contracts/catalog-http.openapi.yaml com `yaml` e confere o documento gerado em `/docs/openapi.json`:
  - As 14 operações do contrato, com o mesmo método, caminho e `operationId`, os mesmos códigos de resposta e a mesma exigência de credencial.
  - Por operação, depois de resolver os `$ref`: os parâmetros (nome, `in`, `required`, tipo e limites), o corpo da requisição e o corpo das respostas 2xx.
  - Em cada schema: nomes das propriedades, `required`, tipo, anulabilidade e limites (`minimum`, `maximum`, `minLength`, `maxLength`).
  - A anulabilidade é normalizada entre `type: [..., 'null']`, do OpenAPI 3.1 do contrato, e `nullable: true`, se o `@nestjs/swagger` gerar 3.0.
- [ ] T095 [P] Escrever services/catalog/test/integration/http/journey.spec.ts (SC-001, SC-004, cenário 2 da US5), com relógio fixo e só pelas rotas: criar evento, criar lote e publicar em três operações; a consulta pública seguinte mostra o evento e o lote com `onSale: true`; alterar o total para 80 e ver `available: 80` na visão do organizador; encerrar e ver o evento sumir da vitrine
- [ ] T096 [P] Criar specs/001-event-catalog/traceability.md (SC-008, FR-033), com uma tabela que liga cada requisito de RF-01 a RF-09 e cada regra de RN-01 a RN-08 ao arquivo e ao nome dos testes que o provam, com pelo menos um teste unitário para cada RN, conferindo cada linha contra a suíte passando (Princípio VII)
- [ ] T097 Atualizar README.md: seção "Como rodar" com `docker compose up -d --wait`, o valor de desenvolvimento da API key e como trocá-lo sem editar arquivo versionado, o link para specs/001-event-catalog/quickstart.md e os comandos de teste; status do bloco 001 na tabela "Progresso" (RNF-13, SC-006; Constituição, Fluxo de Desenvolvimento)
- [ ] T098 Executar specs/001-event-catalog/quickstart.md, passos 1 a 7, a partir de um clone limpo, e corrigir qualquer divergência: no código, ou no quickstart.md se o roteiro estiver errado (SC-006, cenário 1 da US6)
- [ ] T099 Marcar `[x]` em docs/requisitos.md só nos itens de RF-01 a RF-09 e de RN-01 a RN-08 que estão implementados e com teste passando, depois de T098 (Princípio VII; Constituição, Fluxo de Desenvolvimento). A tabela de RNF não tem checkbox

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: T001 depende do `/speckit-analyze` sem CRITICAL. As demais tarefas
  dependem de T001.
- **Foundational (Phase 2)**: depende do Setup e bloqueia todas as histórias. No banco, a ordem é
  T023 (schema) → T024 (migration gerada e revisada) → T025 (runner) → T026 e T027
  (repositórios). T034 aplica as migrations de T024 com o runner de T025.
- **Histórias (Phases 3 a 8)**: dependem da Phase 2. A ordem é a de prioridade: US1 e US2 (P1),
  US3 e US6 (P2), US4 e US5 (P3).
- **Polish (Phase 9)**: depende de todas as histórias. T094 só passa com as 14 operações
  implementadas.

### User Story Dependencies

- **US1 (P1)**: só depende da Phase 2.
- **US2 (P1)**: só depende da Phase 2. Os dados vêm das fixtures, não da US1.
- **US3 (P2)**: estende `event.ts`, `lot.ts`, os controllers do organizador e
  `organizer.module.ts` criados na US1. O teste de concorrência "publicar e excluir" usa a rota
  de publicação da US1. A paginação da listagem do organizador (T072) reaproveita
  `pagination.query.ts` de T060, da US2.
- **US6 (P2)**: só depende da Phase 2 para health, OpenAPI, Docker, compose e CI. O teste de
  prontidão usa `GET /events` (US2) para provar que o HTTP continua atendendo com o broker fora.
- **US4 (P3)**: estende `event.ts` e o controller de eventos da US1. O teste de concorrência usa
  a criação de lote da US1 e a alteração e a remoção de lote da US3.
- **US5 (P3)**: usa `toOrganizerEventView` (T051) e o controller de eventos da US1. O teste
  altera o total pelas fixtures, então não depende da US3. A alteração pela rota fica em T095.

### Within Each User Story

- Testes primeiro, falhando antes da implementação.
- Domínio, depois casos de uso, depois borda HTTP.
- A história termina no checkpoint, com todos os testes dela passando.

### Parallel Opportunities

- Phase 1: T004, T005 e T006.
- Phase 2: T008, T009, T011, T014, T017, T018, T022, T028 e T031 em paralelo com as tarefas de
  outros arquivos, respeitando as dependências anotadas: T017 depois de T013, T015 e T016; T022
  depois de T014; T031 depois de T019. T036 a T042 em paralelo entre si, depois de T035.
- Em cada história, todos os testes marcados [P] em paralelo, e os arquivos [P] de implementação
  (views e DTOs) em paralelo com o domínio.
- Depois da Phase 2, US1, US2 e a parte de infraestrutura da US6 (T076 a T082) podem andar em
  paralelo. US3, US4 e US5 editam arquivos da US1 e devem seguir depois dela. A US3 também
  precisa de T060, da US2.

---

## Parallel Example: User Story 1

```bash
# Testes da US1 juntos:
Task: "Regras do lote em services/catalog/test/unit/domain/lot-rules.spec.ts"
Task: "Criação e publicação em services/catalog/test/unit/domain/event-create-publish.spec.ts"
Task: "Casos de uso em services/catalog/test/unit/application/create-event.spec.ts, create-lot.spec.ts e publish-event.spec.ts"
Task: "Cenários HTTP em services/catalog/test/integration/http/organizer-create-publish.spec.ts"
Task: "Validação de entrada em services/catalog/test/integration/http/organizer-input-validation.spec.ts"
Task: "Publicações simultâneas em services/catalog/test/integration/concurrency/publish-concurrency.spec.ts"

# Implementação que não disputa arquivo com o domínio:
Task: "Visão do organizador em services/catalog/src/application/views/organizer-event-view.ts"
Task: "DTOs em services/catalog/src/infrastructure/http/organizer/dto/"
```

## Parallel Example: User Story 2

```bash
Task: "Casos de uso públicos em services/catalog/test/unit/application/list-public-events.spec.ts e get-public-event.spec.ts"
Task: "Visão pública em services/catalog/test/integration/http/public-events.spec.ts"
Task: "Paginação com 1.000 eventos em services/catalog/test/integration/http/public-pagination.spec.ts"
Task: "Visão pública em services/catalog/src/application/views/public-event-view.ts"
Task: "Paginação e DTOs em services/catalog/src/infrastructure/http/pagination.query.ts e public/dto/"
```

## Parallel Example: User Story 3

```bash
Task: "Manutenção do evento em services/catalog/test/unit/domain/event-maintenance.spec.ts"
Task: "Manutenção do lote em services/catalog/test/unit/domain/lot-maintenance.spec.ts"
Task: "Cenários HTTP em services/catalog/test/integration/http/organizer-maintenance.spec.ts"
Task: "Listagem do organizador em services/catalog/test/integration/http/organizer-list.spec.ts"
Task: "Concorrência em services/catalog/test/integration/concurrency/maintenance-concurrency.spec.ts"
```

## Parallel Example: User Story 6

```bash
Task: "Prontidão em services/catalog/test/integration/health/readiness.spec.ts"
Task: "Documentação em services/catalog/test/integration/openapi/docs.spec.ts"
Task: "Imagens fixadas em services/catalog/test/unit/architecture/compose-images.spec.ts"
Task: "Imagem do serviço em services/catalog/Dockerfile"
```

## Parallel Example: User Stories 4 e 5

```bash
Task: "Encerramento em services/catalog/test/unit/domain/event-close.spec.ts"
Task: "Encerramento via HTTP em services/catalog/test/integration/http/organizer-close.spec.ts"
Task: "Encerrar durante criação, alteração e remoção de lote em services/catalog/test/integration/concurrency/close-concurrency.spec.ts"
Task: "Estoque do organizador em services/catalog/test/integration/http/organizer-stock.spec.ts"
```

---

## Implementation Strategy

### MVP First (US1 e US2)

1. Completar a Phase 1. T001 só depois do analyze sem CRITICAL.
2. Completar a Phase 2, que bloqueia todas as histórias.
3. Completar a US1 e validar: o organizador publica um evento.
4. Completar a US2 e validar: o público vê o evento publicado e o que está à venda.
5. **Parar e validar**: as duas histórias P1 juntas entregam o SC-001.

### Incremental Delivery

1. Setup + Foundational: fundação pronta.
2. US1: organizador publica.
3. US2: público consulta. MVP.
4. US3: manutenção de eventos e lotes.
5. US6: compose, saúde, OpenAPI e CI. Daqui em diante, todo PR roda o CI.
6. US4: encerramento.
7. US5: visão de estoque do organizador.
8. Polish: contrato completo, jornada, rastreabilidade, README, quickstart e requisitos.

Cada incremento termina com os testes da história passando e não quebra os anteriores.

### Parallel Team Strategy

1. O time completa Setup e Foundational junto.
2. Depois: uma pessoa na US1, depois US3, US4 e US5 (mesmos arquivos); outra na US2; outra na
   infraestrutura da US6.

---

## Notes

- [P] = arquivos diferentes, sem dependência de tarefa incompleta.
- [Story] liga a tarefa à história, para rastreabilidade.
- Commits pequenos em Conventional Commits, com escopo `catalog` (por exemplo,
  `feat(catalog): ...`), um por tarefa ou grupo coeso de tarefas.
- **Fora do repositório**: depois que o workflow de T082 existir, configurar a proteção da `main`
  no GitHub exigindo os checks `catalog` e `compose-smoke` (quickstart.md, passo 8). Sem isso,
  uma falha no CI não bloqueia o merge (cenário 7 da US6).
- **Drizzle** ([ADR-0001](../../docs/adr/0001-acesso-a-dados-com-drizzle.md), R4, R5):
  - **Template `sql`.** No 001, o `sql` só aparece onde o query builder não alcança: nos `CHECK`
    de T023 (DDL, sem parâmetro, só colunas interpoladas), no advisory lock de T025 e no
    `select 1` de T078. Valores entram sempre como `${valor}`. `sql.raw` e concatenação de string
    são proibidos.
  - **Mudança de tabela.** Muda-se o `schema.ts` e gera-se a migration, revisada e commitada
    junto. Nenhum commit leva `schema.ts` alterado sem a migration correspondente.
  - **Merge.** A migration da branch precisa ser a última de services/catalog/drizzle/ no
    merge. Se outra entrar antes na `main`, ela é gerada de novo.
- **Arquivos que detalham a árvore do plan**:
  - em `src/`: `application/views/`, `infrastructure/tokens.ts`,
    `infrastructure/database/create-database.ts`, `infrastructure/http/configure-app.ts`,
    `validation.ts`, `json-body.decorator.ts`, `pagination.query.ts`, os módulos
    `organizer.module.ts` e `public.module.ts` e os arquivos de `infrastructure/health/`;
  - em `test/`: `unit/architecture/`, `unit/infrastructure/`, `unit/support/`,
    `support/global-setup.ts`, `support/global-teardown.ts` e `support/probe.controller.ts`.
