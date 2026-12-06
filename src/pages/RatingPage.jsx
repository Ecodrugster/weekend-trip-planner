import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useApp } from '../context/AppContext.jsx';
import { getForecast } from '../api/meteo.js';
import {
  formatSun,
  haversineKm,
  placeKey,
  rankPlaces,
  verdict,
  weekendScore,
} from '../lib/weekend.js';
import { customWeekendScore } from '../lib/customProfile.js';
import { decodePlacesParam, encodePlacesParam } from '../lib/share.js';
import { formatDateRu } from '../lib/dates.js';
import { PROFILE_META, SUGGESTED_PLACES } from '../config/variant.js';
import CustomProfilePanel from '../components/CustomProfilePanel.jsx';

function verdictClass(text) {
  if (text === 'Едем!') return 'verdict-go';
  if (text === 'Можно') return 'verdict-ok';
  if (text === 'Далеко ради такой погоды') return 'verdict-far';
  return 'verdict-stay';
}

function formatMetric(value, suffix = '') {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '—';
  return `${Math.round(value * 10) / 10}${suffix}`;
}

export default function RatingPage() {
  const {
    home,
    places,
    dispatch,
    profile,
    setProfile,
    customProfile,
    setCustomProfile,
    customProfileValidation,
    weekendDates,
  } = useApp();

  const [searchParams, setSearchParams] = useSearchParams();
  const sharedParam = searchParams.get('places');

  const sharedPlaces = useMemo(
    () => (sharedParam ? decodePlacesParam(sharedParam) : []),
    [sharedParam]
  );
  const isSharedView = sharedPlaces.length > 0;
  const activePlaces = isSharedView ? sharedPlaces : places;

  // Apply optional ?profile= from shared link on first mount
  useEffect(() => {
    const sharedProfile = searchParams.get('profile');
    if (
      sharedProfile === 'city' ||
      sharedProfile === 'mountains' ||
      sharedProfile === 'beach'
    ) {
      setProfile(sharedProfile);
    }
    // Only check when shared link param changes
  }, [sharedParam]); // eslint-disable-line react-hooks/exhaustive-deps

  const [daysByKey, setDaysByKey] = useState({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [meta, setMeta] = useState({ fromCache: false, fetchedAt: null });
  const [reloadNonce, setReloadNonce] = useState(0);
  const forceNextFetchRef = useRef(false);
  const [copyMessage, setCopyMessage] = useState('');

  // Stable key that changes ONLY when the set of places or weekend dates changes.
  // Changing profile NEVER triggers a new API request (Rule 3).
  const placesSignature = useMemo(
    () => activePlaces.map((p) => placeKey(p)).join('|'),
    [activePlaces]
  );
  const datesSignature = weekendDates.join(',');

  useEffect(() => {
    if (activePlaces.length === 0) {
      setDaysByKey({});
      setError('');
      setLoading(false);
      return undefined;
    }

    const controller = new AbortController();
    let active = true;
    const force = forceNextFetchRef.current;
    forceNextFetchRef.current = false;

    async function load() {
      setLoading(true);
      setError('');
      try {
        const res = await getForecast(activePlaces, weekendDates, {
          signal: controller.signal,
          force,
        });
        if (!active) return;
        setDaysByKey(res.daysByKey);
        setMeta({ fromCache: res.fromCache, fetchedAt: res.fetchedAt });
      } catch (err) {
        if (err && err.name === 'AbortError') return;
        if (!active) return;
        setError(err?.message || 'Ошибка загрузки прогноза');
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    load();

    return () => {
      active = false;
      controller.abort();
    };
  }, [placesSignature, datesSignature, reloadNonce]); // eslint-disable-line react-hooks/exhaustive-deps

  // Pure scoring recalculation — 0 network requests when switching or editing profile
  const ranked = useMemo(() => {
    const scored = activePlaces.map((place) => {
      const key = placeKey(place);
      const days = daysByKey[key] ?? [];
      const score =
        profile === 'custom'
          ? customWeekendScore(days, customProfile)
          : weekendScore(days, profile);
      const km = haversineKm(home, place);
      return {
        ...place,
        key,
        days,
        score,
        km,
        verdictText: verdict(score, km),
      };
    });
    return rankPlaces(scored);
  }, [activePlaces, daysByKey, profile, customProfile, home]);

  function handleShare() {
    if (activePlaces.length === 0) return;
    const encoded = encodePlacesParam(activePlaces);
    const params = new URLSearchParams();
    params.set('places', encoded);
    if (profile !== 'custom') {
      params.set('profile', profile);
    }
    const shareUrl = `${window.location.origin}/?${params.toString()}`;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard
        .writeText(shareUrl)
        .then(() => {
          setCopyMessage('Ссылка скопирована!');
          setTimeout(() => setCopyMessage(''), 2500);
        })
        .catch(() => {
          window.prompt('Скопируйте ссылку на подборку:', shareUrl);
        });
    } else {
      window.prompt('Скопируйте ссылку на подборку:', shareUrl);
    }
  }

  function handleSaveShared() {
    dispatch({ type: 'REPLACE_PLACES', places: sharedPlaces });
    setSearchParams({});
  }

  function handleClearShared() {
    setSearchParams({});
  }

  function handleAddStarterPack() {
    SUGGESTED_PLACES.forEach((place) => {
      dispatch({ type: 'ADD', place });
    });
  }

  const fetchedTimeLabel = meta.fetchedAt
    ? new Date(meta.fetchedAt).toLocaleTimeString('ru-RU', {
        hour: '2-digit',
        minute: '2-digit',
      })
    : null;

  return (
    <div className="stack-lg">
      <section className="page-head">
        <div>
          <h1>Рейтинг мест на выходные</h1>
          <p className="muted-text">
            Даты:{' '}
            <strong>
              {weekendDates.map(formatDateRu).join(' — ')}
            </strong>{' '}
            ({weekendDates.length === 1 ? 'воскресенье' : 'суббота и воскресенье'}) · От дома:{' '}
            <strong>{home.name}</strong>
          </p>
        </div>

        <div className="head-actions">
          {activePlaces.length > 0 && (
            <>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={handleShare}
              >
                {copyMessage || 'Поделиться ссылкой'}
              </button>
              <button
                type="button"
                className="btn btn-ghost"
                disabled={loading}
                onClick={() => {
                  forceNextFetchRef.current = true;
                  setReloadNonce((n) => n + 1);
                }}
                title="Запросить свежий прогноз в обход кеша"
              >
                Обновить
              </button>
            </>
          )}
          <Link to="/places" className="btn btn-primary">
            Управлять местами
          </Link>
        </div>
      </section>

      {isSharedView && (
        <div className="alert alert-info shared-banner">
          <div>
            <strong>Открыта подборка по ссылке</strong> ({sharedPlaces.length} мест). Ваши
            сохранённые места не затронуты.
          </div>
          <div className="place-row-actions">
            <button type="button" className="btn btn-primary btn-sm" onClick={handleSaveShared}>
              Сохранить к себе
            </button>
            <button type="button" className="btn btn-secondary btn-sm" onClick={handleClearShared}>
              Мои места
            </button>
          </div>
        </div>
      )}

      <section className="card profile-bar">
        <div className="profile-bar-top">
          <span className="eyebrow">Тип отдыха (пересчёт без запроса к API)</span>
          {fetchedTimeLabel && (
            <span className="cache-badge">
              {meta.fromCache ? 'Из кеша' : 'Из API'} · {fetchedTimeLabel}
            </span>
          )}
        </div>
        <div className="segmented" role="tablist" aria-label="Профиль отдыха">
          {['mountains', 'city', 'beach', 'custom'].map((id) => {
            const item = PROFILE_META[id];
            const selected = profile === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={selected}
                className={selected ? 'seg-btn active' : 'seg-btn'}
                onClick={() => setProfile(id)}
              >
                <span>{item.label}</span>
                <small>{item.rangeLabel}</small>
              </button>
            );
          })}
        </div>
      </section>

      {profile === 'custom' && (
        <CustomProfilePanel
          value={customProfile}
          validation={customProfileValidation}
          onChange={setCustomProfile}
        />
      )}

      {activePlaces.length === 0 ? (
        <section className="card empty-state">
          <h2>Добавьте места для сравнения</h2>
          <p className="muted-text">
            Выберите до 10 направлений на странице «Места» — приложение одним запросом загрузит
            прогноз на ближайшие выходные и составит рейтинг.
          </p>
          <div className="empty-actions">
            <Link to="/places" className="btn btn-primary">
              Выбрать места
            </Link>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={handleAddStarterPack}
            >
              Добавить готовый набор (Шымкент, Ленгер, Аксу, Медеу)
            </button>
          </div>
        </section>
      ) : (
        <>
          {loading && (
            <div className="card status-card">
              Загружаем прогноз для {activePlaces.length} мест одним запросом…
            </div>
          )}

          {error && (
            <div className="alert alert-error error-row">
              <span>{error}</span>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => {
                  forceNextFetchRef.current = true;
                  setReloadNonce((n) => n + 1);
                }}
              >
                Повторить
              </button>
            </div>
          )}

          {!loading && !error && (
            <section className="card table-card">
              <div className="table-scroll">
                <table className="rating-table">
                  <thead>
                    <tr>
                      <th>#</th>
                      <th>Место</th>
                      <th>Оценка</th>
                      <th>От дома</th>
                      <th>Вердикт</th>
                      {weekendDates.map((d) => (
                        <th key={d}>{formatDateRu(d)}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {ranked.map((item, idx) => (
                      <tr key={item.key}>
                        <td className="rank-cell">{idx + 1}</td>
                        <td>
                          <Link
                            to={`/place/${item.key}`}
                            state={{ place: item, days: item.days }}
                            className="table-link"
                          >
                            <strong>{item.name}</strong>
                          </Link>
                          {item.admin1 && (
                            <div className="cell-sub">{item.admin1}</div>
                          )}
                        </td>
                        <td>
                          <span className="score-badge">{item.score}</span>
                        </td>
                        <td className="mono">{item.km} км</td>
                        <td>
                          <span className={`verdict-pill ${verdictClass(item.verdictText)}`}>
                            {item.verdictText}
                          </span>
                        </td>
                        {weekendDates.map((dateISO) => {
                          const day = item.days.find((d) => d.date === dateISO);
                          if (!day) {
                            return (
                              <td key={dateISO} className="muted-text">
                                —
                              </td>
                            );
                          }
                          return (
                            <td key={dateISO} className="day-cell">
                              <div>
                                <strong>{formatMetric(day.tmax, ' °C')}</strong> · дождь{' '}
                                {formatMetric(day.rainProb, '%')}
                              </div>
                              <div className="cell-sub">
                                солнце {formatSun(day.sunSec)} · ветер{' '}
                                {formatMetric(day.windMax, ' км/ч')}
                              </div>
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Mobile card layout so nothing breaks on narrow phone screens */}
              <div className="mobile-cards">
                {ranked.map((item, idx) => (
                  <article key={item.key} className="mobile-place-card">
                    <div className="mobile-card-top">
                      <div>
                        <span className="rank-inline">#{idx + 1}</span>{' '}
                        <Link
                          to={`/place/${item.key}`}
                          state={{ place: item, days: item.days }}
                          className="table-link"
                        >
                          <strong>{item.name}</strong>
                        </Link>
                        {item.admin1 && <div className="cell-sub">{item.admin1}</div>}
                      </div>
                      <span className="score-badge">{item.score}</span>
                    </div>

                    <div className="mobile-card-meta">
                      <span className="mono">{item.km} км от дома</span>
                      <span className={`verdict-pill ${verdictClass(item.verdictText)}`}>
                        {item.verdictText}
                      </span>
                    </div>

                    <div className="mobile-days">
                      {weekendDates.map((dateISO) => {
                        const day = item.days.find((d) => d.date === dateISO);
                        return (
                          <div key={dateISO} className="mobile-day-box">
                            <div className="mobile-day-date">{formatDateRu(dateISO)}</div>
                            {day ? (
                              <div className="mobile-day-metrics">
                                <span>t°: {formatMetric(day.tmax, ' °C')}</span>
                                <span>Осадки: {formatMetric(day.rainProb, '%')}</span>
                                <span>Солнце: {formatSun(day.sunSec)}</span>
                                <span>Ветер: {formatMetric(day.windMax, ' км/ч')}</span>
                              </div>
                            ) : (
                              <span className="muted-text">Нет данных</span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </article>
                ))}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}
