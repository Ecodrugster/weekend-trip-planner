import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { useApp } from '../context/AppContext.jsx';
import {
  getForecast,
  getHistoricalNorm,
  getSevenDayForecast,
} from '../api/meteo.js';
import {
  MAX_PLACES,
  PROFILE_TEMP_RANGES,
  RAIN_MAX_POINTS,
  SUN_MAX_POINTS,
  TEMP_MAX_POINTS,
  WIND_MAX_POINTS,
  dayScoreBreakdown,
  formatSun,
  haversineKm,
  placeKey,
  verdict,
  weekendScore,
} from '../lib/weekend.js';
import {
  customDayBreakdown,
  customWeekendScore,
} from '../lib/customProfile.js';
import { formatDateRu } from '../lib/dates.js';
import { PROFILE_META } from '../config/variant.js';
import TemperatureChartSvg from '../components/TemperatureChartSvg.jsx';

function parseCoordsFromKey(rawKey) {
  if (!rawKey || typeof rawKey !== 'string') return null;
  const match = rawKey.trim().match(/^(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)$/);
  if (!match) return null;
  const lat = Number(match[1]);
  const lon = Number(match[2]);
  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lon) ||
    lat < -90 ||
    lat > 90 ||
    lon < -180 ||
    lon > 180
  ) {
    return null;
  }
  return {
    name: `Точка (${lat.toFixed(2)}, ${lon.toFixed(2)})`,
    lat,
    lon,
  };
}

function fmtVal(v, suffix = '') {
  if (typeof v !== 'number' || !Number.isFinite(v)) return '—';
  return `${Math.round(v * 10) / 10}${suffix}`;
}

function fmtDelta(current, prev, suffix = '') {
  if (
    typeof current !== 'number' ||
    !Number.isFinite(current) ||
    typeof prev !== 'number' ||
    !Number.isFinite(prev)
  ) {
    return '—';
  }
  const diff = Math.round((current - prev) * 10) / 10;
  if (diff === 0) return `0${suffix} (как год назад)`;
  return `${diff > 0 ? '+' : ''}${diff}${suffix}`;
}

export default function PlaceDetailPage() {
  const { key } = useParams();
  const location = useLocation();
  const {
    home,
    places,
    dispatch,
    profile,
    setProfile,
    customProfile,
    todayISO,
    weekendDates,
  } = useApp();

  const decodedKey = decodeURIComponent(key ?? '');

  // Resolve place: 1) saved places, 2) home, 3) router state (from shared link), 4) parse lat,lon key directly (for direct F5 refresh on /place/43.25,76.92)
  const resolvedPlace = useMemo(() => {
    const inSaved = places.find((p) => placeKey(p) === decodedKey);
    if (inSaved) return inSaved;
    if (home && placeKey(home) === decodedKey) return home;
    if (location.state?.place && placeKey(location.state.place) === decodedKey) {
      return location.state.place;
    }
    return parseCoordsFromKey(decodedKey);
  }, [places, home, location.state, decodedKey]);

  const isInMyPlaces = places.some((p) => placeKey(p) === decodedKey);
  const canAdd = !isInMyPlaces && places.length < MAX_PLACES;

  const preloadedDays = useMemo(() => {
    const passed = location.state?.days;
    if (!Array.isArray(passed) || passed.length === 0) return null;
    const passedDates = passed.map((d) => d.date).join(',');
    return passedDates === weekendDates.join(',') ? passed : null;
  }, [location.state, weekendDates]);

  const [days, setDays] = useState(() => preloadedDays ?? []);
  const [forecastLoading, setForecastLoading] = useState(false);
  const [forecastError, setForecastError] = useState('');

  // Advanced level: Historical norm from last year
  const [historicalDays, setHistoricalDays] = useState([]);
  const [histLoading, setHistLoading] = useState(false);
  const [histError, setHistError] = useState('');

  // Optional 7-day SVG chart mode (strictly on-demand so default view uses cached weekend data!)
  const [chartMode, setChartMode] = useState('weekend'); // 'weekend' | 'week7'
  const [weekDays, setWeekDays] = useState([]);
  const [weekLoading, setWeekLoading] = useState(false);
  const [weekError, setWeekError] = useState('');

  const datesSignature = weekendDates.join(',');

  // Reset per-place view state when navigating between different /place/:key routes
  useEffect(() => {
    setChartMode('weekend');
    setWeekDays([]);
    setWeekError('');
    setHistoricalDays([]);
    setHistError('');
  }, [decodedKey]);

  // Load weekend forecast (reuses router state if available, otherwise hits 30-min cache with 0 requests)
  useEffect(() => {
    if (!resolvedPlace) return undefined;

    if (preloadedDays) {
      setDays(preloadedDays);
      setForecastError('');
      setForecastLoading(false);
      return undefined;
    }

    const controller = new AbortController();
    let active = true;

    async function loadForecast() {
      setForecastLoading(true);
      setForecastError('');
      try {
        // If place is part of saved list, query with saved list first so cache key hits 100% with 0 requests!
        const batch = isInMyPlaces ? places : [resolvedPlace];
        const res = await getForecast(batch, weekendDates, {
          signal: controller.signal,
        });
        if (!active) return;
        setDays(res.daysByKey[placeKey(resolvedPlace)] ?? []);
      } catch (err) {
        if (err && err.name === 'AbortError') return;
        if (!active) return;
        setForecastError(err?.message || 'Не удалось загрузить прогноз');
      } finally {
        if (active) setForecastLoading(false);
      }
    }

    loadForecast();

    return () => {
      active = false;
      controller.abort();
    };
  }, [resolvedPlace, datesSignature, isInMyPlaces, preloadedDays]); // eslint-disable-line react-hooks/exhaustive-deps

  // Load last year's historical norm (Advanced level)
  useEffect(() => {
    if (!resolvedPlace) return undefined;

    const controller = new AbortController();
    let active = true;

    async function loadHistory() {
      setHistLoading(true);
      setHistError('');
      try {
        const res = await getHistoricalNorm(resolvedPlace, weekendDates, {
          signal: controller.signal,
        });
        if (!active) return;
        setHistoricalDays(res.days);
      } catch (err) {
        if (err && err.name === 'AbortError') return;
        if (!active) return;
        setHistError(err?.message || 'Не удалось загрузить данные за прошлый год');
      } finally {
        if (active) setHistLoading(false);
      }
    }

    loadHistory();

    return () => {
      active = false;
      controller.abort();
    };
  }, [resolvedPlace, datesSignature]); // eslint-disable-line react-hooks/exhaustive-deps

  // On-demand 7-day forecast when user switches chart to 7-day view
  useEffect(() => {
    if (!resolvedPlace || chartMode !== 'week7') return undefined;

    const controller = new AbortController();
    let active = true;

    async function loadWeek() {
      setWeekLoading(true);
      setWeekError('');
      try {
        const res = await getSevenDayForecast(resolvedPlace, todayISO, {
          signal: controller.signal,
        });
        if (!active) return;
        setWeekDays(res.days);
      } catch (err) {
        if (err && err.name === 'AbortError') return;
        if (!active) return;
        setWeekError(err?.message || 'Не удалось загрузить 7-дневный прогноз');
      } finally {
        if (active) setWeekLoading(false);
      }
    }

    loadWeek();

    return () => {
      active = false;
      controller.abort();
    };
  }, [resolvedPlace, chartMode, todayISO]);

  if (!resolvedPlace) {
    return (
      <section className="card empty-state">
        <h1>Место не найдено</h1>
        <p className="muted-text">
          Ключ «{decodedKey}» не соответствует сохранённому месту или координатам формата «lat,lon».
        </p>
        <div className="empty-actions">
          <Link to="/" className="btn btn-primary">
            К рейтингу
          </Link>
          <Link to="/places" className="btn btn-secondary">
            К выбору мест
          </Link>
        </div>
      </section>
    );
  }

  const km = haversineKm(home, resolvedPlace);
  const score =
    profile === 'custom'
      ? customWeekendScore(days, customProfile)
      : weekendScore(days, profile);
  const verdictText = verdict(score, km);

  const maxPoints =
    profile === 'custom'
      ? customProfile.weights
      : {
          temp: TEMP_MAX_POINTS,
          rain: RAIN_MAX_POINTS,
          sun: SUN_MAX_POINTS,
          wind: WIND_MAX_POINTS,
        };

  const comfortRange =
    profile === 'custom'
      ? [customProfile.tempMin, customProfile.tempMax]
      : PROFILE_TEMP_RANGES[profile];

  const chartDays = chartMode === 'week7' ? weekDays : days;
  const chartHistorical = chartMode === 'week7' ? [] : historicalDays;

  return (
    <div className="stack-lg">
      <div className="breadcrumb-row">
        <Link to="/" className="back-link">
          ← Назад к рейтингу
        </Link>
        {!isInMyPlaces && (
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={!canAdd}
            onClick={() => dispatch({ type: 'ADD', place: resolvedPlace })}
          >
            {canAdd ? 'Добавить в мои места' : `Лимит ${MAX_PLACES} мест`}
          </button>
        )}
      </div>

      <section className="card detail-hero">
        <div className="detail-hero-main">
          <div>
            <h1>{resolvedPlace.name}</h1>
            <p className="muted-text">
              {resolvedPlace.admin1 ? `${resolvedPlace.admin1} · ` : ''}
              <span className="mono">
                {resolvedPlace.lat.toFixed(4)}, {resolvedPlace.lon.toFixed(4)}
              </span>{' '}
              · <strong>{km} км</strong> от дома ({home.name})
            </p>
          </div>
          <div className="detail-hero-score">
            <span className="score-badge score-lg">{score}</span>
            <span className="verdict-caption">{verdictText}</span>
          </div>
        </div>

        <div className="segmented segmented-compact" role="tablist" aria-label="Профиль">
          {['mountains', 'city', 'beach', 'custom'].map((id) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={profile === id}
              className={profile === id ? 'seg-btn active' : 'seg-btn'}
              onClick={() => setProfile(id)}
            >
              <span>{PROFILE_META[id].label}</span>
            </button>
          ))}
        </div>
      </section>

      {forecastLoading && (
        <div className="card status-card">Загружаем прогноз для {resolvedPlace.name}…</div>
      )}
      {forecastError && <div className="alert alert-error">{forecastError}</div>}

      {/* Variant 13 Mandatory Task: Pure SVG Max Temperature Chart */}
      <section className="card stack-md">
        <div className="section-head">
          <div>
            <h2>График максимальной температуры по дням (SVG)</h2>
            <p className="muted-text">
              Задача варианта 13 · Построен на чистом SVG без графических библиотек
            </p>
          </div>
          <div className="chart-mode-toggle">
            <button
              type="button"
              className={chartMode === 'weekend' ? 'btn btn-primary btn-sm' : 'btn btn-secondary btn-sm'}
              onClick={() => setChartMode('weekend')}
            >
              Выходные ({days.length} дн.)
            </button>
            <button
              type="button"
              className={chartMode === 'week7' ? 'btn btn-primary btn-sm' : 'btn btn-secondary btn-sm'}
              onClick={() => setChartMode('week7')}
            >
              Прогноз на 7 дней
            </button>
          </div>
        </div>

        {chartMode === 'week7' && weekLoading ? (
          <p className="status-text">Загружаем 7-дневный тренд температур…</p>
        ) : chartMode === 'week7' && weekError ? (
          <div className="alert alert-error">{weekError}</div>
        ) : (
          <TemperatureChartSvg
            days={chartDays}
            historicalDays={chartHistorical}
            comfortRange={comfortRange}
            title={`Максимальная температура по дням: ${resolvedPlace.name}`}
          />
        )}
      </section>

      {/* Day-by-day Score Breakdown */}
      <section className="card stack-md">
        <h2>Разбор оценки по формуле</h2>
        <p className="muted-text">
          Профиль: <strong>{PROFILE_META[profile]?.label}</strong> (комфортная температура:{' '}
          {comfortRange ? `${comfortRange[0]}–${comfortRange[1]} °C` : '—'}). Пропущенные значения
          дают 0 баллов.
        </p>

        {days.length === 0 ? (
          <p className="muted-text">Нет данных прогноза на выбранные даты.</p>
        ) : (
          <div className="breakdown-grid">
            {days.map((day) => {
              const bd =
                profile === 'custom'
                  ? customDayBreakdown(day, customProfile)
                  : dayScoreBreakdown(day, profile);

              const rows = [
                {
                  label: 'Температура',
                  raw: fmtVal(day.tmax, ' °C'),
                  pts: bd.temp,
                  max: maxPoints.temp,
                },
                {
                  label: 'Осадки',
                  raw: fmtVal(day.rainProb, '%'),
                  pts: bd.rain,
                  max: maxPoints.rain,
                },
                {
                  label: 'Солнце',
                  raw: formatSun(day.sunSec),
                  pts: bd.sun,
                  max: maxPoints.sun,
                },
                {
                  label: 'Ветер',
                  raw: fmtVal(day.windMax, ' км/ч'),
                  pts: bd.wind,
                  max: maxPoints.wind,
                },
              ];

              return (
                <article key={day.date} className="breakdown-card">
                  <div className="breakdown-card-head">
                    <h3>{formatDateRu(day.date)}</h3>
                    <span className="score-badge">{bd.total} / 100</span>
                  </div>

                  <div className="breakdown-rows">
                    {rows.map((r) => {
                      const pct = r.max > 0 ? Math.min(100, (r.pts / r.max) * 100) : 0;
                      return (
                        <div key={r.label} className="breakdown-row">
                          <div className="breakdown-row-label">
                            <span>
                              {r.label}: <strong>{r.raw}</strong>
                            </span>
                            <span className="mono">
                              {Math.round(r.pts * 10) / 10} / {r.max}
                            </span>
                          </div>
                          <div className="meter-track">
                            <div
                              className="meter-fill"
                              style={{ width: `${pct.toFixed(1)}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Advanced Level: Comparison with last year's historical norm */}
      <section className="card stack-md">
        <div className="section-head">
          <div>
            <h2>Сравнение с нормой за прошлый год</h2>
            <p className="muted-text">
              Open-Meteo Historical Archive API · Сравнение тех же дат прошлого года с текущим
              прогнозом
            </p>
          </div>
        </div>

        {histLoading && <p className="status-text">Загружаем исторические данные за прошлый год…</p>}
        {histError && <div className="alert alert-error">{histError}</div>}

        {!histLoading && !histError && historicalDays.length > 0 && (
          <div className="table-scroll">
            <table className="rating-table">
              <thead>
                <tr>
                  <th>Дата прогноза</th>
                  <th>Дата год назад</th>
                  <th>Макс. t° (прогноз / норма / Δ)</th>
                  <th>Солнце (прогноз / норма)</th>
                  <th>Ветер (прогноз / норма)</th>
                  <th>Осадки год назад</th>
                </tr>
              </thead>
              <tbody>
                {historicalDays.map((h) => {
                  const forecastDay = days.find((d) => d.date === h.date);
                  const deltaT = fmtDelta(forecastDay?.tmax, h.tmax, ' °C');
                  const warmer =
                    typeof forecastDay?.tmax === 'number' &&
                    typeof h.tmax === 'number' &&
                    forecastDay.tmax > h.tmax;
                  const colder =
                    typeof forecastDay?.tmax === 'number' &&
                    typeof h.tmax === 'number' &&
                    forecastDay.tmax < h.tmax;

                  return (
                    <tr key={h.date}>
                      <td>
                        <strong>{formatDateRu(h.date)}</strong>
                      </td>
                      <td className="mono muted-text">{h.prevDate}</td>
                      <td>
                        <strong>{fmtVal(forecastDay?.tmax, ' °C')}</strong> /{' '}
                        {fmtVal(h.tmax, ' °C')}{' '}
                        <span
                          className={`delta-tag ${
                            warmer ? 'delta-warm' : colder ? 'delta-cold' : ''
                          }`}
                        >
                          {deltaT}
                        </span>
                      </td>
                      <td>
                        {formatSun(forecastDay?.sunSec)} / {formatSun(h.sunSec)}
                      </td>
                      <td>
                        {fmtVal(forecastDay?.windMax, ' км/ч')} / {fmtVal(h.windMax, ' км/ч')}
                      </td>
                      <td>{fmtVal(h.precipMm, ' мм')}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
