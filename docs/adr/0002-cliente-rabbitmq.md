# ADR-0002: Cliente RabbitMQ com `amqplib` e `amqp-connection-manager`

**Data**: 2026-11-05

## Status

Proposto

## Contexto

Os serviços se comunicam só por mensagens no RabbitMQ (Princípio II), com outbox, ack manual
depois de gravar o efeito, DLQ e retry com backoff (Princípio III). Isso começa no 002, mas o 001
já precisa de conexão com o broker, porque a prontidão confere banco e broker (RNF-08, FR-029,
Princípio IX). A prontidão também precisa voltar a OK sozinha quando o broker volta, sem
reiniciar o serviço (US6).

O Princípio II proíbe request/reply síncrono sobre o broker. O Princípio VIII trata cliente de
mensageria como biblioteca que define a forma do código, e por isso a escolha exige ADR.

## Decisão

- **Biblioteca.** Os serviços usam **`amqplib`** como cliente AMQP, envolvido por
  **`amqp-connection-manager`** para reconexão automática. O uso fica restrito à
  infraestrutura, atrás de portas definidas pelo domínio e pelos casos de uso.
- **No 001.** O `catalog` só abre e mantém a conexão, e a prontidão usa `isConnected()`. Nenhuma
  fila, exchange ou consumidor é declarado.
- **No 002.** A topologia (exchanges, filas, DLQ), o formato das mensagens e o relay do outbox são
  definidos no plan do 002, sobre este mesmo cliente.

Alternativas descartadas:

- **Transporte RMQ do `@nestjs/microservices`**: impõe o modelo de padrões do Nest, com
  request/reply embutido, e limita o controle de topologia, DLQ e ack.
- **`@golevelup/nestjs-rabbitmq`**: acopla os handlers a decorators do Nest e esconde detalhes de
  ack.
- **`amqplib` sem gerenciador**: exigiria escrever o laço de reconexão à mão.

## Consequências

- Controle total sobre declaração de topologia, confirmação de publicação (publisher confirms) e
  ack manual, que é o que o Princípio III exige.
- O código de mensageria (publicar, consumir, idempotência, retry) é escrito pelo projeto, não
  vem pronto do framework. É mais código, e também é a parte que o projeto quer demonstrar.
- Com o broker fora, o serviço continua atendendo HTTP; só a prontidão reflete a falha.
- `orders` e `payments` devem seguir a mesma escolha. Um serviço que precise de outra exige ADR
  novo.
