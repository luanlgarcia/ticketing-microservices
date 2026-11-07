# ADR-0003: Concorrência nas escritas do catálogo: lock por evento e invariantes no banco

**Data**: 2026-11-05

## Status

Proposto

## Contexto

O Princípio IV exige que nenhuma combinação de concorrência quebre as invariantes do lote:
reservado ≥ 0, vendido ≥ 0 e disponível = total − reservado − vendido ≥ 0. A garantia precisa
ficar no ponto de escrita, de forma atômica no banco, sem lock em memória e sem depender de
instância única. A técnica é escolhida no plan e registrada em ADR.

No 001, as escritas são do organizador. FR-022 exige que operações simultâneas sobre o mesmo
evento ou lote tenham resultado equivalente a alguma execução em série. Várias regras cruzam
evento e lotes:

- publicar exige ao menos um lote (RN-02);
- o fim da janela é no máximo o início do evento (RN-05);
- lotes ficam congelados em evento encerrado (FR-015);
- o total nunca é menor que reservado + vendido (RN-06).

A partir do 002, reservas passam a alterar `reserved` e `sold` concorrendo com essas edições.

## Decisão

1. **Lock pessimista por evento.** Todo comando do organizador sobre um evento existente roda numa
   transação `READ COMMITTED` com esta sequência:
   1. começa com `SELECT ... FROM events WHERE id = $1 FOR UPDATE`;
   2. carrega os lotes do evento com `FOR UPDATE`, ordenados por id;
   3. aplica as regras de domínio sobre esses dados travados;
   4. grava na mesma transação.

   Os comandos cobertos são alterar, excluir, publicar e encerrar o evento, e criar, alterar e
   remover lote. A ordem de lock é sempre evento → lotes por id. Se o evento for excluído por
   outra transação enquanto se espera o lock, a leitura não devolve linha e a operação responde
   "não encontrado".
2. **Invariantes do lote como constraints `CHECK`.** Na tabela `lots`:
   - `total_quantity > 0`;
   - `reserved >= 0`;
   - `sold >= 0`;
   - `reserved + sold <= total_quantity`;
   - `price_cents > 0`;
   - `sales_starts_at < sales_ends_at`.

   Nenhum commit, venha de onde vier, deixa disponível negativo.
3. **O organizador nunca escreve `reserved` nem `sold`.** A remoção de lote usa
   `DELETE ... WHERE reserved = 0 AND sold = 0` como guarda adicional à regra de domínio.

Alternativas descartadas:

- **Lock otimista com versão**: exige retry ou devolver conflito ao organizador, sem ganho num
  cenário de baixa disputa.
- **Isolamento `SERIALIZABLE`**: exige retry de toda transação abortada e torna o comportamento
  sob carga menos previsível.
- **Lock em memória**: proibido pelo Princípio IV.

## Consequências

- As operações do organizador sobre um mesmo evento são serializadas pelo banco, com várias
  instâncias ou não. Operações em eventos diferentes não se bloqueiam.
- As regras que o banco não expressa como `CHECK`, por cruzarem tabelas (RN-02, RN-05,
  FR-015), ficam corretas porque são avaliadas sob o lock.
- Cada regra de concorrência tem teste com operações paralelas de verdade contra PostgreSQL real,
  como exige o Princípio IV. Os resultados aceitos em cada teste estão em
  [research.md R17](../../specs/001-event-catalog/research.md#r17-testes):
  - publicar e excluir ao mesmo tempo;
  - publicações simultâneas;
  - reduções simultâneas do total;
  - encerrar durante a criação, a alteração ou a remoção de lote;
  - mudar o início durante a alteração de janela.
- Sem limite de espera pelo lock no 001. Nenhuma transação sob o lock faz chamada externa, e
  todas duram milissegundos, então a espera fica limitada pela transação que segura o lock. O
  ADR do 002 revê isso quando reservas disputarem a linha do lote.
- **Para o 002.** A reserva de estoque terá técnica própria, decidida no plan do 002 e registrada
  em ADR que estende ou substitui este. A expectativa é um `UPDATE` condicional na linha do lote,
  sem travar o evento, protegido pelos mesmos `CHECK`. Essa técnica precisa tratar a disputa entre
  encerrar vendas e reservar. Edições do organizador e reservas vão disputar o lock da linha do
  lote; com ordem de lock fixa (evento → lote) e a reserva travando só o lote, não há ciclo de
  espera.
