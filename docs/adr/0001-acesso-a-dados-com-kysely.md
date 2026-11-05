# ADR-0001: Acesso a dados e migrations com Kysely sobre `pg`

**Data**: 2026-11-05

## Status

Proposto

## Contexto

O `catalog` guarda eventos e lotes no PostgreSQL (RNF-01). O núcleo do projeto depende de SQL
explícito e atômico. No 001 entram `SELECT ... FOR UPDATE` e constraints `CHECK`
([ADR-0003](0003-concorrencia-nas-escritas-do-catalogo.md)). No 002 entram o `UPDATE` condicional
da reserva e o outbox gravado na mesma transação (Princípios III e IV).

O Princípio VI proíbe que o domínio dependa de ORM ou driver e que as entidades levem decorators
de biblioteca. O Princípio VIII trata como complexidade nova a biblioteca que define a forma do
código, inclusive ORM e ferramenta de migration, e por isso a escolha exige ADR.

As migrations precisam rodar sem passo manual no `docker compose up` (RNF-13) e nos testes de
integração contra PostgreSQL real (Princípio VII).

## Decisão

- **Query builder.** O acesso a dados de cada serviço usa o query builder **Kysely**, com o driver
  **`pg`** (node-postgres), e fica restrito à camada de infraestrutura.
- **Tipos das tabelas.** São escritos à mão (`infrastructure/database/schema.ts`). Os
  repositórios mapeiam linha ↔ entidade de domínio, e as entidades não conhecem o Kysely.
- **Migrations.** Usam o `Migrator` do próprio Kysely, com provider estático: um índice que
  exporta cada migration. No compose rodam num serviço de execução única (`catalog-migrate`)
  antes do serviço subir. Nos testes, o mesmo migrator roda contra o PostgreSQL do
  Testcontainers.
- **SQL cru.** Quando o builder não expressar uma consulta, usa-se `sql` do Kysely, com
  parâmetros. Nunca concatenação de string.

Alternativas descartadas:

- **TypeORM e MikroORM**: o uso idiomático põe decorators nas entidades e esconde a unidade de
  trabalho.
- **Prisma**: o `UPDATE` que compara colunas exige SQL cru, e o client gerado dita a forma do
  repositório.
- **Drizzle**: equivalente em tipagem, mas a API do Kysely é mais próxima do SQL e o migrator vem
  embutido.
- **`pg` puro**: não dá tipos às consultas.

## Consequências

- O SQL que garante as invariantes fica visível e revisável no repositório, com tipos checados
  pelo compilador.
- Os tipos de `schema.ts` precisam acompanhar cada migration à mão. Um erro aparece no
  typecheck ou no teste de integração, não em tempo de execução de produção.
- Não há lazy loading nem change tracking. Cada repositório decide explicitamente o que carrega
  e o que grava, como a regra de não escrever `reserved` e `sold` pelo caminho do organizador.
- `orders` e `payments` devem seguir a mesma escolha. Um serviço que precise de outra exige ADR
  novo.
