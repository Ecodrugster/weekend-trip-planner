import { describe, it, expect } from 'vitest';
import { encodePlacesParam, decodePlacesParam } from './share.js';
import { getLocalTodayISO, previousYearDates } from './dates.js';

describe('share URL encoding (?places=...)', () => {
  it('round-trips places cleanly and preserves admin1', () => {
    const places = [
      { name: 'Ленгер', lat: 42.1815, lon: 69.8858, admin1: 'Туркестанская область' },
      { name: 'Медеу', lat: 43.2644, lon: 76.9731, admin1: 'Алматы' },
    ];
    const encoded = encodePlacesParam(places);
    const decoded = decodePlacesParam(encoded);

    expect(decoded).toHaveLength(2);
    expect(decoded[0].name).toBe('Ленгер');
    expect(decoded[0].admin1).toBe('Туркестанская область');
    expect(decoded[1].lat).toBeCloseTo(43.2644, 4);
  });

  it('ignores malformed segments, deduplicates by placeKey, and caps at 10', () => {
    const many = Array.from({ length: 12 }, (_, i) => ({
      name: `Точка ${i}`,
      lat: 41 + i,
      lon: 69 + i,
    }));
    const encoded = encodePlacesParam(many);
    expect(decodePlacesParam(encoded)).toHaveLength(10);
    expect(decodePlacesParam('bad-entry;НетКоорд~abc~def;Ленгер~42.18~69.89')).toHaveLength(1);
  });
});

describe('date helpers', () => {
  it('formats local date without UTC rollback', () => {
    // 02:00 local time on Dec 6 -> must stay 2026-12-06
    const earlyMorning = new Date(2026, 11, 6, 2, 0, 0);
    expect(getLocalTodayISO(earlyMorning)).toBe('2026-12-06');
  });

  it('shifts dates back by 1 year including leap-year Feb 29 handling', () => {
    expect(previousYearDates(['2026-12-12', '2026-12-13'])).toEqual([
      '2025-12-12',
      '2025-12-13',
    ]);
    expect(previousYearDates(['2024-02-29'])).toEqual(['2023-02-28']);
  });
});
