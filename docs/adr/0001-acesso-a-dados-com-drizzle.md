# ADR-0001: Acesso a dados e migrations com Drizzle sobre `pg`

**Data**: 2026-11-06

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

Os tipos usados nas consultas precisam acompanhar o schema do banco a cada migration.

As migrations precisam rodar sem passo manual no `docker compose up` (RNF-13) e nos testes de
integração contra PostgreSQL real (Princípio VII).

## Decisão

- **Acesso a dados.** O acesso a dados de cada serviço usa o **Drizzle** (`drizzle-orm`), com o
  driver **`pg`** (node-postgres), e fica restrito à camada de infraestrutura. As escritas usam o
  query builder (`select`, `insert`, `update`, `delete`) dentro de `db.transaction`. A API
  relacional (`db.query`) não é usada onde há lock, porque não expressa `FOR UPDATE`.
- **Schema e tipos.** Tabelas, índices e constraints `CHECK` são declarados com `pgTable` em
  `infrastructure/database/schema.ts`. Os tipos de linha derivam dele (`$inferSelect`,
  `$inferInsert`). Os repositórios mapeiam linha ↔ entidade de domínio, e as entidades não
  conhecem o Drizzle.
- **Migrations.** O **`drizzle-kit`** (dependência de desenvolvimento) gera cada migration em SQL
  a partir do `schema.ts`, com `drizzle-kit generate`. Os arquivos SQL e os snapshots de `meta/`
  são versionados, e o SQL gerado é revisado antes do commit. `drizzle-kit push` não é usado.
  Quem aplica as migrations é a função `migrate` do `drizzle-orm`. No compose, ela roda num
  serviço de execução única (`catalog-migrate`) antes do serviço subir. Nos testes, a mesma função
  roda contra o PostgreSQL do Testcontainers.
- **SQL cru.** Quando o builder não expressar uma consulta, usa-se o template `sql` do Drizzle.
  Valores entram como `${valor}` e viram parâmetros (`$1`, `$2`...). Colunas entram como
  `${tabela.coluna}` e viram identificadores. Nunca concatenação de string nem `sql.raw`.
- **Técnicas do [ADR-0003](0003-concorrencia-nas-escritas-do-catalogo.md).** Ficam escritas
  assim:
  1. **Lock evento → lotes.** Não precisa de `sql`: o `eq` já passa o id como parâmetro.

     ```ts
     db.transaction(async (tx) => {
       const [event] = await tx.select().from(events)
         .where(eq(events.id, id)).for('update');
       const eventLots = await tx.select().from(lots)
         .where(eq(lots.eventId, id)).orderBy(asc(lots.id)).for('update');
       // regras de domínio e gravação na mesma tx
     }, { isolationLevel: 'read committed' });
     ```

  2. **Constraints `CHECK`.** Cada uma é um `check(nome, sql)` no `pgTable`. Aqui o `sql` é
     necessário, mas é DDL, que não aceita parâmetro. Só colunas são interpoladas, e as
     constantes (`0`, `'DRAFT'`) ficam escritas no próprio texto do template. A revisão confere
     que o SQL gerado traz cada constraint do data-model, com nome e expressão.

     ```ts
     check('lots_reserved_check', sql`${t.reserved} >= 0`),
     check('lots_stock_invariant', sql`${t.reserved} + ${t.sold} <= ${t.totalQuantity}`),
     ```

  3. **Organizador sem `reserved` e `sold`, e `DELETE` com guarda.** A gravação de lote do
     organizador monta `values` e `set` com um tipo que omite as duas colunas
     (`Omit<typeof lots.$inferInsert, 'reserved' | 'sold'>`). A remoção não precisa de `sql`. Se
     nada for removido, o repositório trata como defeito, igual a um `CHECK` violado.

     ```ts
     tx.delete(lots)
       .where(and(eq(lots.id, lotId), eq(lots.eventId, eventId),
                  eq(lots.reserved, 0), eq(lots.sold, 0)))
       .returning({ id: lots.id });
     ```

  4. **`UPDATE` condicional esperado no 002** (a técnica é decidida no ADR do 002). Aqui o `sql`
     é necessário, porque o incremento e a condição fazem aritmética entre colunas; `quantity`
     vira parâmetro. Zero linhas devolvidas significa estoque insuficiente, não defeito. O outbox
     entra com `tx.insert` na mesma transação.

     ```ts
     tx.update(lots)
       .set({ reserved: sql`${lots.reserved} + ${quantity}` })
       .where(and(eq(lots.id, lotId),
         sql`${lots.totalQuantity} - ${lots.reserved} - ${lots.sold} >= ${quantity}`))
       .returning({ id: lots.id });
     ```

Alternativas descartadas:

- **TypeORM e MikroORM**: o uso idiomático põe decorators nas entidades e esconde a unidade de
  trabalho.
- **Prisma**: o `UPDATE` que compara colunas exige SQL cru, e o client gerado dita a forma do
  repositório.
- **Kysely**: API próxima do SQL e migrator embutido, mas os tipos das tabelas são escritos à mão
  e precisam ser sincronizados a cada migration. O Drizzle já é conhecido de quem desenvolve o
  projeto e deriva os tipos do schema.
- **`pg` puro**: não dá tipos às consultas.

## Consequências

- O SQL que garante as invariantes fica visível e revisável no repositório: nas consultas, com
  tipos checados pelo compilador, e nas migrations, como SQL versionado.
- Tipos e migrations saem do mesmo `schema.ts`. Mudar uma tabela é mudar o schema e gerar a
  migration; não há tipo escrito à mão para sincronizar.
- O SQL gerado precisa de revisão, porque o drizzle-kit pode gerar algo diferente do esperado,
  como uma renomeação que vira `DROP` e `ADD`. A barreira é a revisão antes do commit e o teste de
  integração que aplica as migrations e tenta violar cada `CHECK`.
- Mudar o `schema.ts` sem gerar a migration deixa tipos e banco diferentes. Os testes de
  integração aplicam só as migrations versionadas, então a diferença aparece neles, não em
  produção.
- Não há lazy loading nem change tracking. Cada repositório decide explicitamente o que carrega
  e o que grava, como a regra de não escrever `reserved` e `sold` pelo caminho do organizador.
- `orders` e `payments` devem seguir a mesma escolha. Um serviço que precise de outra exige ADR
  novo.
