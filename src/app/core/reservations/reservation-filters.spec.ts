import {
  EMPTY_FILTERS,
  filtersFromParams,
  filtersToParams,
  filterChips,
  filtersToQuery,
  periodError,
  withFilter,
  withoutFilter,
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

  it('reads the expired tab of the address', () => {
    expect(filtersFromParams({ status: 'EXPIRED' }).status).toBe('EXPIRED');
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
      perPage: 10,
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

  it('names the active filters, and removes them one by one', () => {
    const filters = {
      ...EMPTY_FILTERS,
      q: 'diop',
      source: 'BOOKING' as const,
      accommodationId: 2,
      from: '2026-12-12',
      to: '2027-01-05',
      status: 'CONFIRMED' as const,
      page: 3,
    };
    const chips = filterChips(filters, [{ id: 2, nameFr: 'Suite Terrasse' }]);
    expect(chips).toEqual([
      { key: 'q', label: 'Recherche : « diop »' },
      { key: 'source', label: 'Provenance : Booking.com' },
      { key: 'accommodation', label: 'Hébergement : Suite Terrasse' },
      { key: 'from', label: 'Séjours à partir du 12 déc. 2026' },
      { key: 'to', label: "Séjours jusqu'au 5 janv. 2027" },
    ]);
    // Hébergement absent de la liste de choix : son numéro.
    expect(filterChips({ ...EMPTY_FILTERS, accommodationId: 9 }, [])).toEqual([
      { key: 'accommodation', label: 'Hébergement : n° 9' },
    ]);
    expect(withoutFilter(filters, 'accommodation')).toEqual({
      ...filters,
      accommodationId: null,
      page: 1,
    });
    expect(withoutFilter(filters, 'q')).toMatchObject({ q: '', status: 'CONFIRMED', page: 1 });
    expect(withoutFilter(filters, 'from')).toMatchObject({ from: null, to: '2027-01-05' });
  });
});
