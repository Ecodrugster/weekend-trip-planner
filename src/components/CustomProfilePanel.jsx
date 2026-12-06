import { DEFAULT_CUSTOM_PROFILE } from '../lib/customProfile.js';

export default function CustomProfilePanel({ value, validation, onChange }) {
  function updateTemp(field, raw) {
    const num = raw === '' ? NaN : Number(raw);
    onChange({
      ...value,
      [field]: num,
    });
  }

  function updateWeight(field, raw) {
    const num = raw === '' ? 0 : Number(raw);
    onChange({
      ...value,
      weights: {
        ...value.weights,
        [field]: num,
      },
    });
  }

  function normalizeWeights() {
    const { temp, rain, sun, wind } = value.weights;
    const total = temp + rain + sun + wind;
    if (!Number.isFinite(total) || total <= 0) {
      onChange({ ...value, weights: { ...DEFAULT_CUSTOM_PROFILE.weights } });
      return;
    }
    const wTemp = Math.round((temp / total) * 100);
    const wRain = Math.round((rain / total) * 100);
    const wSun = Math.round((sun / total) * 100);
    const wWind = 100 - wTemp - wRain - wSun;
    onChange({
      ...value,
      weights: {
        temp: Math.max(0, wTemp),
        rain: Math.max(0, wRain),
        sun: Math.max(0, wSun),
        wind: Math.max(0, wWind),
      },
    });
  }

  function resetDefaults() {
    onChange({ ...DEFAULT_CUSTOM_PROFILE });
  }

  const { weights } = value;

  return (
    <section className="card custom-profile-panel" aria-label="Настройка своего профиля отдыха">
      <div className="custom-profile-header">
        <div>
          <h3>Свой профиль отдыха</h3>
          <p className="muted-text">
            Задайте комфортный диапазон температур и распределите 100 баллов между показателями.
            Пересчёт выполняется мгновенно без запросов к API.
          </p>
        </div>
        <div className="custom-profile-actions">
          <button type="button" className="btn btn-secondary btn-sm" onClick={normalizeWeights}>
            Подогнать до 100
          </button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={resetDefaults}>
            Сбросить
          </button>
        </div>
      </div>

      <div className="custom-grid">
        <div className="field-group">
          <label htmlFor="custom-temp-min">Температура от (°C)</label>
          <input
            id="custom-temp-min"
            type="number"
            min={-50}
            max={60}
            value={Number.isFinite(value.tempMin) ? value.tempMin : ''}
            onChange={(e) => updateTemp('tempMin', e.target.value)}
          />
        </div>
        <div className="field-group">
          <label htmlFor="custom-temp-max">Температура до (°C)</label>
          <input
            id="custom-temp-max"
            type="number"
            min={-50}
            max={60}
            value={Number.isFinite(value.tempMax) ? value.tempMax : ''}
            onChange={(e) => updateTemp('tempMax', e.target.value)}
          />
        </div>
      </div>

      <div className="weights-grid">
        <div className="field-group">
          <label htmlFor="w-temp">Вес температуры: {weights.temp}</label>
          <input
            id="w-temp"
            type="number"
            min={0}
            max={100}
            value={weights.temp}
            onChange={(e) => updateWeight('temp', e.target.value)}
          />
        </div>
        <div className="field-group">
          <label htmlFor="w-rain">Вес осадков: {weights.rain}</label>
          <input
            id="w-rain"
            type="number"
            min={0}
            max={100}
            value={weights.rain}
            onChange={(e) => updateWeight('rain', e.target.value)}
          />
        </div>
        <div className="field-group">
          <label htmlFor="w-sun">Вес солнца: {weights.sun}</label>
          <input
            id="w-sun"
            type="number"
            min={0}
            max={100}
            value={weights.sun}
            onChange={(e) => updateWeight('sun', e.target.value)}
          />
        </div>
        <div className="field-group">
          <label htmlFor="w-wind">Вес ветра: {weights.wind}</label>
          <input
            id="w-wind"
            type="number"
            min={0}
            max={100}
            value={weights.wind}
            onChange={(e) => updateWeight('wind', e.target.value)}
          />
        </div>
      </div>

      <div className={`validation-bar ${validation.valid ? 'valid' : 'invalid'}`}>
        <span>
          Сумма весов: <strong>{validation.sum}</strong> / 100
        </span>
        {!validation.valid && (
          <ul className="validation-errors">
            {validation.errors.map((err) => (
              <li key={err}>{err}</li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
