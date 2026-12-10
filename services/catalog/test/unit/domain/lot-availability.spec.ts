import type { EventStatus } from '../../../src/domain/event/event-status';
import { available, isOnSale, outOfStock } from '../../../src/domain/event/lot-availability';

const SALES_STARTS_AT = new Date('2027-03-01T12:00:00.000Z');
const SALES_ENDS_AT = new Date('2027-03-10T12:00:00.000Z');
const INSIDE_WINDOW = new Date('2027-03-05T12:00:00.000Z');

function lot(totalQuantity: number, reserved: number, sold: number) {
  return { totalQuantity, reserved, sold, salesStartsAt: SALES_STARTS_AT, salesEndsAt: SALES_ENDS_AT };
}

describe('Disponível e esgotamento (RN-07, FR-019)', () => {
  it.each([
    [100, 0, 0, 100, null],
    [100, 10, 25, 65, null],
    [100, 0, 100, 0, 'SOLD_OUT'],
    [100, 10, 90, 0, 'TEMPORARILY_UNAVAILABLE'],
    [30, 30, 0, 0, 'TEMPORARILY_UNAVAILABLE'],
  ])(
    'RN-07: total %i, reservado %i e vendido %i dão disponível %i e rótulo %s',
    (total, reserved, sold, expectedAvailable, expectedLabel) => {
      const subject = lot(total, reserved, sold);

      expect(available(subject)).toBe(expectedAvailable);
      expect(outOfStock(subject)).toBe(expectedLabel);
    },
  );

  it('FR-019: o rótulo não depende da janela nem do status', () => {
    const soldOut = { ...lot(100, 0, 100), salesStartsAt: new Date('2020-01-01T00:00:00Z'), salesEndsAt: new Date('2020-01-02T00:00:00Z') };

    expect(outOfStock(soldOut)).toBe('SOLD_OUT');
  });
});

describe('À venda (RN-08)', () => {
  it('RN-08: está à venda dentro da janela, publicado e com disponível', () => {
    expect(isOnSale('PUBLISHED', lot(100, 0, 0), INSIDE_WINDOW)).toBe(true);
  });

  it('RN-08: está à venda quando agora é exatamente o início da janela', () => {
    expect(isOnSale('PUBLISHED', lot(100, 0, 0), SALES_STARTS_AT)).toBe(true);
  });

  it('RN-08: não está à venda quando agora é exatamente o fim da janela', () => {
    expect(isOnSale('PUBLISHED', lot(100, 0, 0), SALES_ENDS_AT)).toBe(false);
  });

  it('RN-08: não está à venda antes da janela', () => {
    expect(isOnSale('PUBLISHED', lot(100, 0, 0), new Date('2027-02-28T12:00:00.000Z'))).toBe(false);
  });

  it.each<EventStatus>(['DRAFT', 'CLOSED'])('RN-08: não está à venda com o evento em %s', (status) => {
    expect(isOnSale(status, lot(100, 0, 0), INSIDE_WINDOW)).toBe(false);
  });

  it('RN-08: não está à venda com disponível zero', () => {
    expect(isOnSale('PUBLISHED', lot(100, 10, 90), INSIDE_WINDOW)).toBe(false);
  });
});