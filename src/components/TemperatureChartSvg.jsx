import { formatDateRu } from '../lib/dates.js';

function isNum(v) {
  return typeof v === 'number' && Number.isFinite(v);
}

/**
 * Pure SVG chart of daily maximum temperature (Variant 13 mandatory task — zero libraries).
 * Supports 1, 2, or N days, comfort temperature band overlay, optional last-year norm overlay,
 * and null-safe rendering.
 */
export default function TemperatureChartSvg({
  days = [],
  historicalDays = [],
  comfortRange = null,
  title = 'Максимальная температура по дням (°C)',
}) {
  const width = 640;
  const height = 270;
  const pad = { top: 28, right: 28, bottom: 48, left: 48 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const historyByDate = new Map();
  for (const h of historicalDays) {
    if (h && h.date) historyByDate.set(h.date, h);
  }

  const allTemps = [];
  for (const d of days) {
    if (isNum(d.tmax)) allTemps.push(d.tmax);
    const hist = historyByDate.get(d.date);
    if (hist && isNum(hist.tmax)) allTemps.push(hist.tmax);
  }
  if (comfortRange && isNum(comfortRange[0]) && isNum(comfortRange[1])) {
    allTemps.push(comfortRange[0], comfortRange[1]);
  }

  if (days.length === 0 || allTemps.length === 0) {
    return (
      <div className="svg-chart-empty muted-text">
        Нет данных о температуре для построения графика.
      </div>
    );
  }

  const rawMin = Math.min(...allTemps);
  const rawMax = Math.max(...allTemps);
  const span = Math.max(6, rawMax - rawMin);
  const yMin = Math.floor((rawMin - span * 0.18) / 2) * 2;
  const yMax = Math.ceil((rawMax + span * 0.18) / 2) * 2;
  const yRange = Math.max(2, yMax - yMin);

  const yScale = (val) => pad.top + ((yMax - val) / yRange) * plotH;
  const xScale = (idx) => {
    if (days.length === 1) return pad.left + plotW / 2;
    const step = plotW / days.length;
    return pad.left + step * idx + step / 2;
  };

  // Generate 5 clean horizontal ticks
  const tickCount = 5;
  const yTicks = Array.from({ length: tickCount }, (_, i) => {
    const t = yMin + (yRange * i) / (tickCount - 1);
    return Math.round(t * 10) / 10;
  });

  // Polyline path segments (breaks cleanly across null values)
  const forecastPoints = days.map((d, idx) => ({
    x: xScale(idx),
    y: isNum(d.tmax) ? yScale(d.tmax) : null,
    val: d.tmax,
    date: d.date,
  }));

  const histPoints = days.map((d, idx) => {
    const h = historyByDate.get(d.date);
    return {
      x: xScale(idx),
      y: h && isNum(h.tmax) ? yScale(h.tmax) : null,
      val: h?.tmax ?? null,
      date: d.date,
    };
  });

  function buildPolylinePath(points) {
    let path = '';
    let drawing = false;
    for (const pt of points) {
      if (pt.y == null) {
        drawing = false;
        continue;
      }
      path += drawing ? ` L ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}` : ` M ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`;
      drawing = true;
    }
    return path.trim();
  }

  const forecastLinePath = buildPolylinePath(forecastPoints);
  const histLinePath = buildPolylinePath(histPoints);
  const hasHistory = histPoints.some((p) => p.y != null);

  const barWidth = Math.min(54, Math.max(22, (plotW / Math.max(days.length, 1)) * 0.34));
  const zeroY = yMin < 0 && yMax > 0 ? yScale(0) : null;

  let comfortBand = null;
  if (comfortRange && isNum(comfortRange[0]) && isNum(comfortRange[1])) {
    const bandTop = yScale(Math.min(yMax, comfortRange[1]));
    const bandBottom = yScale(Math.max(yMin, comfortRange[0]));
    if (bandBottom > bandTop) {
      comfortBand = {
        y: bandTop,
        height: bandBottom - bandTop,
        label: `Комфорт: ${comfortRange[0]}…${comfortRange[1]} °C`,
      };
    }
  }

  return (
    <figure className="svg-chart-wrap">
      <div className="svg-chart-legend">
        <span className="legend-item">
          <span className="legend-swatch swatch-forecast" /> Прогноз макс. t°
        </span>
        {comfortBand && (
          <span className="legend-item">
            <span className="legend-swatch swatch-comfort" /> {comfortBand.label}
          </span>
        )}
        {hasHistory && (
          <span className="legend-item">
            <span className="legend-swatch swatch-history" /> Прошлый год (норма)
          </span>
        )}
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="temp-svg"
        role="img"
        aria-label={title}
      >
        {/* Comfort temperature range shaded zone */}
        {comfortBand && (
          <rect
            x={pad.left}
            y={comfortBand.y}
            width={plotW}
            height={comfortBand.height}
            fill="#10b981"
            fillOpacity="0.11"
            stroke="#10b981"
            strokeOpacity="0.35"
            strokeDasharray="4 4"
            rx="4"
          />
        )}

        {/* Horizontal gridlines & Y-axis labels */}
        {yTicks.map((tick) => {
          const y = yScale(tick);
          return (
            <g key={tick}>
              <line
                x1={pad.left}
                y1={y}
                x2={width - pad.right}
                y2={y}
                stroke="#e2e8f0"
                strokeWidth="1"
              />
              <text
                x={pad.left - 8}
                y={y + 4}
                textAnchor="end"
                fontSize="11"
                fill="#64748b"
              >
                {tick}°
              </text>
            </g>
          );
        })}

        {/* 0 °C freeze reference line */}
        {zeroY != null && (
          <line
            x1={pad.left}
            y1={zeroY}
            x2={width - pad.right}
            y2={zeroY}
            stroke="#94a3b8"
            strokeWidth="1.25"
            strokeDasharray="5 3"
          />
        )}

        {/* Axes */}
        <line
          x1={pad.left}
          y1={pad.top}
          x2={pad.left}
          y2={height - pad.bottom}
          stroke="#cbd5e1"
          strokeWidth="1.5"
        />
        <line
          x1={pad.left}
          y1={height - pad.bottom}
          x2={width - pad.right}
          y2={height - pad.bottom}
          stroke="#cbd5e1"
          strokeWidth="1.5"
        />

        {/* Subtle vertical bars so even a 1-day Sunday chart reads crisply */}
        {forecastPoints.map((pt) => {
          if (pt.y == null) return null;
          const baselineY = zeroY != null ? zeroY : height - pad.bottom;
          const rectY = Math.min(pt.y, baselineY);
          const rectH = Math.max(2, Math.abs(baselineY - pt.y));
          return (
            <rect
              key={`bar-${pt.date}`}
              x={pt.x - barWidth / 2}
              y={rectY}
              width={barWidth}
              height={rectH}
              fill="#2563eb"
              fillOpacity="0.16"
              rx="4"
            />
          );
        })}

        {/* Historical norm dashed line */}
        {hasHistory && histLinePath && days.length > 1 && (
          <path
            d={histLinePath}
            fill="none"
            stroke="#f59e0b"
            strokeWidth="2"
            strokeDasharray="5 4"
          />
        )}

        {/* Forecast line */}
        {forecastLinePath && days.length > 1 && (
          <path
            d={forecastLinePath}
            fill="none"
            stroke="#2563eb"
            strokeWidth="2.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}

        {/* Historical norm points */}
        {histPoints.map((pt) => {
          if (pt.y == null) return null;
          return (
            <g key={`hist-${pt.date}`}>
              <circle
                cx={pt.x}
                cy={pt.y}
                r="4.5"
                fill="#ffffff"
                stroke="#d97706"
                strokeWidth="2.2"
              />
              <text
                x={pt.x + 8}
                y={pt.y + 4}
                textAnchor="start"
                fontSize="10.5"
                fill="#b45309"
              >
                {pt.val.toFixed(1)}°
              </text>
            </g>
          );
        })}

        {/* Forecast points + data labels + X-axis date ticks */}
        {forecastPoints.map((pt) => (
          <g key={`pt-${pt.date}`}>
            {pt.y != null ? (
              <>
                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r="5.5"
                  fill="#2563eb"
                  stroke="#ffffff"
                  strokeWidth="2"
                />
                <text
                  x={pt.x}
                  y={pt.y - 11}
                  textAnchor="middle"
                  fontSize="12"
                  fontWeight="700"
                  fill="#0f172a"
                >
                  {pt.val.toFixed(1)} °C
                </text>
              </>
            ) : (
              <text
                x={pt.x}
                y={pad.top + plotH / 2}
                textAnchor="middle"
                fontSize="12"
                fill="#94a3b8"
              >
                —
              </text>
            )}
            <text
              x={pt.x}
              y={height - pad.bottom + 20}
              textAnchor="middle"
              fontSize="11.5"
              fill="#334155"
            >
              {formatDateRu(pt.date)}
            </text>
          </g>
        ))}
      </svg>
    </figure>
  );
}
