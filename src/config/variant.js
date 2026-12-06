export const VARIANT = {
  number: 13,
  level: 'Продвинутый',
  defaultProfile: 'mountains',
  taskTitle: 'График максимальной температуры по дням для выбранного места (SVG, без библиотек)',
  defaultHome: {
    name: 'Шымкент',
    admin1: 'Шымкент',
    country: 'Казахстан',
    lat: 42.30988,
    lon: 69.60042,
  },
};

export const PROFILE_META = {
  city: {
    id: 'city',
    label: 'Город',
    rangeLabel: '18–26 °C',
    tempMin: 18,
    tempMax: 26,
  },
  mountains: {
    id: 'mountains',
    label: 'Горы',
    rangeLabel: '12–22 °C',
    tempMin: 12,
    tempMax: 22,
  },
  beach: {
    id: 'beach',
    label: 'Пляж',
    rangeLabel: '26–34 °C',
    tempMin: 26,
    tempMax: 34,
  },
  custom: {
    id: 'custom',
    label: 'Свой профиль',
    rangeLabel: 'Настраиваемый',
  },
};

// Verified live Open-Meteo coordinates for quick testing near Shymkent & across Kazakhstan
export const SUGGESTED_PLACES = [
  {
    name: 'Ленгер',
    admin1: 'Туркестанская область',
    country: 'Казахстан',
    lat: 42.18152,
    lon: 69.88582,
  },
  {
    name: 'Аксу',
    admin1: 'Туркестанская область',
    country: 'Казахстан',
    lat: 42.42193,
    lon: 69.82709,
  },
  {
    name: 'Шымкент',
    admin1: 'Шымкент',
    country: 'Казахстан',
    lat: 42.30988,
    lon: 69.60042,
  },
  {
    name: 'Медеу',
    admin1: 'Алматы',
    country: 'Казахстан',
    lat: 43.26442,
    lon: 76.97311,
  },
];
