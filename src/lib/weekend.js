// Contract constants — kept at top level for fast modification during defense
export const MAX_PLACES = 10;

export const PROFILE_TEMP_RANGES = {
  city: [18, 26],
  mountains: [12, 22],
  beach: [26, 34],
};

export const TEMP_MAX_POINTS = 40;
export const TEMP_PENALTY_PER_DEGREE = 4;
export const RAIN_MAX_POINTS = 30;
export const SUN_MAX_POINTS = 20;
export const SUN_POINTS_PER_HOUR = 2;
export const WIND_MAX_POINTS = 10;
export const WIND_CALM_KMH = 20;
export const WIND_STRONG_KMH = 50;

export const EARTH_RADIUS_KM = 6371;
export const FAR_DISTANCE_KM = 500;
export const VERDICT_GO_SCORE = 75;
export const VERDICT_OK_SCORE = 50;

const FORECAST_BASE_URL = 'https://api.open-meteo.com/v1/forecast';
const FORECAST_DAILY_FIELDS =
  'temperature_2m_max,precipitation_probability_max,sunshine_duration,wind_speed_10m_max';
const FORECAST_TIMEZONE = 'Asia/Almaty';

function isFiniteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

function formatUTCDate(date) {
  const year = String(date.getUTCFullYear()).padStart(4, '0');
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Returns upcoming weekend dates as ISO strings ("YYYY-MM-DD") without timezone drift:
 * Mon–Fri -> [Saturday, Sunday] of this week
 * Saturday -> [today, tomorrow]
 * Sunday -> [today]
 */
export function nextWeekend(todayISO) {
  const [year, month, day] = String(todayISO).split('-').map(Number);
  const baseDate = new Date(Date.UTC(year, month - 1, day));
  const dow = baseDate.getUTCDay(); // 0 = Sun, 1 = Mon, ..., 6 = Sat

  if (dow === 0) {
    return [formatUTCDate(baseDate)];
  }

  const daysUntilSaturday = 6 - dow;
  const saturday = new Date(Date.UTC(year, month - 1, day + daysUntilSaturday));
  const sunday = new Date(Date.UTC(year, month - 1, day + daysUntilSaturday + 1));
  return [formatUTCDate(saturday), formatUTCDate(sunday)];
}

/**
 * Builds a single batched Open-Meteo Forecast URL for all places.
 * Returns null if places list is empty.
 */
export function buildForecastUrl(places, startISO, endISO) {
  if (!Array.isArray(places) || places.length === 0) {
    return null;
  }

  const latitudes = places.map((p) => p.lat ?? p.latitude).join(',');
  const longitudes = places.map((p) => p.lon ?? p.longitude).join(',');

  return (
    `${FORECAST_BASE_URL}` +
    `?latitude=${latitudes}` +
    `&longitude=${longitudes}` +
    `&daily=${FORECAST_DAILY_FIELDS}` +
    `&timezone=${FORECAST_TIMEZONE}` +
    `&start_date=${startISO}` +
    `&end_date=${endISO}`
  );
}

/**
 * Normalizes Open-Meteo response (single object for 1 place, array for N places, or null).
 */
export function normalizeResponse(json) {
  if (json == null) {
    return [];
  }
  if (Array.isArray(json)) {
    return json;
  }
  if (typeof json === 'object') {
    return [json];
  }
  return [];
}

function readDailyValue(arr, index) {
  if (!Array.isArray(arr) || index < 0 || index >= arr.length) {
    return null;
  }
  const value = arr[index];
  return isFiniteNumber(value) ? value : null;
}

/**
 * Extracts day objects { date, tmax, rainProb, sunSec, windMax } from location.daily
 * strictly in the order of dates; skips dates absent from the response.
 */
export function toDays(location, dates) {
  if (
    !location ||
    !location.daily ||
    !Array.isArray(location.daily.time) ||
    !Array.isArray(dates)
  ) {
    return [];
  }

  const { daily } = location;
  const indexByDate = new Map();
  daily.time.forEach((dateStr, idx) => {
    if (!indexByDate.has(dateStr)) {
      indexByDate.set(dateStr, idx);
    }
  });

  const result = [];
  for (const date of dates) {
    if (!indexByDate.has(date)) {
      continue;
    }
    const idx = indexByDate.get(date);
    result.push({
      date,
      tmax: readDailyValue(daily.temperature_2m_max, idx),
      rainProb: readDailyValue(daily.precipitation_probability_max, idx),
      sunSec: readDailyValue(daily.sunshine_duration, idx),
      windMax: readDailyValue(daily.wind_speed_10m_max, idx),
    });
  }

  return result;
}

/**
 * Detailed score breakdown for a single day under a standard profile.
 */
export function dayScoreBreakdown(day, profile) {
  if (!day || typeof day !== 'object') {
    return { temp: 0, rain: 0, sun: 0, wind: 0, total: 0 };
  }

  const range = PROFILE_TEMP_RANGES[profile];
  let temp = 0;
  if (range && isFiniteNumber(day.tmax)) {
    const [minT, maxT] = range;
    if (day.tmax >= minT && day.tmax <= maxT) {
      temp = TEMP_MAX_POINTS;
    } else {
      const diff = day.tmax < minT ? minT - day.tmax : day.tmax - maxT;
      temp = Math.max(0, TEMP_MAX_POINTS - TEMP_PENALTY_PER_DEGREE * diff);
    }
  }

  let rain = 0;
  if (isFiniteNumber(day.rainProb)) {
    rain = Math.max(
      0,
      Math.min(RAIN_MAX_POINTS, RAIN_MAX_POINTS * (1 - day.rainProb / 100))
    );
  }

  let sun = 0;
  if (isFiniteNumber(day.sunSec)) {
    const hours = Math.max(0, day.sunSec) / 3600;
    sun = Math.min(SUN_MAX_POINTS, SUN_POINTS_PER_HOUR * hours);
  }

  let wind = 0;
  if (isFiniteNumber(day.windMax)) {
    if (day.windMax <= WIND_CALM_KMH) {
      wind = WIND_MAX_POINTS;
    } else if (day.windMax >= WIND_STRONG_KMH) {
      wind = 0;
    } else {
      wind =
        (WIND_MAX_POINTS * (WIND_STRONG_KMH - day.windMax)) /
        (WIND_STRONG_KMH - WIND_CALM_KMH);
    }
  }

  return {
    temp,
    rain,
    sun,
    wind,
    total: Math.round(temp + rain + sun + wind),
  };
}

/**
 * Computes day score (0..100, rounded via Math.round) for profile "city" | "mountains" | "beach".
 */
export function dayScore(day, profile) {
  return dayScoreBreakdown(day, profile).total;
}

/**
 * Computes rounded average of dayScore across days; empty list -> 0.
 */
export function weekendScore(days, profile) {
  if (!Array.isArray(days) || days.length === 0) {
    return 0;
  }
  const sum = days.reduce((acc, day) => acc + dayScore(day, profile), 0);
  return Math.round(sum / days.length);
}

/**
 * Great-circle distance in whole kilometers using Haversine formula (R = 6371 km).
 */
export function haversineKm(a, b) {
  if (!a || !b || !isFiniteNumber(a.lat) || !isFiniteNumber(a.lon) || !isFiniteNumber(b.lat) || !isFiniteNumber(b.lon)) {
    return 0;
  }

  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);

  const sinLat = Math.sin(dLat / 2);
  const sinLon = Math.sin(dLon / 2);
  const h = sinLat * sinLat + Math.cos(lat1) * Math.cos(lat2) * sinLon * sinLon;
  const clampedH = Math.min(1, Math.max(0, h));
  const c = 2 * Math.atan2(Math.sqrt(clampedH), Math.sqrt(1 - clampedH));

  return Math.round(EARTH_RADIUS_KM * c);
}

/**
 * Returns trip verdict based on score and distance in km.
 */
export function verdict(score, km) {
  if (km > FAR_DISTANCE_KM && score < VERDICT_GO_SCORE) {
    return 'Далеко ради такой погоды';
  }
  if (score >= VERDICT_GO_SCORE) {
    return 'Едем!';
  }
  if (score >= VERDICT_OK_SCORE) {
    return 'Можно';
  }
  return 'Лучше дома';
}

/**
 * Returns a new array sorted by:
 * 1) score descending
 * 2) km ascending
 * 3) name ascending using localeCompare("ru")
 */
export function rankPlaces(results) {
  if (!Array.isArray(results)) {
    return [];
  }
  return [...results].sort((a, b) => {
    if (b.score !== a.score) {
      return b.score - a.score;
    }
    if (a.km !== b.km) {
      return a.km - b.km;
    }
    return String(a.name ?? '').localeCompare(String(b.name ?? ''), 'ru');
  });
}

/**
 * Formats sunshine duration in seconds as "7 ч 30 мин" (minutes rounded).
 * Non-number -> "—".
 */
export function formatSun(seconds) {
  if (!isFiniteNumber(seconds) || seconds < 0) {
    return '—';
  }
  const totalMinutes = Math.round(seconds / 60);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return `${hours} ч ${minutes} мин`;
}

/**
 * Returns stable place key "lat,lon" formatted with 2 decimal places.
 * Supports both placeKey({ lat, lon }) and placeKey(lat, lon).
 */
export function placeKey(placeOrLat, maybeLon) {
  const lat =
    typeof placeOrLat === 'object' && placeOrLat !== null
      ? placeOrLat.lat
      : placeOrLat;
  const lon =
    typeof placeOrLat === 'object' && placeOrLat !== null
      ? placeOrLat.lon
      : maybeLon;

  const normLat = Number(lat) === 0 ? 0 : Number(lat);
  const normLon = Number(lon) === 0 ? 0 : Number(lon);
  return `${normLat.toFixed(2)},${normLon.toFixed(2)}`;
}

export const initialPlaces = {
  home: null,
  places: [],
};

/**
 * Pure reducer for { home, places }.
 * Actions:
 * - ADD { place }: deduplicated by placeKey, max MAX_PLACES (10)
 * - REMOVE { key }: removes by placeKey
 * - SET_HOME { place }: updates home
 * Ignored actions return the exact same state object reference.
 */
export function placesReducer(state, action) {
  if (!action || typeof action.type !== 'string') {
    return state;
  }

  switch (action.type) {
    case 'ADD': {
      const { place } = action;
      if (
        !place ||
        !isFiniteNumber(place.lat) ||
        !isFiniteNumber(place.lon) ||
        state.places.length >= MAX_PLACES
      ) {
        return state;
      }
      const key = placeKey(place);
      if (state.places.some((item) => placeKey(item) === key)) {
        return state;
      }
      return {
        ...state,
        places: [...state.places, place],
      };
    }

    case 'REMOVE': {
      const { key } = action;
      if (!key) {
        return state;
      }
      const nextPlaces = state.places.filter((item) => placeKey(item) !== key);
      if (nextPlaces.length === state.places.length) {
        return state;
      }
      return {
        ...state,
        places: nextPlaces,
      };
    }

    case 'SET_HOME': {
      const { place } = action;
      if (!place || !isFiniteNumber(place.lat) || !isFiniteNumber(place.lon)) {
        return state;
      }
      return {
        ...state,
        home: place,
      };
    }

    case 'REPLACE_PLACES': {
      if (!Array.isArray(action.places)) {
        return state;
      }
      const deduped = [];
      const seen = new Set();
      for (const p of action.places) {
        if (!p || !isFiniteNumber(p.lat) || !isFiniteNumber(p.lon)) continue;
        const k = placeKey(p);
        if (seen.has(k)) continue;
        seen.add(k);
        deduped.push(p);
        if (deduped.length >= MAX_PLACES) break;
      }
      return {
        ...state,
        places: deduped,
      };
    }

    default:
      return state;
  }
}
