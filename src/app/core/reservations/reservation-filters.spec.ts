import {
  EMPTY_FILTERS,
  filtersFromParams,
  filtersToParams,
  filtersToQuery,
  pageCount,
  periodError,
  rangeLabel,
  withFilter,
} from './reservation-filters';

describe('reservation filters', () => {
  it('reads the filters of the address', () => {
    expect(
      filtersFromParams({
        status: 'PENDING',
        source: 'BOOKING',
        accommodation: '2',
        from: '2026-12-01',
        to: '2026-12-31',
        q: '  diop ',
        page: '3',
      }),
    ).toEqual({
      status: 'PENDING',
      source: 'BOOKING',
      accommodationId: 2,
      from: '2026-12-01',
      to: '2026-12-31',
      q: 'diop',
      page: 3,
    });
  });

  it('ignores wrong values instead of sending them to the API', () => {
    expect(
      filtersFromParams({
        status: 'DELETED',
        source: 'FAX',
        accommodation: '-1',
        from: '2026-13-01',
        to: 'demain',
        q: ['a', 'b'],
        page: '0',
      }),
    ).toEqual(EMPTY_FILTERS);
    expect(filtersFromParams({ q: 'x'.repeat(150) }).q).toHaveLength(100);
    expect(filtersFromParams({ page: '1e3' }).page).toBe(1);
  });

  it('writes back only the filled filters', () => {
    expect(filtersToParams(EMPTY_FILTERS)).toEqual({});
    const filters = { ...EMPTY_FILTERS, status: 'CONFIRMED' as const, accommodationId: 1, page: 2 };
    expect(filtersToParams(filters)).toEqual({
      status: 'CONFIRMED',
      accommodation: '1',
      page: '2',
    });
    expect(filtersFromParams(filtersToParams(filters))).toEqual(filters);
  });

  it('builds the query of the API', () => {
    expect(filtersToQuery({ ...EMPTY_FILTERS, q: 'RY-0001' })).toEqual({
      status: undefined,
      source: undefined,
      accommodationId: undefined,
      from: undefined,
      to: undefined,
      q: 'RY-0001',
      page: 1,
      perPage: 25,
    });
  });

  it('refuses a period that ends before it starts', () => {
    expect(periodError({ from: '2026-12-10', to: '2026-12-01' })).toContain('date de fin');
    expect(periodError({ from: '2026-12-01', to: '2026-12-10' })).toBeNull();
    expect(periodError({ from: '2026-12-01', to: null })).toBeNull();
  });

  it('goes back to the first page when a filter changes', () => {
    expect(withFilter({ ...EMPTY_FILTERS, page: 4 }, { q: 'ba' })).toEqual({
      ...EMPTY_FILTERS,
      q: 'ba',
      page: 1,
    });
  });

  it('counts the pages and writes the range', () => {
    expect(pageCount(0)).toBe(1);
    expect(pageCount(25)).toBe(1);
    expect(pageCount(26)).toBe(2);
    expect(rangeLabel(2, 73)).toBe('26–50 sur 73 réservations');
    expect(rangeLabel(1, 1)).toBe('1–1 sur 1 réservation');
    expect(rangeLabel(1, 0)).toBe('');
  });
});
