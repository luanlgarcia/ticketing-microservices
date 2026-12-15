import type { EventStatus } from '../../../src/domain/event/event-status';
import { available, isOnSale, outOfStock } from '../../../src/domain/event/lot-availability';

const SALES_STARTS_AT = new Date('2027-03-01T12:00:00.000Z');
const SALES_ENDS_AT = new Date('2027-03-10T12:00:00.000Z');
const INSIDE_WINDOW = new Date('2027-03-05T12:00:00.000Z');

function lot(totalQuantity: number, reserved: number, sold: number) {
  return {
    totalQuantity,
    reserved,
    sold,
    salesStartsAt: SALES_STARTS_AT,
    salesEndsAt: SALES_ENDS_AT,
  };
}

describe('Lot stock', () => {
  it.each([
    {
      scenario: 'nothing was reserved or sold',
      total: 100,
      reserved: 0,
      sold: 0,
      tickets: 100,
      label: null,
    },
    {
      scenario: 'some tickets were reserved or sold',
      total: 100,
      reserved: 10,
      sold: 25,
      tickets: 65,
      label: null,
    },
    {
      scenario: 'every ticket was sold',
      total: 100,
      reserved: 0,
      sold: 100,
      tickets: 0,
      label: 'SOLD_OUT',
    },
    {
      scenario: 'the last tickets are reserved',
      total: 100,
      reserved: 10,
      sold: 90,
      tickets: 0,
      label: 'TEMPORARILY_UNAVAILABLE',
    },
    {
      scenario: 'every ticket is reserved',
      total: 30,
      reserved: 30,
      sold: 0,
      tickets: 0,
      label: 'TEMPORARILY_UNAVAILABLE',
    },
  ])(
    'should have $tickets tickets available and label $label when $scenario',
    ({ total, reserved, sold, tickets, label }) => {
      const subject = lot(total, reserved, sold);

      expect(available(subject)).toBe(tickets);
      expect(outOfStock(subject)).toBe(label);
    },
  );

  it('should keep the sold out label outside the sales window', () => {
    const soldOut = {
      ...lot(100, 0, 100),
      salesStartsAt: new Date('2020-01-01T00:00:00Z'),
      salesEndsAt: new Date('2020-01-02T00:00:00Z'),
    };

    expect(outOfStock(soldOut)).toBe('SOLD_OUT');
  });
});

describe('Lot on sale', () => {
  it('should be on sale inside the sales window of a published event with tickets available', () => {
    expect(isOnSale('PUBLISHED', lot(100, 0, 0), INSIDE_WINDOW)).toBe(true);
  });

  it('should be on sale at the exact start of the sales window', () => {
    expect(isOnSale('PUBLISHED', lot(100, 0, 0), SALES_STARTS_AT)).toBe(true);
  });

  it('should not be on sale at the exact end of the sales window', () => {
    expect(isOnSale('PUBLISHED', lot(100, 0, 0), SALES_ENDS_AT)).toBe(false);
  });

  it('should not be on sale before the sales window starts', () => {
    expect(isOnSale('PUBLISHED', lot(100, 0, 0), new Date('2027-02-28T12:00:00.000Z'))).toBe(false);
  });

  it.each<EventStatus>(['DRAFT', 'CLOSED'])(
    'should not be on sale when the event is %s',
    (status) => {
      expect(isOnSale(status, lot(100, 0, 0), INSIDE_WINDOW)).toBe(false);
    },
  );

  it('should not be on sale when there are no tickets available', () => {
    expect(isOnSale('PUBLISHED', lot(100, 10, 90), INSIDE_WINDOW)).toBe(false);
  });
});
