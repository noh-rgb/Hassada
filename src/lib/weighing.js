import { config } from '../config.js';

const r3 = n => Math.round(n * 1000) / 1000;

// Sums the four corner readings of the weighing tray and flags readings that look wrong:
// a negative corner usually means a cell is wired backwards; a large spread means the load
// sits on one corner or something touches the tray.
export function weighCorners(cornersKg, tareKg = 0) {
  const warnings = [];
  const corners = cornersKg.map(Number);
  if (corners.some(c => c < -0.05)) warnings.push('negative_corner');
  const gross = r3(corners.reduce((s, c) => s + c, 0));
  const spread = r3(Math.max(...corners) - Math.min(...corners));
  if (spread > config.maxCornerSpreadKg) warnings.push('uneven_load');
  if (tareKg > gross) warnings.push('tare_above_gross');
  return { gross_kg: Math.max(0, gross), tare_kg: r3(tareKg), net_kg: r3(Math.max(0, gross - tareKg)), spread_kg: spread, warnings };
}

// The phone reports the total it showed; the corners must add up to it.
export function cornersMatch(cornersKg, grossKg) {
  const sum = cornersKg.reduce((s, c) => s + Number(c), 0);
  return Math.abs(sum - grossKg) <= Math.max(0.05, grossKg * 0.01);
}
