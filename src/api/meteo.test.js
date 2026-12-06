import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  getForecast,
  getHistoricalNorm,
  FORECAST_CACHE_TTL_MS,
} from './meteo.js';
import forecastMulti from '../lib/fixtures/forecast-multi.json';
import error400 from '../lib/fixtures/forecast-error-400.json';
import historicalSingle from '../lib/fixtures/historical-single.json';

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    clear: () => map.clear(),
  };
}

describe('src/api/meteo.js', () => {
  const originalFetch = globalThis.fetch;
  const originalStorageDesc = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-10T10:00:00Z'));
    Object.defineProperty(globalThis, 'localStorage', {
      value: createMemoryStorage(),
      configurable: true,
      writable: true,
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    globalThis.fetch = originalFetch;
    if (originalStorageDesc) {
      Object.defineProperty(globalThis, 'localStorage', originalStorageDesc);
    } else {
      delete globalThis.localStorage;
    }
  });

  it('fetches multiple places in a single request and serves from cache within 30 minutes', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => forecastMulti,
    });
    globalThis.fetch = fetchMock;

    const places = [
      { name: 'Шымкент', lat: 42.30988, lon: 69.60042 },
      { name: 'Медеу', lat: 43.1574, lon: 77.0589 },
    ];
    const dates = ['2026-12-12', '2026-12-13'];

    const first = await getForecast(places, dates);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(first.fromCache).toBe(false);
    expect(first.daysByKey['42.31,69.60']).toHaveLength(2);
    expect(first.daysByKey['43.16,77.06']).toHaveLength(2);

    // 10 minutes later -> must come from cache with 0 fetch calls
    vi.advanceTimersByTime(10 * 60 * 1000);
    const second = await getForecast(places, dates);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(second.fromCache).toBe(true);
    expect(second.daysByKey['42.31,69.60'][0].tmax).toBe(9.7);

    // After 31 minutes -> cache expired, triggers fresh request
    vi.advanceTimersByTime(FORECAST_CACHE_TTL_MS);
    const third = await getForecast(places, dates);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(third.fromCache).toBe(false);
  });

  it('produces a clear Russian error message on HTTP 400 out-of-range date', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 400,
      json: async () => error400,
    });

    await expect(
      getForecast(
        [{ name: 'Шымкент', lat: 42.31, lon: 69.6 }],
        ['2030-01-01', '2030-01-02']
      )
    ).rejects.toThrow(/16 дней вперёд.*HTTP 400/);
  });

  it('rethrows AbortError without wrapping it when cancelled via AbortController', async () => {
    const abortErr = new DOMException('Aborted', 'AbortError');
    globalThis.fetch = vi.fn().mockRejectedValue(abortErr);

    const controller = new AbortController();
    controller.abort();

    await expect(
      getForecast(
        [{ name: 'Шымкент', lat: 42.31, lon: 69.6 }],
        ['2026-12-12'],
        { signal: controller.signal }
      )
    ).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('fetches and caches last year norm via Open-Meteo Historical Archive API', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => historicalSingle,
    });
    globalThis.fetch = fetchMock;

    const place = { name: 'Шымкент', lat: 42.30988, lon: 69.60042 };
    const dates = ['2026-04-12', '2026-04-13'];

    const res1 = await getHistoricalNorm(place, dates);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(res1.fromCache).toBe(false);
    expect(res1.days).toHaveLength(2);
    expect(res1.days[0]).toMatchObject({
      date: '2026-04-12',
      prevDate: '2025-04-12',
      tmax: 29.2,
      precipMm: 0,
    });

    const res2 = await getHistoricalNorm(place, dates);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(res2.fromCache).toBe(true);
  });
});
