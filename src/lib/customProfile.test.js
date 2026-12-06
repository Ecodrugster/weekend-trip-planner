import { describe, it, expect } from 'vitest';
import {
  DEFAULT_CUSTOM_PROFILE,
  validateCustomProfile,
  customDayScore,
  customDayBreakdown,
  customWeekendScore,
} from './customProfile.js';
import { dayScore } from './weekend.js';

describe('validateCustomProfile', () => {
  it('accepts a valid profile whose weights sum to 100', () => {
    const res = validateCustomProfile(DEFAULT_CUSTOM_PROFILE);
    expect(res.valid).toBe(true);
    expect(res.sum).toBe(100);
    expect(res.errors).toEqual([]);
  });

  it('rejects weights that do not sum to 100', () => {
    const res = validateCustomProfile({
      tempMin: 15,
      tempMax: 25,
      weights: { temp: 50, rain: 30, sun: 20, wind: 10 },
    });
    expect(res.valid).toBe(false);
    expect(res.sum).toBe(110);
    expect(res.errors.length).toBeGreaterThan(0);
  });

  it('rejects inverted temperature range or negative weights', () => {
    const res = validateCustomProfile({
      tempMin: 30,
      tempMax: 20,
      weights: { temp: 40, rain: 40, sun: 30, wind: -10 },
    });
    expect(res.valid).toBe(false);
    expect(res.errors.length).toBeGreaterThanOrEqual(2);
  });
});

describe('customDayScore and customWeekendScore', () => {
  it('matches standard dayScore identically when weights are 40/30/20/10', () => {
    const cityCustom = {
      tempMin: 18,
      tempMax: 26,
      weights: { temp: 40, rain: 30, sun: 20, wind: 10 },
    };
    const day = { tmax: 24, rainProb: 20, sunSec: 27000, windMax: 15 };
    expect(customDayScore(day, cityCustom)).toBe(dayScore(day, 'city'));
    expect(customDayScore(day, cityCustom)).toBe(89);
  });

  it('respects custom weights when scoring (e.g., 100% temperature focus)', () => {
    const tempOnly = {
      tempMin: 5,
      tempMax: 15,
      weights: { temp: 100, rain: 0, sun: 0, wind: 0 },
    };
    const breakdown = customDayBreakdown(
      { tmax: 10, rainProb: 100, sunSec: 0, windMax: 80 },
      tempOnly
    );
    expect(breakdown.temp).toBe(100);
    expect(breakdown.total).toBe(100);
  });

  it('returns 0 when custom profile is invalid or days list is empty', () => {
    const invalid = {
      tempMin: 10,
      tempMax: 20,
      weights: { temp: 50, rain: 10, sun: 10, wind: 10 },
    };
    expect(
      customDayScore({ tmax: 15, rainProb: 0, sunSec: 36000, windMax: 5 }, invalid)
    ).toBe(0);
    expect(customWeekendScore([], DEFAULT_CUSTOM_PROFILE)).toBe(0);
  });
});
