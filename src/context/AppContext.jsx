import { createContext, useContext, useEffect, useMemo, useReducer, useState } from 'react';
import {
  MAX_PLACES,
  initialPlaces,
  nextWeekend,
  placeKey,
  placesReducer,
} from '../lib/weekend.js';
import {
  DEFAULT_CUSTOM_PROFILE,
  validateCustomProfile,
} from '../lib/customProfile.js';
import { getLocalTodayISO } from '../lib/dates.js';
import { VARIANT } from '../config/variant.js';

const STORAGE_PLACES_KEY = 'weekend:places:v1';
const STORAGE_PROFILE_KEY = 'weekend:profile:v1';
const STORAGE_CUSTOM_PROFILE_KEY = 'weekend:customProfile:v1';

const AppContext = createContext(null);

function isValidPlace(place) {
  return (
    place &&
    typeof place === 'object' &&
    typeof place.name === 'string' &&
    typeof place.lat === 'number' &&
    Number.isFinite(place.lat) &&
    typeof place.lon === 'number' &&
    Number.isFinite(place.lon)
  );
}

function loadInitialPlacesState() {
  const fallback = {
    ...initialPlaces,
    home: VARIANT.defaultHome,
  };

  try {
    const raw = localStorage.getItem(STORAGE_PLACES_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return fallback;

    const home = isValidPlace(parsed.home) ? parsed.home : VARIANT.defaultHome;
    const rawPlaces = Array.isArray(parsed.places) ? parsed.places : [];
    const seen = new Set();
    const places = [];

    for (const item of rawPlaces) {
      if (!isValidPlace(item)) continue;
      const key = placeKey(item);
      if (seen.has(key)) continue;
      seen.add(key);
      places.push(item);
      if (places.length >= MAX_PLACES) break;
    }

    return { home, places };
  } catch {
    return fallback;
  }
}

function loadInitialProfile() {
  try {
    const saved = localStorage.getItem(STORAGE_PROFILE_KEY);
    if (saved === 'city' || saved === 'mountains' || saved === 'beach' || saved === 'custom') {
      return saved;
    }
  } catch {
    // ignore storage errors
  }
  return VARIANT.defaultProfile;
}

function loadInitialCustomProfile() {
  try {
    const raw = localStorage.getItem(STORAGE_CUSTOM_PROFILE_KEY);
    if (!raw) return DEFAULT_CUSTOM_PROFILE;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && parsed.weights) {
      return {
        name: typeof parsed.name === 'string' ? parsed.name : DEFAULT_CUSTOM_PROFILE.name,
        tempMin: Number(parsed.tempMin),
        tempMax: Number(parsed.tempMax),
        weights: {
          temp: Number(parsed.weights.temp),
          rain: Number(parsed.weights.rain),
          sun: Number(parsed.weights.sun),
          wind: Number(parsed.weights.wind),
        },
      };
    }
  } catch {
    // ignore storage errors
  }
  return DEFAULT_CUSTOM_PROFILE;
}

export function AppProvider({ children }) {
  const [placesState, dispatch] = useReducer(
    placesReducer,
    undefined,
    loadInitialPlacesState
  );
  const [profile, setProfile] = useState(loadInitialProfile);
  const [customProfile, setCustomProfile] = useState(loadInitialCustomProfile);

  // Local calendar date (NOT toISOString) so Asia/Almaty before 05:00 stays today
  const todayISO = useMemo(() => getLocalTodayISO(), []);
  const weekendDates = useMemo(() => nextWeekend(todayISO), [todayISO]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_PLACES_KEY, JSON.stringify(placesState));
    } catch {
      // ignore storage errors
    }
  }, [placesState]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_PROFILE_KEY, profile);
    } catch {
      // ignore storage errors
    }
  }, [profile]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_CUSTOM_PROFILE_KEY, JSON.stringify(customProfile));
    } catch {
      // ignore storage errors
    }
  }, [customProfile]);

  const customProfileValidation = useMemo(
    () => validateCustomProfile(customProfile),
    [customProfile]
  );

  const value = useMemo(
    () => ({
      home: placesState.home ?? VARIANT.defaultHome,
      places: placesState.places,
      dispatch,
      profile,
      setProfile,
      customProfile,
      setCustomProfile,
      customProfileValidation,
      todayISO,
      weekendDates,
    }),
    [
      placesState,
      profile,
      customProfile,
      customProfileValidation,
      todayISO,
      weekendDates,
    ]
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error('useApp must be used inside AppProvider');
  }
  return ctx;
}
