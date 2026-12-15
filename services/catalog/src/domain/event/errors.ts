import { DomainError } from '../shared/domain-error';
import { EventStatus } from './event-status';

export type PublishBlocker = 'NO_LOTS' | 'START_NOT_IN_FUTURE';
export type SalesWindowViolation = 'START_NOT_BEFORE_END' | 'END_AFTER_EVENT_START';

export class EventNotFoundError extends DomainError {
  readonly code = 'EVENT_NOT_FOUND';

  constructor() {
    super('Event not found');
  }
}

export class LotNotFoundError extends DomainError {
  readonly code = 'LOT_NOT_FOUND';

  constructor() {
    super('Lot not found');
  }
}

export class InvalidStatusTransitionError extends DomainError {
  readonly code = 'INVALID_STATUS_TRANSITION';

  constructor(currentStatus: EventStatus) {
    super(`Transition not allowed from ${currentStatus}`, [
      { reason: 'STATUS_NOT_ALLOWED', currentStatus },
    ]);
  }
}

export class EventNotDeletableError extends DomainError {
  readonly code = 'EVENT_NOT_DELETABLE';

  constructor(currentStatus: EventStatus) {
    super(`Event in ${currentStatus} cannot be deleted`, [
      { reason: 'STATUS_NOT_ALLOWED', currentStatus },
    ]);
  }
}

export class LotsFrozenError extends DomainError {
  readonly code = 'LOTS_FROZEN';

  constructor(currentStatus: EventStatus) {
    super(`Lots of an event in ${currentStatus} cannot change`, [
      { reason: 'STATUS_NOT_ALLOWED', currentStatus },
    ]);
  }
}

export class EventNotPublishableError extends DomainError {
  readonly code = 'EVENT_NOT_PUBLISHABLE';

  constructor(blockers: PublishBlocker[]) {
    super(
      'Event cannot be published',
      blockers.map((reason) => ({ reason })),
    );
  }
}

export class EventFieldNotEditableError extends DomainError {
  readonly code = 'EVENT_FIELD_NOT_EDITABLE';

  constructor(fields: string[]) {
    super(
      'Only the description can change after publishing',
      fields.map((field) => ({ reason: 'NOT_EDITABLE', field })),
    );
  }
}

export class EventStartConflictsWithLotsError extends DomainError {
  readonly code = 'EVENT_START_CONFLICTS_WITH_LOTS';

  constructor(lotIds: string[]) {
    // A API devolve os ids em ordem crescente; ordenar aqui vale para todo chamador.
    super('New start is before the end of some sales window', [
      { reason: 'LOT_WINDOW_ENDS_AFTER_START', lotIds: [...lotIds].sort() },
    ]);
  }
}

export class InvalidLotPriceError extends DomainError {
  readonly code = 'INVALID_LOT_PRICE';

  constructor() {
    super('Price must be a positive integer number of cents', [
      { reason: 'NOT_POSITIVE_INTEGER', field: 'priceCents' },
    ]);
  }
}

export class InvalidSalesWindowError extends DomainError {
  readonly code = 'INVALID_SALES_WINDOW';

  constructor(violations: SalesWindowViolation[]) {
    super(
      'Invalid sales window',
      violations.map((reason) => ({ reason })),
    );
  }
}

export class InvalidLotQuantityError extends DomainError {
  readonly code = 'INVALID_LOT_QUANTITY';

  private constructor(message: string, detail: { reason: string; committed?: number }) {
    super(message, [{ ...detail, field: 'totalQuantity' }]);
  }

  static notPositiveInteger(): InvalidLotQuantityError {
    return new InvalidLotQuantityError('Total quantity must be a positive integer', {
      reason: 'NOT_POSITIVE_INTEGER',
    });
  }

  static belowCommitted(committed: number): InvalidLotQuantityError {
    return new InvalidLotQuantityError('Total quantity is below reserved plus sold', {
      reason: 'BELOW_COMMITTED',
      committed,
    });
  }
}

export class LotNotRemovableError extends DomainError {
  readonly code = 'LOT_NOT_REMOVABLE';

  constructor() {
    super('Lot with reservations or sales cannot be removed');
  }
}
