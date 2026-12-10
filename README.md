# ticketing-microservices

Venda de ingressos com estoque limitado em microsserviços com NestJS e RabbitMQ, construída para responder uma pergunta: **o que acontece quando 2000 pessoas tentam comprar 100 ingressos ao mesmo tempo?**

> **Status:** em desenvolvimento. O andamento de cada etapa está em [Progresso](#progresso).

## O problema

Vender ingresso com lote limitado parece um CRUD, mas é um problema clássico de sistema distribuído. Muita gente disputa o mesmo estoque ao mesmo tempo, a reserva precisa expirar se o pagamento não vier, e o pagamento pode falhar depois que o ingresso já saiu do estoque. Tratado de forma ingênua, cada um desses pontos vende ingresso que não existe ou trava estoque que deveria estar à venda.

O domínio é simples de propósito. O foco está em consistência, não em quantidade de funcionalidades.

## O que este projeto demonstra

- **Zero venda além do estoque sob concorrência**, com garantia atômica no banco e várias instâncias processando reservas ao mesmo tempo
- **Outbox transacional**, para que nenhuma mensagem se perca entre o commit e a publicação
- **Consumidores idempotentes**, com entrega at-least-once e sem efeito duplicado
- **Saga com compensação**: pagamento recusado ou reserva expirada devolvem o estoque, exatamente uma vez
- **Reserva que expira** por mensagem com atraso
- **Retry com backoff exponencial e DLQ**, com reprocessamento
- **Correlation id** atravessando os três serviços, para seguir um pedido só pelos logs
- **Testes contra infraestrutura real**: PostgreSQL e RabbitMQ em container, sem mock na prova de concorrência
- **Teste de carga com k6** como evidência final, com o resultado publicado neste README

## Arquitetura

Três serviços, cada um com o próprio banco, conversando só por mensagens. Não existe chamada HTTP entre serviços.

```mermaid
flowchart LR
    client([Comprador / Organizador])
    client -->|HTTP| catalog
    client -->|HTTP| orders
    catalog <-->|mensagens| mq[(RabbitMQ)]
    orders <-->|mensagens| mq
    payments <-->|mensagens| mq
    catalog --- dbc[(PostgreSQL<br/>catalog)]
    orders --- dbo[(PostgreSQL<br/>orders)]
    payments --- dbp[(PostgreSQL<br/>payments)]
```

| Serviço | Responsabilidade |
|---|---|
| `catalog` | Eventos, lotes e estoque |
| `orders` | Pedidos, reserva e ciclo de vida do pedido, incluindo a expiração |
| `payments` | Pagamento contra um gateway falso que falha sob comando, para exercitar os caminhos de erro |

O ciclo de vida completo do pedido está em [docs/requisitos.md](docs/requisitos.md#fluxo-de-compra).

## Stack

Node.js · TypeScript · NestJS · PostgreSQL · RabbitMQ · Docker Compose · GitHub Actions · k6

## Como o projeto é construído

O projeto segue **Spec-Driven Development** com o [Spec Kit](https://github.com/github/spec-kit). Nenhuma linha de código é escrita antes de a feature passar por especificação, esclarecimento de ambiguidades, plano técnico, quebra em tarefas e análise de consistência entre esses artefatos.

Cada decisão é rastreável do requisito até o commit:

| Artefato | Onde está |
|---|---|
| Requisitos funcionais, regras de negócio e requisitos não funcionais | [docs/requisitos.md](docs/requisitos.md) |
| Princípios inegociáveis do projeto | [Constituição](.specify/memory/constitution.md) |
| Spec, plano e tarefas de cada feature | `specs/` |
| Decisões de arquitetura (ADRs) | `docs/adr/` |

O código se explica sozinho: os nomes dos testes descrevem o comportamento verificado, sem citar IDs da documentação. Qual teste prova cada requisito fica registrado na pasta da feature, em `specs/`.

## Progresso

| Bloco | Escopo | Status |
|---|---|---|
| 001 | Catálogo de eventos e lotes | Em especificação |
| 002 | Pedido e reserva de estoque | Não iniciado |
| 003 | Pagamento e compensação | Não iniciado |
| 004 | Evidência sob carga e documentação | Não iniciado |

## Teste de carga

Critério de aceite do bloco 004: 2000 usuários virtuais disputando um lote de 100 ingressos. O resultado precisa mostrar exatamente 100 pedidos reservados ou confirmados, nenhum além do estoque, e o estoque do catálogo batendo com os pedidos. A latência (p95) será medida e publicada aqui.

## Como rodar

As instruções entram aqui junto com o primeiro serviço. A meta é que um `docker compose up`, a partir de um clone limpo, suba o ambiente inteiro sem nenhum passo manual.

## Fora de escopo

Frontend, login de comprador, assento marcado, reembolso e emissão de ingresso ficaram de fora por decisão, não por esquecimento. A lista completa está em [docs/requisitos.md](docs/requisitos.md#fora-de-escopo).

## Próximo passo

Ao final, o mesmo domínio será reconstruído como monólito modular, para comparar as duas arquiteturas diante do mesmo problema: o que fica mais simples, o que fica mais difícil e quando cada uma vale a pena.

## Autor

**Luan Garcia** · [LinkedIn](https://www.linkedin.com/in/luanlgarcia) · [GitHub](https://github.com/luanlgarcia)
