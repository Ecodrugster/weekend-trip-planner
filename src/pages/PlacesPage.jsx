import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useApp } from '../context/AppContext.jsx';
import { searchPlaces } from '../api/meteo.js';
import { MAX_PLACES, haversineKm, placeKey } from '../lib/weekend.js';
import { SUGGESTED_PLACES } from '../config/variant.js';

export default function PlacesPage() {
  const { home, places, dispatch } = useApp();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [searchedQuery, setSearchedQuery] = useState('');

  const selectedKeys = new Set(places.map((p) => placeKey(p)));
  const homeKey = placeKey(home);
  const isFull = places.length >= MAX_PLACES;

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setResults([]);
      setError('');
      setLoading(false);
      setSearchedQuery('');
      return undefined;
    }

    const controller = new AbortController();
    const timerId = setTimeout(async () => {
      setLoading(true);
      setError('');
      try {
        const list = await searchPlaces(trimmed, { signal: controller.signal });
        setResults(list);
        setSearchedQuery(trimmed);
      } catch (err) {
        if (err && err.name === 'AbortError') return;
        setError(err?.message || 'Не удалось выполнить поиск мест');
        setResults([]);
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }, 300);

    return () => {
      clearTimeout(timerId);
      controller.abort();
    };
  }, [query]);

  function handleAdd(place) {
    dispatch({ type: 'ADD', place });
  }

  function handleRemove(key) {
    dispatch({ type: 'REMOVE', key });
  }

  function handleSetHome(place) {
    dispatch({ type: 'SET_HOME', place });
  }

  return (
    <div className="stack-lg">
      <section className="page-head">
        <div>
          <h1>Выбор мест и города отправления</h1>
          <p className="muted-text">
            Добавьте до {MAX_PLACES} мест по Казахстану. При одинаковых названиях выбирайте нужное
            по региону (например, попробуйте «Аксу» или «Медеу»).
          </p>
        </div>
        <Link to="/" className="btn btn-primary">
          Перейти к рейтингу
        </Link>
      </section>

      <section className="card home-card">
        <div className="home-card-row">
          <div>
            <span className="eyebrow">Текущий дом (точка отправления)</span>
            <h2>
              {home.name}
              {home.admin1 && home.admin1 !== home.name ? `, ${home.admin1}` : ''}
            </h2>
            <p className="muted-text mono">
              Координаты: {home.lat.toFixed(4)}, {home.lon.toFixed(4)} (ключ {homeKey})
            </p>
          </div>
          <span className="pill pill-info">По умолчанию: Шымкент</span>
        </div>
      </section>

      <section className="card stack-md">
        <h2>Поиск места в Казахстане</h2>
        <div className="search-row">
          <input
            type="search"
            className="search-input"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Например: Аксу, Ленгер, Медеу, Туркестан, Бурабай..."
            aria-label="Поиск места по названию"
          />
          {query && (
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => setQuery('')}
            >
              Очистить
            </button>
          )}
        </div>

        <div className="quick-chips">
          <span className="muted-text">Быстрый поиск:</span>
          {['Аксу', 'Медеу', 'Ленгер', 'Туркестан', 'Бурабай'].map((sample) => (
            <button
              key={sample}
              type="button"
              className="chip"
              onClick={() => setQuery(sample)}
            >
              {sample}
            </button>
          ))}
        </div>

        {loading && <p className="status-text">Поиск мест через Open-Meteo Geocoding…</p>}
        {error && <div className="alert alert-error">{error}</div>}

        {!loading && searchedQuery && results.length === 0 && !error && (
          <p className="muted-text">По запросу «{searchedQuery}» ничего не найдено в Казахстане.</p>
        )}

        {results.length > 0 && (
          <div className="results-list">
            <p className="muted-text">
              Найдено результатов: <strong>{results.length}</strong>. Выберите нужный регион:
            </p>
            {results.map((item) => {
              const key = placeKey(item);
              const added = selectedKeys.has(key);
              const isHome = key === homeKey;
              const km = haversineKm(home, item);

              return (
                <div key={`${item.id ?? key}-${item.lat}-${item.lon}`} className="place-row">
                  <div className="place-row-info">
                    <div className="place-row-title">
                      <strong>{item.name}</strong>
                      {item.admin1 && <span className="region-tag">{item.admin1}</span>}
                      {isHome && <span className="pill pill-info">Дом</span>}
                    </div>
                    <div className="place-row-meta mono">
                      {item.lat.toFixed(3)}, {item.lon.toFixed(3)} · {km} км от дома
                      {item.elevation != null ? ` · высота ${Math.round(item.elevation)} м` : ''}
                    </div>
                  </div>
                  <div className="place-row-actions">
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={added || isFull}
                      onClick={() => handleAdd(item)}
                      title={
                        added
                          ? 'Место уже в списке'
                          : isFull
                            ? `Достигнут лимит ${MAX_PLACES} мест`
                            : 'Добавить в рейтинг'
                      }
                    >
                      {added ? 'В списке' : 'Добавить'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={isHome}
                      onClick={() => handleSetHome(item)}
                    >
                      {isHome ? 'Это дом' : 'Сделать домом'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <section className="card stack-md">
        <div className="section-head">
          <h2>Быстрое добавление (проверенные направления)</h2>
          <span className="muted-text">Южный Казахстан и горы</span>
        </div>
        <div className="suggestions-grid">
          {SUGGESTED_PLACES.map((item) => {
            const key = placeKey(item);
            const added = selectedKeys.has(key);
            const isHome = key === homeKey;
            const km = haversineKm(home, item);

            return (
              <div key={key} className="suggestion-card">
                <div>
                  <strong>{item.name}</strong>
                  <div className="muted-text">{item.admin1}</div>
                  <div className="muted-text mono">{km} км от дома</div>
                </div>
                <div className="place-row-actions">
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={added || isFull}
                    onClick={() => handleAdd(item)}
                  >
                    {added ? 'Добавлено' : 'Добавить'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    disabled={isHome}
                    onClick={() => handleSetHome(item)}
                  >
                    Дом
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <section className="card stack-md">
        <div className="section-head">
          <h2>
            Выбранные места ({places.length} из {MAX_PLACES})
          </h2>
          {isFull && (
            <span className="pill pill-warn">Достигнут максимум ({MAX_PLACES})</span>
          )}
        </div>

        {places.length === 0 ? (
          <p className="muted-text">
            Список пока пуст. Найдите места выше или добавьте из предложенных направлений.
          </p>
        ) : (
          <div className="results-list">
            {places.map((item) => {
              const key = placeKey(item);
              const km = haversineKm(home, item);
              const isHome = key === homeKey;

              return (
                <div key={key} className="place-row">
                  <div className="place-row-info">
                    <div className="place-row-title">
                      <Link to={`/place/${key}`} className="table-link">
                        <strong>{item.name}</strong>
                      </Link>
                      {item.admin1 && <span className="region-tag">{item.admin1}</span>}
                      {isHome && <span className="pill pill-info">Дом</span>}
                    </div>
                    <div className="place-row-meta mono">
                      Ключ {key} · {km} км от дома
                    </div>
                  </div>
                  <div className="place-row-actions">
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={isHome}
                      onClick={() => handleSetHome(item)}
                    >
                      Сделать домом
                    </button>
                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      onClick={() => handleRemove(key)}
                    >
                      Убрать
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
