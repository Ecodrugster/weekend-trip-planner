/**
 * Returns local calendar date as "YYYY-MM-DD" without using toISOString()
 * (avoids UTC rollback before 05:00 in Asia/Almaty).
 */
export function getLocalTodayISO(now = new Date()) {
  const year = String(now.getFullYear()).padStart(4, '0');
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Shifts ISO dates ("YYYY-MM-DD") back by 1 calendar year for Historical API comparison.
 * Handles Feb 29 -> Feb 28 in non-leap years.
 */
export function previousYearDates(dates) {
  if (!Array.isArray(dates)) return [];

  return dates.map((iso) => {
    const [y, m, d] = String(iso).split('-').map(Number);
    const prevYear = y - 1;
    const isLeap = (prevYear % 4 === 0 && prevYear % 100 !== 0) || prevYear % 400 === 0;
    const safeDay = m === 2 && d === 29 && !isLeap ? 28 : d;
    return `${String(prevYear).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(safeDay).padStart(2, '0')}`;
  });
}

const SHORT_WEEKDAYS_RU = ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];
const MONTHS_GENITIVE_RU = [
  'янв',
  'фев',
  'мар',
  'апр',
  'май',
  'июн',
  'июл',
  'авг',
  'сен',
  'окт',
  'ноя',
  'дек',
];

/**
 * Formats "YYYY-MM-DD" as "Сб, 12 дек" in UTC (timezone-safe).
 */
export function formatDateRu(iso) {
  if (!iso) return '—';
  const [y, m, d] = String(iso).split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const weekday = SHORT_WEEKDAYS_RU[dt.getUTCDay()];
  const month = MONTHS_GENITIVE_RU[dt.getUTCMonth()];
  return `${weekday}, ${d} ${month}`;
}
