# Requisitos: venda de ingressos com estoque limitado

Sistema de venda de ingressos com lotes de estoque limitado, construído em microsserviços que se comunicam por mensageria (RabbitMQ).

É um projeto de portfólio. O objetivo é demonstrar consistência em sistema distribuído: concorrência no estoque, reserva que expira, saga com compensação e entrega de mensagens confiável. Cobrir o domínio inteiro de ticketing não é objetivo.

## Como usar este documento

- Cada **bloco** abaixo vira uma feature no Spec Kit: um `/speckit.specify`, uma branch e uma pasta em `specs/`.
- Os IDs (RF, RN, RNF) são citados nos specs e nas tasks para manter a rastreabilidade. O código e os testes não citam IDs.
- O checkbox só é marcado quando o requisito está implementado **e** com teste passando.

**Legenda:** RF = requisito funcional (o que o sistema faz) · RN = regra de negócio (restrição que o domínio impõe) · RNF = requisito não funcional (como o sistema precisa se comportar).

---

## Serviços

| Serviço | Responsabilidade |
|---|---|
| `catalog` | Eventos, lotes e estoque |
| `orders` | Pedidos, reserva e ciclo de vida do pedido (incluindo expiração) |
| `payments` | Pagamento contra um gateway falso controlável |

## Glossário

- **Evento:** o show, palestra ou festa que vende ingressos.
- **Lote:** fatia do estoque de um evento, com preço, quantidade e janela de vendas próprios.
- **Reserva:** estoque separado para um pedido por tempo limitado, aguardando pagamento.
- **Pedido:** solicitação de compra de N ingressos de um lote.
- **Comprador:** identificado por nome e e-mail informados no pedido. Não existe cadastro.
- **Organizador:** quem administra eventos e lotes, autenticado por API key.

> Atenção ao duplo sentido: neste documento "evento" é sempre o show. O que trafega entre serviços é chamado de **mensagem**. Vale decidir os nomes no código já no plan do 001 para não misturar `Event` (entidade) com evento de integração.

## Fluxo de compra

1. O comprador cria um pedido de N ingressos de um lote. A API responde na hora com o id do pedido em `PENDENTE`.
2. O catálogo tenta reservar o estoque. Se houver, o pedido vai para `RESERVADO` com prazo para pagar. Se não houver, vai para `REJEITADO`.
3. O comprador envia o pagamento dentro do prazo e o pedido vai para `EM_PAGAMENTO`.
4. Pagamento aprovado leva a `CONFIRMADO` e a reserva vira venda. Pagamento recusado leva a `CANCELADO` e o estoque volta.
5. Se o prazo vence sem pagamento, o pedido vai para `EXPIRADO` e o estoque volta.

```mermaid
stateDiagram-v2
    [*] --> PENDENTE
    PENDENTE --> RESERVADO: estoque reservado
    PENDENTE --> REJEITADO: sem estoque ou lote indisponível
    RESERVADO --> EM_PAGAMENTO: pagamento solicitado
    RESERVADO --> EXPIRADO: prazo venceu
    EM_PAGAMENTO --> CONFIRMADO: pagamento aprovado
    EM_PAGAMENTO --> CANCELADO: pagamento recusado
    REJEITADO --> [*]
    EXPIRADO --> [*]
    CONFIRMADO --> [*]
    CANCELADO --> [*]
```

---

## Bloco 001: Catálogo de eventos e lotes

Serviço: `catalog`. Não envolve compra; o estoque começa igual à quantidade total.

### Requisitos funcionais

- [ ] **RF-01** Organizador cria evento com nome, descrição, local e data/hora de início. O evento nasce em rascunho.
- [ ] **RF-02** Organizador edita e exclui eventos, respeitando a RN-03.
- [ ] **RF-03** Organizador cria, edita e remove lotes de um evento, com nome, preço, quantidade total e janela de vendas (início e fim).
- [ ] **RF-04** Organizador publica o evento.
- [ ] **RF-05** Organizador encerra as vendas do evento.
- [ ] **RF-06** Organizador lista os eventos em qualquer status, com filtro por status.
- [ ] **RF-07** Público lista os eventos publicados, com paginação.
- [ ] **RF-08** Público consulta um evento publicado com seus lotes: preço, se está à venda e quantos ingressos restam.
- [ ] **RF-09** Organizador consulta, por lote, o total, o reservado, o vendido e o disponível.

### Regras de negócio

- [ ] **RN-01** Evento nasce em `RASCUNHO` e segue `RASCUNHO → PUBLICADO → ENCERRADO`, sem volta.
- [ ] **RN-02** Evento só pode ser publicado com pelo menos um lote e com data de início no futuro.
- [ ] **RN-03** Evento só pode ser excluído em `RASCUNHO`. Depois de publicado, só a descrição pode ser editada.
- [ ] **RN-04** Preço do lote é guardado em centavos, como inteiro, e é maior que zero.
- [ ] **RN-05** Na janela de vendas, o início vem antes do fim, e o fim é no máximo o início do evento.
- [ ] **RN-06** Quantidade total do lote é maior que zero e nunca menor que reservado + vendido. Lote com reserva ou venda não pode ser removido.
- [ ] **RN-07** Disponível = total − reservado − vendido, e nunca fica negativo.
- [ ] **RN-08** Lote está à venda quando o evento está `PUBLICADO`, o momento atual está dentro da janela de vendas e há disponível.

---

## Bloco 002: Pedido e reserva de estoque

Serviços: `orders` e `catalog`. É o bloco onde mensageria, outbox e idempotência entram.

### Requisitos funcionais

- [ ] **RF-10** Comprador cria pedido informando lote, quantidade, nome e e-mail, e recebe na hora o id do pedido em `PENDENTE`.
- [ ] **RF-11** Sistema reserva o estoque do pedido ou o rejeita com o motivo.
- [ ] **RF-12** Comprador consulta o pedido pelo id: status, valor, prazo para pagar e motivo, quando houver.
- [ ] **RF-13** Sistema expira as reservas não pagas no prazo e devolve o estoque.
- [ ] **RF-14** Organizador lista os pedidos de um lote, com filtro por status.

### Regras de negócio

- [ ] **RN-09** Quantidade por pedido entre 1 e 4 (limite configurável). Quantidade fora do limite é recusada na criação, como erro de validação.
- [ ] **RN-10** Nenhuma combinação de pedidos concorrentes pode reservar além do disponível, mesmo com várias instâncias processando reservas ao mesmo tempo.
- [ ] **RN-11** O pedido só é reservado se o lote estiver à venda (RN-08) no momento da reserva. Caso contrário, é rejeitado com motivo: `ESGOTADO`, `LOTE_FORA_DA_JANELA` ou `EVENTO_INDISPONIVEL`. Não existe reserva parcial: pediu 4 e restam 2, o pedido é rejeitado.
- [ ] **RN-12** Preço unitário e valor total ficam congelados no pedido no momento da reserva. Mudança de preço no lote não afeta pedidos já reservados.
- [ ] **RN-13** Prazo de pagamento de 10 minutos a partir da reserva (configurável; os testes usam segundos).
- [ ] **RN-14** Criar pedido com a mesma chave de idempotência (header `Idempotency-Key`) devolve o mesmo pedido, sem duplicar.
- [ ] **RN-15** O estoque de um pedido é devolvido no máximo uma vez, mesmo com mensagens duplicadas ou fora de ordem.
- [ ] **RN-16** O status do pedido só muda seguindo o ciclo de vida, de forma atômica. Transição inválida é ignorada e registrada em log, sem gerar erro.

---

## Bloco 003: Pagamento e compensação

Serviços: `payments`, `orders` e `catalog`. Ao fim deste bloco o fluxo de compra completo funciona de ponta a ponta.

### Requisitos funcionais

- [ ] **RF-15** Comprador solicita o pagamento de um pedido reservado, informando um token de pagamento.
- [ ] **RF-16** Sistema processa o pagamento no gateway falso e registra cada tentativa com o resultado.
- [ ] **RF-17** Pagamento aprovado confirma o pedido e transforma a reserva em venda no catálogo.
- [ ] **RF-18** Pagamento recusado cancela o pedido com o motivo e devolve o estoque.

### Regras de negócio

- [ ] **RN-17** Pagamento só é aceito para pedido `RESERVADO` e dentro do prazo. Fora disso, é recusado na hora com o motivo.
- [ ] **RN-18** Ao solicitar o pagamento, o pedido passa a `EM_PAGAMENTO` e deixa de expirar. Entre expiração e pagamento, vence quem mudar o status primeiro (RN-16).
- [ ] **RN-19** O gateway falso decide pelo token: `tok_aprovado` aprova, `tok_recusado` recusa por saldo insuficiente e `tok_instavel` falha de forma transitória nas duas primeiras tentativas e aprova na terceira. A latência simulada é configurável.
- [ ] **RN-20** Falha transitória tem retry com backoff exponencial até um limite de tentativas. Esgotado o limite, o pagamento é recusado por falha técnica.
- [ ] **RN-21** Um pedido tem no máximo um pagamento aprovado. Reenvio da solicitação ou resultado duplicado não cobra, não confirma e não devolve estoque duas vezes.
- [ ] **RN-22** O valor cobrado é sempre o valor congelado no pedido (RN-12).

---

## Bloco 004: Evidência sob carga e documentação final

- [ ] **RNF-16** Teste de carga com k6, reproduzível com um comando: 2000 usuários virtuais disputando um lote de 100 ingressos, com o processamento de reservas rodando em mais de uma instância. Critérios de aceite:
  - exatamente 100 pedidos reservados ou confirmados, nenhum além do estoque;
  - verificação final cruzando o estoque do catálogo com os pedidos do `orders`;
  - p95 da criação do pedido e p95 do tempo até o pedido sair de `PENDENTE`, medidos e publicados no README.
- [ ] **RNF-17** README final com diagrama de arquitetura, como rodar, decisões registradas (ADRs) e resultado do teste de carga.

---

## Requisitos não funcionais transversais

Valem para todos os blocos a partir de onde estão marcados.

| ID | Requisito | Desde |
|---|---|---|
| RNF-01 | Cada serviço tem o próprio banco PostgreSQL; nenhum serviço lê ou escreve no banco de outro. | 001 |
| RNF-02 | Serviços se comunicam só por mensagens no RabbitMQ; não existe chamada HTTP entre serviços. | 002 |
| RNF-03 | Toda mensagem publicada após uma escrita em banco passa por outbox transacional; nenhuma mensagem se perde se o broker cair. | 002 |
| RNF-04 | Todo consumidor é idempotente: a mesma mensagem processada duas vezes produz o mesmo resultado. | 002 |
| RNF-05 | Toda fila tem DLQ; falha transitória tem retry com backoff exponencial e limite; mensagens da DLQ podem ser reprocessadas. | 002 |
| RNF-06 | Correlation id gerado na entrada da requisição e propagado por mensagens e logs, permitindo seguir um pedido pelos três serviços. | 001 (HTTP), 002 (mensagens) |
| RNF-07 | Logs estruturados em JSON. | 001 |
| RNF-08 | Health check de liveness e readiness por serviço; readiness confere banco e broker. | 001 |
| RNF-09 | Desligamento gracioso: o serviço termina as mensagens em processamento antes de parar. | 002 |
| RNF-10 | Documentação OpenAPI em cada serviço que expõe HTTP. | 001 |
| RNF-11 | Rotas do organizador exigem API key; rotas do comprador são abertas. | 001 |
| RNF-12 | Configuração só por variáveis de ambiente, validadas na inicialização. | 001 |
| RNF-13 | `docker compose up` sobe o ambiente inteiro, com migrations aplicadas. | 001 |
| RNF-14 | Testes unitários no domínio, testes de integração contra Postgres e RabbitMQ reais e teste e2e do fluxo de compra. | 001 (e2e completo em 003) |
| RNF-15 | CI no GitHub Actions rodando lint e testes em todo PR. | 001 |

---

## Fora de escopo

Decisões conscientes, não esquecimentos:

- Frontend de qualquer tipo
- Cadastro e login de comprador (só existe API key de organizador)
- Assento marcado (o estoque é por quantidade)
- Meia-entrada, cupom e taxa de serviço
- Ingresso gratuito
- Virada automática de lote
- Estorno, reembolso e cancelamento de evento com devolução
- Emissão do ingresso (QR code, PDF, e-mail)
- Fila de espera virtual
- Dashboard e Grafana
- Gateway de pagamento real

## Perguntas em aberto

Deixadas de propósito para o `/speckit.clarify`. Vale ter opinião sobre elas antes de rodar o comando.

- Se o catálogo nunca responder, o pedido fica em `PENDENTE` para sempre, expira ou é rejeitado por timeout? E se a reserva chegar depois do timeout?
- Existe limite de pedidos ativos por e-mail no mesmo lote?
- O organizador pode encerrar um evento com pedidos `RESERVADO` em aberto? O que acontece com eles?
- O comprador pode cancelar o próprio pedido `RESERVADO` antes de pagar?
- Lote com disponível zero, mas com reservas que ainda podem expirar, aparece como "esgotado" ou "indisponível no momento"?

---

## Trecho para o README

```markdown
## Progresso

| Bloco | Escopo | Status |
|---|---|---|
| 001 | Catálogo de eventos e lotes | Não iniciado |
| 002 | Pedido e reserva de estoque | Não iniciado |
| 003 | Pagamento e compensação | Não iniciado |
| 004 | Evidência sob carga e documentação | Não iniciado |

Requisitos detalhados, com regras de negócio e checklist, em [docs/requisitos.md](docs/requisitos.md).
```
