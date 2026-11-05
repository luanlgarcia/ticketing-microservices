# Contratos do bloco 001

O `catalog` só tem uma interface externa no 001, a API HTTP:
[catalog-http.openapi.yaml](catalog-http.openapi.yaml). Não há contrato de mensagem, porque o
catálogo só começa a trocar mensagens no 002, e os contratos de mensagem nascem versionados
naquele plan (Princípio I).

## Operações

| Operação | Método e rota | Credencial | Requisitos |
|---|---|---|---|
| `listPublicEvents` | `GET /events` | não | RF-07, FR-018 |
| `getPublicEvent` | `GET /events/{eventId}` | não | RF-08, FR-019, FR-020 |
| `createEvent` | `POST /organizer/events` | sim | RF-01, RN-01 |
| `listOrganizerEvents` | `GET /organizer/events` | sim | RF-06 |
| `getOrganizerEvent` | `GET /organizer/events/{eventId}` | sim | RF-09, FR-021 |
| `updateEvent` | `PATCH /organizer/events/{eventId}` | sim | RF-02, RN-03, RN-05 |
| `deleteEvent` | `DELETE /organizer/events/{eventId}` | sim | RF-02, RN-03 |
| `publishEvent` | `POST /organizer/events/{eventId}/publish` | sim | RF-04, RN-01, RN-02 |
| `closeEvent` | `POST /organizer/events/{eventId}/close` | sim | RF-05, RN-01 |
| `createLot` | `POST /organizer/events/{eventId}/lots` | sim | RF-03, RN-04, RN-05, RN-06 |
| `updateLot` | `PATCH /organizer/events/{eventId}/lots/{lotId}` | sim | RF-03, RN-04, RN-05, RN-06 |
| `removeLot` | `DELETE /organizer/events/{eventId}/lots/{lotId}` | sim | RF-03, RN-06 |
| `liveness` | `GET /health/live` | não | RNF-08 |
| `readiness` | `GET /health/ready` | não | RNF-08, FR-029 |

A documentação gerada fica em `GET /docs` (Swagger UI) e `GET /docs/openapi.json`, ambos sem
credencial (RNF-10).

## Catálogo de erros

Todo erro tem corpo `{ code, message, details? }`. O `code` é o contrato; o `message` é texto
livre em inglês. Uma operação recusada não altera nenhum dado (FR-024).

| HTTP | `code` | Quando | `details[].reason` | Regra |
|---|---|---|---|---|
| 400 | `VALIDATION_ERROR` | Forma inválida: campo obrigatório ausente, tipo JSON errado, campo desconhecido, texto vazio ou acima do limite, data sem fuso, `page` ou `pageSize` fora do intervalo, `status` desconhecido, corpo de PATCH vazio | `field` + motivo (ex.: `REQUIRED`, `TOO_LONG`, `MISSING_TIMEZONE`, `OUT_OF_RANGE`) | FR-024, FR-025 |
| 401 | `UNAUTHENTICATED` | Rota do organizador sem `X-API-Key` ou com valor inválido | — | RNF-11, FR-023 |
| 404 | `EVENT_NOT_FOUND` | Evento inexistente ou id que não é UUID; na visão pública, também `DRAFT` e `CLOSED` | — | FR-020 |
| 404 | `LOT_NOT_FOUND` | Lote inexistente ou de outro evento | — | Edge case "Identificadores" |
| 422 | `INVALID_STATUS_TRANSITION` | Publicar fora de `DRAFT`, encerrar fora de `PUBLISHED` | `currentStatus` | RN-01, FR-002 |
| 422 | `EVENT_NOT_PUBLISHABLE` | Publicar `DRAFT` sem lote ou com início ≤ agora; lista todas as condições não atendidas | `NO_LOTS`, `START_NOT_IN_FUTURE` | RN-02, FR-003 |
| 422 | `EVENT_FIELD_NOT_EDITABLE` | Alterar nome, local ou início em `PUBLISHED` ou `CLOSED` | `field` de cada campo recusado | RN-03, FR-005 |
| 422 | `EVENT_START_CONFLICTS_WITH_LOTS` | Novo início anterior ao fim da janela de algum lote | `lotIds` | RN-05, FR-006 |
| 422 | `EVENT_NOT_DELETABLE` | Excluir evento fora de `DRAFT` | `currentStatus` | RN-03, FR-007 |
| 422 | `LOTS_FROZEN` | Criar, alterar ou remover lote de evento `CLOSED` | `currentStatus` | FR-015 |
| 422 | `INVALID_LOT_PRICE` | Preço não inteiro ou ≤ 0 | `field: priceCents` | RN-04, FR-012 |
| 422 | `INVALID_SALES_WINDOW` | Início ≥ fim, ou fim depois do início do evento | `START_NOT_BEFORE_END`, `END_AFTER_EVENT_START` | RN-05, FR-013 |
| 422 | `INVALID_LOT_QUANTITY` | Total não inteiro ou ≤ 0, ou menor que reservado + vendido | `NOT_POSITIVE_INTEGER`, `BELOW_COMMITTED` (+ `committed`) | RN-06, FR-014 |
| 422 | `LOT_NOT_REMOVABLE` | Remover lote com reserva ou venda | — | RN-06, FR-011 |
| 500 | `INTERNAL_ERROR` | Falha inesperada; sem detalhe interno no corpo | — | — |

Ordem de avaliação numa requisição do organizador:

1. Credencial (401).
2. Forma da entrada (400).
3. Existência do recurso (404).
4. Regras de negócio sob o lock do evento (422).

Por isso uma requisição sem credencial nunca recebe 404, e uma entrada malformada nunca chega a
abrir transação.
