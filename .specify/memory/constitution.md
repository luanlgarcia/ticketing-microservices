# Constituição do ticketing-microservices

Sistema de venda de ingressos com estoque limitado, dividido em três microsserviços (`catalog`,
`orders`, `payments`) que se comunicam por mensageria. É um projeto de portfólio de backend: o
objetivo é demonstrar consistência em sistema distribuído (concorrência no estoque, reserva que
expira, saga com compensação e entrega confiável de mensagens), não cobrir todo o domínio de
ticketing. Os requisitos estão em `docs/requisitos.md`, e os IDs citados aqui (RF, RN, RNF) são
os de lá.

As palavras **DEVE** e **NÃO DEVE** são obrigações sem exceção; **PODE** indica permissão.

## Princípios Fundamentais

### I. Autonomia dos serviços

- Cada serviço DEVE ter o próprio banco PostgreSQL, acessado com credenciais que não dão acesso
  aos bancos dos outros serviços.
- Nenhum serviço DEVE ler ou escrever no banco de outro, seja por consulta direta, view, réplica
  ou tabela compartilhada.
- Serviços NÃO DEVEM compartilhar código de domínio: entidades, regras de negócio e casos de uso
  pertencem a um único serviço.
- O único acoplamento permitido entre serviços são os contratos de mensagem. Contrato é só
  esquema (nome, versão, campos e tipos), sem regra de negócio.
- Todo contrato DEVE ter versão explícita. Mudança incompatível gera nova versão; uma versão
  publicada nunca muda de significado.
- Dado de outro serviço chega por mensagem e fica como cópia local no banco de quem o consome.
- Código técnico sem regra de domínio (logger, propagação de correlation id, relay do outbox) PODE
  ser compartilhado, desde que a decisão esteja registrada em ADR (Princípio VIII).

**Por quê:** banco ou domínio compartilhado transforma três serviços em um monólito distribuído,
e a consistência entre serviços, que é o que o projeto quer demonstrar, deixaria de existir.

**Requisitos:** RNF-01.

### II. Comunicação assíncrona

- Serviços DEVEM se comunicar apenas por mensagens no RabbitMQ.
- Não existe chamada HTTP entre serviços. HTTP é exclusivo da borda: comprador e organizador
  falando com um serviço.
- Request/reply síncrono sobre o broker é proibido: nenhuma requisição HTTP fica esperando a
  resposta de outro serviço. A API responde com o estado que o próprio serviço conhece (por
  exemplo, o pedido em `PENDENTE` do RF-10) e o restante do fluxo acontece de forma assíncrona.
- Um serviço DEVE aceitar requisições mesmo com os outros fora do ar; se o broker cair, as
  mensagens esperam no outbox (Princípio III).

**Por quê:** a assincronia expõe os problemas que o projeto existe para resolver: estados
intermediários, reentrega, ordem e compensação. Uma chamada HTTP entre serviços esconderia esses
problemas e amarraria a disponibilidade de um serviço à de outro.

**Requisitos:** RNF-02, RF-10.

### III. Confiabilidade de mensagens

- Toda escrita em banco que gera mensagem DEVE gravar a mensagem no outbox na mesma transação.
  Um processo separado publica no broker. Publicar direto no broker dentro de um caso de uso é
  proibido.
- A entrega é at-least-once. Toda mensagem DEVE ter id único, e todo consumidor DEVE ser
  idempotente: processar a mesma mensagem N vezes produz o mesmo estado que processar uma vez e
  não publica mensagens a mais.
- O consumidor DEVE confirmar (ack) a mensagem só depois de gravar o efeito do processamento.
- Nenhum consumidor DEVE depender da ordem de entrega. Mensagem fora de ordem ou obsoleta é
  descartada ou tolerada sem corromper o estado.
- Toda fila DEVE ter DLQ, e as mensagens da DLQ DEVEM poder ser reprocessadas.
- Falha transitória DEVE ter retry com backoff exponencial e limite de tentativas. No
  processamento de mensagem, esgotado o limite, a mensagem vai para a DLQ; no gateway de
  pagamento, o pagamento é recusado por falha técnica (RN-20). Falha permanente (mensagem
  inválida, contrato desconhecido) vai direto para a DLQ, sem retry.

**Por quê:** sem outbox, uma queda entre o commit e a publicação perde a mensagem ou a publica
sem o estado correspondente. Com at-least-once, duplicata é certa, não exceção; a idempotência é
o que torna a reentrega e o reprocessamento da DLQ seguros.

**Requisitos:** RNF-03, RNF-04, RNF-05, RN-15, RN-20.

### IV. Integridade do estoque

- Nenhuma combinação de concorrência DEVE reservar ou vender além do disponível. Isso inclui
  requisições simultâneas, mensagens duplicadas ou fora de ordem e várias instâncias do mesmo
  serviço processando ao mesmo tempo.
- Invariantes de todo lote, verdadeiros depois de qualquer commit: reservado ≥ 0, vendido ≥ 0 e
  disponível = total − reservado − vendido ≥ 0. Não existe reserva parcial, e o estoque de um
  pedido volta no máximo uma vez.
- A garantia DEVE ficar no ponto de escrita, de forma atômica no banco do `catalog`. Ela NÃO DEVE
  depender de lock em memória, de leitura seguida de escrita sem proteção nem de existir uma
  única instância. A técnica é escolhida no plan e registrada em ADR.
- Toda regra de concorrência, no estoque ou fora dele (como a disputa entre expiração e
  pagamento e o pagamento único por pedido), DEVE ter um teste que a prove. O teste dispara
  operações concorrentes de verdade contra PostgreSQL real, e contra RabbitMQ quando a regra
  passa por mensagens, e verifica o invariante no fim. Teste com banco simulado não vale como
  prova.

**Por quê:** é o núcleo do projeto. Vender um ingresso a mais é o defeito que o projeto existe
para mostrar que não acontece, e só um teste concorrente mostra isso; revisão de código não
basta.

**Requisitos:** RN-06, RN-07, RN-10, RN-11, RN-15, RN-18, RN-21, RNF-16.

### V. Rastreabilidade

- Toda requisição HTTP DEVE receber um correlation id na entrada, devolvido no header da
  resposta.
- Toda mensagem DEVE carregar o correlation id nos metadados. O consumidor adota o id da
  mensagem recebida, e as mensagens que ele gera levam o mesmo id; o outbox DEVE persistir o id
  junto com a mensagem.
- Todo log DEVE ser JSON estruturado, uma linha por evento na saída padrão, com no mínimo
  timestamp, nível, nome do serviço, mensagem e, quando houver contexto, o correlation id.
- Dado um correlation id, DEVE ser possível seguir um pedido pelos três serviços só filtrando os
  logs.
- API key e token de pagamento NÃO DEVEM aparecer em log.

**Por quê:** num fluxo assíncrono entre três serviços, sem um id comum não dá para reconstruir o
que aconteceu com um pedido. É também o jeito mais direto de quem avalia o projeto ver a saga
acontecendo.

**Requisitos:** RNF-06, RNF-07.

### VI. Clean Architecture em cada serviço

- Cada serviço DEVE ser organizado em domínio, casos de uso e infraestrutura; os adaptadores de
  entrada (HTTP e consumidores de mensagem) fazem parte da infraestrutura. Dependências apontam
  só para dentro: infraestrutura → casos de uso → domínio.
- O domínio NÃO DEVE depender de framework, banco ou broker: nada de NestJS, ORM, driver de
  banco ou cliente do RabbitMQ, e entidades de domínio não levam decorators dessas bibliotecas.
- Casos de uso orquestram: carregam e persistem entidades por portas, acionam as regras do
  domínio e registram as mensagens a publicar. Regra de negócio fica no domínio, nunca no caso de
  uso, no controller ou no consumidor.
- A infraestrutura implementa as portas definidas pelo domínio. O NestJS entra só na composição
  (módulos e injeção de dependência) e nos adaptadores.
- A regra de dependência DEVE ser verificada automaticamente no CI, por checagem de imports.

**Por quê:** mantém as regras testáveis sem banco nem broker (Princípio VII) e deixa explícito
onde cada decisão mora, o que conta tanto quanto o código num projeto de portfólio.

**Requisitos:** RNF-14.

### VII. Teste como critério de pronto

- Toda regra de domínio DEVE ter teste unitário.
- Testes de integração DEVEM rodar contra PostgreSQL e RabbitMQ reais em container. Substitutos
  em memória (SQLite, banco simulado, broker falso) não contam como teste de integração.
- O fluxo de compra DEVE ter teste e2e que atravessa os três serviços, obrigatório a partir do
  bloco 003, quando o fluxo fica completo.
- O código DEVE ser entendido sem consultar a spec. Nome de teste e comentário NÃO DEVEM citar
  IDs de requisito, tarefa, ADR ou princípio: o nome do teste descreve, em inglês, o
  comportamento verificado, e o comentário explica o próprio código.
- A pasta da feature em `specs/` DEVE registrar qual teste prova cada requisito e cada regra.
- Tarefa sem teste passando não está concluída. Requisito só é marcado em `docs/requisitos.md`
  quando está implementado e com teste passando.
- O CI DEVE rodar lint, verificação de tipos e os testes unitários, de integração e e2e em todo
  PR.

**Por quê:** em sistema distribuído, "funciona na minha máquina" não diz nada sobre concorrência
e reentrega. O teste é a evidência que o projeto entrega.

**Requisitos:** RNF-14, RNF-15.

### VIII. Escopo travado

- Fora de escopo, sem exceção: frontend de qualquer tipo, autenticação além da API key do
  organizador (rotas do comprador são abertas), dashboard e Grafana, e os demais itens da seção
  "Fora de escopo" de `docs/requisitos.md`.
- Nada DEVE ser implementado sem requisito correspondente em `docs/requisitos.md`. Spec, plan e
  tarefas citam o ID do requisito que atendem; o código não cita (Princípio VII).
- Para incluir algo novo, o requisito entra antes em `docs/requisitos.md`, em commit próprio.
- Complexidade nova DEVE ter justificativa registrada em ADR antes de ser implementada. Conta
  como complexidade nova: componente de infraestrutura além de PostgreSQL e RabbitMQ, serviço
  além dos três, padrão arquitetural não previsto nesta constituição e biblioteca que define a
  forma do código (ORM, ferramenta de migration, cliente de mensageria).

**Por quê:** o valor do projeto está na profundidade da consistência, não na largura do domínio.
Escopo que cresce dilui a demonstração e atrasa o que importa.

**Requisitos:** RNF-11 e seção "Fora de escopo".

### IX. Reprodutibilidade

- `docker compose up`, a partir de um clone limpo e sem passo manual, DEVE subir o ambiente
  inteiro: os três serviços, seus bancos, o RabbitMQ e as migrations aplicadas.
- O compose DEVE esperar as dependências pelos health checks, e um serviço só conta como no ar
  quando o readiness (banco e broker) responde OK.
- Configuração DEVE vir só de variáveis de ambiente. Nenhum valor configurável fica fixo no
  código nem em arquivo lido em tempo de execução.
- A configuração DEVE ser validada na inicialização: variável ausente ou inválida impede o
  serviço de subir, com erro que nomeia a variável.
- Todo parâmetro que os requisitos chamam de configurável (limite de ingressos por pedido, prazo
  de pagamento, latência do gateway, limite de tentativas) DEVE ser variável de ambiente.
- Valores de desenvolvimento ficam declarados no compose; segredo real nunca é versionado.
- Versões do Node.js e das imagens de container DEVEM ser fixadas, sem `latest`.

**Por quê:** quem avalia o projeto precisa rodá-lo e ver o resultado sem falar com o autor.
Configuração validada no boot transforma erro de ambiente em falha imediata e legível, e não em
comportamento estranho no meio do fluxo.

**Requisitos:** RNF-08, RNF-12, RNF-13.

## Restrições Técnicas

- **Runtime:** Node.js LTS, com a versão fixada no repositório e nas imagens.
- **Linguagem:** TypeScript com `"strict": true` em todos os serviços.
- **Framework:** NestJS em todos os serviços.
- **Persistência:** PostgreSQL, um banco por serviço (Princípio I).
- **Mensageria:** RabbitMQ (Princípio II).
- **API HTTP:** documentação OpenAPI em todo serviço que expõe HTTP (RNF-10).
- **CI:** GitHub Actions (RNF-15).
- **Teste de carga:** k6 (RNF-16).
- **Idioma do código:** código e identificadores em inglês, incluindo tabelas, colunas, filas,
  exchanges, nomes de mensagem e valores de enum expostos na API. Os termos em português de
  `docs/requisitos.md` (status, motivos de rejeição) são traduzidos para inglês no código, e o
  mapeamento fica registrado no plan da feature que os introduz.
- **Idioma da documentação:** português do Brasil em documentação, specs, plans, tasks, ADRs e
  README.
- **ADRs:** formato Nygard em `docs/adr/`, um arquivo por decisão, numerado em sequência
  (`NNNN-titulo-curto.md`), com título e as seções Status, Contexto, Decisão e Consequências.
  Status possíveis: Proposto, Aceito, Depreciado ou Substituído por ADR-NNNN. ADR aceito não é
  reescrito; mudança de decisão gera um ADR novo que substitui o anterior.

## Fluxo de Desenvolvimento

- Uma feature por branch. Cada bloco de `docs/requisitos.md` é uma feature, com sua pasta em
  `specs/`.
- Antes de qualquer código, a feature DEVE passar por specify, clarify, plan, tasks e analyze,
  nessa ordem. O checklist é opcional.
- O plan DEVE passar no Constitution Check antes da pesquisa e de novo depois do design.
- A implementação só começa quando o analyze não aponta nenhum problema CRITICAL.
- Commits pequenos seguindo Conventional Commits, um por tarefa ou grupo coeso de tarefas, com o
  serviço como escopo quando fizer sentido (por exemplo, `feat(orders): ...`).
- `main` só recebe código por PR. Uma feature termina quando:
  1. o PR para `main` está com CI verde;
  2. as tarefas estão marcadas em `tasks.md`;
  3. os requisitos atendidos estão marcados em `docs/requisitos.md`, só os implementados e com
     teste passando;
  4. a tabela de progresso do README está atualizada.

## Governança

- Esta constituição prevalece sobre qualquer outra prática do repositório, incluindo README,
  templates, specs, plans, tasks e ADRs. Em caso de conflito, corrige-se o outro artefato; a
  constituição só muda por emenda.
- ADR não revoga princípio. Uma decisão que contrarie um princípio exige emenda antes.
- **Emendas:** toda alteração DEVE gerar nova versão semântica e uma entrada no histórico abaixo,
  com versão, data e motivo, em commit próprio. Os artefatos que dependem da constituição são
  revisados na mesma emenda.
  - MAJOR: remoção ou redefinição incompatível de princípio ou de regra de governança.
  - MINOR: princípio ou seção nova, ou regra ampliada de forma material.
  - PATCH: esclarecimento, redação ou correção sem mudança de sentido.
- **Conformidade:**
  - No plan, o Constitution Check avalia todos os princípios. Violação de princípio bloqueia o
    plan; complexidade nova (Princípio VIII) é registrada no Complexity Tracking com o ADR
    correspondente.
  - O analyze trata qualquer conflito com a constituição como CRITICAL.
  - Toda revisão de PR confere os princípios, e o PR lista os IDs dos requisitos que atende.

### Histórico de alterações

| Versão | Data | Motivo |
|---|---|---|
| 1.0.0 | 2026-11-04 | Ratificação: nove princípios, restrições técnicas, fluxo de desenvolvimento e governança. |
| 2.0.0 | 2026-12-10 | Código sem IDs da spec (Princípios VII e VIII): nomes de teste e comentários deixam de citar requisitos, e a ligação entre requisito e teste passa a ficar em `specs/`. É MAJOR porque inverte uma regra do Princípio VII. |

**Versão**: 2.0.0 | **Ratificada em**: 2026-11-04 | **Última emenda**: 2026-12-10
