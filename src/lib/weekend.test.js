import { describe, it, expect } from 'vitest';
import {
  nextWeekend,
  buildForecastUrl,
  normalizeResponse,
  toDays,
  dayScore,
  dayScoreBreakdown,
  weekendScore,
  haversineKm,
  verdict,
  rankPlaces,
  formatSun,
  MAX_PLACES,
  placeKey,
  initialPlaces,
  placesReducer,
} from './weekend.js';
import forecastSingle from './fixtures/forecast-single.json';
import forecastMulti from './fixtures/forecast-multi.json';

describe('nextWeekend', () => {
  it('returns [Saturday, Sunday] for weekdays Mon–Fri', () => {
    expect(nextWeekend('2026-11-30')).toEqual(['2026-12-05', '2026-12-06']); // Mon
    expect(nextWeekend('2026-12-02')).toEqual(['2026-12-05', '2026-12-06']); // Wed (spec example)
    expect(nextWeekend('2026-12-04')).toEqual(['2026-12-05', '2026-12-06']); // Fri
  });

  it('returns [today, tomorrow] for Saturday', () => {
    expect(nextWeekend('2026-12-05')).toEqual(['2026-12-05', '2026-12-06']);
  });

  it('returns [today] for Sunday', () => {
    expect(nextWeekend('2026-12-06')).toEqual(['2026-12-06']);
  });

  it('handles year-end and leap-year rollovers cleanly in UTC', () => {
    expect(nextWeekend('2026-12-31')).toEqual(['2027-01-02', '2027-01-03']);
    expect(nextWeekend('2024-02-29')).toEqual(['2024-03-02', '2024-03-03']);
  });
});

describe('buildForecastUrl', () => {
  it('returns null when places array is empty or invalid', () => {
    expect(buildForecastUrl([], '2026-12-05', '2026-12-06')).toBeNull();
    expect(buildForecastUrl(null, '2026-12-05', '2026-12-06')).toBeNull();
  });

  it('builds a single batched URL with exact parameters and field order', () => {
    const places = [
      { name: 'Алматы', lat: 43.25, lon: 76.92 },
      { name: 'Бишкек', lat: 42.87, lon: 74.59 },
    ];
    const urlStr = buildForecastUrl(places, '2026-12-05', '2026-12-06');
    const url = new URL(urlStr);

    expect(url.origin + url.pathname).toBe('https://api.open-meteo.com/v1/forecast');
    expect(url.searchParams.get('latitude')).toBe('43.25,42.87');
    expect(url.searchParams.get('longitude')).toBe('76.92,74.59');
    expect(url.searchParams.get('daily')).toBe(
      'temperature_2m_max,precipitation_probability_max,sunshine_duration,wind_speed_10m_max'
    );
    expect(url.searchParams.get('timezone')).toBe('Asia/Almaty');
    expect(url.searchParams.get('start_date')).toBe('2026-12-05');
    expect(url.searchParams.get('end_date')).toBe('2026-12-06');
  });
});

describe('normalizeResponse (with live fixtures)', () => {
  it('wraps single-place object fixture into a 1-element array', () => {
    const normalized = normalizeResponse(forecastSingle);
    expect(Array.isArray(normalized)).toBe(true);
    expect(normalized).toHaveLength(1);
    expect(normalized[0]).toBe(forecastSingle);
  });

  it('returns multi-place array fixture as the exact same array reference', () => {
    const normalized = normalizeResponse(forecastMulti);
    expect(normalized).toBe(forecastMulti);
    expect(normalized).toHaveLength(2);
  });

  it('returns empty array for null or undefined', () => {
    expect(normalizeResponse(null)).toEqual([]);
    expect(normalizeResponse(undefined)).toEqual([]);
  });
});

describe('toDays (with live fixtures and edge cases)', () => {
  it('extracts days in exact requested dates order and skips absent dates', () => {
    const days = toDays(forecastSingle, ['2026-12-13', '2026-12-12', '2026-12-20']);
    expect(days).toHaveLength(2);
    expect(days[0]).toEqual({
      date: '2026-12-13',
      tmax: 4.1,
      rainProb: 10,
      sunSec: 0,
      windMax: 13.8,
    });
    expect(days[1]).toEqual({
      date: '2026-12-12',
      tmax: 9.7,
      rainProb: 6,
      sunSec: 22481.44,
      windMax: 16.9,
    });
  });

  it('maps missing or null values to null without losing 0 values', () => {
    const loc = {
      daily: {
        time: ['2026-12-12'],
        temperature_2m_max: [0],
        precipitation_probability_max: [null],
        sunshine_duration: [0],
      },
    };
    const [day] = toDays(loc, ['2026-12-12']);
    expect(day).toEqual({
      date: '2026-12-12',
      tmax: 0,
      rainProb: null,
      sunSec: 0,
      windMax: null,
    });
  });
});

describe('dayScore and weekendScore', () => {
  it('matches spec example: city {24, 20, 27000, 15} -> 89', () => {
    expect(
      dayScore({ tmax: 24, rainProb: 20, sunSec: 27000, windMax: 15 }, 'city')
    ).toBe(89);
  });

  it('scores 100 at inclusive profile temperature boundaries with ideal weather', () => {
    const ideal = { rainProb: 0, sunSec: 36000, windMax: 20 };
    expect(dayScore({ ...ideal, tmax: 18 }, 'city')).toBe(100);
    expect(dayScore({ ...ideal, tmax: 26 }, 'city')).toBe(100);
    expect(dayScore({ ...ideal, tmax: 12 }, 'mountains')).toBe(100);
    expect(dayScore({ ...ideal, tmax: 22 }, 'mountains')).toBe(100);
    expect(dayScore({ ...ideal, tmax: 26 }, 'beach')).toBe(100);
    expect(dayScore({ ...ideal, tmax: 34 }, 'beach')).toBe(100);
  });

  it('applies -4 penalty per degree outside range, capped at 0', () => {
    const zeroOthers = { rainProb: 100, sunSec: 0, windMax: 50 };
    // mountains: 12..22 -> tmax 9 is 3 deg below -> 40 - 12 = 28
    expect(dayScore({ ...zeroOthers, tmax: 9 }, 'mountains')).toBe(28);
    // mountains: tmax 27 is 5 deg above -> 40 - 20 = 20
    expect(dayScore({ ...zeroOthers, tmax: 27 }, 'mountains')).toBe(20);
    // mountains: tmax 0 is 12 deg below -> 0
    expect(dayScore({ ...zeroOthers, tmax: 0 }, 'mountains')).toBe(0);
  });

  it('interpolates wind linearly between 20 and 50 km/h and caps sun at 20 pts', () => {
    const midWind = dayScoreBreakdown(
      { tmax: 20, rainProb: 0, sunSec: 50000, windMax: 35 },
      'city'
    );
    expect(midWind.temp).toBe(40);
    expect(midWind.rain).toBe(30);
    expect(midWind.sun).toBe(20);
    expect(midWind.wind).toBe(5);
    expect(midWind.total).toBe(95);
  });

  it('gives 0 points for null fields without crashing', () => {
    expect(
      dayScore({ tmax: null, rainProb: 0, sunSec: 36000, windMax: 10 }, 'city')
    ).toBe(60);
    expect(
      dayScore({ tmax: null, rainProb: null, sunSec: null, windMax: null }, 'mountains')
    ).toBe(0);
  });

  it('computes weekendScore as rounded average of dayScores, and 0 for empty list', () => {
    expect(weekendScore([], 'mountains')).toBe(0);

    const days = toDays(forecastSingle, ['2026-12-12', '2026-12-13']);
    const d1 = dayScore(days[0], 'mountains');
    const d2 = dayScore(days[1], 'mountains');
    expect(weekendScore(days, 'mountains')).toBe(Math.round((d1 + d2) / 2));
  });
});

describe('haversineKm', () => {
  it('returns 0 for identical coordinates', () => {
    const shymkent = { lat: 42.31, lon: 69.6 };
    expect(haversineKm(shymkent, shymkent)).toBe(0);
  });

  it('computes accurate integer km between Shymkent and Almaty', () => {
    const shymkent = { lat: 42.30988, lon: 69.60042 };
    const almaty = { lat: 43.25667, lon: 76.92861 };
    const km = haversineKm(shymkent, almaty);
    expect(Number.isInteger(km)).toBe(true);
    expect(km).toBeGreaterThanOrEqual(600);
    expect(km).toBeLessThanOrEqual(620);
  });
});

describe('verdict', () => {
  it('returns "Далеко ради такой погоды" only when km > 500 and score < 75', () => {
    expect(verdict(74, 501)).toBe('Далеко ради такой погоды');
    expect(verdict(40, 501)).toBe('Далеко ради такой погоды');
    expect(verdict(74, 500)).toBe('Можно');
    expect(verdict(75, 501)).toBe('Едем!');
  });

  it('returns correct verdict thresholds when km <= 500', () => {
    expect(verdict(75, 100)).toBe('Едем!');
    expect(verdict(74, 100)).toBe('Можно');
    expect(verdict(50, 100)).toBe('Можно');
    expect(verdict(49, 100)).toBe('Лучше дома');
  });
});

describe('rankPlaces', () => {
  it('sorts by score desc, then km asc, then Russian localeCompare, without mutating input', () => {
    const input = [
      { name: 'Ялта', score: 80, km: 100 },
      { name: 'Алатау', score: 80, km: 100 },
      { name: 'Медеу', score: 80, km: 40 },
      { name: 'Бургулюк', score: 90, km: 60 },
      { name: 'Аксу', score: 60, km: 20 },
    ];
    const snapshot = [...input];
    const ranked = rankPlaces(input);

    expect(ranked).not.toBe(input);
    expect(input).toEqual(snapshot);
    expect(ranked.map((r) => r.name)).toEqual([
      'Бургулюк',
      'Медеу',
      'Алатау',
      'Ялта',
      'Аксу',
    ]);
  });
});

describe('formatSun', () => {
  it('formats seconds into hours and rounded minutes including 60-minute rollover', () => {
    expect(formatSun(27000)).toBe('7 ч 30 мин');
    expect(formatSun(0)).toBe('0 ч 0 мин');
    expect(formatSun(3590)).toBe('1 ч 0 мин'); // prevents "0 ч 60 мин"
  });

  it('returns em dash for non-numbers', () => {
    expect(formatSun(null)).toBe('—');
    expect(formatSun(undefined)).toBe('—');
    expect(formatSun(NaN)).toBe('—');
    expect(formatSun('27000')).toBe('—');
  });
});

describe('MAX_PLACES, placeKey, initialPlaces, placesReducer', () => {
  it('defines MAX_PLACES = 10 and formats placeKey to 2 decimal places', () => {
    expect(MAX_PLACES).toBe(10);
    expect(placeKey({ lat: 42.30988, lon: 69.60042 })).toBe('42.31,69.60');
    expect(placeKey(43.2, 76)).toBe('43.20,76.00');
  });

  it('adds places without duplicates by placeKey and enforces MAX_PLACES', () => {
    let state = initialPlaces;
    const p1 = { name: 'Ленгер', lat: 42.1815, lon: 69.8858 };
    const p1NearDuplicate = { name: 'Ленгер-2', lat: 42.184, lon: 69.8861 };

    state = placesReducer(state, { type: 'ADD', place: p1 });
    expect(state.places).toHaveLength(1);

    // Same rounded key "42.18,69.89" -> ignored, exact same state object
    const dupState = placesReducer(state, { type: 'ADD', place: p1NearDuplicate });
    expect(dupState).toBe(state);

    // Fill up to 10
    for (let i = 1; i < 10; i += 1) {
      state = placesReducer(state, {
        type: 'ADD',
        place: { name: `Место ${i}`, lat: 40 + i, lon: 70 + i },
      });
    }
    expect(state.places).toHaveLength(10);

    // 11th place -> ignored, exact same state object
    const overflowState = placesReducer(state, {
      type: 'ADD',
      place: { name: 'Лишнее', lat: 55, lon: 80 },
    });
    expect(overflowState).toBe(state);
  });

  it('removes by key, sets home, and returns same reference for ignored actions', () => {
    const p1 = { name: 'Ленгер', lat: 42.1815, lon: 69.8858 };
    const home = { name: 'Шымкент', lat: 42.30988, lon: 69.60042 };

    let state = placesReducer(initialPlaces, { type: 'SET_HOME', place: home });
    expect(state.home).toEqual(home);

    state = placesReducer(state, { type: 'ADD', place: p1 });
    const missingRemove = placesReducer(state, { type: 'REMOVE', key: '0.00,0.00' });
    expect(missingRemove).toBe(state);

    const removed = placesReducer(state, { type: 'REMOVE', key: placeKey(p1) });
    expect(removed.places).toHaveLength(0);

    const unknown = placesReducer(removed, { type: 'UNKNOWN_ACTION' });
    expect(unknown).toBe(removed);
  });
});
