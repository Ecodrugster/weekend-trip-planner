import {
  buildForecastUrl,
  normalizeResponse,
  placeKey,
  toDays,
} from '../lib/weekend.js';
import { previousYearDates } from '../lib/dates.js';

export const FORECAST_CACHE_TTL_MS = 30 * 60 * 1000; // 30 minutes
export const HISTORY_CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

const FORECAST_CACHE_PREFIX = 'weekend:forecast:v1:';
const WEEK_CACHE_PREFIX = 'weekend:week7:v1:';
const HISTORY_CACHE_PREFIX = 'weekend:history:v1:';
const GEOCODING_BASE_URL = 'https://geocoding-api.open-meteo.com/v1/search';
const ARCHIVE_BASE_URL = 'https://archive-api.open-meteo.com/v1/archive';
const ARCHIVE_DAILY_FIELDS =
  'temperature_2m_max,precipitation_sum,sunshine_duration,wind_speed_10m_max';

function getStorage() {
  try {
    return typeof globalThis !== 'undefined' && globalThis.localStorage
      ? globalThis.localStorage
      : null;
  } catch {
    return null;
  }
}

function readCache(key, ttlMs) {
  const storage = getStorage();
  if (!storage) return null;
  try {
    const raw = storage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed.savedAt !== 'number') return null;
    if (Date.now() - parsed.savedAt > ttlMs) {
      storage.removeItem(key);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function writeCache(key, payload) {
  const storage = getStorage();
  if (!storage) return;
  try {
    storage.setItem(key, JSON.stringify({ ...payload, savedAt: Date.now() }));
  } catch {
    // Ignore quota exceeded or private-mode write errors
  }
}

export function buildForecastCacheKey(places, dates) {
  const sortedKeys = places.map((p) => placeKey(p)).sort().join('|');
  const startISO = dates[0] ?? '';
  const endISO = dates[dates.length - 1] ?? '';
  return `${FORECAST_CACHE_PREFIX}${sortedKeys}:${startISO}:${endISO}`;
}

export function buildHistoricalUrl(place, startISO, endISO) {
  if (!place || typeof place.lat !== 'number' || typeof place.lon !== 'number') {
    return null;
  }
  return (
    `${ARCHIVE_BASE_URL}` +
    `?latitude=${place.lat}` +
    `&longitude=${place.lon}` +
    `&daily=${ARCHIVE_DAILY_FIELDS}` +
    `&timezone=Asia/Almaty` +
    `&start_date=${startISO}` +
    `&end_date=${endISO}`
  );
}

async function parseErrorResponse(res, fallbackLabel) {
  let apiReason = '';
  try {
    const data = await res.json();
    if (data && typeof data.reason === 'string') {
      apiReason = data.reason;
    }
  } catch {
    // Ignore non-JSON error body
  }

  if (res.status === 400) {
    if (apiReason.includes('out of allowed range')) {
      return new Error(
        `Выбранные даты выходят за пределы прогноза Open-Meteo (максимум 16 дней вперёд). Ответ API (HTTP 400): ${apiReason}`
      );
    }
    return new Error(
      `Некорректный запрос к Open-Meteo (HTTP 400)${apiReason ? `: ${apiReason}` : ''}`
    );
  }

  if (res.status === 429) {
    return new Error(
      'Превышен лимит запросов Open-Meteo (HTTP 429). Подождите минуту и попробуйте снова.'
    );
  }

  return new Error(
    `${fallbackLabel} (HTTP ${res.status})${apiReason ? `: ${apiReason}` : ''}`
  );
}

function wrapNetworkError(err, fallbackLabel) {
  if (err && err.name === 'AbortError') {
    throw err;
  }
  if (err instanceof TypeError) {
    throw new Error(
      `${fallbackLabel}: нет соединения с Open-Meteo. Проверьте интернет и повторите попытку.`
    );
  }
  throw err;
}

/**
 * Searches Kazakhstan locations via Open-Meteo Geocoding API.
 */
export async function searchPlaces(name, { signal } = {}) {
  const query = String(name ?? '').trim();
  if (query.length < 2) {
    return [];
  }

  const url =
    `${GEOCODING_BASE_URL}` +
    `?name=${encodeURIComponent(query)}` +
    `&count=10&language=ru&countryCode=KZ`;

  try {
    const res = await fetch(url, { signal });
    if (!res.ok) {
      throw await parseErrorResponse(res, 'Ошибка поиска мест');
    }
    const json = await res.json();
    const results = Array.isArray(json?.results) ? json.results : [];
    return results.map((item) => ({
      id: item.id,
      name: item.name,
      admin1: item.admin1 || '',
      country: item.country || 'Казахстан',
      lat: item.latitude,
      lon: item.longitude,
      elevation: typeof item.elevation === 'number' ? item.elevation : null,
      population: typeof item.population === 'number' ? item.population : null,
    }));
  } catch (err) {
    wrapNetworkError(err, 'Ошибка поиска мест');
  }
}

/**
 * Fetches weekend forecast for ALL places in a single Open-Meteo request,
 * backed by a 30-minute localStorage cache keyed by places + dates.
 */
export async function getForecast(places, dates, { signal, force = false } = {}) {
  if (!Array.isArray(places) || places.length === 0 || !Array.isArray(dates) || dates.length === 0) {
    return { daysByKey: {}, fromCache: false, fetchedAt: Date.now() };
  }

  const cacheKey = buildForecastCacheKey(places, dates);
  if (!force) {
    const cached = readCache(cacheKey, FORECAST_CACHE_TTL_MS);
    if (cached && cached.daysByKey) {
      return {
        daysByKey: cached.daysByKey,
        fromCache: true,
        fetchedAt: cached.savedAt,
      };
    }
  }

  const startISO = dates[0];
  const endISO = dates[dates.length - 1];
  const url = buildForecastUrl(places, startISO, endISO);
  if (!url) {
    return { daysByKey: {}, fromCache: false, fetchedAt: Date.now() };
  }

  try {
    const res = await fetch(url, { signal });
    if (!res.ok) {
      throw await parseErrorResponse(res, 'Не удалось загрузить прогноз');
    }
    const json = await res.json();
    const locations = normalizeResponse(json);

    // Match returned locations to requested places strictly by array index
    // (Open-Meteo snaps returned lat/lon to weather model grid cells).
    const daysByKey = {};
    places.forEach((place, index) => {
      const loc = locations[index] ?? null;
      daysByKey[placeKey(place)] = toDays(loc, dates);
    });

    writeCache(cacheKey, { daysByKey });
    return {
      daysByKey,
      fromCache: false,
      fetchedAt: Date.now(),
    };
  } catch (err) {
    wrapNetworkError(err, 'Не удалось загрузить прогноз');
  }
}

function readNum(arr, idx) {
  if (!Array.isArray(arr) || idx < 0 || idx >= arr.length) return null;
  const v = arr[idx];
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

/**
 * Fetches last year's observed weather ("norm") for the same calendar dates
 * via Open-Meteo Historical Archive API (Advanced level), with 24h localStorage cache.
 */
export async function getHistoricalNorm(place, dates, { signal } = {}) {
  if (!place || !Array.isArray(dates) || dates.length === 0) {
    return { days: [], fromCache: false };
  }

  const prevDates = previousYearDates(dates);
  const startISO = prevDates[0];
  const endISO = prevDates[prevDates.length - 1];
  const cacheKey = `${HISTORY_CACHE_PREFIX}${placeKey(place)}:${startISO}:${endISO}`;

  const cached = readCache(cacheKey, HISTORY_CACHE_TTL_MS);
  if (cached && Array.isArray(cached.days)) {
    return { days: cached.days, fromCache: true };
  }

  const url = buildHistoricalUrl(place, startISO, endISO);
  if (!url) {
    return { days: [], fromCache: false };
  }

  try {
    const res = await fetch(url, { signal });
    if (!res.ok) {
      throw await parseErrorResponse(res, 'Не удалось загрузить данные за прошлый год');
    }
    const json = await res.json();
    const [loc] = normalizeResponse(json);
    const daily = loc?.daily;
    const times = Array.isArray(daily?.time) ? daily.time : [];

    const idxByDate = new Map();
    times.forEach((d, i) => idxByDate.set(d, i));

    const days = dates.map((targetDate, i) => {
      const prevDate = prevDates[i];
      const idx = idxByDate.has(prevDate) ? idxByDate.get(prevDate) : -1;
      return {
        date: targetDate,
        prevDate,
        tmax: readNum(daily?.temperature_2m_max, idx),
        precipMm: readNum(daily?.precipitation_sum, idx),
        sunSec: readNum(daily?.sunshine_duration, idx),
        windMax: readNum(daily?.wind_speed_10m_max, idx),
      };
    });

    writeCache(cacheKey, { days });
    return { days, fromCache: false };
  } catch (err) {
    wrapNetworkError(err, 'Не удалось загрузить данные за прошлый год');
  }
}

/**
 * On-demand 7-day forecast for a single place (used when user switches SVG chart to 7-day mode).
 * Backed by a 30-minute localStorage cache.
 */
export async function getSevenDayForecast(place, todayISO, { signal } = {}) {
  if (!place || !todayISO) {
    return { days: [], fromCache: false };
  }

  const [y, m, d] = String(todayISO).split('-').map(Number);
  const dates = Array.from({ length: 7 }, (_, i) => {
    const dt = new Date(Date.UTC(y, m - 1, d + i));
    const yy = String(dt.getUTCFullYear()).padStart(4, '0');
    const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(dt.getUTCDate()).padStart(2, '0');
    return `${yy}-${mm}-${dd}`;
  });

  const startISO = dates[0];
  const endISO = dates[dates.length - 1];
  const cacheKey = `${WEEK_CACHE_PREFIX}${placeKey(place)}:${startISO}:${endISO}`;

  const cached = readCache(cacheKey, FORECAST_CACHE_TTL_MS);
  if (cached && Array.isArray(cached.days)) {
    return { days: cached.days, fromCache: true };
  }

  const url = buildForecastUrl([place], startISO, endISO);
  if (!url) {
    return { days: [], fromCache: false };
  }

  try {
    const res = await fetch(url, { signal });
    if (!res.ok) {
      throw await parseErrorResponse(res, 'Не удалось загрузить 7-дневный прогноз');
    }
    const json = await res.json();
    const [loc] = normalizeResponse(json);
    const days = toDays(loc, dates);
    writeCache(cacheKey, { days });
    return { days, fromCache: false };
  } catch (err) {
    wrapNetworkError(err, 'Не удалось загрузить 7-дневный прогноз');
  }
}
