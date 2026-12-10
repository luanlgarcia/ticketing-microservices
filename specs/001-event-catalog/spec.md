# Feature Specification: Catálogo de eventos e lotes

**Feature Branch**: `001-event-catalog`

**Created**: 2026-11-04

**Status**: Draft

**Input**: User description: "Catálogo de eventos e lotes de ingressos. Corresponde ao Bloco 001 de docs/requisitos.md (RF-01 a RF-09, RN-01 a RN-08 e os RNF marcados "desde 001"); leia o documento e cite esses IDs no spec para manter a rastreabilidade. O organizador cadastra eventos em rascunho, define lotes com preço, quantidade e janela de vendas, publica o evento quando está pronto e pode encerrar as vendas. O público lista os eventos publicados e vê, em cada lote, se está à venda e quantos ingressos restam. O organizador acompanha, por lote, quanto foi vendido, quanto está reservado e quanto está disponível. Esta feature não inclui compra, reserva nem pagamento: o estoque começa igual à quantidade total e só será movimentado nas próximas features. Rotas do organizador são protegidas por API key; rotas públicas são abertas. Descreva o quê e o porquê, sem definir tecnologia."

## Clarifications

### Session 2026-11-05

- Q: Depois que um evento é publicado, o organizador ainda pode criar, alterar e remover os lotes dele? → A: Sim. Em `PUBLICADO` os lotes continuam editáveis: criar, alterar nome, preço, quantidade e janela, e remover, sempre respeitando RN-04 a RN-06. A restrição "só a descrição" de RN-03 vale para os dados do evento, não para os lotes.
- Q: A verificação de prontidão do catálogo deve conferir também o broker de mensagens já nesta feature, mesmo que o catálogo só comece a trocar mensagens no 002? → A: Sim. O broker sobe no ambiente desde o 001, o catálogo se conecta a ele e a prontidão só responde OK com armazenamento e broker acessíveis, como diz a letra de RNF-08 e do Princípio IX. Nenhuma mensagem é trocada até o 002.
- Q: O organizador pode encerrar as vendas de um evento que ainda tem ingressos reservados e não pagos? O que acontece com essas reservas? (pergunta em aberto nº 3) → A: Pode. O encerramento não tem condição além do status. As reservas em aberto continuam válidas até serem pagas ou expirarem, e reservado e vendido seguem mudando depois do encerramento, pelo fluxo de pedidos a partir do 002.
- Q: Quando um lote fica sem nenhum ingresso disponível, mas parte do estoque está apenas reservada e pode voltar à venda se a reserva expirar, como o público deve ver esse lote? (pergunta em aberto nº 5) → A: Com dois rótulos distintos: "esgotado" quando vendido = total; "indisponível no momento" quando o disponível é zero mas reservado > 0, porque essas reservas podem expirar e devolver ingressos.
- Q: Quando o organizador encerra as vendas, o evento deve continuar visível para o público? → A: Não. O público só vê eventos `PUBLICADO`: um evento `ENCERRADO` sai da listagem pública e a consulta pelo identificador responde "não encontrado", como para `RASCUNHO` ou identificador inexistente (letra de RF-07 e RF-08).

## User Scenarios & Testing *(mandatory)*

> Nesta feature nada movimenta o estoque: reservado e vendido ficam em zero até o bloco 002. As
> regras que dependem de reservado ou vendido diferentes de zero (RN-06, RN-07, RN-08) são
> verificadas com lotes preparados nesse estado especificamente para o teste.

### User Story 1 - Organizador monta e publica um evento (Priority: P1)

O organizador cadastra um evento com nome, descrição, local e data/hora de início. O evento nasce
em rascunho, invisível ao público. Ele adiciona um ou mais lotes, cada um com nome, preço,
quantidade total e janela de vendas, e publica o evento quando está pronto. A publicação só
acontece se o evento tiver pelo menos um lote e começar no futuro.

**Why this priority**: sem evento publicado não há nada para mostrar nem para vender. É a base de
todos os blocos seguintes: o 002 reserva estoque dos lotes criados aqui.

**Independent Test**: com a credencial de organizador, criar um evento, adicionar um lote e
publicar; confirmar que o evento passa a `PUBLICADO` e que cada violação de RN-02, RN-04, RN-05 e
RN-06 é recusada sem alterar nada.

**Requisitos atendidos**: RF-01, RF-03 (criação), RF-04, RN-01, RN-02, RN-04, RN-05, RN-06, RNF-11.

**Acceptance Scenarios**:

1. **Dado** um organizador com credencial válida, **Quando** ele cria um evento com nome,
   descrição, local e data/hora de início, **Então** o evento é criado em `RASCUNHO` com um
   identificador próprio (RF-01, RN-01).
2. **Dado** um evento em `RASCUNHO`, **Quando** o organizador adiciona um lote com preço de 15000
   centavos, quantidade total 100 e janela de vendas que termina antes do início do evento,
   **Então** o lote é criado com total 100, reservado 0, vendido 0 e disponível 100 (RF-03, RN-07).
3. **Dado** um evento em `RASCUNHO` com um lote e início no futuro, **Quando** o organizador
   publica, **Então** o evento passa a `PUBLICADO` (RF-04).
4. **Dado** um evento em `RASCUNHO` sem lotes, **Quando** o organizador tenta publicar, **Então** a
   publicação é recusada indicando a falta de lote e o evento continua em `RASCUNHO` (RN-02).
5. **Dado** um evento em `RASCUNHO` com lote e data de início no passado, **Quando** o organizador
   tenta publicar, **Então** a publicação é recusada indicando a data de início (RN-02).
6. **Dado** um evento, **Quando** o organizador tenta criar um lote com preço zero, negativo ou
   com fração de centavo, **Então** a criação é recusada indicando o preço (RN-04).
7. **Dado** um evento, **Quando** o organizador tenta criar um lote cuja janela começa no mesmo
   instante ou depois do fim, ou termina depois do início do evento, **Então** a criação é
   recusada indicando a janela (RN-05).
8. **Dado** um evento, **Quando** o organizador tenta criar um lote com quantidade total zero,
   negativa ou não inteira, **Então** a criação é recusada indicando a quantidade (RN-06).
9. **Dado** uma requisição sem credencial ou com credencial inválida, **Quando** ela tenta
   qualquer operação do organizador, **Então** a operação é recusada como não autenticada e
   nenhum dado muda (RNF-11).

---

### User Story 2 - Público descobre eventos e vê o que está à venda (Priority: P1)

Qualquer pessoa, sem credencial, lista os eventos publicados página a página e abre um evento para
ver seus lotes: o preço, se o lote está à venda agora e quantos ingressos restam.

**Why this priority**: é o que o comprador enxerga antes de pedir. A regra de "à venda" definida
aqui (RN-08) é a mesma que o 002 usa para aceitar ou rejeitar uma reserva (RN-11), então ela
precisa estar certa desde já.

**Independent Test**: com eventos preparados nos três status e lotes dentro e fora da janela,
consultar sem credencial e confirmar que só eventos publicados aparecem e que cada lote mostra "à
venda" exatamente quando RN-08 é satisfeita.

**Requisitos atendidos**: RF-07, RF-08, RN-07, RN-08, RNF-11.

**Acceptance Scenarios**:

1. **Dado** eventos em `RASCUNHO`, `PUBLICADO` e `ENCERRADO`, **Quando** o público lista os
   eventos, **Então** só os `PUBLICADO` aparecem, do início mais próximo para o mais distante
   (RF-07).
2. **Dado** mais eventos publicados do que cabem numa página, **Quando** o público percorre as
   páginas, **Então** cada evento publicado aparece exatamente uma vez e cada página informa se há
   outra depois dela (RF-07).
3. **Dado** um evento publicado com um lote cuja janela contém o momento atual e que tem
   disponível maior que zero, **Quando** o público consulta o evento, **Então** o lote aparece
   com preço, "à venda: sim" e a quantidade que resta (RF-08, RN-08).
4. **Dado** um evento publicado com um lote cuja janela ainda não começou ou já terminou,
   **Quando** o público consulta o evento, **Então** o lote aparece com "à venda: não" e a
   quantidade que resta (RN-08).
5. **Dado** um lote preparado com vendido igual ao total, **Quando** o público consulta o evento,
   **Então** o lote aparece com "à venda: não", zero restantes e o rótulo "esgotado"; **Dado** um
   lote preparado com reservado 10 e vendido 90 num total de 100, **Então** ele aparece com "à
   venda: não", zero restantes e o rótulo "indisponível no momento" (RF-08, RN-07, RN-08).
6. **Dado** um evento em `RASCUNHO` ou `ENCERRADO`, **Quando** o público o consulta pelo
   identificador, **Então** a resposta é "não encontrado", igual à de um identificador que não
   existe (RF-08).
7. **Dado** um evento publicado, **Quando** o público o consulta, **Então** a resposta não mostra
   reservado e vendido separados, só quanto resta (RF-08).

---

### User Story 3 - Organizador mantém eventos e lotes (Priority: P2)

O organizador lista seus eventos em qualquer status, com filtro por status, corrige dados do
evento enquanto ele está em rascunho, exclui rascunhos que não vão acontecer e ajusta lotes
(preço, quantidade, janela) sem nunca deixar o estoque inconsistente.

**Why this priority**: sem manutenção, qualquer erro de cadastro obrigaria a recriar o evento. As
regras de edição (RN-03, RN-06) também protegem o que o público já viu e, a partir do 002, o
estoque já comprometido com pedidos.

**Independent Test**: preparar eventos nos três status e lotes com e sem reserva/venda; para
cada operação de edição, exclusão e remoção, confirmar que é aceita exatamente nos casos que
RN-03, RN-05 e RN-06 permitem.

**Requisitos atendidos**: RF-02, RF-03 (edição e remoção), RF-06, RN-03, RN-05, RN-06, RN-07.

**Acceptance Scenarios**:

1. **Dado** eventos nos três status, **Quando** o organizador lista sem filtro, **Então** todos
   aparecem com seu status; **Quando** filtra por `PUBLICADO`, **Então** só os publicados
   aparecem (RF-06).
2. **Dado** um evento em `RASCUNHO`, **Quando** o organizador altera nome, descrição, local ou
   data/hora de início, **Então** a alteração é aceita (RF-02).
3. **Dado** um evento em `RASCUNHO` com um lote cuja janela termina às 20h, **Quando** o
   organizador antecipa o início do evento para as 19h, **Então** a alteração é recusada
   indicando o lote em conflito (RN-05).
4. **Dado** um evento em `PUBLICADO` ou `ENCERRADO`, **Quando** o organizador tenta alterar nome,
   local ou data/hora de início, **Então** a alteração é recusada; **Quando** altera só a
   descrição, **Então** a alteração é aceita (RN-03).
5. **Dado** um evento em `RASCUNHO`, **Quando** o organizador o exclui, **Então** o evento e seus
   lotes deixam de existir e consultas seguintes respondem "não encontrado" (RF-02, RN-03).
6. **Dado** um evento em `PUBLICADO` ou `ENCERRADO`, **Quando** o organizador tenta excluí-lo,
   **Então** a exclusão é recusada (RN-03).
7. **Dado** um lote de evento em `RASCUNHO` ou `PUBLICADO`, **Quando** o organizador altera nome,
   preço, quantidade total ou janela respeitando RN-04, RN-05 e RN-06, **Então** a alteração é
   aceita e o disponível é recalculado (RF-03, RN-07).
8. **Dado** um lote preparado com reservado + vendido = 30, **Quando** o organizador reduz o
   total para 29, **Então** a alteração é recusada; **Quando** reduz para 30, **Então** é aceita e
   o disponível fica 0 (RN-06, RN-07).
9. **Dado** um lote preparado com reserva ou venda, **Quando** o organizador tenta removê-lo,
   **Então** a remoção é recusada; **Dado** um lote sem reserva nem venda, **Então** a remoção é
   aceita (RN-06).
10. **Dado** um evento em `ENCERRADO`, **Quando** o organizador tenta criar, alterar ou remover um
    lote, **Então** a operação é recusada (RN-01, RN-03; ver Assumptions).

---

### User Story 4 - Organizador encerra as vendas (Priority: P3)

Quando não quer mais vender, o organizador encerra as vendas do evento. Nenhum lote do evento
fica à venda depois disso, e o evento sai da vitrine pública.

**Why this priority**: as janelas de venda já limitam quando cada lote está à venda; o
encerramento é o controle manual do organizador por cima delas e o último estado do ciclo de vida.

**Independent Test**: publicar um evento com lote à venda, encerrar e confirmar que o lote deixou
de estar à venda, que o evento saiu da listagem pública e que nenhuma transição a partir de
`ENCERRADO` é aceita.

**Requisitos atendidos**: RF-05, RN-01, RN-07, RN-08.

**Acceptance Scenarios**:

1. **Dado** um evento `PUBLICADO` com lote à venda, **Quando** o organizador encerra as vendas,
   **Então** o evento passa a `ENCERRADO`, o lote deixa de estar à venda e o evento some da
   listagem pública (RF-05, RN-08).
2. **Dado** um evento em `RASCUNHO`, **Quando** o organizador tenta encerrá-lo, **Então** a
   operação é recusada, porque o ciclo não pula etapas (RN-01).
3. **Dado** um evento `ENCERRADO`, **Quando** o organizador tenta publicá-lo ou encerrá-lo de
   novo, **Então** a operação é recusada indicando o status atual (RN-01). Não existe operação
   que devolva um evento a rascunho, porque o ciclo não tem volta (RN-01, FR-002).
4. **Dado** um evento `PUBLICADO`, **Quando** o organizador tenta publicá-lo de novo, **Então** a
   operação é recusada indicando o status atual (RN-01).
5. **Dado** um evento `PUBLICADO` com um lote preparado com reservado 10 e vendido 5, **Quando** o
   organizador encerra as vendas, **Então** o encerramento é aceito e o lote mantém reservado 10
   e vendido 5; o que acontece com essas reservas depois (pagamento ou expiração) é do 002
   (RF-05, RN-07).

---

### User Story 5 - Organizador acompanha o estoque por lote (Priority: P3)

O organizador consulta um evento em qualquer status com seus lotes e vê, para cada lote, o total,
o reservado, o vendido, o disponível e se o lote está à venda. Nesta feature reservado e vendido
são sempre zero; a consulta já existe para mostrar o estoque em movimento a partir do 002.

**Why this priority**: é a visão que expõe o invariante do estoque (RN-07), o núcleo do projeto.
No 004 ela é a base para cruzar o estoque do catálogo com os pedidos (RNF-16).

**Independent Test**: criar lotes, alterar quantidades e preparar lotes com reservado e vendido
diferentes de zero; confirmar que a consulta devolve números que obedecem RN-07 em todos os casos.

**Requisitos atendidos**: RF-09, RN-06, RN-07, RNF-11.

**Acceptance Scenarios**:

1. **Dado** um lote recém-criado com total 100, **Quando** o organizador consulta o estoque,
   **Então** vê total 100, reservado 0, vendido 0 e disponível 100 (RF-09, RN-07).
2. **Dado** esse lote, **Quando** o organizador altera o total para 80 e consulta de novo,
   **Então** vê disponível 80 (RN-07).
3. **Dado** um lote preparado com total 100, reservado 10 e vendido 25, **Quando** o organizador
   consulta, **Então** vê disponível 65 (RN-07).
4. **Dado** um evento em `RASCUNHO`, **Quando** o organizador o consulta, **Então** vê o evento e
   seus lotes com o estoque, embora o público não os veja (RF-09).
5. **Dado** uma requisição sem credencial válida, **Quando** tenta consultar o estoque, **Então**
   é recusada como não autenticada (RNF-11).

---

### User Story 6 - Quem avalia sobe, verifica e rastreia o serviço (Priority: P2)

Quem avalia o projeto, ou o opera, clona o repositório, sobe o ambiente com um único comando,
confere a saúde do serviço, lê a documentação do contrato e segue uma requisição pelos logs a
partir do identificador de correlação.

**Why this priority**: num projeto de portfólio, se quem avalia não consegue rodar e observar o
serviço, nada do resto pode ser demonstrado. Estas garantias também são a base que os blocos 002
e 003 estendem às mensagens.

**Independent Test**: a partir de um clone limpo, executar o comando de subida, consultar
saúde e documentação, fazer requisições e filtrar os logs pelo identificador de correlação
devolvido.

**Requisitos atendidos**: RNF-06 (parte de requisições), RNF-07, RNF-08, RNF-10, RNF-12, RNF-13,
RNF-15.

**Acceptance Scenarios**:

1. **Dado** um clone limpo do repositório, **Quando** quem avalia executa o comando único de
   subida, **Então** o catálogo, seu armazenamento e o broker de mensagens ficam no ar com o
   esquema de dados aplicado, sem nenhum passo manual (RNF-13).
2. **Dado** o serviço no ar, **Quando** se consultam as verificações de vida e de prontidão,
   **Então** as duas respondem OK; **Dado** o armazenamento ou o broker indisponível, **Então** a
   prontidão responde "não pronto" e a verificação de vida continua OK; **Dado** que a dependência
   volta, **Então** a prontidão volta a responder OK sem reiniciar o serviço (RNF-08).
3. **Dado** um item de configuração obrigatório ausente ou inválido, **Quando** o serviço inicia,
   **Então** ele não sobe e o erro nomeia o item (RNF-12).
4. **Dado** qualquer requisição, **Quando** ela é respondida, **Então** a resposta traz um
   identificador de correlação, e todas as linhas de log daquela requisição o contêm (RNF-06,
   RNF-07).
5. **Dado** uma requisição do organizador, **Quando** os logs são inspecionados, **Então** a
   credencial não aparece em nenhuma linha (RNF-07).
6. **Dado** o serviço no ar, **Quando** se consulta a documentação do contrato, **Então** todas as
   operações aparecem, com entradas, respostas, erros e a indicação de quais exigem credencial
   (RNF-10).
7. **Dado** uma proposta de mudança para qualquer branch, **Quando** ela é aberta ou
   atualizada, **Então** a integração contínua roda lint, verificação de tipos e testes, e uma
   falha deixa a proposta com a verificação reprovada. O bloqueio da integração na branch
   principal vem da regra de proteção dela, que exige essa verificação e é configuração do
   repositório remoto, não do código (RNF-15).

---

### Edge Cases

- **Fronteiras da janela**: no instante exato do início o lote já está à venda; no instante
  exato do fim, não está mais. O fim da janela pode ser igual ao início do evento (RN-05, RN-08).
- **Janela que começa no passado**: é aceita; o lote fica à venda assim que o evento é publicado,
  se o fim ainda não chegou.
- **Janela que já terminou na criação**: é aceita, porque RN-05 só exige a ordem das datas; o
  lote nunca fica à venda.
- **Publicar evento sem nenhum lote dentro da janela**: é aceito, porque RN-02 exige um lote, não
  um lote à venda; o evento aparece ao público sem nada à venda.
- **Evento publicado cujo início já passou**: continua `PUBLICADO` e na listagem pública até o
  organizador encerrar; nenhum lote está à venda, porque toda janela termina até o início do
  evento (RN-05). Como a listagem é por início crescente, esses eventos ficam no topo até serem
  encerrados. É efeito intencional da letra de RF-07, que lista os eventos publicados; tirá-los da
  vitrine é o encerramento (RF-05).
- **Remover o último lote de um evento publicado**: é aceito se o lote não tiver reserva nem
  venda. RN-02 é condição da publicação, não um invariante permanente.
- **Lotes com janelas sobrepostas**: são aceitos; cada lote é independente (a virada automática
  de lote está fora de escopo).
- **Operações simultâneas sobre o mesmo evento** (publicar e excluir ao mesmo tempo, duas
  publicações, encerrar durante uma edição): o resultado equivale a executá-las uma após a outra
  em alguma ordem. Nunca há evento excluído que aparece publicado nem transição aplicada duas
  vezes (FR-022).
- **Alterações simultâneas na quantidade de um lote**: depois de cada alteração confirmada, total
  ≥ reservado + vendido e disponível ≥ 0 (RN-06, RN-07). Isso passa a ser decisivo no 002, quando
  reservas concorrem com edições do organizador.
- **Identificadores**: evento ou lote inexistente, ou lote consultado por um evento ao qual não
  pertence, resulta em "não encontrado".
- **Data/hora sem fuso horário**: é recusada como entrada inválida, para não haver ambiguidade
  sobre o instante.
- **Paginação**: página além da última volta vazia, sem erro; tamanho de página fora do intervalo
  permitido é recusado como entrada inválida.
- **Textos vazios ou só com espaços** nos campos obrigatórios são recusados. Na descrição, que é
  opcional, texto vazio ou só com espaços é guardado como ausência de descrição.
- **Encerrar evento com reservas em aberto**: é aceito. As reservas continuam válidas até serem
  pagas ou expirarem; o encerramento só impede reservas novas, porque nenhum lote fica à venda
  (RN-08). No 001 isso é verificado com lotes preparados com reservado maior que zero; o destino
  das reservas é tratado no 002.
- **Falha do armazenamento durante uma operação**: a operação falha como erro interno, sem
  alterar nenhum dado e sem expor detalhe interno na resposta. Uma escrita que o armazenamento
  recusa por violar uma invariante do lote (RN-06, RN-07) é tratada da mesma forma, porque indica
  defeito: a regra deveria ter recusado antes.
- **Falha ao aplicar o esquema de dados**: o serviço não sobe e o comando de subida falha
  mostrando o erro, sem deixar o esquema aplicado pela metade. Depois de corrigir a causa, repetir
  o comando é seguro (FR-032).

## Requirements *(mandatory)*

### Functional Requirements

**Ciclo de vida do evento**

- **FR-001** (RF-01, RN-01): O organizador DEVE poder criar um evento informando nome, descrição,
  local e data/hora de início. O evento nasce em `RASCUNHO` e recebe um identificador único.
- **FR-002** (RN-01): O status do evento DEVE seguir `RASCUNHO → PUBLICADO → ENCERRADO`, sem volta
  e sem pular etapa. Uma transição inválida é recusada com mensagem que indica o status atual, e
  o evento não muda.
- **FR-003** (RF-04, RN-02): O organizador DEVE poder publicar um evento em `RASCUNHO` somente se
  ele tiver pelo menos um lote e data/hora de início estritamente posterior ao momento da
  publicação. A recusa indica cada condição não atendida.
- **FR-004** (RF-05, RN-01): O organizador DEVE poder encerrar as vendas de um evento `PUBLICADO`,
  que passa a `ENCERRADO`. O encerramento não tem condição além do status: é aceito mesmo com
  lotes que têm reservado maior que zero, e não altera reservado nem vendido.
- **FR-005** (RF-02, RN-03): Em `RASCUNHO`, o organizador DEVE poder alterar qualquer dado do
  evento. Em `PUBLICADO` ou `ENCERRADO`, só a descrição pode ser alterada: uma alteração que
  informe qualquer outro dado é recusada por inteiro, mesmo que o valor informado seja igual ao
  atual. Essa restrição vale para os dados do evento, não para os lotes, que seguem FR-009 a
  FR-015.
- **FR-006** (RF-02, RN-05): Uma alteração da data/hora de início DEVE ser recusada se deixar
  algum lote do evento com fim de janela posterior ao novo início, e a recusa identifica os lotes
  em conflito.
- **FR-007** (RF-02, RN-03): O organizador DEVE poder excluir um evento somente em `RASCUNHO`. A
  exclusão é definitiva e remove os lotes do evento.
- **FR-008** (RF-06): O organizador DEVE poder listar eventos em qualquer status, com filtro
  opcional por status, paginados e ordenados por data/hora de início crescente.

**Lotes e estoque**

- **FR-009** (RF-03): O organizador DEVE poder criar lotes em eventos `RASCUNHO` ou `PUBLICADO`,
  informando nome, preço, quantidade total e início e fim da janela de vendas. O lote nasce com
  reservado 0, vendido 0 e disponível igual ao total.
- **FR-010** (RF-03): O organizador DEVE poder alterar nome, preço, quantidade total e janela de
  vendas de lotes de eventos `RASCUNHO` ou `PUBLICADO`, respeitando FR-012 a FR-014. A alteração
  não afeta reservas já feitas: o preço fica congelado no pedido (RN-12, bloco 002), e "à venda" é
  avaliado só no momento da reserva (RN-11, bloco 002). A quantidade total continua limitada por
  reservado + vendido (FR-014).
- **FR-011** (RF-03, RN-06): O organizador DEVE poder remover lotes de eventos `RASCUNHO` ou
  `PUBLICADO` somente se reservado e vendido forem zero.
- **FR-012** (RN-04): O preço do lote DEVE ser um número inteiro de centavos maior que zero.
- **FR-013** (RN-05): A janela de vendas DEVE ter início anterior ao fim, e o fim DEVE ser no
  máximo a data/hora de início do evento.
- **FR-014** (RN-06): A quantidade total do lote DEVE ser um inteiro maior que zero e nunca menor
  que reservado + vendido. Qualquer alteração que viole isso é recusada.
- **FR-015** (RN-01, RN-03): Em evento `ENCERRADO`, lotes NÃO DEVEM ser criados, alterados nem
  removidos pelo organizador. Reservado e vendido de um lote de evento `ENCERRADO` continuam
  podendo mudar pelo fluxo de pedidos (a partir do 002), porque reservas feitas antes do
  encerramento seguem válidas até serem pagas ou expirarem.
- **FR-016** (RN-07): O disponível DEVE ser sempre total − reservado − vendido e nunca negativo.
  Ele é calculado pelo sistema, nunca informado. Reservado e vendido não são editáveis pelo
  organizador; nesta feature ficam em zero e só passam a mudar a partir do bloco 002.
- **FR-017** (RN-08): Um lote DEVE ser considerado à venda se e somente se o evento estiver
  `PUBLICADO`, o momento atual estiver dentro da janela (início ≤ agora < fim) e o disponível for
  maior que zero. A mesma regra vale em todas as visões, pública e do organizador.

**Visão pública**

- **FR-018** (RF-07, RNF-11): Qualquer pessoa, sem credencial, DEVE poder listar os eventos
  `PUBLICADO`, paginados e ordenados por data/hora de início crescente, vendo nome, local e
  data/hora de cada um. Cada página informa se há outra depois dela.
- **FR-019** (RF-08, RNF-11): Qualquer pessoa, sem credencial, DEVE poder consultar um evento
  `PUBLICADO` com descrição e lotes. Para cada lote: nome, preço, se está à venda (FR-017) e
  quantos ingressos restam (o disponível). Quando restam zero, o lote também informa o motivo:
  "esgotado" se vendido = total, ou "indisponível no momento" se reservado > 0 (reservas que
  podem expirar e devolver ingressos). O rótulo depende só do estoque, não da janela; com
  disponível maior que zero não há rótulo. A visão pública não expõe reservado e vendido
  separados. Os lotes aparecem em ordem crescente de início da janela de vendas, com desempate
  estável.
- **FR-020** (RF-08): A consulta pública de um evento em `RASCUNHO`, em `ENCERRADO` ou inexistente
  DEVE responder "não encontrado", sem distinguir esses casos.

**Visão do organizador sobre o estoque**

- **FR-021** (RF-09): O organizador DEVE poder consultar um evento em qualquer status com seus
  lotes e, para cada lote, total, reservado, vendido, disponível e se está à venda. Os lotes
  seguem a mesma ordem de FR-019.

**Consistência**

- **FR-022** (RN-01, RN-03, RN-06, RN-07): Operações simultâneas sobre o mesmo evento ou lote
  DEVEM produzir resultado equivalente a executá-las uma após a outra, em alguma ordem. Depois de
  qualquer alteração confirmada, as regras RN-01 a RN-07 continuam valendo. Isso vale também para
  as consultas: uma consulta mostra o evento e seus lotes como estavam num mesmo instante, nunca
  uma combinação que não existiu.

**Acesso e validação**

- **FR-023** (RNF-11): Toda operação do organizador (criar, alterar, excluir, publicar, encerrar,
  listar em qualquer status, consultar estoque) DEVE exigir a credencial de organizador (API
  key). Sem credencial ou com credencial inválida, a operação é recusada como não autenticada,
  nada muda e a resposta não revela se o recurso existe. As consultas públicas, as verificações
  de saúde e a documentação do contrato não exigem credencial.
- **FR-024**: Entradas inválidas (corpo malformado ou acima do tamanho máximo, campo obrigatório
  ausente, campo desconhecido, texto vazio, texto ou número acima do limite, data/hora sem fuso,
  parâmetro de paginação não inteiro ou fora do intervalo) DEVEM ser recusadas com mensagem que
  identifica a regra e, quando houver, o campo. Preço ou quantidade não inteiro, zero ou negativo
  não é entrada inválida: viola RN-04 ou RN-06 e é recusado como regra de negócio (FR-012,
  FR-014). Quando uma operação viola mais de uma regra de negócio, a recusa indica a primeira,
  nesta ordem: as que dependem do status do evento (RN-01, RN-03, FR-015) e depois RN-02, RN-04,
  RN-05 e RN-06. Dentro de uma mesma regra, a recusa indica todas as condições não atendidas,
  como em FR-003. Uma operação recusada, por entrada inválida ou por regra de negócio, não altera
  nenhum dado.
- **FR-025**: Datas e horas DEVEM ser recebidas e devolvidas com fuso horário explícito, com
  precisão de milissegundo; frações menores informadas na entrada são descartadas. As
  comparações com "agora" (RN-02, RN-08) usam o relógio do serviço, na mesma precisão.

**Operação e observabilidade (RNF desde 001)**

- **FR-026** (RNF-01): O catálogo DEVE guardar seus dados em armazenamento exclusivo; nenhum outro
  serviço lê ou escreve nele, e o catálogo não acessa o armazenamento de outro serviço.
- **FR-027** (RNF-06, parte de requisições): Toda requisição DEVE receber um identificador de
  correlação na entrada, devolvido na resposta e presente em todas as linhas de log daquela
  requisição. A propagação por mensagens entra no 002.
- **FR-028** (RNF-07): Os logs DEVEM ser estruturados, uma linha por ocorrência, com no mínimo
  instante, nível, nome do serviço, mensagem e, quando houver, o identificador de correlação.
  Isso vale para todos os logs do serviço, inclusive os da inicialização, da falha de
  configuração e da aplicação do esquema de dados. De cada requisição só são registrados método,
  caminho, status, duração e identificador de correlação; corpo, parâmetros de consulta,
  cabeçalhos e valores de entrada nunca são registrados, e a credencial do organizador nunca
  aparece em log. Uma falha inesperada é registrada com o detalhe necessário para diagnóstico,
  que nunca vai na resposta. As chamadas às verificações de saúde não geram linha de log de
  acesso.
- **FR-029** (RNF-08): O serviço DEVE expor uma verificação de vida e uma de prontidão; a de
  prontidão responde OK se e somente se o armazenamento do catálogo e o broker de mensagens estão
  acessíveis, e volta a responder OK sozinha quando eles voltam, sem reiniciar o serviço. Já no
  001 o catálogo mantém conexão com o broker, embora só passe a trocar mensagens no 002.
- **FR-030** (RNF-10): O serviço DEVE publicar a documentação do seu contrato, cobrindo todas as
  operações, com entradas, respostas, erros e a indicação de quais exigem credencial.
- **FR-031** (RNF-12): Toda configuração, incluindo a credencial do organizador, DEVE vir de fora
  do código e ser validada na inicialização. Item ausente ou inválido impede o serviço de subir,
  com erro que nomeia o item e o motivo, sem mostrar o valor.
- **FR-032** (RNF-13): Um único comando, a partir de um clone limpo, DEVE subir o catálogo, seu
  armazenamento e o broker de mensagens, com o esquema de dados aplicado, sem passo manual. O
  serviço só conta como no ar quando a verificação de prontidão responde OK.
- **FR-033** (RNF-14): Toda regra de RN-01 a RN-08 DEVE ter teste unitário, e a documentação da
  feature DEVE dizer qual teste prova cada regra. Os testes de integração rodam contra a mesma
  infraestrutura de armazenamento usada pelo serviço, não contra substitutos em memória. O teste
  e2e do fluxo de compra não se aplica a esta feature (entra no 003).
- **FR-034** (RNF-15): A integração contínua DEVE rodar lint, verificação de tipos e os testes em
  toda proposta de mudança, qualquer que seja a branch de destino, e em todo push na branch
  principal.

### Rastreabilidade

| Requisito | Requisitos deste spec | Histórias |
|---|---|---|
| RF-01 | FR-001 | US1 |
| RF-02 | FR-005, FR-006, FR-007 | US3 |
| RF-03 | FR-009, FR-010, FR-011, FR-015 | US1, US3 |
| RF-04 | FR-003 | US1 |
| RF-05 | FR-004, FR-015 | US4 |
| RF-06 | FR-008 | US3 |
| RF-07 | FR-018 | US2 |
| RF-08 | FR-019, FR-020 | US2 |
| RF-09 | FR-021 | US5 |
| RN-01 | FR-001, FR-002, FR-004, FR-015, FR-022 | US1, US4 |
| RN-02 | FR-003 | US1 |
| RN-03 | FR-005, FR-007, FR-015, FR-022 | US3 |
| RN-04 | FR-012 | US1 |
| RN-05 | FR-006, FR-013 | US1, US3 |
| RN-06 | FR-011, FR-014, FR-022 | US1, US3, US5 |
| RN-07 | FR-016, FR-022 | US2, US3, US4, US5 |
| RN-08 | FR-017 | US2, US4 |
| RNF-01 | FR-026 | — |
| RNF-06 (requisições) | FR-027 | US6 |
| RNF-07 | FR-028 | US6 |
| RNF-08 | FR-029 | US6 |
| RNF-10 | FR-030 | US6 |
| RNF-11 | FR-023 | US1, US2, US5 |
| RNF-12 | FR-031 | US6 |
| RNF-13 | FR-032 | US6 |
| RNF-14 | FR-033 | — |
| RNF-15 | FR-034 | US6 |

Ficam fora desta feature: RNF-02 a RNF-05, RNF-09 e a parte de mensagens do RNF-06 (bloco 002); o
e2e do RNF-14 (bloco 003); RNF-16 e RNF-17 (bloco 004).

### Key Entities

- **Evento**: o show, palestra ou festa que vende ingressos. Tem identificador, nome, descrição,
  local, data/hora de início (com fuso) e status (`RASCUNHO`, `PUBLICADO`, `ENCERRADO`). Tem zero
  ou mais lotes. No código, o nome desta entidade precisa ser escolhido para não se confundir com
  as mensagens de integração (decisão do plan).
- **Lote**: fatia do estoque de um evento. Tem identificador, o evento a que pertence, nome, preço
  em centavos, quantidade total, início e fim da janela de vendas, reservado e vendido. O
  disponível, o "à venda" e o rótulo de esgotamento ("esgotado" ou "indisponível no momento")
  são derivados (RN-07, RN-08, FR-019), não armazenados como dado informado.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: O organizador vai do zero a um evento publicado com um lote em três operações (criar
  evento, criar lote, publicar), e o evento aparece para o público já na consulta seguinte.
- **SC-002**: 100% das operações que violam RN-01 a RN-08 são recusadas com mensagem que
  identifica a regra violada, e nenhuma operação recusada deixa dado alterado.
- **SC-003**: Em 100% das consultas, para todo lote, disponível = total − reservado − vendido e
  disponível ≥ 0, inclusive em lotes preparados com reservado e vendido diferentes de zero.
- **SC-004**: Nenhum evento em `RASCUNHO` ou `ENCERRADO` é visível ao público, e 100% das
  operações do organizador sem credencial válida são recusadas.
- **SC-005**: Com pelo menos 1.000 eventos publicados e nenhuma alteração durante a varredura,
  percorrer todas as páginas da listagem pública devolve cada evento exatamente uma vez, na ordem
  de data/hora de início.
- **SC-006**: A partir de um clone limpo, o catálogo fica pronto para a primeira consulta com um
  único comando e zero passos manuais.
- **SC-007**: Para qualquer requisição, filtrar os logs pelo identificador de correlação
  devolvido retorna todas as linhas daquela requisição e nenhuma de outra; a credencial do
  organizador não aparece em nenhuma linha de log.
- **SC-008**: 100% dos requisitos RF-01 a RF-09 e RN-01 a RN-08 têm pelo menos um teste
  automatizado passando, indicado na documentação da feature e executado pela integração contínua
  em toda proposta de mudança.

## Assumptions

- **Um único papel de organizador**: qualquer credencial válida dá acesso a todos os eventos. Não
  há posse de evento por organizador nem cadastro de organizadores; autenticação além da API key
  está fora de escopo (Constituição, Princípio VIII).
- **`ENCERRADO` é estado final**: o status não muda mais, só a descrição do evento pode mudar
  (RN-03) e o organizador não mexe mais nos lotes (FR-015). O estoque, porém, ainda pode se mover
  pelas reservas feitas antes do encerramento (ver Clarifications).
- **Rascunho não é encerrado**: como o ciclo não pula etapa (RN-01), um rascunho que não vai
  acontecer é excluído, não encerrado.
- **Data de início no passado é aceita em rascunho**; só a publicação exige início no futuro
  (RN-02).
- **Moeda única** (real). Os preços são tratados em centavos inteiros, por exemplo R$ 150,00 =
  15000 (RN-04).
- **Campos e limites**: nome, local e data/hora de início do evento são obrigatórios; a descrição
  é opcional. Limites padrão: nome do evento e local até 200 caracteres, descrição até 5.000,
  nome do lote até 100. Os limites contam caracteres Unicode depois de retirar os espaços das
  pontas, e o texto é guardado assim. Preço e quantidade vão até 2.147.483.647, e datas usam ano
  com quatro dígitos. Nomes de lote não precisam ser únicos dentro do evento, e não há limite de
  lotes por evento, por decisão de escopo. O plan pode ajustar os limites.
- **Paginação**: tamanho de página padrão 20, máximo 100, e número de página de 1 a
  2.147.483.647, nas listagens pública e do organizador, com ordenação por data/hora de início
  crescente e desempate estável.
- **Identificador de correlação**: se a requisição já trouxer um identificador válido, isto é,
  um UUID, ele é reaproveitado; qualquer outro valor é descartado e o serviço gera um.
- **Verificações de saúde e documentação do contrato** são abertas, sem credencial.
- **Inicialização e parada**: só configuração ausente ou inválida impede o serviço de subir
  (FR-031). Com o armazenamento ou o broker inacessíveis, ele sobe com a prontidão em "não
  pronto" e fica pronto quando eles voltam (FR-029). O desligamento gracioso é o RNF-09, que vale
  a partir do 002.
- **Sem metas de tempo no 001**: a subida do ambiente e a volta da prontidão não têm prazo, por
  decisão de escopo. Metas de desempenho são do bloco 004 (RNF-16).
- **Credencial do organizador**: é lida da configuração na inicialização, então trocá-la exige
  reiniciar o serviço. O valor de desenvolvimento fica declarado junto do comando de subida e pode
  ser substituído sem editar arquivo versionado; a credencial real nunca é versionada. Não há
  limite de tentativas com credencial errada, por decisão de escopo: a credencial tem comprimento
  mínimo, definido no plan, que torna tentativa e erro inviável, e autenticação além da API key
  está fora de escopo (Constituição, Princípio VIII).
- **Estoque parado**: reservado e vendido só mudam a partir do 002, por mensagens vindas do
  `orders`. Nesta feature eles ficam em zero, e as regras que dependem deles são verificadas com
  lotes preparados nesse estado.
- **Nomenclatura no código**: o nome da entidade "evento" (para não confundir com mensagem de
  integração) e a tradução dos status e dos rótulos de esgotamento para inglês ficam para o
  plan, como pedem
  `docs/requisitos.md` e a constituição.
- **Dependências**: esta é a primeira feature e não depende de outra. Os blocos 002 a 004
  dependem dela: do lote, do estoque e da regra de "à venda". A disputa entre encerrar as vendas
  e reservar estoque ao mesmo tempo é resolvida pela técnica de reserva do 002, registrada em ADR
  que estende ou substitui o ADR-0003.
- **Perguntas em aberto de `docs/requisitos.md` que tocam esta feature**, resolvidas no clarify de
  2026-11-05 (ver Clarifications):
  - **Nº 3** (encerrar com pedidos `RESERVADO` em aberto): o encerramento é aceito e as reservas
    seguem válidas até serem pagas ou expirarem (FR-004, FR-015).
  - **Nº 5** ("esgotado" ou "indisponível no momento"): os dois rótulos existem e são
    distinguidos pelo estoque (FR-019). No 001 só aparecem em lotes preparados, porque sem
    reservas nem vendas o disponível nunca chega a zero.
