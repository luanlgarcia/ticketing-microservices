# Research: Catálogo de eventos e lotes

**Feature**: [spec.md](spec.md) | **Plan**: [plan.md](plan.md) | **Data**: 2026-11-05

Este documento registra as decisões técnicas do bloco 001. A stack base (Node.js LTS, TypeScript
strict, NestJS, PostgreSQL, RabbitMQ, OpenAPI, GitHub Actions) já está fixada na constituição;
aqui ficam as escolhas que a constituição deixa para o plan. As bibliotecas que definem a forma
do código e a técnica de concorrência do estoque têm ADR próprio em `docs/adr/` (Princípios IV e
VIII).

Nenhum item do Technical Context ficou como NEEDS CLARIFICATION.

---

## R1. Runtime e versões

- **Decisão**: Node.js 24 LTS, versão exata `24.20.0`. Ela fica fixada em `.nvmrc`, em
  `engines` do `package.json` e na tag da imagem base. Usaremos TypeScript 5.x com
  `"strict": true`, NestJS 11, PostgreSQL 18 e RabbitMQ 4. As imagens de container usam tag
  completa (`major.minor.patch` e a variante `-alpine`), nunca `latest` nem tag flutuante de
  major. A tag exata de cada imagem é conferida no registro na tarefa que cria o compose.
- **Racional**: o Node 24 é a versão instalada no ambiente de desenvolvimento e continua
  suportado como LTS até abril de 2028, depois do horizonte do projeto. O NestJS 11 é a major
  atual e suporta Node 24. O PostgreSQL 18 e o RabbitMQ 4 são as majors estáveis.
- **Alternativas consideradas**:
  - Node 26: entrou em LTS há poucas semanas, as bibliotecas ainda podem não acompanhar, e não
    é a versão instalada.
  - PostgreSQL 17: também serviria; não há motivo para começar numa major mais antiga.

## R2. Layout do repositório

- **Decisão**: cada serviço é um projeto npm independente em `services/<nome>/`, com
  `package.json`, `package-lock.json`, `Dockerfile` e configs próprios. Não usamos npm
  workspaces. A raiz guarda só o que é do ambiente: `compose.yaml`, `.github/workflows/`,
  `.nvmrc` e `docs/`. No 001 existe apenas `services/catalog/`. Não há pacote compartilhado.
- **Racional**:
  - Reforça a autonomia do Princípio I: nenhum serviço resolve dependência do outro.
  - O contexto de build de cada imagem é a própria pasta do serviço.
  - Logger e correlation id ficam dentro do `catalog`. Extraí-los para um pacote técnico
    compartilhado só faz sentido quando o segundo serviço existir; isso fica para o 002, com
    ADR, como pede o Princípio I.
- **Alternativas consideradas**:
  - npm workspaces, Nx ou Turborepo: exigem lockfile e build únicos e complicam o Dockerfile por
    serviço. Ganho zero com um serviço só.

## R3. Nomes no código

- **Decisão**:
  - O show continua `Event` no código e na API (`/events`).
  - Tudo o que trafega entre serviços se chama `Message` (por exemplo, `OutboxMessage` e
    `MessagePublisher`), nunca "event". Isso vale desde já para nomes de classes, tabelas, filas e
    exchanges.
  - O lote é `Lot`.
  - O mapeamento completo de status, rótulos e campos está em [plan.md](plan.md#mapeamento-de-termos-pt-br--código).
  - Para evitar que o global `Event` do Node seja usado por engano quando falta o import, o ESLint
    proíbe o global com `no-restricted-globals` (ver R18).
- **Racional**: `docs/requisitos.md` já separa "evento" (o show) de "mensagem" (o que trafega).
  Manter `Event` deixa o código fiel ao glossário e a API intuitiva. A ambiguidade é resolvida
  dando nome próprio às mensagens, não renomeando o domínio.
- **Alternativas consideradas**:
  - `Show`: não cobre palestra nem festa.
  - `CatalogEvent` ou `TicketedEvent`: verboso, e o prefixo não acrescenta significado.
  - Chamar mensagens de "integration events": reintroduz a ambiguidade que se quer evitar.

## R4. Acesso a dados: Drizzle sobre `pg` ([ADR-0001](../../docs/adr/0001-acesso-a-dados-com-drizzle.md))

- **Decisão**:
  - **Biblioteca.** `drizzle-orm` com o driver `pg` (node-postgres, via
    `drizzle-orm/node-postgres`), na infraestrutura do `catalog`.
  - **Schema.** Tabelas, índices e `CHECK` são declarados com `pgTable` em
    `infrastructure/database/schema.ts`, seguindo o [data-model.md](data-model.md). Os tipos de
    linha derivam dele (`$inferSelect`, `$inferInsert`), sem tipo escrito à mão. Colunas
    `timestamptz` usam `timestamp(..., { withTimezone: true, mode: 'date' })`; sem
    `withTimezone`, o Drizzle cria `timestamp` sem fuso (R13).
  - **Camadas.** As entidades de domínio não conhecem o Drizzle; os repositórios fazem o
    mapeamento linha ↔ entidade.
  - **Consultas.** As escritas usam o query builder (`select`, `insert`, `update`, `delete`)
    dentro de `db.transaction`. A API relacional (`db.query`) fica fora dos caminhos com lock,
    porque não expressa `FOR UPDATE`. O que o builder não expressar usa o template `sql`, com
    valores como parâmetros; `sql.raw` e concatenação de string não são usados. O ADR-0001 mostra
    como cada técnica do [ADR-0003](../../docs/adr/0003-concorrencia-nas-escritas-do-catalogo.md)
    fica escrita e onde o `sql` é necessário: nos `CHECK` do schema e, no 002, no `UPDATE`
    condicional.
- **Racional**:
  - O núcleo do projeto é SQL atômico: `SELECT ... FOR UPDATE`, `UPDATE` condicional e `CHECK`.
    O query builder do Drizzle gera o SQL escrito, com tipos, e o template `sql` cobre o resto
    sem abrir mão dos parâmetros.
  - Não exige decorators nas entidades (Princípio VI): o `pgTable` é modelo de persistência e fica
    na infraestrutura. Não esconde a transação.
  - O mesmo `schema.ts` tipa as consultas e gera as migrations (R5), então tipos e banco não
    precisam ser sincronizados à mão.
  - O Drizzle já é conhecido de quem desenvolve o projeto.
- **Alternativas consideradas**:
  - TypeORM ou MikroORM: o caminho natural usa decorators nas entidades, o que obrigaria a manter
    um modelo de persistência paralelo. A unidade de trabalho implícita esconde o SQL que precisa
    ser visível.
  - Prisma: `UPDATE` condicional que compara colunas (`reserved + sold <= total`) exige SQL cru,
    e o client gerado define a forma do repositório.
  - Kysely: API próxima do SQL e migrator embutido, mas os tipos das tabelas são escritos à mão e
    precisam ser sincronizados a cada migration. O Drizzle deriva esses tipos do schema e já é
    conhecido de quem desenvolve o projeto.
  - `pg` puro: transparência máxima, mas sem tipos nas consultas; erros de coluna só aparecem em
    teste.

## R5. Migrations

- **Decisão**:
  - **Geração**: o `drizzle-kit generate` compara o `schema.ts` com o último snapshot e gera a
    migration em SQL em `services/catalog/drizzle/`, conforme `drizzle.config.ts` (que não tem
    credencial de banco, porque `generate` não conecta). A primeira é
    `0000_create_catalog_schema.sql`, gerada com `--name create_catalog_schema`.
    - **Versionamento.** Vão para o git os arquivos `.sql` e a pasta `meta/`, com o journal e os
      snapshots de que o drizzle-kit precisa para a próxima geração.
    - **SQL fora do schema.** O que o drizzle-kit não gera (dados, SQL que o schema não descreve)
      vai numa migration criada com `--custom`, também em SQL.
    - **Sem `push`.** `drizzle-kit push` não é usado.
  - **Revisão**: o SQL gerado é lido antes do commit e conferido contra o
    [data-model.md](data-model.md):
    - tipos e nulidade;
    - cada `CHECK`, com nome e expressão;
    - FK com `ON DELETE CASCADE`;
    - índices.

    Nenhum commit leva `schema.ts` alterado sem a migration correspondente. Uma migration gerada
    numa branch precisa continuar a última da pasta no merge; se outra entrar antes na `main`,
    ela é gerada de novo, porque o migrator só aplica migrations mais novas que a última
    registrada.
  - **Runner**: a função `migrate` de `drizzle-orm/node-postgres/migrator`, que lê os arquivos
    SQL de `drizzle/`. Ela é chamada por uma função exportada de
    `infrastructure/database/migrate.ts`, usada pelo entrypoint do `catalog-migrate` e pelo setup
    dos testes. O `drizzle-kit` é dependência de desenvolvimento e não entra na imagem; a pasta
    `drizzle/` entra (R20).
  - **Execução**:
    - No compose, as migrations rodam num serviço de execução única, `catalog-migrate`, que usa a
      mesma imagem do `catalog` com outro comando. O `catalog` só sobe depois que ele termina com
      sucesso (`depends_on: condition: service_completed_successfully`).
    - Nos testes, a mesma função roda contra o PostgreSQL do Testcontainers (R17).
  - **Falha**: o migrator roda as migrations pendentes numa única transação, porque o PostgreSQL
    tem DDL transacional. Uma falha desfaz tudo e o schema fica como estava. O `catalog-migrate`
    termina com código diferente de zero, o `catalog` não sobe e o `docker compose up --wait`
    falha mostrando o erro. Corrigida a causa, rodar de novo é seguro: o migrator aplica só o que
    não está registrado na sua tabela de controle.
  - **Execução simultânea**: o `migrate.ts` não depende de lock do migrator. Ele abre uma única
    conexão (`pg.Client`), toma `pg_advisory_lock` com uma chave constante passada como
    parâmetro (`` sql`select pg_advisory_lock(${MIGRATION_LOCK_KEY})` ``), roda o migrator nessa
    mesma conexão e libera o lock ao fim. Uma segunda execução espera a primeira e depois não
    encontra nada pendente.
  - **Logs**: o `catalog-migrate` usa o mesmo logger JSON do serviço (R15).
- **Racional**:
  - Atende RNF-13 (migrations aplicadas pelo `docker compose up`, sem passo manual).
  - Separar a migration da subida do serviço evita corrida quando houver várias instâncias (004).
  - Gerar a migration do mesmo schema que tipa as consultas elimina a sincronização manual entre
    tipos e banco. Versionar e revisar o SQL mantém visível o que roda em produção, como o
    `CHECK` que protege o estoque.
  - As migrations são arquivos SQL lidos do disco, sem import de módulo, e funcionam igual em
    produção (JS compilado) e no Jest (TS).
- **Alternativas consideradas**:
  - Migrar na inicialização do próprio serviço: acopla boot e schema, e várias instâncias
    disputariam o lock de migration.
  - `drizzle-kit migrate` no `catalog-migrate`: põe uma ferramenta de desenvolvimento na imagem de
    runtime e roda fora do logger JSON e da validação de ambiente do serviço (R11, R15).
  - `drizzle-kit push`: aplica o schema direto no banco, sem migration versionada nem revisão.
  - node-pg-migrate ou dbmate com SQL escrito à mão: o schema existiria duas vezes, no
    `schema.ts` e no SQL, e voltaria a sincronização manual.

## R6. Concorrência e invariantes ([ADR-0003](../../docs/adr/0003-concorrencia-nas-escritas-do-catalogo.md))

- **Decisão**:
  1. **Lock por evento.** Todo comando do organizador sobre um evento existente roda numa
     transação que começa com `SELECT ... FROM events WHERE id = $1 FOR UPDATE` e depois carrega
     os lotes do evento com `FOR UPDATE`, ordenados por id. Isso vale para alterar, excluir,
     publicar, encerrar e para criar, alterar e remover lote. As regras de domínio rodam sobre
     dados travados, e a gravação acontece na mesma transação. A ordem de lock é sempre evento →
     lotes por id.
  2. **Invariantes no banco.** Constraints `CHECK` na tabela `lots` garantem as regras mesmo que
     algum caminho de código erre:
     - `total_quantity > 0`;
     - `reserved >= 0`;
     - `sold >= 0`;
     - `reserved + sold <= total_quantity`;
     - `price_cents > 0`;
     - `sales_starts_at < sales_ends_at`.

     A regra entre tabelas (fim da janela ≤ início do evento, RN-05) é garantida pelo domínio
     sob o lock do evento.
  3. **Reservado e vendido intocados pelo organizador.** A gravação de lote feita pelo
     organizador nunca escreve `reserved` nem `sold`. A remoção usa
     `DELETE ... WHERE reserved = 0 AND sold = 0` como guarda adicional.
- **Racional**:
  - Atende FR-022 (resultado equivalente a uma execução em série) e o Princípio IV (garantia
    atômica no banco, sem lock em memória, válida com várias instâncias).
  - Com o evento travado, publicar e excluir ao mesmo tempo, encerrar durante a criação de um
    lote ou mudar a data de início durante a edição de uma janela viram execuções em série.
  - Em `READ COMMITTED`, um `SELECT ... FOR UPDATE` que espera um evento excluído por outra
    transação não devolve linha, e a operação responde "não encontrado".
  - O `CHECK` torna impossível, em qualquer commit, um lote com disponível negativo. É isso que
    protege o 002, quando reservas passarem a concorrer com edições do organizador.
- **Alternativas consideradas**:
  - Lock otimista com coluna de versão: exigiria retry ou devolver conflito ao organizador, o que
    é mais código para um cenário de baixa disputa.
  - Isolamento `SERIALIZABLE`: correto, mas exige retry de qualquer transação abortada e torna
    o comportamento sob carga menos previsível.
  - Lock em memória ou mutex por evento: proibido pelo Princípio IV.
- **Para o 002**: a reserva de estoque terá técnica própria, decidida no plan do 002, com ADR que
  pode estender ou substituir este. Tudo indica um `UPDATE` condicional na linha do lote, sem
  travar o evento. Essa técnica precisa tratar a disputa entre "encerrar vendas" e "reservar", e
  os `CHECK` acima já valem para ela.

## R7. Transações, portas e camadas

- **Decisão**:
  - **Portas no domínio.** As portas ficam em `src/domain/ports/`, porque o Princípio VI diz que a
    infraestrutura implementa as portas definidas pelo domínio: `Clock`, `IdGenerator`,
    `UnitOfWork`, `EventRepository` e `CatalogReadRepository`. São interfaces TypeScript sem
    dependência externa. Os casos de uso as recebem no construtor, e a infraestrutura as
    implementa.
  - **Comandos.** Os casos de uso de comando dependem da porta `UnitOfWork`, que expõe
    `run(work)` e entrega ao `work` os repositórios ligados à transação (no 001, só
    `EventRepository`). Esse repositório tem três métodos:
    - `findByIdForUpdate`: carrega o agregado `Event` com seus `Lot`, sob lock;
    - `save`: grava o evento e sincroniza os lotes (insere, atualiza e remove);
    - `delete`.
  - **Consultas.** As consultas usam a porta `CatalogReadRepository`. Ela devolve dados crus:
    evento, lotes e contadores. Cada consulta lê evento e lotes de um mesmo snapshot, numa única
    instrução SQL ou numa transação só de leitura em `REPEATABLE READ`. Assim uma escrita
    concorrente nunca produz uma combinação que não existiu (FR-022). Os lotes vêm ordenados por
    `sales_starts_at, id` (FR-019).
  - **Visibilidade pública.** `listPublished` e `findPublishedById` só devolvem eventos
    `PUBLISHED`. O filtro faz parte do contrato da porta e fica no SQL, porque a paginação depende
    dele. É semântica de consulta de RF-07 e RF-08, não regra RN. Por isso é provado contra o
    banco real, e não por teste unitário com fake.
  - **Valores derivados.** Disponível, "à venda" e o rótulo de esgotamento são calculados por
    funções puras do domínio (`lot-availability.ts`), chamadas pelos casos de uso de consulta, e
    nunca em SQL. Assim RN-07 e RN-08 têm uma implementação só, usada pelas duas visões (FR-017).
  - **Sem NestJS no núcleo.** Os casos de uso são classes TypeScript puras, sem `@Injectable`. Os
    módulos NestJS da infraestrutura os instanciam com `useFactory`.
- **Racional**:
  - É o desenho do Princípio VI: a transação é da infraestrutura, a orquestração é do caso de uso
    e a regra é do domínio.
  - No 002, o `UnitOfWork` passa a entregar também o repositório do outbox, e a mensagem é gravada
    na mesma transação (Princípio III) sem mudar a forma dos casos de uso.
- **Alternativas consideradas**:
  - Transação aberta no controller ou por interceptor: vaza infraestrutura para a borda e
    esconde onde o lock acontece.
  - Repositório com callback (`modify(id, fn)`): resolve o 001, mas não comporta o outbox na
    mesma transação.
  - Portas em `src/application/ports/`: comum em Clean Architecture, mas contraria a letra do
    Princípio VI.

## R8. Relógio e identificadores

- **Decisão**:
  - **Relógio.** Usamos a porta `Clock` (`now(): Date`), implementada por `SystemClock` na
    infraestrutura e por um relógio fixo nos testes.
  - **Identificadores.** Usamos a porta `IdGenerator`, implementada com `crypto.randomUUID()`
    (UUID v4). Os ids são gerados pela aplicação, antes da gravação.
- **Racional**:
  - RN-02 e RN-08 dependem de "agora" (FR-025). Com o relógio injetado, as fronteiras exatas da
    janela (início ≤ agora < fim) ficam testáveis em teste unitário.
  - Gerar o id fora do banco deixa a entidade completa desde a criação.
- **Alternativas consideradas**:
  - `uuidv7()` do PostgreSQL 18: a ordenação temporal do id não é necessária, porque a
    paginação ordena por `starts_at, id`, e gerar o id no banco tira o id da entidade antes do
    insert.
  - `Date.now()` direto no domínio: torna as regras de tempo não determinísticas em teste.

## R9. RabbitMQ no 001 ([ADR-0002](../../docs/adr/0002-cliente-rabbitmq.md))

- **Decisão**: o cliente é `amqplib`, envolvido por `amqp-connection-manager`. No 001 o `catalog`
  só abre e mantém a conexão. Nada é declarado (filas, exchanges) e nada é publicado nem
  consumido. A prontidão usa `isConnected()`. Se o broker cair, o gerenciador reconecta sozinho e
  a prontidão volta a OK sem reiniciar o serviço.
- **Racional**:
  - FR-029 e RNF-08 exigem que a prontidão confira o broker já no 001 (ver Clarifications do
    spec).
  - A reconexão automática é necessária para o cenário "broker cai e volta" de US6.
  - `amqplib` é o cliente de referência para Node e dá controle total de exchanges, DLQ e ack
    manual, que o 002 vai precisar (Princípio III).
  - Com o broker fora, as rotas HTTP continuam respondendo normalmente; só a prontidão reflete a
    falha. Isso cumpre o Princípio II (o serviço aceita requisições com dependências fora) e o
    Princípio IX (a prontidão confere banco e broker).
- **Alternativas consideradas**:
  - Transporte RMQ do `@nestjs/microservices`: impõe o modelo de padrões do Nest, com
    request/reply embutido, que é proibido pelo Princípio II. Também limita topologia, DLQ e
    controle de ack.
  - `@golevelup/nestjs-rabbitmq`: acopla a mensageria a decorators do Nest nos handlers e
    esconde detalhes de ack de que o 002 precisa.
  - `amqplib` sem gerenciador: obrigaria a escrever o laço de reconexão à mão.

## R10. Verificações de saúde

- **Decisão**: usar `@nestjs/terminus`.
  - **Vida.** `GET /health/live` responde 200 sempre que o processo atende HTTP, sem consultar
    dependências.
  - **Prontidão.** `GET /health/ready` faz `SELECT 1` no banco, com timeout de 1 s, e confere a
    conexão com o broker. Responde 200 quando as duas estão de pé e 503 com o detalhe de cada uma
    quando não estão. O timeout é constante, não configuração, porque os requisitos não o chamam
    de configurável (Princípio IX).
  - **Subida.** Banco e broker acessíveis não são pré-condição de subida: o serviço sobe, a
    prontidão responde 503 e passa a 200 quando eles ficam acessíveis. Só configuração inválida
    impede a subida (R11).
  - **Healthcheck do compose.** O do `catalog` chama a prontidão com `fetch` do próprio Node, sem
    depender de `curl` ou `wget` na imagem.
- **Racional**: atende FR-029, US6 cenário 2 e o Princípio IX. O compose só considera o serviço
  no ar quando a prontidão responde OK. O Terminus é o módulo padrão do NestJS para isso e devolve
  o formato e o 503 prontos.
- **Alternativas consideradas**: controller escrito à mão. Seria pouco código, mas reimplementa
  formato e códigos de status sem ganho.

## R11. Configuração

- **Decisão**:
  - **Leitura e validação.** `@nestjs/config`, com uma função `validate` que transforma
    `process.env` numa classe anotada com `class-validator`.
  - **Sem padrão no código.** Todas as variáveis são obrigatórias. Os valores de desenvolvimento
    ficam no `compose.yaml`.
  - **Falha legível.** Variável ausente ou inválida derruba o boot com erro que nomeia a
    variável e o motivo, nunca o valor, para não expor `ORGANIZER_API_KEY` nem a senha embutida
    em `DATABASE_URL` (Princípio V). O erro sai como linha JSON na saída padrão, como os demais
    logs (R15).
  - **Variáveis do `catalog` no 001**:

    | Variável | Regra |
    |---|---|
    | `PORT` | inteiro de 1 a 65535 |
    | `DATABASE_URL` | URL `postgres://` |
    | `RABBITMQ_URL` | URL `amqp://` |
    | `ORGANIZER_API_KEY` | texto com pelo menos 32 caracteres |
    | `LOG_LEVEL` | `fatal`, `error`, `warn`, `info`, `debug` ou `trace` |

  - **Script de migration.** `catalog-migrate` valida `DATABASE_URL` e `LOG_LEVEL`. O nível de
    log também vem do ambiente, porque é configurável no serviço (Princípio IX).
  - **Segredos no compose.** A chave é declarada como
    `ORGANIZER_API_KEY: ${ORGANIZER_API_KEY:-local-dev-organizer-key-not-a-secret}`. Quem sobe o
    ambiente pode trocá-la por variável exportada ou por um `.env` local, que o `.gitignore` já
    ignora, sem editar arquivo versionado. A chave é lida no boot; trocá-la exige recriar o
    container do `catalog`.
- **Racional**:
  - Atende FR-031, RNF-12 e o Princípio IX, que proíbe valor configurável fixo no código; por
    isso não há valor padrão no código.
  - `class-validator` já é usado na validação HTTP (R12), então não entra uma segunda biblioteca
    de validação.
- **Alternativas consideradas**:
  - Zod ou Joi: funcionariam, mas seriam uma segunda biblioteca de validação no mesmo serviço.
  - Valores padrão no código para `PORT` e `LOG_LEVEL`: violariam o Princípio IX.
- **Fora da configuração**: limites de texto, paginação (20 por padrão, máximo 100, `page` até
  2.147.483.647), teto dos inteiros de entrada (2.147.483.647), tamanho máximo do corpo (100 KB),
  timeout da prontidão (1 s) e formato do correlation id são regras do contrato, não
  configuração, porque os requisitos não os chamam de configuráveis (Princípio IX). Ficam como
  constantes documentadas no OpenAPI.

## R12. Borda HTTP

- **Decisão**:
  - **Adaptador.** Express, o adaptador padrão do NestJS.
  - **Rotas.** As rotas públicas ficam em `/events`, as do organizador em `/organizer/events`.
    Resultado: duas visões com DTOs distintos, o que impede, por construção, que a visão pública
    vaze reservado e vendido.
  - **Autenticação.** Um guard nos controllers do organizador lê o header `X-API-Key` e compara
    com `ORGANIZER_API_KEY` em tempo constante (`crypto.timingSafeEqual` sobre hashes SHA-256 das
    duas chaves). O guard roda antes de qualquer consulta, então a resposta 401 nunca revela se o
    recurso existe (FR-023).
  - **Validação de entrada.** Usamos `ValidationPipe` global com `whitelist` e
    `forbidNonWhitelisted`, e DTOs com `class-validator`, no corpo e na query. A borda valida a
    forma da entrada: corpo JSON válido com `Content-Type: application/json`, corpo até 100 KB
    (o limite padrão do parser JSON do Express, mantido como constante), campo obrigatório, campo
    ou parâmetro desconhecido, tipo JSON, texto aparado e não vazio, limite de tamanho, inteiros
    até 2.147.483.647, data com fuso e paginação. Toda falha de forma responde 400
    `VALIDATION_ERROR`, inclusive o corpo acima do limite, que o Express trataria como 413. As
    regras RN-04 a RN-06 (inteiro positivo, ordem da janela, quantidade) são validadas no
    domínio.
  - **Erros.** O corpo de erro é `{ code, message, details? }`, com `code` estável em inglês.
    O mapeamento de status é:
    - 400 `VALIDATION_ERROR`;
    - 401 `UNAUTHENTICATED`;
    - 404 `EVENT_NOT_FOUND` ou `LOT_NOT_FOUND`;
    - 422 para cada violação de regra de negócio, com código próprio (catálogo completo em
      [contracts/README.md](contracts/README.md));
    - 500 `INTERNAL_ERROR`, sem detalhe interno, para qualquer falha inesperada: banco
      indisponível no meio da operação, `CHECK` violado (defeito do domínio) ou exceção não
      tratada. O 503 existe só na prontidão.

    Um filtro de exceção na infraestrutura traduz os erros de domínio para HTTP.
- **Racional**:
  - Separar forma e regra deixa cada RN com um único lugar de verdade (o domínio) e com teste
    unitário.
  - O código de erro estável permite que teste e cliente identifiquem a regra violada (SC-002)
    sem comparar texto.
  - 422 para regra de negócio e 400 para forma é uma separação simples de aplicar e de testar.
- **Alternativas consideradas**:
  - Fastify: mais rápido, mas sem ganho perceptível no 001 e com menos exemplos para
    `nestjs-pino` e Terminus.
  - Corpo RFC 9457 (`application/problem+json`): mais cerimônia (`type`, `title`, `instance`)
    sem cliente que a aproveite.
  - 409 para conflitos de estado e 422 para valores inválidos: a distinção não muda o
    comportamento de nenhum cliente e duplica a tabela de mapeamento.
  - Validar RN-04 a RN-06 também nos DTOs: duplicaria a regra em dois lugares.
- **Semântica de PATCH**:
  - Campo ausente fica como está.
  - `description: null` limpa a descrição, e texto vazio ou só com espaços também. Os demais
    campos não aceitam `null`.
  - Em evento `PUBLISHED` ou `CLOSED`, a presença de qualquer campo além de `description` recusa
    a operação inteira com `EVENT_FIELD_NOT_EDITABLE`, mesmo que o valor seja igual ao atual.
    A regra fica simples de testar e de explicar (RN-03).

## R13. Datas e horas

- **Decisão**:
  - **Entrada.** Exige ISO 8601 com fuso explícito (`Z` ou `±hh:mm`) e ano com quatro dígitos.
    Sem fuso ou fora do formato, a borda recusa com `VALIDATION_ERROR`. O ano de quatro dígitos
    mantém toda data aceita dentro da faixa do `Date` e do `timestamptz`.
  - **Precisão.** Milissegundo, a do `Date` e do `Clock`. Frações menores na entrada são
    descartadas, e as fronteiras da janela comparam instantes nessa precisão.
  - **Armazenamento.** Em `timestamptz`.
  - **Saída.** Sempre em UTC, no formato ISO 8601 com `Z`.
  - **Comparação com "agora".** Usa a porta `Clock`.
- **Racional**: atende FR-025 e o edge case "data/hora sem fuso". Devolver em UTC é fuso
  explícito e elimina variação entre ambientes.
- **Alternativas consideradas**: aceitar data sem fuso e assumir `America/Sao_Paulo`. O spec
  pede explicitamente a recusa.

## R14. Paginação

- **Decisão**:
  - **Parâmetros.** `page`, inteiro de 1 a 2.147.483.647 (padrão 1), e `pageSize`, inteiro de 1
    a 100 (padrão 20). O teto de `page` mantém o deslocamento dentro dos inteiros exatos do
    JavaScript e do `bigint` do PostgreSQL.
  - **Ordenação.** `starts_at ASC, id ASC`; o `id` é o desempate estável.
  - **Próxima página.** A consulta busca `pageSize + 1` linhas para calcular `hasNext`, sem
    `COUNT`.
  - **Resposta.** `{ items, page, pageSize, hasNext }`. Página além da última devolve
    `items: []` e `hasNext: false`.
  - **Índice.** `events (status, starts_at, id)` atende a listagem pública e o filtro por status.
- **Racional**:
  - Atende FR-008, FR-018, SC-005 e os edge cases de paginação do spec.
  - O desempate por `id` garante que cada evento apareça exatamente uma vez com os dados parados,
    mesmo com datas de início iguais.
- **Alternativas consideradas**:
  - Paginação por cursor (keyset): mais robusta sob escrita concorrente, mas o spec descreve
    páginas numeradas ("página além da última volta vazia").
  - `COUNT(*)` para total de páginas: custo a mais sem requisito que peça o total.

## R15. Logs e correlation id

- **Decisão**:
  - **Biblioteca.** `pino`, integrado ao NestJS por `nestjs-pino` (que usa `pino-http`).
  - **Formato.** Uma linha JSON por ocorrência na saída padrão, com `time` em ISO 8601, `level`
    como texto, `service: "catalog"`, `msg` e `correlationId`.
  - **Correlation id.** Um middleware lê o header `X-Correlation-Id`. Se o valor for um UUID, é
    reaproveitado; caso contrário, o middleware gera um UUID v4. O id é gravado num
    `AsyncLocalStorage` próprio (`CorrelationContext`) e devolvido no header da resposta, inclusive
    em respostas de erro. O `mixin` do pino lê o contexto e acrescenta `correlationId` a toda
    linha.
  - **Credencial e dados de entrada.** O log de acesso registra só método, caminho sem query
    string, status, duração e `correlationId`. Nunca registra headers, corpo, query string nem
    valores de entrada, nem mesmo nos erros de validação. `redact` cobre `x-api-key` e
    `authorization` como segunda barreira. Um teste de integração captura a saída e verifica que
    a chave não aparece em nenhuma linha.
  - **Saúde.** As requisições a `/health/live` e `/health/ready` não geram linha de log de acesso
    (opção `autoLogging` do `pino-http`). A falha de uma dependência continua registrada pela
    própria verificação de prontidão.
  - **Erro 500.** É registrado em nível `error`, com `correlationId`, `code` e stack. O corpo da
    resposta não traz nada disso.
  - **Fora de requisição.** Subida, reconexão ao broker e `catalog-migrate` usam o mesmo formato
    e os mesmos campos, sem `correlationId`, e nunca registram `DATABASE_URL` nem `RABBITMQ_URL`,
    que contêm senha. A falha de configuração acontece antes de o logger do Nest existir e também
    sai como uma linha JSON.
  - **Destino.** Toda linha vai para a saída padrão (stdout), inclusive as de erro e a falha de
    configuração, como pede o Princípio V. Nada é escrito em stderr.
- **Racional**:
  - Atende FR-027, FR-028, SC-007 e o Princípio V.
  - O contexto em `AsyncLocalStorage` não depende de HTTP: no 002, o consumidor de mensagens põe
    no mesmo contexto o id que veio na mensagem, e o logger não muda.
  - Aceitar só UUID evita injeção de texto arbitrário nos logs.
- **Alternativas consideradas**:
  - Logger padrão do Nest: não gera JSON estruturado.
  - Winston: mais lento e mais configuração para chegar ao mesmo resultado.
  - Usar o `req.id` do `pino-http` como correlation id: não cobre o contexto de mensagens do 002.

## R16. Documentação do contrato

- **Decisão**:
  - **Geração.** `@nestjs/swagger` gera o OpenAPI a partir dos controllers e DTOs. O Swagger UI
    fica em `/docs` e o JSON em `/docs/openapi.json`, ambos abertos.
  - **Credencial.** O esquema de segurança `apiKey` (header `X-API-Key`) é aplicado aos
    controllers do organizador, o que mostra no documento quais operações exigem credencial.
  - **Contrato de referência.** É o arquivo
    [contracts/catalog-http.openapi.yaml](contracts/catalog-http.openapi.yaml). Um teste de
    integração confere que o documento gerado contém todas as operações do contrato, com os
    códigos de resposta e a exigência de credencial, e também as entradas e respostas que FR-030
    pede:
    - os parâmetros;
    - o corpo de cada requisição;
    - o corpo das respostas 2xx.

    A comparação olha nomes das propriedades, `required`, tipo, anulabilidade e limites
    numéricos e de tamanho, depois de resolver os `$ref`. A anulabilidade é normalizada, porque o
    contrato usa OpenAPI 3.1 (`type: [string, 'null']`) e o `@nestjs/swagger` pode gerar 3.0
    (`nullable: true`).
- **Racional**: atende FR-030 e RNF-10. Gerar o documento do código evita que ele envelheça, e o
  teste impede que o código se afaste do contrato planejado.
- **Alternativas consideradas**: servir o YAML escrito à mão. Ele envelheceria em relação ao
  código, e ninguém perceberia.

## R17. Testes

- **Decisão**:
  - **Ferramentas.** Jest com `ts-jest`, o padrão do NestJS, e `supertest` para HTTP.
  - **Testes unitários** (`test/unit/`): domínio e casos de uso, sem banco nem broker, com relógio
    fixo. Toda regra de RN-01 a RN-08 tem pelo menos um teste (FR-033). O nome do teste descreve
    o comportamento, em inglês, sem citar o ID; qual teste prova cada requisito fica em
    `traceability.md` (SC-008).
  - **Testes de integração** (`test/integration/`): rodam contra PostgreSQL e RabbitMQ reais,
    iniciados por Testcontainers com as mesmas imagens do compose. O schema do banco de teste é
    criado pela mesma função de `migrate.ts` que o `catalog-migrate` usa, aplicando as migrations
    SQL versionadas em `drizzle/`, nunca `drizzle-kit push` (R5). Cobrem:
    - migrations: aplicá-las de novo não muda nada, e cada `CHECK` de `events` e `lots` recusa,
      direto no banco, a escrita que viola a regra;
    - repositórios;
    - a API HTTP de ponta a ponta: autenticação, validação, códigos de erro, paginação, visões e
      correlation id;
    - logs sem credencial;
    - logs do `catalog-migrate` e da conexão com banco e broker, em JSON e sem as URLs;
    - prontidão com banco ou broker parados, e subida com cada um deles inacessível, em
      containers próprios do teste;
    - documento OpenAPI contra o contrato;
    - concorrência: operações disparadas em paralelo de verdade (`Promise.all` sobre conexões
      distintas), com verificação das invariantes no fim.
  - **Lotes preparados.** Lotes com reservado ou vendido diferentes de zero são montados por um
    helper de teste (`test/support/fixtures.ts`) que grava `reserved` e `sold` direto no banco com
    o `update` do Drizzle, já que nenhuma operação do 001 altera esses campos.
- **Racional**:
  - Atende o Princípio VII, que proíbe substituto em memória no teste de integração, e o
    Princípio IV, que exige prova concorrente contra PostgreSQL real. Os testes de concorrência
    mínimos são:
    - publicar e excluir o mesmo rascunho;
    - N publicações simultâneas;
    - reduções simultâneas do total de um lote com reservado + vendido = 30;
    - encerrar durante a criação, a alteração ou a remoção de lote;
    - mudar a data de início durante a alteração da janela de um lote.

    Resultados aceitos em cada teste, um por execução em série possível (FR-022):

    | Cenário | Ordem em série | Respostas | Estado final |
    |---|---|---|---|
    | Publicar e excluir um rascunho com lote e início no futuro | publicar → excluir | 200 e 422 `EVENT_NOT_DELETABLE` | `PUBLISHED`, com o lote |
    | | excluir → publicar | 204 e 404 `EVENT_NOT_FOUND` | evento e lotes inexistentes |
    | N publicações do mesmo rascunho | qualquer | uma 200 e N−1 422 `INVALID_STATUS_TRANSITION` (`currentStatus: PUBLISHED`) | `PUBLISHED` |
    | Reduções simultâneas do total de um lote com reservado + vendido = 30, para valores ≥ 30 e para 29 | qualquer | 200 para cada valor ≥ 30; 422 `INVALID_LOT_QUANTITY` com `BELOW_COMMITTED` para 29 | total igual a um dos valores ≥ 30; `reserved + sold ≤ total_quantity` |
    | Encerrar um evento `PUBLISHED` durante a criação de um lote | criar → encerrar | 201 e 200 | `CLOSED`, com o lote novo |
    | | encerrar → criar | 200 e 422 `LOTS_FROZEN` | `CLOSED`, sem o lote novo |
    | Encerrar um evento `PUBLISHED` durante a alteração de um lote | alterar → encerrar | 200 e 200 | `CLOSED`, com o lote alterado |
    | | encerrar → alterar | 200 e 422 `LOTS_FROZEN` | `CLOSED`, com o lote como estava |
    | Encerrar um evento `PUBLISHED` durante a remoção de um lote sem reserva nem venda | remover → encerrar | 204 e 200 | `CLOSED`, sem o lote |
    | | encerrar → remover | 200 e 422 `LOTS_FROZEN` | `CLOSED`, com o lote |
    | Rascunho com início às 21h e lote com fim às 20h: mudar o início para 19h e o fim para 18h ao mesmo tempo | início → janela | 422 `EVENT_START_CONFLICTS_WITH_LOTS` e 200 | início 21h, fim 18h |
    | | janela → início | 200 e 200 | início 19h, fim 18h |

    Em nenhum caso o estado final tem evento excluído publicado, transição aplicada duas vezes,
    fim de janela depois do início do evento ou disponível negativo.
  - Aplicar as migrations versionadas, e não o schema, faz os testes exercitarem o mesmo SQL
    revisado que roda no compose. Um `schema.ts` alterado sem migration gerada aparece aqui.
  - O Testcontainers torna `npm run test:integration` autossuficiente, local e no CI. Ele é
    ferramenta de teste: não é componente de infraestrutura do sistema nem define a forma do
    código, então não entra no Complexity Tracking.
- **Alternativas consideradas**:
  - Vitest: mais rápido, mas exige plugin SWC para os metadados de decorators do Nest. É
    configuração a mais sem ganho relevante.
  - Testar contra os containers do `docker compose`: acopla os testes ao estado do ambiente de
    desenvolvimento e impede parar dependências sem afetar o resto.
  - pg-mem ou SQLite: proibidos pelo Princípio VII.

## R18. Regra de dependência verificada no CI

- **Decisão**: usar `no-restricted-imports` do ESLint, com overrides por pasta.
  - **`src/domain/**`** não importa:
    - `@nestjs/*`, `drizzle-orm`, `drizzle-kit`, `pg`, `amqplib`, `amqp-connection-manager`,
      `class-validator`, `class-transformer`, `nestjs-pino`, `pino`;
    - nada de `application/` ou `infrastructure/`.
  - **`src/application/**`** não importa os mesmos pacotes nem nada de `infrastructure/`.
  - **Subcaminhos.** O Drizzle é importado por subcaminho (`drizzle-orm/pg-core`,
    `drizzle-orm/node-postgres`), e a opção `paths` só casa o nome exato. Por isso os pacotes
    entram em `patterns` (`drizzle-orm`, `drizzle-orm/*`), como `@nestjs/*`.
  - **`no-restricted-globals`** proíbe `Event` em todo o código (R3).

  O lint roda no CI.
- **Racional**: atende o Princípio VI ("verificada automaticamente no CI, por checagem de
  imports") e RNF-14 sem ferramenta nova; o ESLint já é exigido para o lint de RNF-15.
- **Alternativas consideradas**:
  - dependency-cruiser ou eslint-plugin-boundaries: mais expressivos, mas são mais uma
    dependência, e a regra do projeto cabe em padrões de import.

## R19. Integração contínua

- **Decisão**: um workflow `.github/workflows/ci.yml`, disparado em todo `pull_request`, sem
  filtro de branch de destino, e em `push` na `main`, roda em `ubuntu-24.04` com dois jobs.
  1. **`catalog`**: `setup-node` com `node-version-file: .nvmrc`, depois `npm ci`, `npm run lint`
     (inclui a regra de dependência), `npm run typecheck` (`tsc --noEmit`), `npm run test:unit`
     e `npm run test:integration`. O Testcontainers usa o Docker do runner.
  2. **`compose-smoke`**, em quatro passos:
     - `docker compose up -d --wait`;
     - verificação de `/health/ready`;
     - a verificação de configuração inválida do [quickstart.md](quickstart.md), passo 6, que
       confere, só no stdout, a linha JSON que nomeia a variável sem mostrar o valor;
     - `docker compose down -v`.

     Prova RNF-12, RNF-13 e SC-006 a partir do repositório limpo.

  Para que falha no CI bloqueie a integração (US6 cenário 7), a regra de proteção da `main` no
  GitHub exige os dois jobs. É uma configuração do repositório no GitHub, feita uma vez e
  registrada no [quickstart.md](quickstart.md).
- **Racional**: atende FR-034, RNF-15 e a exigência do Princípio VII de rodar lint, tipos e
  testes em todo PR. Sem filtro de branch, um PR para outra branch, como um PR empilhado, também
  roda o CI. O e2e entra no 003.
- **Alternativas consideradas**:
  - Job único com tudo em sequência: esconde qual garantia falhou e impede rodar o smoke do
    compose em paralelo.
  - Disparar só em PR para `main`: deixaria sem CI os PRs para outras branches, contra o
    Princípio VII.

## R20. Containers e compose

- **Decisão**:
  - **Imagem do `catalog`.** `Dockerfile` multi-stage em `services/catalog/`:
    - estágio `deps`: `npm ci`;
    - estágio `build`: `nest build`;
    - estágio `runtime`: `npm ci --omit=dev`, o `dist/` e a pasta `drizzle/` com as migrations
      SQL, que o `catalog-migrate` lê do disco (R5), rodando como usuário `node`, não root.
  - **`compose.yaml` na raiz**, com quatro serviços:

    | Serviço | Imagem | Detalhes |
    |---|---|---|
    | `rabbitmq` | RabbitMQ 4 alpine | healthcheck `rabbitmq-diagnostics -q ping` |
    | `catalog-db` | PostgreSQL 18 alpine | usuário e banco `catalog`, volume nomeado, healthcheck `pg_isready` |
    | `catalog-migrate` | imagem do `catalog` com o comando de migration | depende de `catalog-db` saudável |
    | `catalog` | imagem do `catalog` | depende de `catalog-migrate` concluído e de `rabbitmq` saudável; healthcheck pela prontidão; porta 3000 publicada |

    Banco e broker não publicam porta no host.
- **Racional**:
  - Um container de PostgreSQL por serviço é a forma mais direta de "banco e credenciais
    próprios" (Princípio I). No 002, `orders-db` entra do mesmo jeito, sem script de init que crie
    vários bancos.
  - Não publicar as portas de banco e broker evita conflito com instalações locais.
- **Alternativas consideradas**:
  - Um servidor PostgreSQL com três bancos e usuários criados por script de init: menos
    containers, mas o isolamento depende do script estar certo, e um superusuário comum enxerga
    tudo.
- **Escopo do compose**: no 001, "o ambiente inteiro" do Princípio IX é o `catalog`, seu banco e o
  RabbitMQ. `orders` e `payments` entram no compose nos blocos em que passam a existir.
