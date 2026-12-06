import {
  WIND_CALM_KMH,
  WIND_STRONG_KMH,
} from './weekend.js';

export const DEFAULT_CUSTOM_PROFILE = {
  name: 'Свой профиль',
  tempMin: 14,
  tempMax: 24,
  weights: {
    temp: 40,
    rain: 30,
    sun: 20,
    wind: 10,
  },
};

function isFiniteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

/**
 * Pure validation of a custom leisure profile:
 * - tempMin and tempMax are finite numbers with tempMin <= tempMax
 * - weights.temp, weights.rain, weights.sun, weights.wind are non-negative finite numbers
 * - sum of weights must equal 100
 */
export function validateCustomProfile(profile) {
  const errors = [];

  if (!profile || typeof profile !== 'object') {
    return { valid: false, sum: 0, errors: ['Профиль не задан'] };
  }

  const { tempMin, tempMax, weights } = profile;

  if (!isFiniteNumber(tempMin) || !isFiniteNumber(tempMax)) {
    errors.push('Укажите корректный диапазон температур');
  } else {
    if (tempMin < -50 || tempMax > 60) {
      errors.push('Температура должна быть в пределах от −50 до +60 °C');
    }
    if (tempMin > tempMax) {
      errors.push('Минимальная температура не может быть выше максимальной');
    }
  }

  if (!weights || typeof weights !== 'object') {
    return {
      valid: false,
      sum: 0,
      errors: [...errors, 'Не заданы веса показателей'],
    };
  }

  const keys = ['temp', 'rain', 'sun', 'wind'];
  let sum = 0;

  for (const key of keys) {
    const val = weights[key];
    if (!isFiniteNumber(val)) {
      errors.push(`Вес "${key}" должен быть числом`);
    } else if (val < 0 || val > 100) {
      errors.push(`Вес "${key}" должен быть от 0 до 100`);
    } else {
      sum += val;
    }
  }

  // Round to avoid floating-point noise like 99.99999999
  const roundedSum = Math.round(sum * 100) / 100;
  if (roundedSum !== 100) {
    errors.push(`Сумма весов должна быть равна 100 (сейчас ${roundedSum})`);
  }

  return {
    valid: errors.length === 0,
    sum: roundedSum,
    errors,
  };
}

/**
 * Score breakdown for a single day using a validated custom profile.
 * When weights are { temp: 40, rain: 30, sun: 20, wind: 10 }, formulas match
 * the standard contract dayScoreBreakdown identically.
 */
export function customDayBreakdown(day, profile) {
  const check = validateCustomProfile(profile);
  if (!check.valid || !day || typeof day !== 'object') {
    return { temp: 0, rain: 0, sun: 0, wind: 0, total: 0 };
  }

  const { tempMin, tempMax, weights } = profile;

  let tempFactor = 0;
  if (isFiniteNumber(day.tmax)) {
    if (day.tmax >= tempMin && day.tmax <= tempMax) {
      tempFactor = 1;
    } else {
      const diff = day.tmax < tempMin ? tempMin - day.tmax : day.tmax - tempMax;
      // 10% drop per degree outside range (matches -4 / 40 in standard formula)
      tempFactor = Math.max(0, 1 - 0.1 * diff);
    }
  }

  let rainFactor = 0;
  if (isFiniteNumber(day.rainProb)) {
    rainFactor = Math.max(0, Math.min(1, 1 - day.rainProb / 100));
  }

  let sunFactor = 0;
  if (isFiniteNumber(day.sunSec)) {
    const hours = Math.max(0, day.sunSec) / 3600;
    // 10 hours of sunshine = full weight (matches 2 * hours / 20 in standard formula)
    sunFactor = Math.min(1, hours / 10);
  }

  let windFactor = 0;
  if (isFiniteNumber(day.windMax)) {
    if (day.windMax <= WIND_CALM_KMH) {
      windFactor = 1;
    } else if (day.windMax >= WIND_STRONG_KMH) {
      windFactor = 0;
    } else {
      windFactor = (WIND_STRONG_KMH - day.windMax) / (WIND_STRONG_KMH - WIND_CALM_KMH);
    }
  }

  const temp = weights.temp * tempFactor;
  const rain = weights.rain * rainFactor;
  const sun = weights.sun * sunFactor;
  const wind = weights.wind * windFactor;

  return {
    temp,
    rain,
    sun,
    wind,
    total: Math.round(temp + rain + sun + wind),
  };
}

export function customDayScore(day, profile) {
  return customDayBreakdown(day, profile).total;
}

export function customWeekendScore(days, profile) {
  if (!Array.isArray(days) || days.length === 0) {
    return 0;
  }
  const check = validateCustomProfile(profile);
  if (!check.valid) {
    return 0;
  }
  const sum = days.reduce((acc, day) => acc + customDayScore(day, profile), 0);
  return Math.round(sum / days.length);
}
