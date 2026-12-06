import { MAX_PLACES, placeKey } from './weekend.js';

/**
 * Encodes an array of places into a compact URL query value for ?places=...
 * Format: "name~lat~lon~admin1;name~lat~lon~admin1"
 */
export function encodePlacesParam(places) {
  if (!Array.isArray(places) || places.length === 0) {
    return '';
  }

  return places
    .slice(0, MAX_PLACES)
    .map((p) => {
      const name = String(p.name ?? '').replace(/[~;]/g, ' ').trim();
      const lat = Number(p.lat).toFixed(4);
      const lon = Number(p.lon).toFixed(4);
      const admin1 = String(p.admin1 ?? '').replace(/[~;]/g, ' ').trim();
      return admin1 ? `${name}~${lat}~${lon}~${admin1}` : `${name}~${lat}~${lon}`;
    })
    .join(';');
}

/**
 * Decodes ?places=... back into validated, deduplicated places (up to MAX_PLACES).
 */
export function decodePlacesParam(raw) {
  if (!raw || typeof raw !== 'string') {
    return [];
  }

  const items = raw.split(';').filter(Boolean);
  const result = [];
  const seen = new Set();

  for (const item of items) {
    const parts = item.split('~');
    if (parts.length < 3) continue;

    const name = parts[0].trim();
    const lat = Number(parts[1]);
    const lon = Number(parts[2]);
    const admin1 = parts[3] ? parts[3].trim() : '';

    if (
      !name ||
      !Number.isFinite(lat) ||
      !Number.isFinite(lon) ||
      lat < -90 ||
      lat > 90 ||
      lon < -180 ||
      lon > 180
    ) {
      continue;
    }

    const place = {
      name,
      lat,
      lon,
      ...(admin1 ? { admin1 } : {}),
    };
    const key = placeKey(place);
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(place);

    if (result.length >= MAX_PLACES) break;
  }

  return result;
}
