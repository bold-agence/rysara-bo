import { LIST_PAGE_SIZE, pageFromParam, pageItems, pageRangeLabel, pagesFor } from './page-items';

describe('page items', () => {
  it('keeps the first, last, current and neighbouring pages', () => {
    expect(pageItems(1, 1)).toEqual([1]);
    expect(pageItems(1, 3)).toEqual([1, 2, 3]);
    expect(pageItems(5, 10)).toEqual([1, null, 4, 5, 6, null, 10]);
  });

  it('counts the pages and writes the range', () => {
    expect(pagesFor(0, 25)).toBe(1);
    expect(pagesFor(25, 25)).toBe(1);
    expect(pagesFor(26, 25)).toBe(2);
    const unit = ['réservation', 'réservations'] as const;
    expect(pageRangeLabel(2, 73, 25, unit)).toBe('26–50 sur 73 réservations');
    expect(pageRangeLabel(1, 1, 25, unit)).toBe('1–1 sur 1 réservation');
    expect(pageRangeLabel(1, 0, 25, unit)).toBe('');
  });

  it('lists 10 rows per page', () => {
    expect(LIST_PAGE_SIZE).toBe(10);
  });

  it('reads the page of the address, 1 when it is missing or invalid', () => {
    expect(pageFromParam('3')).toBe(3);
    expect(pageFromParam(undefined)).toBe(1);
    expect(pageFromParam('0')).toBe(1);
    expect(pageFromParam('-2')).toBe(1);
    expect(pageFromParam('2.5')).toBe(1);
    expect(pageFromParam('x')).toBe(1);
    expect(pageFromParam('9999999')).toBe(1);
    expect(pageFromParam(['2'])).toBe(1);
  });
});
