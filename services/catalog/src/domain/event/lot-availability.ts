import type { EventStatus } from './event-status';

// Formatos mínimos: servem tanto o agregado Lot quanto o read model das consultas.
export interface LotStock {
  readonly totalQuantity: number;
  readonly reserved: number;
  readonly sold: number;
}

export interface LotSalesState extends LotStock {
  readonly salesStartsAt: Date;
  readonly salesEndsAt: Date;
}

export type OutOfStock = 'SOLD_OUT' | 'TEMPORARILY_UNAVAILABLE';

export function available(lot: LotStock): number {
  return lot.totalQuantity - lot.reserved - lot.sold;
}

export function isOnSale(status: EventStatus, lot: LotSalesState, now: Date): boolean {
  const instant = now.getTime();
  return (
    status === 'PUBLISHED' &&
    lot.salesStartsAt.getTime() <= instant &&
    instant < lot.salesEndsAt.getTime() &&
    available(lot) > 0
  );
}

export function outOfStock(lot: LotStock): OutOfStock | null {
  if (available(lot) > 0) {
    return null;
  }
  // Com disponível zero, ou tudo foi vendido, ou há reserva que ainda pode expirar.
  return lot.sold === lot.totalQuantity ? 'SOLD_OUT' : 'TEMPORARILY_UNAVAILABLE';
}
