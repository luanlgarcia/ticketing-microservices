import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { isUuid } from '../is-uuid';
import { CorrelationContext } from './correlation-context';

export const CORRELATION_ID_HEADER = 'X-Correlation-Id';

// Middleware Express comum, registrado com app.use antes de tudo.
export function correlationIdMiddleware(req: Request, res: Response, next: NextFunction): void {
  const received = req.header(CORRELATION_ID_HEADER);
  // Só UUID é aceito: evita texto arbitrário nos logs.
  const correlationId = isUuid(received) ? received : randomUUID();

  // Antes de next(): a resposta leva o header mesmo quando termina em erro.
  res.setHeader(CORRELATION_ID_HEADER, correlationId);
  CorrelationContext.run(correlationId, () => next());
}
